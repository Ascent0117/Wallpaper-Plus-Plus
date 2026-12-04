import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 256;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Signed distance to a rounded triangle (play symbol)
function sdTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay;
  const e1x = cx - bx, e1y = cy - by;
  const e2x = ax - cx, e2y = ay - cy;
  const v0x = px - ax, v0y = py - ay;
  const v1x = px - bx, v1y = py - by;
  const v2x = px - cx, v2y = py - cy;

  const pq0 = clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const pq1 = clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const pq2 = clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);

  const d0x = v0x - e0x * pq0, d0y = v0y - e0y * pq0;
  const d1x = v1x - e1x * pq1, d1y = v1y - e1y * pq1;
  const d2x = v2x - e2x * pq2, d2y = v2y - e2y * pq2;

  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d = Math.min(d0x * d0x + d0y * d0y, d1x * d1x + d1y * d1y, d2x * d2x + d2y * d2y);
  const c = Math.min(
    s * (v0x * e0y - v0y * e0x),
    s * (v1x * e1y - v1y * e1x),
    s * (v2x * e2y - v2y * e2x)
  );
  return -Math.sqrt(d) * Math.sign(c);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = size / 2;
  const rad = size * 0.43;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - half) / rad;
      const ny = (y + 0.5 - half) / rad;

      // Apple squircle superellipse (n = 4.6)
      const sq = Math.pow(Math.abs(nx), 4.6) + Math.pow(Math.abs(ny), 4.6);
      const dist = (Math.pow(sq, 1 / 4.6) - 1) * rad;
      const mask = 1 - smoothstep(-1.1, 1.1, dist);

      if (mask <= 0) continue;

      // Rich Apple sapphire-to-cyan-to-indigo gradient
      const u = clamp((x / size), 0, 1);
      const v = clamp((y / size), 0, 1);
      const diag = clamp((u * 0.55 + v * 0.65), 0, 1);

      let r = 36 + diag * 32 + (1 - v) * 42;
      let g = 132 + (1 - diag) * 68 + (1 - u) * 24;
      let b = 255 - diag * 26;

      // Subtle luminous radial sheen at top-left
      const glowD = Math.hypot(nx + 0.36, ny + 0.44);
      const glow = Math.max(0, 1 - glowD * 0.85);
      r += glow * 58;
      g += glow * 52;
      b += glow * 32;

      // Frosted inner glass frame
      const frameSq = Math.pow(Math.abs(nx / 0.72), 4.2) + Math.pow(Math.abs(ny / 0.72), 4.2);
      const frameDist = (Math.pow(frameSq, 1 / 4.2) - 1) * rad * 0.72;
      const frameMask = 1 - smoothstep(-1.0, 1.0, frameDist);
      if (frameMask > 0) {
        r = r * (1 - frameMask * 0.18) + 255 * (frameMask * 0.18);
        g = g * (1 - frameMask * 0.18) + 255 * (frameMask * 0.18);
        b = b * (1 - frameMask * 0.18) + 255 * (frameMask * 0.18);
      }

      // Crisp rounded white play glyph in center
      const triDist = sdTriangle(nx, ny, -0.22, -0.32, -0.22, 0.32, 0.34, 0.0) * rad - 9;
      const playMask = 1 - smoothstep(-1.1, 1.1, triDist);
      if (playMask > 0) {
        r = r * (1 - playMask) + 255 * playMask;
        g = g * (1 - playMask) + 255 * playMask;
        b = b * (1 - playMask) + 255 * playMask;
      }

      // Subtle inner rim highlight
      const rim = Math.exp(-Math.pow((dist + 2.2) / 2.6, 2)) * (0.28 + 0.22 * (1 - v));
      r = clamp(r + rim * 255, 0, 255);
      g = clamp(g + rim * 255, 0, 255);
      b = clamp(b + rim * 255, 0, 255);

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = Math.round(mask * 255);
    }
  }
  return buf;
}

function buildIco(pngBuffers) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(pngBuffers.length, 4);

  let offset = 6 + pngBuffers.length * 16;
  const entries = [];
  for (const { size, png } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffers.map((p) => p.png)]);
}

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });

const sizes = [256, 64, 48, 32, 16];
const pngs = sizes.map((s) => ({ size: s, png: encodePng(s, s, renderIcon(s)) }));

fs.writeFileSync(path.join(outDir, 'icon.png'), pngs[0].png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), buildIco(pngs));
console.log('Generated build/icon.png and build/icon.ico');
