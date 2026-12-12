import fs from 'node:fs';

const ENERGY_BUCKETS = 96;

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
 * Normalizes raw energy buckets relative to the video's average energy (mean + stdDev),
 * highlighting above-average climaxes smoothly while keeping calm sections low.
 */
export function inferHighEnergyCurve(raw: number[]): number[] | null {
  if (!raw || raw.length < 2) return null;
  const maxVal = Math.max(...raw);
  if (maxVal <= 0) return null;

  const active = raw.filter((v) => v > maxVal * 0.03);
  const mean =
    active.length > 0
      ? active.reduce((acc, v) => acc + v, 0) / active.length
      : raw.reduce((acc, v) => acc + v, 0) / raw.length;
  const variance =
    raw.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / raw.length;
  const std = Math.sqrt(variance);

  const scored = raw.map((v) => {
    if (std < 1e-6) return 0.26;
    const z = (v - mean) / std;
    return 1 / (1 + Math.exp(-(z - 0.22) * 1.38));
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

function downsampleToBuckets(samples: number[], buckets: number): number[] {
  const out = new Array<number>(buckets).fill(0);
  const n = samples.length;
  if (n === 0) return out;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor((b * n) / buckets);
    const end = Math.max(start + 1, Math.floor(((b + 1) * n) / buckets));
    let sum = 0;
    let count = 0;
    for (let i = start; i < end && i < n; i++) {
      sum += samples[i];
      count++;
    }
    out[b] = count > 0 ? sum / count : 0;
  }
  return out;
}

function readBoxHeader(
  fd: number,
  offset: number,
  fileSize: number
): { type: string; size: number; headerSize: number } | null {
  if (offset + 8 > fileSize) return null;
  const hdr = Buffer.alloc(16);
  const read = fs.readSync(fd, hdr, 0, Math.min(16, fileSize - offset), offset);
  if (read < 8) return null;
  let size = hdr.readUInt32BE(0);
  const type = hdr.toString('ascii', 4, 8);
  let headerSize = 8;
  if (size === 1) {
    if (read < 16) return null;
    size = Number(hdr.readBigUInt64BE(8));
    headerSize = 16;
  } else if (size === 0) {
    size = fileSize - offset;
  }
  if (size < headerSize || offset + size > fileSize) return null;
  return { type, size, headerSize };
}

function parseMp4TrackSampleSizes(
  buf: Buffer,
  start: number,
  end: number
): { handler: string; sizes: number[] | null } {
  let handler = '';
  let sizes: number[] | null = null;

  const walk = (from: number, to: number) => {
    let pos = from;
    while (pos + 8 <= to) {
      let size = buf.readUInt32BE(pos);
      const type = buf.toString('ascii', pos + 4, pos + 8);
      let hdr = 8;
      if (size === 1 && pos + 16 <= to) {
        size = Number(buf.readBigUInt64BE(pos + 8));
        hdr = 16;
      } else if (size === 0) {
        size = to - pos;
      }
      if (size < hdr || pos + size > to) break;
      const bodyStart = pos + hdr;
      const bodyEnd = pos + size;

      if (type === 'mdia' || type === 'minf' || type === 'stbl') {
        walk(bodyStart, bodyEnd);
      } else if (type === 'hdlr' && bodyStart + 12 <= bodyEnd) {
        handler = buf.toString('ascii', bodyStart + 8, bodyStart + 12);
      } else if (type === 'stsz' && bodyStart + 12 <= bodyEnd) {
        const uniformSize = buf.readUInt32BE(bodyStart + 4);
        const sampleCount = buf.readUInt32BE(bodyStart + 8);
        if (uniformSize === 0 && sampleCount > 0) {
          const available = Math.min(
            sampleCount,
            Math.floor((bodyEnd - (bodyStart + 12)) / 4)
          );
          if (available >= 8) {
            // Directly bucket while reading so even 500k-sample tracks allocate tiny arrays
            const buckets = new Array<number>(ENERGY_BUCKETS).fill(0);
            const counts = new Array<number>(ENERGY_BUCKETS).fill(0);
            const tableStart = bodyStart + 12;
            const stride = Math.max(1, Math.floor(available / 16000));
            for (let i = 0; i < available; i += stride) {
              const b = Math.min(ENERGY_BUCKETS - 1, Math.floor((i * ENERGY_BUCKETS) / available));
              buckets[b] += buf.readUInt32BE(tableStart + i * 4);
              counts[b] += 1;
            }
            sizes = buckets.map((sum, idx) => (counts[idx] > 0 ? sum / counts[idx] : 0));
          }
        }
      }
      pos = bodyEnd;
    }
  };

  walk(start, end);
  return { handler, sizes };
}

function extractMp4MoovEnergy(filePath: string): number[] | null {
  let fd: number | null = null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 64) return null;
    fd = fs.openSync(filePath, 'r');

    let offset = 0;
    let moovOffset = -1;
    let moovSize = 0;
    let moovHeader = 8;

    while (offset + 8 <= stat.size) {
      const box = readBoxHeader(fd, offset, stat.size);
      if (!box) break;
      if (box.type === 'moov') {
        moovOffset = offset;
        moovSize = box.size;
        moovHeader = box.headerSize;
        break;
      }
      offset += box.size;
    }

    // Cap moov read at 24 MB for safety
    if (moovOffset < 0 || moovSize <= moovHeader || moovSize > 24 * 1024 * 1024) {
      return null;
    }

    const moovBuf = Buffer.alloc(moovSize - moovHeader);
    fs.readSync(fd, moovBuf, 0, moovBuf.length, moovOffset + moovHeader);

    let soundBuckets: number[] | null = null;
    let videoBuckets: number[] | null = null;

    let pos = 0;
    while (pos + 8 <= moovBuf.length) {
      let size = moovBuf.readUInt32BE(pos);
      const type = moovBuf.toString('ascii', pos + 4, pos + 8);
      let hdr = 8;
      if (size === 1 && pos + 16 <= moovBuf.length) {
        size = Number(moovBuf.readBigUInt64BE(pos + 8));
        hdr = 16;
      } else if (size === 0) {
        size = moovBuf.length - pos;
      }
      if (size < hdr || pos + size > moovBuf.length) break;

      if (type === 'trak') {
        const parsed = parseMp4TrackSampleSizes(moovBuf, pos + hdr, pos + size);
        if (parsed.sizes) {
          if (parsed.handler === 'soun' && !soundBuckets) {
            soundBuckets = parsed.sizes;
          } else if (parsed.handler === 'vide' && !videoBuckets) {
            videoBuckets = parsed.sizes;
          }
        }
      }
      pos += size;
    }

    // Prefer real audio track VBR loudness energy; fall back to video motion energy if silent
    const chosen = soundBuckets || videoBuckets;
    return chosen ? inferHighEnergyCurve(chosen) : null;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
  }
}

/**
 * Fallback for non-MP4 containers (e.g. WebM/MKV/AVI) when Web Audio decode fails or file is huge:
 * samples byte-transition energy evenly across the media stream in < 4ms.
 */
function extractGenericStreamEnergy(filePath: string): number[] | null {
  let fd: number | null = null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 4096) return null;
    fd = fs.openSync(filePath, 'r');

    const chunkLen = 1024;
    const buf = Buffer.alloc(chunkLen);
    const samples: number[] = [];
    const usableStart = Math.min(4096, Math.floor(stat.size * 0.02));
    const usableSpan = Math.max(chunkLen, stat.size - usableStart - chunkLen);

    for (let i = 0; i < ENERGY_BUCKETS; i++) {
      const pos = usableStart + Math.floor((i * usableSpan) / ENERGY_BUCKETS);
      const bytesRead = fs.readSync(fd, buf, 0, chunkLen, pos);
      if (bytesRead < 16) {
        samples.push(0);
        continue;
      }
      let diffSum = 0;
      for (let j = 1; j < bytesRead; j++) {
        diffSum += Math.abs(buf[j] - buf[j - 1]);
      }
      samples.push(diffSum / bytesRead);
    }

    return inferHighEnergyCurve(downsampleToBuckets(samples, ENERGY_BUCKETS));
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
  }
}

export function extractMediaEnergyProfile(filePath: string): number[] | null {
  const mp4 = extractMp4MoovEnergy(filePath);
  if (mp4) return mp4;
  return extractGenericStreamEnergy(filePath);
}
