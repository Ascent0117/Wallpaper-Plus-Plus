import { powerMonitor } from 'electron';
import { LocalSubtitleEngine } from './subtitleEngine';
import { AppLocale, BackgroundSubtitleStatus, SubtitleCue, SubtitleSourceLang } from './types';

function normalizeForOverlapDedup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s.,!?;:'"()[\]{}…—–\-~·、。，！？；：「」『』（）【】]/g, '');
}

function mergeSubtitleCues(existing: SubtitleCue[], incoming: SubtitleCue[]): SubtitleCue[] {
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

export interface BgSubtitleVideoTarget {
  filePath: string;
  title: string;
}

export interface BgSubtitleConfig {
  enabled: boolean;
  paused: boolean;
  sourceLang: SubtitleSourceLang;
  targetLang: AppLocale;
  videos: BgSubtitleVideoTarget[];
}

/**
 * Main-process idle background subtitle & translation queue.
 * Runs in pure Node.js so it keeps working even when mainWindow is destroyed in Tray (~45MB RAM),
 * yields GPU/CPU immediately whenever the user opens the Player, and shuts AI servers down
 * 15s after the last video finishes so steady-state idle RAM stays ~45MB.
 */
export class BackgroundSubtitleWorker {
  private readonly engine: LocalSubtitleEngine;
  private readonly isWindowVisible: () => boolean;
  private readonly onStatus: (status: BackgroundSubtitleStatus) => void;
  private readonly onCacheUpdated: () => void;

  private status: BackgroundSubtitleStatus = {
    state: 'off',
    done: 0,
    total: 0,
    currentTitle: '',
    currentPct: 0,
  };

  private config: BgSubtitleConfig = {
    enabled: false,
    paused: false,
    sourceLang: 'auto',
    targetLang: 'zh-CN',
    videos: [],
  };

  private runSeq = 0;
  private sleepTimer: NodeJS.Timeout | null = null;
  private sleepResolve: (() => void) | null = null;
  private activeSessionId: string | null = null;

  constructor(
    engine: LocalSubtitleEngine,
    opts: {
      isWindowVisible: () => boolean;
      onStatus: (status: BackgroundSubtitleStatus) => void;
      onCacheUpdated: () => void;
    }
  ) {
    this.engine = engine;
    this.isWindowVisible = opts.isWindowVisible;
    this.onStatus = opts.onStatus;
    this.onCacheUpdated = opts.onCacheUpdated;
  }

  public getStatus(): BackgroundSubtitleStatus {
    return { ...this.status };
  }

  private emit(next: BackgroundSubtitleStatus): void {
    this.status = next;
    this.onStatus({ ...next });
  }

  private cancelSleep(): void {
    if (this.sleepTimer) {
      clearTimeout(this.sleepTimer);
      this.sleepTimer = null;
    }
    if (this.sleepResolve) {
      const r = this.sleepResolve;
      this.sleepResolve = null;
      r();
    }
  }

  private sleep(ms: number, seq: number): Promise<void> {
    if (seq !== this.runSeq) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.sleepResolve = resolve;
      this.sleepTimer = setTimeout(() => {
        this.sleepTimer = null;
        this.sleepResolve = null;
        resolve();
      }, ms);
    });
  }

  public stop(): void {
    this.runSeq++;
    this.cancelSleep();
    if (this.activeSessionId) {
      this.engine.releaseAudioSession(this.activeSessionId);
      this.activeSessionId = null;
    }
  }

  public reconfigure(partial: Partial<BgSubtitleConfig>, forceRestart = false): void {
    const prev = this.config;
    const next: BgSubtitleConfig = {
      enabled: partial.enabled ?? prev.enabled,
      paused: partial.paused ?? prev.paused,
      sourceLang: partial.sourceLang ?? prev.sourceLang,
      targetLang: partial.targetLang ?? prev.targetLang,
      videos: partial.videos ?? prev.videos,
    };

    const sameVideos =
      prev.videos.length === next.videos.length &&
      prev.videos.every((v, i) => v.filePath === next.videos[i].filePath);

    const changed =
      forceRestart ||
      prev.enabled !== next.enabled ||
      prev.paused !== next.paused ||
      prev.sourceLang !== next.sourceLang ||
      prev.targetLang !== next.targetLang ||
      !sameVideos;

    this.config = next;
    if (!changed) return;

    this.stop();

    if (!next.enabled) {
      this.emit({ state: 'off', done: 0, total: 0, currentTitle: '', currentPct: 0 });
      return;
    }

    if (next.paused) {
      this.emit({
        ...this.status,
        state: 'waiting',
        total: next.videos.length,
        currentTitle: '',
        currentPct: 0,
      });
      return;
    }

    const seq = this.runSeq;
    void this.runLoop(seq, next);
  }

  private async runLoop(seq: number, cfg: BgSubtitleConfig): Promise<void> {
    const videos = cfg.videos.filter((v) => Boolean(v.filePath));
    if (videos.length === 0) {
      this.emit({ state: 'done', done: 0, total: 0, currentTitle: '', currentPct: 100 });
      return;
    }

    // 1. Fast disk-cache audit (0ms AI startup when already cached)
    const pending: BgSubtitleVideoTarget[] = [];
    let doneCount = 0;
    for (const vid of videos) {
      if (seq !== this.runSeq) return;
      try {
        const cached = this.engine.loadCachedSubtitles(vid.filePath, cfg.sourceLang, cfg.targetLang);
        if (cached && cached.complete && cached.translatedComplete) {
          doneCount++;
          continue;
        }
      } catch {
        // Treat unreadable cache as pending
      }
      pending.push(vid);
    }

    if (seq !== this.runSeq) return;
    if (pending.length === 0) {
      this.emit({
        state: 'done',
        done: doneCount,
        total: videos.length,
        currentTitle: '',
        currentPct: 100,
      });
      return;
    }

    this.emit({
      state: 'waiting',
      done: doneCount,
      total: videos.length,
      currentTitle: '',
      currentPct: 0,
    });

    // 2. Wait for true system idle (>= 10s when closed to tray, >= 12s when window open)
    while (seq === this.runSeq) {
      let sysIdleSec = 0;
      try {
        sysIdleSec = powerMonitor.getSystemIdleTime();
      } catch {
        sysIdleSec = 0;
      }
      const thresholdSec = this.isWindowVisible() ? 12 : 10;
      if (sysIdleSec >= thresholdSec) break;
      await this.sleep(3000, seq);
    }
    if (seq !== this.runSeq) return;

    // 3. Process pending videos sequentially in pure main process
    let processedAny = false;
    for (const vid of pending) {
      if (seq !== this.runSeq) return;
      this.emit({
        state: 'running',
        done: doneCount,
        total: videos.length,
        currentTitle: vid.title,
        currentPct: 0,
      });

      const ok = await this.processOneVideo(seq, vid, cfg, doneCount, videos.length);
      if (seq !== this.runSeq) return;

      if (ok === 'unavailable') {
        this.emit({
          state: 'waiting',
          done: doneCount,
          total: videos.length,
          currentTitle: '',
          currentPct: 0,
        });
        return;
      }

      if (ok === 'ready') {
        processedAny = true;
        doneCount++;
        this.onCacheUpdated();
      }
    }

    if (seq === this.runSeq) {
      this.emit({
        state: 'done',
        done: doneCount,
        total: videos.length,
        currentTitle: '',
        currentPct: 100,
      });
      if (processedAny) {
        this.engine.scheduleIdleShutdown(15 * 1000);
      }
    }
  }

  private async processOneVideo(
    seq: number,
    vid: BgSubtitleVideoTarget,
    cfg: BgSubtitleConfig,
    doneCount: number,
    totalCount: number
  ): Promise<'ready' | 'aborted' | 'unavailable' | 'skip'> {
    // Check if ASR is already cached and only translation is missing
    const cached = this.engine.loadCachedSubtitles(vid.filePath, cfg.sourceLang, cfg.targetLang);
    if (cached && cached.complete) {
      if (cached.translatedComplete) return 'ready';
      const st = await this.engine.ensureStarted(true);
      if (seq !== this.runSeq) return 'aborted';
      if (!st.translatorAvailable) {
        this.engine.saveCachedSubtitles(
          vid.filePath,
          cfg.sourceLang,
          cfg.targetLang,
          cached.cues,
          true,
          true
        );
        return 'ready';
      }
      const missing = cached.cues.filter((c) => !c.translated);
      let merged = cached.cues;
      if (missing.length > 0) {
        const translated = await this.engine.translateCues(
          missing,
          cfg.targetLang,
          undefined,
          vid.filePath
        );
        if (seq !== this.runSeq) return 'aborted';
        merged = mergeSubtitleCues(merged, translated);
      }
      this.engine.saveCachedSubtitles(
        vid.filePath,
        cfg.sourceLang,
        cfg.targetLang,
        merged,
        true,
        true
      );
      return 'ready';
    }

    const [engineStatus, prep] = await Promise.all([
      this.engine.ensureStarted(true),
      this.engine.prepareAudioSession(vid.filePath, false),
    ]);

    if (prep.sessionId) {
      this.activeSessionId = prep.sessionId;
    }

    const cleanup = () => {
      if (prep.sessionId) {
        this.engine.releaseAudioSession(prep.sessionId);
        if (this.activeSessionId === prep.sessionId) {
          this.activeSessionId = null;
        }
      }
    };

    try {
      if (seq !== this.runSeq) return 'aborted';
      if (!engineStatus.asrAvailable || engineStatus.state === 'error') {
        return 'unavailable';
      }
      if (!prep.ok) {
        // Unsupported container for native MF extractor: skip cleanly instead of blocking the queue
        return 'skip';
      }
      if (prep.windows.length === 0) {
        this.engine.saveCachedSubtitles(vid.filePath, cfg.sourceLang, cfg.targetLang, [], true, true);
        return 'ready';
      }

      const windows = prep.windows;
      let cuesAcc: SubtitleCue[] = [];
      let prevPrompt = '';
      let detectedLang: string | undefined;

      for (let i = 0; i < windows.length; i++) {
        if (seq !== this.runSeq) return 'aborted';
        const w = windows[i];
        const res = await this.engine.transcribeChunk({
          filePath: vid.filePath,
          sessionId: prep.sessionId,
          windowIndex: w.index,
          startSec: w.startSec,
          endSec: w.endSec,
          sourceLang: cfg.sourceLang,
          targetLang: cfg.targetLang,
          needTranslate: false,
          prompt: prevPrompt || undefined,
        });
        if (seq !== this.runSeq) return 'aborted';

        if (res.detectedLang) detectedLang = res.detectedLang;
        if (res.ok && res.cues.length > 0) {
          cuesAcc = mergeSubtitleCues(cuesAcc, res.cues);
          const tailText = res.cues
            .slice(-3)
            .map((c) => c.text)
            .join(' ')
            .trim();
          if (tailText) {
            prevPrompt = tailText.length > 180 ? tailText.slice(-180) : tailText;
          }
        }

        const asrPct = Math.round(((i + 1) / windows.length) * 100);
        const combinedPct = Math.min(99, Math.round(asrPct * 0.58));
        this.emit({
          state: 'running',
          done: doneCount,
          total: totalCount,
          currentTitle: vid.title,
          currentPct: combinedPct,
        });
      }

      if (seq !== this.runSeq) return 'aborted';

      if (cuesAcc.length > 0 && engineStatus.translatorAvailable) {
        const batchSize = 24;
        for (let offset = 0; offset < cuesAcc.length; offset += batchSize) {
          if (seq !== this.runSeq) return 'aborted';
          const slice = cuesAcc.slice(offset, offset + batchSize);
          const translated = await this.engine.translateCues(
            slice,
            cfg.targetLang,
            detectedLang,
            vid.filePath
          );
          if (seq !== this.runSeq) return 'aborted';
          if (translated.length > 0) {
            cuesAcc = mergeSubtitleCues(cuesAcc, translated);
          }
          const transFrac = Math.min(1, (offset + slice.length) / cuesAcc.length);
          const combinedPct = Math.min(99, Math.round(58 + transFrac * 42));
          this.emit({
            state: 'running',
            done: doneCount,
            total: totalCount,
            currentTitle: vid.title,
            currentPct: combinedPct,
          });
        }
      }

      if (seq !== this.runSeq) return 'aborted';
      this.engine.saveCachedSubtitles(
        vid.filePath,
        cfg.sourceLang,
        cfg.targetLang,
        cuesAcc,
        true,
        true
      );
      return 'ready';
    } finally {
      cleanup();
    }
  }
}
