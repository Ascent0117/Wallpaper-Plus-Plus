import { AppLocale, SubtitleCue, SubtitleSourceLang } from '../types';
import { extractPreloadSpeechWindows } from './subtitleAudio';

function normalizeForOverlapDedup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s.,!?;:'"()\[\]{}…—–\-~·、。，！？；：「」『』（）【】]/g, '');
}

export function mergeSubtitleCues(existing: SubtitleCue[], incoming: SubtitleCue[]): SubtitleCue[] {
  if (incoming.length === 0) return existing;
  const combined: SubtitleCue[] = [
    ...existing.map((c) => ({ ...c })),
    ...incoming.map((c) => ({ ...c })),
  ].sort((a, b) => a.startSec - b.startSec);

  const deduped: SubtitleCue[] = [];
  for (const cue of combined) {
    const norm = normalizeForOverlapDedup(cue.text);
    let merged = false;
    for (let j = deduped.length - 1; j >= 0; j--) {
      const prev = deduped[j];
      if (cue.startSec - prev.endSec > 1.8) break;
      const prevNorm = normalizeForOverlapDedup(prev.text);
      const timeNear =
        Math.abs(cue.startSec - prev.startSec) <= 1.6 ||
        (cue.startSec < prev.endSec - 0.15 && cue.endSec > prev.startSec + 0.15);
      const textMatch =
        norm.length > 0 &&
        prevNorm.length > 0 &&
        (norm === prevNorm ||
          (norm.length >= 4 && prevNorm.includes(norm)) ||
          (prevNorm.length >= 4 && norm.includes(prevNorm)));
      if (timeNear && textMatch) {
        // Keep the longer/more complete text and preserve any existing translation
        const keepNew =
          norm.length > prevNorm.length ||
          (norm.length === prevNorm.length && !prev.translated && Boolean(cue.translated));
        if (keepNew) {
          deduped[j] = {
            ...cue,
            translated: cue.translated || prev.translated,
          };
        } else if (!prev.translated && cue.translated) {
          deduped[j] = { ...prev, translated: cue.translated };
        }
        merged = true;
        break;
      }
    }
    if (!merged) {
      deduped.push(cue);
    }
  }

  for (let i = 0; i < deduped.length - 1; i++) {
    if (deduped[i].endSec > deduped[i + 1].startSec - 0.02) {
      deduped[i].endSec = Math.max(deduped[i].startSec + 0.25, deduped[i + 1].startSec - 0.02);
    }
  }
  return deduped;
}

export interface OneShotSubtitleProgress {
  stage: 'decoding' | 'asr' | 'translating' | 'ready' | 'unavailable' | 'oversized';
  asrPct: number;
  transPct: number;
}

export interface OneShotSubtitleResult {
  status: 'ready' | 'aborted' | 'unavailable' | 'oversized';
  cues: SubtitleCue[];
  asrComplete: boolean;
  transComplete: boolean;
  fromCache: boolean;
}

export async function generateSubtitlesOneShot(opts: {
  filePath: string;
  mediaUrl: string;
  sizeBytes?: number;
  sourceLang: SubtitleSourceLang;
  targetLang: AppLocale;
  needTranslate: boolean;
  signal: AbortSignal;
  initialCues?: SubtitleCue[];
  onProgress?: (p: OneShotSubtitleProgress) => void;
  onCues?: (cues: SubtitleCue[]) => void;
}): Promise<OneShotSubtitleResult> {
  const {
    filePath,
    mediaUrl,
    sizeBytes,
    sourceLang,
    targetLang,
    needTranslate,
    signal,
    onProgress,
    onCues,
  } = opts;

  if (!window.wpp) {
    onProgress?.({ stage: 'unavailable', asrPct: 0, transPct: 0 });
    return { status: 'unavailable', cues: [], asrComplete: false, transComplete: false, fromCache: false };
  }

  let cuesAcc: SubtitleCue[] = opts.initialCues ? [...opts.initialCues] : [];
  let cacheAsrComplete = false;
  let cacheTransComplete = false;

  // 1. Check persistent disk cache first (0ms reuse)
  try {
    const cached = await window.wpp.loadSubtitleCache({ filePath, sourceLang, targetLang });
    if (signal.aborted) {
      return { status: 'aborted', cues: cuesAcc, asrComplete: false, transComplete: false, fromCache: false };
    }
    if (cached && Array.isArray(cached.cues)) {
      if (cached.cues.length > 0) {
        cuesAcc = mergeSubtitleCues(cuesAcc, cached.cues);
        onCues?.(cuesAcc);
      }
      if (cached.complete) {
        cacheAsrComplete = true;
        cacheTransComplete =
          Boolean(cached.translatedComplete) ||
          cuesAcc.length === 0 ||
          cuesAcc.every((c) => typeof c.translated === 'string' && c.translated.length > 0);
      }
    }
  } catch {
    // Ignore corrupt cache
  }

  if (cacheAsrComplete) {
    if (!needTranslate || cacheTransComplete) {
      onProgress?.({ stage: 'ready', asrPct: 100, transPct: cacheTransComplete ? 100 : 0 });
      return {
        status: 'ready',
        cues: cuesAcc,
        asrComplete: true,
        transComplete: cacheTransComplete,
        fromCache: true,
      };
    }

    // ASR is already 100% cached, only run fast 4-slot GPU translation pass on missing cues
    onProgress?.({ stage: 'translating', asrPct: 100, transPct: 0 });
    const status = await window.wpp.startSubtitleEngine(true);
    if (signal.aborted) {
      return { status: 'aborted', cues: cuesAcc, asrComplete: true, transComplete: false, fromCache: false };
    }
    if (!status.translatorAvailable) {
      onProgress?.({ stage: 'ready', asrPct: 100, transPct: 100 });
      return { status: 'ready', cues: cuesAcc, asrComplete: true, transComplete: true, fromCache: true };
    }

    const unsub = window.wpp.onSubtitleProgress((ev) => {
      if (signal.aborted) return;
      if (ev.filePath && ev.filePath.toLowerCase() !== filePath.toLowerCase()) return;
      if (ev.stage === 'translating') {
        const frac = ev.translateTotal > 0 ? ev.translateDone / ev.translateTotal : 1;
        onProgress?.({
          stage: 'translating',
          asrPct: 100,
          transPct: Math.min(99, Math.round(frac * 100)),
        });
      }
    });

    try {
      const missing = cuesAcc.filter((c) => !c.translated);
      if (missing.length > 0) {
        const translated = await window.wpp.translateSubtitleCues({
          filePath,
          cues: missing,
          targetLang,
        });
        if (signal.aborted) {
          return { status: 'aborted', cues: cuesAcc, asrComplete: true, transComplete: false, fromCache: false };
        }
        if (Array.isArray(translated) && translated.length > 0) {
          cuesAcc = mergeSubtitleCues(cuesAcc, translated);
          onCues?.(cuesAcc);
        }
      }
    } finally {
      unsub?.();
    }

    await window.wpp.saveSubtitleCache({
      filePath,
      sourceLang,
      targetLang,
      cues: cuesAcc,
      complete: true,
      translatedComplete: true,
    });
    onProgress?.({ stage: 'ready', asrPct: 100, transPct: 100 });
    return { status: 'ready', cues: cuesAcc, asrComplete: true, transComplete: true, fromCache: false };
  }

  // 2. Start GPU servers AND extract audio windows IN PARALLEL:
  // Primary path: native Windows Media Foundation streaming extractor (< 15MB RAM, handles any-length 5GB+ videos!).
  // Fallback path: renderer Web Audio 16kHz decode (covers containers like WebM/Opus).
  onProgress?.({ stage: 'decoding', asrPct: 0, transPct: 0 });
  let nativeSessionId: string | undefined;
  interface UnifiedWindow {
    startSec: number;
    endSec: number;
    windowIndex?: number;
    getWavBytes?: () => Uint8Array;
  }

  const prepareUnifiedWindows = async (): Promise<UnifiedWindow[] | null> => {
    try {
      const nativeRes = await window.wpp!.prepareSubtitleAudio(filePath);
      if (signal.aborted) {
        if (nativeRes.sessionId) void window.wpp?.releaseSubtitleAudio(nativeRes.sessionId);
        return null;
      }
      if (nativeRes.ok) {
        nativeSessionId = nativeRes.sessionId;
        return nativeRes.windows.map((w) => ({
          startSec: w.startSec,
          endSec: w.endSec,
          windowIndex: w.index,
        }));
      }
    } catch {
      // Fall through to Web Audio fallback
    }
    const webWindows = await extractPreloadSpeechWindows(mediaUrl, sizeBytes, signal);
    if (!webWindows) return null;
    return webWindows.map((w) => ({
      startSec: w.startSec,
      endSec: w.endSec,
      getWavBytes: w.getWavBytes,
    }));
  };

  const [engineStatus, windows] = await Promise.all([
    window.wpp.startSubtitleEngine(needTranslate),
    prepareUnifiedWindows(),
  ]);

  const cleanupNativeSession = () => {
    if (nativeSessionId) {
      const id = nativeSessionId;
      nativeSessionId = undefined;
      void window.wpp?.releaseSubtitleAudio(id);
    }
  };

  if (signal.aborted) {
    cleanupNativeSession();
    return { status: 'aborted', cues: cuesAcc, asrComplete: false, transComplete: false, fromCache: false };
  }
  if (!engineStatus.asrAvailable || engineStatus.state === 'error') {
    cleanupNativeSession();
    onProgress?.({ stage: 'unavailable', asrPct: 0, transPct: 0 });
    return { status: 'unavailable', cues: cuesAcc, asrComplete: false, transComplete: false, fromCache: false };
  }
  if (windows === null) {
    cleanupNativeSession();
    onProgress?.({ stage: 'oversized', asrPct: 0, transPct: 0 });
    return { status: 'oversized', cues: cuesAcc, asrComplete: false, transComplete: false, fromCache: false };
  }
  if (windows.length === 0) {
    cleanupNativeSession();
    await window.wpp.saveSubtitleCache({
      filePath,
      sourceLang,
      targetLang,
      cues: [],
      complete: true,
      translatedComplete: true,
    });
    onProgress?.({ stage: 'ready', asrPct: 100, transPct: 100 });
    return { status: 'ready', cues: [], asrComplete: true, transComplete: true, fromCache: false };
  }

  // 3. Clean sequential one-shot full-video render (0 -> N-1) with ASR + 2 parallel translation workers
  const totalBlocks = windows.length;
  const doneAsrIndices = new Set<number>();
  const doneTransIndices = new Set<number>();

  if (cuesAcc.length > 0) {
    for (let wi = 0; wi < totalBlocks; wi++) {
      const w = windows[wi];
      const windowCues = cuesAcc.filter(
        (c) => c.startSec >= w.startSec - 0.5 && c.startSec <= w.endSec
      );
      if (windowCues.length > 0) {
        doneAsrIndices.add(wi);
        if (
          needTranslate &&
          windowCues.every((c) => typeof c.translated === 'string' && c.translated.length > 0)
        ) {
          doneTransIndices.add(wi);
        }
      }
    }
  }

  let latestAsrPct = Math.round((doneAsrIndices.size / totalBlocks) * 100);
  let latestTransPct = needTranslate ? Math.round((doneTransIndices.size / totalBlocks) * 100) : 0;
  let asrLoopFinished = false;

  onProgress?.({ stage: 'asr', asrPct: latestAsrPct, transPct: latestTransPct });

  const unsub = window.wpp.onSubtitleProgress((ev) => {
    if (signal.aborted || !needTranslate) return;
    if (ev.filePath && ev.filePath.toLowerCase() !== filePath.toLowerCase()) return;
    if (ev.stage === 'translating') {
      const frac = ev.translateTotal > 0 ? ev.translateDone / ev.translateTotal : 1;
      const candidate = Math.min(
        99,
        Math.round(((doneTransIndices.size + frac) / Math.max(1, totalBlocks)) * 100)
      );
      if (candidate > latestTransPct) {
        latestTransPct = candidate;
        onProgress?.({
          stage: asrLoopFinished ? 'translating' : 'asr',
          asrPct: latestAsrPct,
          transPct: latestTransPct,
        });
      }
    }
  });

  interface TransJob {
    idx: number;
    cues: SubtitleCue[];
    detectedLang?: string;
  }
  const transQueue: TransJob[] = [];
  const transWaiters: Array<() => void> = [];
  const wakeTrans = () => {
    while (transWaiters.length > 0) transWaiters.shift()?.();
  };
  const enqueueTrans = (job: TransJob) => {
    transQueue.push(job);
    wakeTrans();
  };
  const waitForTrans = () => new Promise<void>((res) => transWaiters.push(res));

  if (needTranslate) {
    for (let wi = 0; wi < totalBlocks; wi++) {
      if (doneAsrIndices.has(wi) && !doneTransIndices.has(wi)) {
        const w = windows[wi];
        const missing = cuesAcc.filter(
          (c) => c.startSec >= w.startSec - 0.5 && c.startSec <= w.endSec && !c.translated
        );
        if (missing.length > 0) {
          transQueue.push({ idx: wi, cues: missing });
        } else {
          doneTransIndices.add(wi);
        }
      }
    }
  }

  const persistProgress = (asrDoneAll: boolean, transDoneAll: boolean) => {
    if (signal.aborted) return;
    void window.wpp?.saveSubtitleCache({
      filePath,
      sourceLang,
      targetLang,
      cues: cuesAcc,
      complete: asrDoneAll,
      translatedComplete: transDoneAll,
    });
  };

  try {
    const asrLoop = async () => {
      let prevPrompt = '';
      for (let i = 0; i < totalBlocks; i++) {
        if (signal.aborted) break;
        if (doneAsrIndices.has(i)) continue;
        const win = windows[i];
        doneAsrIndices.add(i);

        try {
          const res = await window.wpp!.transcribeSubtitleChunk({
            filePath,
            sessionId: typeof win.windowIndex === 'number' ? nativeSessionId : undefined,
            windowIndex: win.windowIndex,
            wavBytes: win.getWavBytes ? win.getWavBytes() : undefined,
            startSec: win.startSec,
            endSec: win.endSec,
            sourceLang,
            targetLang,
            needTranslate: false,
            prompt: prevPrompt || undefined,
          });
          if (signal.aborted) break;
          if (res.ok && res.cues.length > 0) {
            const tailText = res.cues
              .slice(-2)
              .map((c) => c.text.trim())
              .filter(Boolean)
              .join(' ')
              .slice(-110);
            if (tailText) prevPrompt = tailText;
            cuesAcc = mergeSubtitleCues(cuesAcc, res.cues);
            onCues?.(cuesAcc);
            if (needTranslate) {
              enqueueTrans({ idx: i, cues: res.cues, detectedLang: res.detectedLang });
            }
          } else if (needTranslate) {
            doneTransIndices.add(i);
            latestTransPct = Math.max(
              latestTransPct,
              Math.round((doneTransIndices.size / totalBlocks) * 100)
            );
          }
        } catch {
          if (needTranslate) {
            doneTransIndices.add(i);
            latestTransPct = Math.max(
              latestTransPct,
              Math.round((doneTransIndices.size / totalBlocks) * 100)
            );
          }
        }

        latestAsrPct = Math.round((doneAsrIndices.size / totalBlocks) * 100);
        onProgress?.({ stage: 'asr', asrPct: latestAsrPct, transPct: latestTransPct });
        persistProgress(
          doneAsrIndices.size >= totalBlocks,
          needTranslate && doneTransIndices.size >= totalBlocks
        );
      }

      asrLoopFinished = true;
      if (!signal.aborted && needTranslate && doneTransIndices.size < totalBlocks) {
        onProgress?.({ stage: 'translating', asrPct: 100, transPct: latestTransPct });
      }
      wakeTrans();
    };

    const transLoop = async () => {
      if (!needTranslate) return;
      while (!signal.aborted) {
        const job = transQueue.shift();
        if (!job) {
          if (asrLoopFinished) break;
          await waitForTrans();
          continue;
        }
        try {
          const translated = await window.wpp!.translateSubtitleCues({
            filePath,
            cues: job.cues,
            targetLang,
            detectedSourceLang: job.detectedLang,
          });
          if (signal.aborted) break;
          if (Array.isArray(translated) && translated.length > 0) {
            cuesAcc = mergeSubtitleCues(cuesAcc, translated);
            onCues?.(cuesAcc);
          }
        } catch {
          // Keep original text on transient error
        }
        doneTransIndices.add(job.idx);
        latestTransPct = Math.max(
          latestTransPct,
          Math.round((doneTransIndices.size / totalBlocks) * 100)
        );
        onProgress?.({
          stage: asrLoopFinished ? 'translating' : 'asr',
          asrPct: latestAsrPct,
          transPct: latestTransPct,
        });
        persistProgress(
          asrLoopFinished && doneAsrIndices.size >= totalBlocks,
          asrLoopFinished && doneTransIndices.size >= totalBlocks
        );
      }
    };

    await Promise.all([asrLoop(), transLoop(), transLoop()]);
  } finally {
    unsub?.();
    cleanupNativeSession();
  }

  if (signal.aborted) {
    return { status: 'aborted', cues: cuesAcc, asrComplete: false, transComplete: false, fromCache: false };
  }

  await window.wpp.saveSubtitleCache({
    filePath,
    sourceLang,
    targetLang,
    cues: cuesAcc,
    complete: true,
    translatedComplete: needTranslate,
  });
  onProgress?.({ stage: 'ready', asrPct: 100, transPct: needTranslate ? 100 : 0 });
  return {
    status: 'ready',
    cues: cuesAcc,
    asrComplete: true,
    transComplete: needTranslate,
    fromCache: false,
  };
}
