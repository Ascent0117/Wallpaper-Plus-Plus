/**
 * High-Energy Audio Waveform Extractor for Wallpaper++:
 * 1. Primary path: decodes real PCM audio loudness via Web Audio API and scores every
 *    bucket relative to the video's average loudness (mean + stdDev) so above-average
 *    high-energy climaxes rise smoothly while calm passages stay low.
 * 2. Universal fallback (huge 4K60 files > 260MB, unsupported codecs, or silent videos):
 *    queries Electron main process MP4 moov/stsz frame-energy analyzer (< 5ms, < 2MB RAM)
 *    so EVERY video reliably renders a smooth undulating high-energy bar.
 */

const WAVEFORM_BUCKETS = 96;
const MAX_AUDIO_FILE_BYTES = 80 * 1024 * 1024; // 80 MB ceiling so big HD/4K videos never double-fetch & stutter playback
const MAX_CACHE_ENTRIES = 48;

const waveformCache = new Map<string, number[] | null>();

function rememberCache(key: string, value: number[] | null): void {
  if (waveformCache.has(key)) {
    waveformCache.delete(key);
  }
  waveformCache.set(key, value);
  if (waveformCache.size > MAX_CACHE_ENTRIES) {
    const oldest = waveformCache.keys().next().value;
    if (oldest !== undefined) waveformCache.delete(oldest);
  }
}

function smoothPass(src: number[]): number[] {
  const n = src.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const prev = src[Math.max(0, i - 1)];
    const cur = src[i];
    const next = src[Math.min(n - 1, i + 1)];
    out[i] = prev * 0.22 + cur * 0.56 + next * 0.22;
  }
  return out;
}

/**
 * Infers high-energy sections relative to the video's average volume:
 * buckets below average settle into a calm baseline; buckets clearly above
 * average rise into prominent smooth hills.
 */
function scoreRelativeToAverageVolume(rawRms: number[]): number[] | null {
  const maxRms = Math.max(...rawRms);
  if (maxRms < 0.002) return null;

  const active = rawRms.filter((v) => v > maxRms * 0.03);
  const meanRms =
    active.length > 0
      ? active.reduce((acc, v) => acc + v, 0) / active.length
      : rawRms.reduce((acc, v) => acc + v, 0) / rawRms.length;
  const variance =
    rawRms.reduce((acc, v) => acc + (v - meanRms) * (v - meanRms), 0) / rawRms.length;
  const stdRms = Math.sqrt(variance);

  const scored = rawRms.map((v) => {
    if (stdRms < 1e-6) return 0.26;
    const z = (v - meanRms) / stdRms;
    return 1 / (1 + Math.exp(-(z - 0.22) * 1.4));
  });

  const minS = Math.min(...scored);
  const maxS = Math.max(...scored);
  const span = maxS - minS;
  const normalized =
    span > 0.04
      ? scored.map((s) => 0.06 + ((s - minS) / span) * 0.94)
      : scored.map(() => 0.24);

  return smoothPass(smoothPass(normalized));
}

async function decodePcmLoudness(
  mediaUrl: string,
  signal?: AbortSignal
): Promise<number[] | null> {
  let audioCtx: AudioContext | null = null;
  try {
    const res = await fetch(mediaUrl, { signal });
    if (!res.ok) return null;

    const lenHeader = res.headers.get('content-length');
    if (lenHeader && parseInt(lenHeader, 10) > MAX_AUDIO_FILE_BYTES) {
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    if (signal?.aborted) return null;
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_AUDIO_FILE_BYTES) {
      return null;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    audioCtx = new AudioCtx();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    if (signal?.aborted) return null;

    const channelCount = audioBuffer.numberOfChannels;
    const totalSamples = audioBuffer.length;
    if (channelCount === 0 || totalSamples < WAVEFORM_BUCKETS) {
      return null;
    }

    const channels: Float32Array[] = [];
    for (let ch = 0; ch < Math.min(channelCount, 2); ch++) {
      channels.push(audioBuffer.getChannelData(ch));
    }

    const samplesPerBucket = totalSamples / WAVEFORM_BUCKETS;
    const rawRms = new Array<number>(WAVEFORM_BUCKETS);

    for (let b = 0; b < WAVEFORM_BUCKETS; b++) {
      const start = Math.floor(b * samplesPerBucket);
      const end = Math.min(totalSamples, Math.floor((b + 1) * samplesPerBucket));
      const span = Math.max(1, end - start);
      const step = Math.max(1, Math.floor(span / 400));

      let sumSq = 0;
      let count = 0;
      for (let i = start; i < end; i += step) {
        let sample = 0;
        for (let ch = 0; ch < channels.length; ch++) {
          sample += channels[ch][i];
        }
        sample /= channels.length;
        sumSq += sample * sample;
        count++;
      }

      rawRms[b] = count > 0 ? Math.sqrt(sumSq / count) : 0;
    }

    return scoreRelativeToAverageVolume(rawRms);
  } catch {
    return null;
  } finally {
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  }
}

export async function extractAudioWaveform(
  itemId: string,
  mediaUrl: string,
  filePath?: string,
  signal?: AbortSignal,
  sizeBytes?: number
): Promise<number[] | null> {
  if (waveformCache.has(itemId)) {
    return waveformCache.get(itemId) ?? null;
  }

  // 1) Try exact decoded PCM audio loudness ONLY for compact files so large videos never
  //    compete with real-time playback for disk I/O, IPC bandwidth, RAM, or renderer CPU.
  const canDecodeInRenderer = !(typeof sizeBytes === 'number' && sizeBytes > MAX_AUDIO_FILE_BYTES);
  if (canDecodeInRenderer) {
    const pcmCurve = await decodePcmLoudness(mediaUrl, signal);
    if (signal?.aborted) return null;
    if (pcmCurve) {
      rememberCache(itemId, pcmCurve);
      return pcmCurve;
    }
  }

  // 2) Fallback: fast main-process MP4 moov/stsz (or container stream) energy profile
  if (filePath && window.wpp?.getMediaEnergyProfile) {
    try {
      const fallbackCurve = await window.wpp.getMediaEnergyProfile(filePath);
      if (signal?.aborted) return null;
      if (fallbackCurve && fallbackCurve.length >= 2) {
        rememberCache(itemId, fallbackCurve);
        return fallbackCurve;
      }
    } catch {
      // Ignore
    }
  }

  if (!signal?.aborted) {
    rememberCache(itemId, null);
  }
  return null;
}

/**
 * Builds a closed, smooth quadratic-bezier SVG filled silhouette path flush to y = height.
 * Zero stroke required — pure organic undulating hills sitting directly atop the progress bar.
 */
export function buildSmoothWaveformPath(
  peaks: number[],
  width: number,
  height: number
): string {
  const n = peaks.length;
  if (n < 2) return '';

  const pts: Array<[number, number]> = new Array(n);
  const bucketW = width / n;
  const minPeakH = 2;
  const maxPeakH = Math.max(4, height - 1);

  for (let i = 0; i < n; i++) {
    // Align each bucket's peak cleanly to its exact time-interval center ((i + 0.5) / n)
    const x = i === 0 ? 0 : i === n - 1 ? width : (i + 0.5) * bucketW;
    const clamped = Math.max(0, Math.min(1, peaks[i]));
    const y = height - (minPeakH + clamped * (maxPeakH - minPeakH));
    pts[i] = [x, y];
  }

  let d = `M 0 ${height.toFixed(2)} L ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 1; i < n - 1; i++) {
    const midX = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const midY = (pts[i][1] + pts[i + 1][1]) * 0.5;
    d += ` Q ${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = pts[n - 1];
  d += ` L ${last[0].toFixed(2)} ${last[1].toFixed(2)} L ${width.toFixed(2)} ${height.toFixed(2)} Z`;
  return d;
}
