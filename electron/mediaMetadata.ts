import fs from 'node:fs';
import path from 'node:path';
import { MediaDetailField, MediaDetails } from './types';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function formatDateTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 1990 || d.getFullYear() > 2100) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function stripHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function readHeadTailBuffer(filePath: string, size: number): Buffer {
  const maxRead = 8 * 1024 * 1024; // Read up to 8MB when file is small, or scan boxes via fd
  if (size <= maxRead) {
    return fs.readFileSync(filePath);
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const headLen = Math.min(256 * 1024, size);
    const buf = Buffer.alloc(headLen);
    fs.readSync(fd, buf, 0, headLen, 0);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

interface Mp4Meta {
  width?: number;
  height?: number;
  durationSec?: number;
  fps?: number;
  videoCodec?: string;
  audioCodec?: string;
  creationTimeMs?: number;
}

const CODEC_LABELS: Record<string, string> = {
  avc1: 'H.264 (AVC)',
  avc3: 'H.264 (AVC)',
  hvc1: 'H.265 (HEVC)',
  hev1: 'H.265 (HEVC)',
  vp09: 'VP9',
  av01: 'AV1',
  mp4v: 'MPEG-4',
  mp4a: 'AAC',
  Opus: 'Opus',
  opus: 'Opus',
  ac_3: 'AC-3',
  'ac-3': 'AC-3',
  'ec-3': 'E-AC-3',
  fLaC: 'FLAC',
};

function findMp4MoovBuffer(filePath: string, fileSize: number): Buffer | null {
  const fd = fs.openSync(filePath, 'r');
  try {
    let offset = 0;
    const hdr = Buffer.alloc(16);
    while (offset + 8 <= fileSize) {
      const read = fs.readSync(fd, hdr, 0, 16, offset);
      if (read < 8) break;
      let size = hdr.readUInt32BE(0);
      const type = hdr.toString('ascii', 4, 8);
      let headerSize = 8;
      if (size === 1 && read >= 16) {
        size = Number(hdr.readBigUInt64BE(8));
        headerSize = 16;
      } else if (size === 0) {
        size = fileSize - offset;
      }
      if (size < headerSize || offset + size > fileSize) break;
      if (type === 'moov') {
        const cap = Math.min(size, 4 * 1024 * 1024);
        const moovBuf = Buffer.alloc(cap);
        fs.readSync(fd, moovBuf, 0, cap, offset);
        return moovBuf;
      }
      offset += size;
    }
  } catch {
    // Ignore parse error
  } finally {
    fs.closeSync(fd);
  }
  return null;
}

function parseMp4Metadata(filePath: string, fileSize: number): Mp4Meta {
  const meta: Mp4Meta = {};
  const moov = findMp4MoovBuffer(filePath, fileSize);
  if (!moov || moov.length < 16) return meta;

  const HFS_EPOCH_OFFSET = 2082844800; // Seconds between 1904-01-01 and 1970-01-01

  let currentTrackType = '';
  let currentTrackTimescale = 0;

  function walk(start: number, end: number): void {
    let off = start;
    while (off + 8 <= end) {
      let size = moov!.readUInt32BE(off);
      const type = moov!.toString('ascii', off + 4, off + 8);
      let hdr = 8;
      if (size === 1 && off + 16 <= end) {
        size = Number(moov!.readBigUInt64BE(off + 8));
        hdr = 16;
      } else if (size === 0) {
        size = end - off;
      }
      if (size < hdr || off + size > end) break;
      const bodyStart = off + hdr;
      const bodyEnd = off + size;

      if (type === 'moov' || type === 'mdia' || type === 'minf' || type === 'stbl') {
        walk(bodyStart, bodyEnd);
      } else if (type === 'trak') {
        currentTrackType = '';
        currentTrackTimescale = 0;
        walk(bodyStart, bodyEnd);
      } else if (type === 'mvhd' && bodyEnd - bodyStart >= 24) {
        const ver = moov![bodyStart];
        let creationSec = 0;
        let timescale = 0;
        let duration = 0;
        if (ver === 1 && bodyEnd - bodyStart >= 36) {
          creationSec = Number(moov!.readBigUInt64BE(bodyStart + 4));
          timescale = moov!.readUInt32BE(bodyStart + 20);
          duration = Number(moov!.readBigUInt64BE(bodyStart + 24));
        } else {
          creationSec = moov!.readUInt32BE(bodyStart + 4);
          timescale = moov!.readUInt32BE(bodyStart + 12);
          duration = moov!.readUInt32BE(bodyStart + 16);
        }
        if (timescale > 0 && duration > 0) {
          meta.durationSec = duration / timescale;
        }
        if (creationSec > HFS_EPOCH_OFFSET) {
          const unixMs = (creationSec - HFS_EPOCH_OFFSET) * 1000;
          const yr = new Date(unixMs).getFullYear();
          if (yr >= 1995 && yr <= 2100) {
            meta.creationTimeMs = unixMs;
          }
        }
      } else if (type === 'tkhd' && bodyEnd - bodyStart >= 84) {
        const ver = moov![bodyStart];
        const dimOff = ver === 1 ? bodyStart + 88 : bodyStart + 76;
        if (dimOff + 8 <= bodyEnd) {
          const w = Math.round(moov!.readUInt32BE(dimOff) / 65536);
          const h = Math.round(moov!.readUInt32BE(dimOff + 4) / 65536);
          if (w > 0 && h > 0 && !meta.width) {
            meta.width = w;
            meta.height = h;
          }
        }
      } else if (type === 'mdhd' && bodyEnd - bodyStart >= 20) {
        const ver = moov![bodyStart];
        currentTrackTimescale =
          ver === 1 && bodyEnd - bodyStart >= 28
            ? moov!.readUInt32BE(bodyStart + 20)
            : moov!.readUInt32BE(bodyStart + 12);
      } else if (type === 'hdlr' && bodyEnd - bodyStart >= 12) {
        currentTrackType = moov!.toString('ascii', bodyStart + 8, bodyStart + 12);
      } else if (type === 'stsd' && bodyEnd - bodyStart >= 16) {
        const codec = moov!.toString('ascii', bodyStart + 12, bodyStart + 16);
        const label = CODEC_LABELS[codec] || codec;
        if (currentTrackType === 'vide') {
          if (!meta.videoCodec) meta.videoCodec = label;
          if (!meta.width && bodyEnd - bodyStart >= 44) {
            const w = moov!.readUInt16BE(bodyStart + 40);
            const h = moov!.readUInt16BE(bodyStart + 42);
            if (w > 0 && h > 0) {
              meta.width = w;
              meta.height = h;
            }
          }
        } else if (currentTrackType === 'soun' && !meta.audioCodec) {
          meta.audioCodec = label;
        }
      } else if (
        type === 'stts' &&
        currentTrackType === 'vide' &&
        currentTrackTimescale > 0 &&
        bodyEnd - bodyStart >= 16
      ) {
        const count = moov!.readUInt32BE(bodyStart + 4);
        let totalSamples = 0;
        let totalDelta = 0;
        for (let i = 0; i < count && bodyStart + 8 + (i + 1) * 8 <= bodyEnd; i++) {
          const sampleCount = moov!.readUInt32BE(bodyStart + 8 + i * 8);
          const sampleDelta = moov!.readUInt32BE(bodyStart + 12 + i * 8);
          totalSamples += sampleCount;
          totalDelta += sampleCount * sampleDelta;
        }
        if (totalSamples > 0 && totalDelta > 0) {
          const fps = (totalSamples * currentTrackTimescale) / totalDelta;
          if (fps > 1 && fps <= 240) {
            meta.fps = Math.round(fps * 100) / 100;
          }
        }
      }

      off += size;
    }
  }

  walk(0, moov.length);
  return meta;
}

interface ImageMeta {
  width?: number;
  height?: number;
  takenAt?: string;
  camera?: string;
  software?: string;
  iso?: string;
  aperture?: string;
  exposure?: string;
}

function parseExifSegment(buf: Buffer, tiffStart: number, segEnd: number): Partial<ImageMeta> {
  const out: Partial<ImageMeta> = {};
  if (tiffStart + 8 > segEnd) return out;
  const endian = buf.toString('ascii', tiffStart, tiffStart + 2);
  const le = endian === 'II';
  if (!le && endian !== 'MM') return out;

  const u16 = (off: number) => (le ? buf.readUInt16LE(off) : buf.readUInt16BE(off));
  const u32 = (off: number) => (le ? buf.readUInt32LE(off) : buf.readUInt32BE(off));

  const readAscii = (valOffset: number, count: number): string => {
    if (count <= 0 || valOffset < 0 || valOffset + count > segEnd) return '';
    return buf
      .toString('ascii', valOffset, valOffset + count)
      .replace(/\0.*$/, '')
      .trim();
  };

  const readRational = (valOffset: number): [number, number] | null => {
    if (valOffset < 0 || valOffset + 8 > segEnd) return null;
    const num = u32(valOffset);
    const den = u32(valOffset + 4);
    if (den === 0) return null;
    return [num, den];
  };

  let make = '';
  let model = '';
  let exifIfdOffset = 0;

  const readIfd = (ifdOff: number, isExifSub: boolean) => {
    const abs = tiffStart + ifdOff;
    if (abs + 2 > segEnd) return;
    const count = u16(abs);
    for (let i = 0; i < count; i++) {
      const entry = abs + 2 + i * 12;
      if (entry + 12 > segEnd) break;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const numValues = u32(entry + 4);
      const valField = entry + 8;
      const typeSize = type === 1 || type === 2 || type === 7 ? 1 : type === 3 ? 2 : type === 4 ? 4 : type === 5 ? 8 : 1;
      const totalBytes = numValues * typeSize;
      const dataOff = totalBytes <= 4 ? valField : tiffStart + u32(valField);

      if (!isExifSub) {
        if (tag === 0x010f && type === 2) make = readAscii(dataOff, numValues);
        else if (tag === 0x0110 && type === 2) model = readAscii(dataOff, numValues);
        else if (tag === 0x0131 && type === 2) out.software = readAscii(dataOff, numValues);
        else if (tag === 0x0132 && type === 2 && !out.takenAt) out.takenAt = readAscii(dataOff, numValues);
        else if (tag === 0x8769) exifIfdOffset = u32(valField);
      } else {
        if (tag === 0x9003 && type === 2) {
          const dt = readAscii(dataOff, numValues);
          if (dt) out.takenAt = dt;
        } else if (tag === 0x8827 && type === 3 && dataOff + 2 <= segEnd) {
          const isoVal = u16(dataOff);
          if (isoVal > 0) out.iso = `ISO ${isoVal}`;
        } else if (tag === 0x829d && type === 5) {
          const r = readRational(dataOff);
          if (r) out.aperture = `f/${(r[0] / r[1]).toFixed(1).replace(/\.0$/, '')}`;
        } else if (tag === 0x829a && type === 5) {
          const r = readRational(dataOff);
          if (r && r[0] > 0) {
            out.exposure = r[0] < r[1] ? `1/${Math.round(r[1] / r[0])}s` : `${(r[0] / r[1]).toFixed(1)}s`;
          }
        }
      }
    }
  };

  const firstIfd = u32(tiffStart + 4);
  readIfd(firstIfd, false);
  if (exifIfdOffset > 0) {
    readIfd(exifIfdOffset, true);
  }

  if (make || model) {
    out.camera =
      model && make && model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : [make, model].filter(Boolean).join(' ');
  }
  if (out.takenAt) {
    // Normalize EXIF "YYYY:MM:DD HH:MM:SS" -> "YYYY-MM-DD HH:MM:SS"
    out.takenAt = out.takenAt.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
  }
  return out;
}

function parseImageMetadata(filePath: string, ext: string, fileSize: number): ImageMeta {
  const meta: ImageMeta = {};
  try {
    const buf = readHeadTailBuffer(filePath, fileSize);
    if (ext === '.png' && buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
      meta.width = buf.readUInt32BE(16);
      meta.height = buf.readUInt32BE(20);
    } else if (ext === '.gif' && buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') {
      meta.width = buf.readUInt16LE(6);
      meta.height = buf.readUInt16LE(8);
    } else if (ext === '.bmp' && buf.length >= 26 && buf.toString('ascii', 0, 2) === 'BM') {
      meta.width = Math.abs(buf.readInt32LE(18));
      meta.height = Math.abs(buf.readInt32LE(22));
    } else if (ext === '.webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && buf.length >= 30) {
        meta.width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        meta.height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      } else if (chunk === 'VP8 ' && buf.length >= 30) {
        meta.width = buf.readUInt16LE(26) & 0x3fff;
        meta.height = buf.readUInt16LE(28) & 0x3fff;
      } else if (chunk === 'VP8L' && buf.length >= 25) {
        const b = buf.readUInt32LE(21);
        meta.width = (b & 0x3fff) + 1;
        meta.height = ((b >> 14) & 0x3fff) + 1;
      }
    } else if ((ext === '.jpg' || ext === '.jpeg') && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let off = 2;
      while (off + 4 <= buf.length) {
        if (buf[off] !== 0xff) {
          off++;
          continue;
        }
        const marker = buf[off + 1];
        if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
          off += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(off + 2);
        if (segLen < 2 || off + 2 + segLen > buf.length) break;
        const segEnd = off + 2 + segLen;

        // APP1 EXIF
        if (marker === 0xe1 && segLen > 10 && buf.toString('ascii', off + 4, off + 10) === 'Exif\0\0') {
          Object.assign(meta, parseExifSegment(buf, off + 10, segEnd));
        }

        // SOF0 / SOF1 / SOF2 dimensions
        if (
          !meta.width &&
          (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
          off + 9 <= segEnd
        ) {
          meta.height = buf.readUInt16BE(off + 5);
          meta.width = buf.readUInt16BE(off + 7);
        }

        off = segEnd;
      }
    }
  } catch {
    // Ignore malformed image headers
  }
  return meta;
}

export function findProjectJsonPath(folderPath: string, filePath: string): string | null {
  const candidates = [
    path.join(folderPath, 'project.json'),
    path.join(path.dirname(filePath), 'project.json'),
    path.join(path.dirname(path.dirname(filePath)), 'project.json'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return c;
    }
  }
  return null;
}

export function extractMediaDetails(params: {
  filePath: string;
  folderPath: string;
  workshopId?: string;
}): MediaDetails {
  const filePath = path.resolve(params.filePath);
  const folderPath = path.resolve(params.folderPath);
  const fileName = path.basename(filePath);
  const ext = path.extname(filePath).toLowerCase();

  const fileFields: MediaDetailField[] = [];
  const mediaFields: MediaDetailField[] = [];
  const projectFields: MediaDetailField[] = [];

  const pushIf = (arr: MediaDetailField[], key: string, value?: string | null) => {
    const trimmed = (value || '').trim();
    if (trimmed) arr.push({ key, value: trimmed });
  };

  let fileSize = 0;
  try {
    const stat = fs.statSync(filePath);
    fileSize = stat.size;
    pushIf(fileFields, 'fileName', fileName);
    pushIf(fileFields, 'format', ext.replace('.', '').toUpperCase());
    pushIf(fileFields, 'fileSize', formatBytes(stat.size));
    pushIf(fileFields, 'createdAt', formatDateTime(stat.birthtimeMs));
    pushIf(fileFields, 'modifiedAt', formatDateTime(stat.mtimeMs));
  } catch {
    pushIf(fileFields, 'fileName', fileName);
  }

  // Binary media metadata
  if (['.mp4', '.m4v', '.mov'].includes(ext) && fileSize > 0) {
    const mp4 = parseMp4Metadata(filePath, fileSize);
    if (mp4.width && mp4.height) pushIf(mediaFields, 'resolution', `${mp4.width} × ${mp4.height}`);
    if (mp4.durationSec) pushIf(mediaFields, 'duration', formatDuration(mp4.durationSec));
    if (mp4.fps) pushIf(mediaFields, 'fps', `${mp4.fps} fps`);
    if (mp4.videoCodec) pushIf(mediaFields, 'videoCodec', mp4.videoCodec);
    if (mp4.audioCodec) pushIf(mediaFields, 'audioCodec', mp4.audioCodec);
    if (mp4.durationSec && mp4.durationSec > 0 && fileSize > 0) {
      const mbps = (fileSize * 8) / mp4.durationSec / 1_000_000;
      if (mbps >= 0.05) {
        pushIf(mediaFields, 'bitrate', `${mbps.toFixed(1)} Mbps`);
      }
    }
    if (mp4.creationTimeMs) {
      pushIf(mediaFields, 'mediaCreatedAt', formatDateTime(mp4.creationTimeMs));
    }
  } else if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].includes(ext) && fileSize > 0) {
    const img = parseImageMetadata(filePath, ext, fileSize);
    if (img.width && img.height) pushIf(mediaFields, 'resolution', `${img.width} × ${img.height}`);
    if (img.takenAt) pushIf(mediaFields, 'takenAt', img.takenAt);
    if (img.camera) pushIf(mediaFields, 'camera', img.camera);
    if (img.aperture || img.exposure || img.iso) {
      pushIf(
        mediaFields,
        'exposureInfo',
        [img.aperture, img.exposure, img.iso].filter(Boolean).join(' · ')
      );
    }
    if (img.software) pushIf(mediaFields, 'software', img.software);
  }

  // project.json metadata (strictly omit missing/empty fields)
  const projPath = findProjectJsonPath(folderPath, filePath);
  let resolvedWorkshopId = params.workshopId;
  if (projPath) {
    try {
      const raw = fs.readFileSync(projPath, 'utf8').replace(/^\uFEFF/, '');
      const pj = JSON.parse(raw) as Record<string, unknown>;
      if (typeof pj.title === 'string') pushIf(projectFields, 'projectTitle', pj.title);
      if (typeof pj.type === 'string') pushIf(projectFields, 'projectType', pj.type);
      const rating =
        typeof pj.contentrating === 'string'
          ? pj.contentrating
          : typeof pj.contentRating === 'string'
          ? pj.contentRating
          : '';
      pushIf(projectFields, 'contentRating', rating);
      if (Array.isArray(pj.tags)) {
        const tagStr = pj.tags
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .join(', ');
        pushIf(projectFields, 'tags', tagStr);
      }
      const wid =
        typeof pj.workshopid === 'string' || typeof pj.workshopid === 'number'
          ? String(pj.workshopid).trim()
          : '';
      if (wid) {
        resolvedWorkshopId = resolvedWorkshopId || wid;
        pushIf(projectFields, 'workshopId', wid);
      }
      if (typeof pj.visibility === 'string') pushIf(projectFields, 'visibility', pj.visibility);
      if (typeof pj.version === 'number' || typeof pj.version === 'string') {
        pushIf(projectFields, 'version', String(pj.version));
      }
      if (typeof pj.description === 'string') {
        const cleaned = stripHtml(pj.description);
        if (cleaned) {
          pushIf(projectFields, 'description', cleaned.length > 360 ? `${cleaned.slice(0, 360)}…` : cleaned);
        }
      }
    } catch {
      // Ignore malformed project.json
    }
  }

  return {
    fileName,
    filePath,
    folderPath,
    workshopId: resolvedWorkshopId,
    hasProjectJson: Boolean(projPath),
    fileFields,
    mediaFields,
    projectFields,
  };
}
