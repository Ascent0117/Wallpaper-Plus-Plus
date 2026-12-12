/**
 * Full-video 16kHz Mono PCM audio extractor for offline Whisper subtitle recognition.
 * Slices decoded audio into native 30-second quiet-valley windows with lazy on-demand WAV encoding.
 */

const TARGET_SAMPLE_RATE = 16000;

/**
 * Clean whole-block gentle peak normalization without distorting local voice-to-BGM SNR.
 * Only lifts genuinely quiet audio tracks (peak < 0.45, max 2.5x) so Silero VAD & Whisper
 * receive natural, undistorted speech dynamics for maximum recognition accuracy.
 */
function normalizeBlockClean(samples: Float32Array): Float32Array {
  const n = samples.length;
  if (n === 0) return samples;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak < 0.008 || peak >= 0.45) return samples;
  const gain = Math.min(2.5, 0.72 / peak);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = samples[i] * gain;
    out[i] = v > 0.96 ? 0.96 : v < -0.96 ? -0.96 : v;
  }
  return out;
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === TARGET_SAMPLE_RATE) return input;
  const ratio = inputRate / TARGET_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  let pos = 0;
  for (let i = 0; i < outLen; i++) {
    const nextPos = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = pos; j < nextPos; j++) {
      sum += input[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : input[Math.min(pos, input.length - 1)] || 0;
    pos = nextPos;
  }
  return out;
}

function encodeWav16kMono(samples: Float32Array): Uint8Array {
  const numSamples = samples.length;
  // Pad very short clips (< 1.05s) with trailing silence so Whisper & Silero VAD always accept them cleanly
  const paddedSamples = Math.max(numSamples, Math.ceil(TARGET_SAMPLE_RATE * 1.05));
  const dataSize = paddedSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // NumChannels = 1
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buf);
}

export interface PreloadSpeechWindow {
  startSec: number;
  endSec: number;
  getWavBytes: () => Uint8Array;
}

const MAX_PRELOAD_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB ceiling for full-video PCM decode
// Match Whisper's native 30-second encoder window (24..30s quiet-valley cut):
// ~3x faster whole-video throughput (encoder runs once per 30s) and peak sentence accuracy
// for one-shot full-video rendering & idle background batch generation!
const NATIVE_WHISPER_BLOCK_SEC = 30;

/**
 * Decodes a local video's full audio track to 16kHz Mono PCM and plans lightweight 30-second
 * quiet-valley windows with lazy on-demand WAV encoding (saves ~100MB RAM & cuts startup lag).
 * Silero VAD inside whisper-server strips non-speech/BGM.
 */
export async function extractPreloadSpeechWindows(
  mediaUrl: string,
  sizeBytes?: number,
  signal?: AbortSignal
): Promise<PreloadSpeechWindow[] | null> {
  if (sizeBytes && sizeBytes > MAX_PRELOAD_FILE_BYTES) return null;
  try {
    const res = await fetch(mediaUrl, { signal });
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    if (signal?.aborted || arrayBuf.byteLength === 0) return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    let ctx: AudioContext;
    try {
      ctx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
    } catch {
      ctx = new AudioCtx();
    }
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(arrayBuf);
    } catch {
      // Video has no audio track or an empty/unplayable audio stream -> treat as silent (0 windows), NOT oversized/unavailable
      return [];
    } finally {
      void ctx.close().catch(() => {});
    }
    if (signal?.aborted) return null;

    // Clean balanced stereo-to-mono mixdown preserving natural voice-to-BGM ratio
    const len = decoded.length;
    const mono = new Float32Array(len);
    if (decoded.numberOfChannels >= 2) {
      const chL = decoded.getChannelData(0);
      const chR = decoded.getChannelData(1);
      for (let i = 0; i < len; i++) {
        mono[i] = (chL[i] + chR[i]) * 0.5;
      }
    } else if (decoded.numberOfChannels === 1) {
      mono.set(decoded.getChannelData(0));
    }

    const pcm16k = downsampleTo16k(mono, decoded.sampleRate);
    const totalSec = pcm16k.length / TARGET_SAMPLE_RATE;
    if (totalSec < 0.15) return [];

    // 50ms RMS envelope only to pick clean quiet cut points near each 30s boundary (±3s)
    const frameSamples = Math.floor(TARGET_SAMPLE_RATE * 0.05);
    const frameCount = Math.ceil(pcm16k.length / frameSamples);
    const frameRms = new Float32Array(frameCount);
    for (let f = 0; f < frameCount; f++) {
      const s0 = f * frameSamples;
      const s1 = Math.min(pcm16k.length, s0 + frameSamples);
      let sumSq = 0;
      for (let i = s0; i < s1; i += 2) sumSq += pcm16k[i] * pcm16k[i];
      frameRms[f] = Math.sqrt(sumSq / Math.max(1, Math.ceil((s1 - s0) / 2)));
    }

    const targetFrames = Math.floor(NATIVE_WHISPER_BLOCK_SEC / 0.05); // 600 frames = 30s
    const minFrames = Math.floor(24 / 0.05);
    const maxFrames = Math.floor(30 / 0.05);
    const chunks: PreloadSpeechWindow[] = [];

    let cursor = 0;
    while (cursor < frameCount) {
      if (signal?.aborted) return null;
      const startFrame = cursor;
      let endFrame = Math.min(frameCount, startFrame + targetFrames);

      if (endFrame < frameCount && endFrame - startFrame > minFrames) {
        let bestFrame = endFrame;
        let bestRms = Infinity;
        for (let f = startFrame + minFrames; f < Math.min(frameCount, startFrame + maxFrames); f++) {
          const e =
            (frameRms[Math.max(0, f - 1)] +
              frameRms[f] +
              frameRms[Math.min(frameCount - 1, f + 1)]) /
            3;
          if (e < bestRms) {
            bestRms = e;
            bestFrame = f;
          }
        }
        endFrame = bestFrame;
      }

      const startSample = startFrame * frameSamples;
      const endSample = Math.min(pcm16k.length, endFrame * frameSamples);
      cursor = endFrame;
      if (endSample - startSample < TARGET_SAMPLE_RATE * 0.15 && chunks.length > 0) continue;

      chunks.push({
        startSec: startSample / TARGET_SAMPLE_RATE,
        endSec: endSample / TARGET_SAMPLE_RATE,
        getWavBytes: () => encodeWav16kMono(normalizeBlockClean(pcm16k.subarray(startSample, endSample))),
      });
    }
    return chunks;
  } catch {
    return null;
  }
}
