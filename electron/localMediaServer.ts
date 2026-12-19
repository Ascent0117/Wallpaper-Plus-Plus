import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/**
 * Lightweight 127.0.0.1-only HTTP/1.1 Range server for smooth high-bitrate local video playback.
 * Bypasses Electron custom-protocol Readable.toWeb IPC marshaling so Chromium uses its native
 * C++ MultiBufferDataSource cache with proper 64-bit Content-Range, HEAD, and instant TCP cancel.
 */
export class LocalMediaServer {
  private server: http.Server | null = null;
  private port = 0;
  private readonly token = crypto.randomBytes(24).toString('hex');
  private readonly mimeMap: Record<string, string>;
  private readonly isPathAllowed: (filePath: string) => boolean;

  constructor(
    mimeMap: Record<string, string>,
    isPathAllowed: (filePath: string) => boolean
  ) {
    this.mimeMap = mimeMap;
    this.isPathAllowed = isPathAllowed;
  }

  public start(): Promise<number> {
    if (this.server && this.port > 0) {
      return Promise.resolve(this.port);
    }

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        try {
          if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
            res.writeHead(405);
            res.end();
            return;
          }

          const url = new URL(req.url, 'http://127.0.0.1');
          const reqToken = url.searchParams.get('t') || '';
          if (reqToken !== this.token) {
            res.writeHead(403);
            res.end();
            return;
          }

          const rawPath = url.searchParams.get('path');
          if (!rawPath) {
            res.writeHead(400);
            res.end();
            return;
          }

          const resolved = path.resolve(rawPath);
          if (!this.isPathAllowed(resolved)) {
            res.writeHead(403);
            res.end();
            return;
          }

          let stat: fs.Stats;
          try {
            stat = fs.statSync(resolved);
          } catch {
            res.writeHead(404);
            res.end();
            return;
          }
          if (!stat.isFile()) {
            res.writeHead(404);
            res.end();
            return;
          }

          const ext = path.extname(resolved).toLowerCase();
          const contentType = this.mimeMap[ext] || 'application/octet-stream';
          const rangeHeader = req.headers.range;

          if (rangeHeader) {
            const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
            if (match) {
              const start = match[1] ? parseInt(match[1], 10) : 0;
              const end = match[2]
                ? Math.min(parseInt(match[2], 10), stat.size - 1)
                : stat.size - 1;

              if (
                !Number.isFinite(start) ||
                !Number.isFinite(end) ||
                start < 0 ||
                start >= stat.size ||
                start > end
              ) {
                res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
                res.end();
                return;
              }

              const chunkSize = end - start + 1;
              res.writeHead(206, {
                'Content-Type': contentType,
                'Content-Length': String(chunkSize),
                'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'private, max-age=3600',
              });
              if (req.method === 'HEAD') {
                res.end();
                return;
              }

              const rs = fs.createReadStream(resolved, {
                start,
                end,
                highWaterMark: 512 * 1024,
              });
              const cleanup = () => {
                if (!rs.destroyed) rs.destroy();
              };
              req.once('close', cleanup);
              res.once('close', cleanup);
              rs.on('error', () => {
                cleanup();
                if (!res.headersSent) res.writeHead(500);
                res.end();
              });
              rs.pipe(res);
              return;
            }
          }

          res.writeHead(200, {
            'Content-Type': contentType,
            'Content-Length': String(stat.size),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'private, max-age=3600',
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }

          const rs = fs.createReadStream(resolved, { highWaterMark: 512 * 1024 });
          const cleanup = () => {
            if (!rs.destroyed) rs.destroy();
          };
          req.once('close', cleanup);
          res.once('close', cleanup);
          rs.on('error', () => {
            cleanup();
            if (!res.headersSent) res.writeHead(500);
            res.end();
          });
          rs.pipe(res);
        } catch {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        }
      });

      server.on('error', () => {
        resolve(0);
      });

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.server = server;
          this.port = addr.port;
          resolve(this.port);
        } else {
          resolve(0);
        }
      });
    });
  }

  public buildStreamUrl(filePath: string): string | null {
    if (!this.port || !filePath) return null;
    const resolved = path.resolve(filePath);
    return `http://127.0.0.1:${this.port}/media?t=${this.token}&path=${encodeURIComponent(resolved)}`;
  }

  public stop(): void {
    if (this.server) {
      try {
        this.server.close();
      } catch {
        // Ignore
      }
      this.server = null;
      this.port = 0;
    }
  }
}
