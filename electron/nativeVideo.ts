import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, nativeImage, screen } from 'electron';

export interface NativeVideoState {
  currentTime: number;
  duration: number;
  paused: boolean;
  ended: boolean;
  seeking: boolean;
  loadedMeta: boolean;
  firstFrame: boolean;
  hasError: boolean;
  errorCode: number;
  width: number;
  height: number;
}

export interface NativeBlurRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radiusPx: number;
  opacity: number;
}

interface NativeVideoApis {
  attach: (hwnd: bigint) => number;
  isDCompBlurActive: () => number;
  setBlurStyle: (blurPx: number, saturate: number) => void;
  setBlurRects: (rects6: Float32Array, count: number) => void;
  load: (
    filePath: string,
    autoplay: number,
    loop: number,
    rate: number,
    volume: number,
    muted: number
  ) => number;
  setBounds: (x: number, y: number, w: number, h: number, radiusPx: number) => void;
  setTheme: (isDark: number) => void;
  setHiddenForModal: (hidden: number) => void;
  grabFrameBgra: (
    maxWidth: number,
    outW: Int32Array,
    outH: Int32Array,
    outBuf: Buffer,
    outBufCap: number
  ) => number;
  hide: () => void;
  play: () => void;
  pause: () => void;
  seek: (timeSec: number) => void;
  setRate: (rate: number) => void;
  setVolume: (volume: number, muted: number) => void;
  setLoop: (loop: number) => void;
  getState: (
    outCt: Float64Array,
    outDur: Float64Array,
    outFlags: Int32Array,
    outW: Int32Array,
    outH: Int32Array,
    outErr: Int32Array
  ) => void;
  getLastError: () => string;
  destroy: () => void;
}

export class NativeVideoBridge {
  private apis: NativeVideoApis | null | undefined = undefined;
  private attachedHwnd: bigint | null = null;
  private attachedWin: BrowserWindow | null = null;
  private zTimers: NodeJS.Timeout[] = [];

  // Reusable typed output buffers for zero-allocation polling
  private readonly ctBuf = new Float64Array(1);
  private readonly durBuf = new Float64Array(1);
  private readonly flagsBuf = new Int32Array(1);
  private readonly wBuf = new Int32Array(1);
  private readonly hBuf = new Int32Array(1);
  private readonly errBuf = new Int32Array(1);
  private readonly blurBuf = new Float32Array(16 * 6);
  private snapBuf: Buffer | null = null;

  private resolveDllPath(): string | null {
    const candidates = [
      path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', 'wpp-media-engine.dll'),
      path.join(app.getAppPath(), '..', 'app.asar.unpacked', 'build', 'wpp-media-engine.dll'),
      path.join(app.getAppPath(), 'build', 'wpp-media-engine.dll'),
      path.join(__dirname, '..', 'build', 'wpp-media-engine.dll'),
    ];
    for (const p of candidates) {
      if (p && fs.existsSync(p)) return p;
    }
    return null;
  }

  private loadApis(): NativeVideoApis | null {
    if (this.apis !== undefined) return this.apis;
    if (process.platform !== 'win32') {
      this.apis = null;
      return null;
    }
    const dllPath = this.resolveDllPath();
    if (!dllPath) {
      this.apis = null;
      return null;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const koffi = require('koffi');
      const lib = koffi.load(dllPath);
      this.apis = {
        attach: lib.func('int __cdecl wpp_video_attach(uintptr_t parent)'),
        isDCompBlurActive: lib.func('int __cdecl wpp_video_is_dcomp_blur_active()'),
        setBlurStyle: lib.func('void __cdecl wpp_video_set_blur_style(double blurPx, double saturate)'),
        setBlurRects: lib.func('void __cdecl wpp_video_set_blur_rects(const float* rects6, int count)'),
        load: lib.func(
          'int __cdecl wpp_video_load(const char16_t* filePath, int autoplay, int loop, double rate, double volume, int muted)'
        ),
        setBounds: lib.func(
          'void __cdecl wpp_video_set_bounds(int x, int y, int w, int h, int radiusPx)'
        ),
        setTheme: lib.func('void __cdecl wpp_video_set_theme(int isDark)'),
        setHiddenForModal: lib.func('void __cdecl wpp_video_set_hidden_for_modal(int hidden)'),
        grabFrameBgra: lib.func(
          'int __cdecl wpp_video_grab_frame_bgra(int maxWidth, _Out_ int* outW, _Out_ int* outH, uint8_t* outBuf, int outBufCap)'
        ),
        hide: lib.func('void __cdecl wpp_video_hide()'),
        play: lib.func('void __cdecl wpp_video_play()'),
        pause: lib.func('void __cdecl wpp_video_pause()'),
        seek: lib.func('void __cdecl wpp_video_seek(double timeSec)'),
        setRate: lib.func('void __cdecl wpp_video_set_rate(double rate)'),
        setVolume: lib.func('void __cdecl wpp_video_set_volume(double volume, int muted)'),
        setLoop: lib.func('void __cdecl wpp_video_set_loop(int loop)'),
        getState: lib.func(
          'void __cdecl wpp_video_get_state(_Out_ double* ct, _Out_ double* dur, _Out_ int* flags, _Out_ int* w, _Out_ int* h, _Out_ int* err)'
        ),
        getLastError: lib.func('const char* __cdecl wpp_video_get_last_error()'),
        destroy: lib.func('void __cdecl wpp_video_destroy()'),
      };
    } catch (err) {
      console.warn('[NativeVideo] Failed to load wpp-media-engine.dll:', err);
      this.apis = null;
    }
    return this.apis;
  }

  private getHwnd(win: BrowserWindow): bigint {
    const buf = win.getNativeWindowHandle();
    return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
  }

  private clearZTimers(): void {
    for (const t of this.zTimers) clearTimeout(t);
    this.zTimers = [];
  }

  public isAvailable(): boolean {
    return this.loadApis() !== null;
  }

  public attach(win: BrowserWindow): boolean {
    const apis = this.loadApis();
    if (!apis || win.isDestroyed()) return false;
    try {
      const hwnd = this.getHwnd(win);
      const ok = apis.attach(hwnd) === 1;
      if (ok) {
        this.attachedHwnd = hwnd;
        this.attachedWin = win;
        this.clearZTimers();
      } else {
        console.warn('[NativeVideo] attach failed:', apis.getLastError());
      }
      return ok;
    } catch (err) {
      console.warn('[NativeVideo] attach threw:', err);
      return false;
    }
  }

  public load(
    win: BrowserWindow,
    filePath: string,
    opts: { autoplay: boolean; loop: boolean; rate: number; volume: number; muted: boolean }
  ): boolean {
    const apis = this.loadApis();
    if (!apis || win.isDestroyed()) return false;
    if (!this.attachedWin || this.attachedWin !== win || !this.attachedHwnd) {
      if (!this.attach(win)) return false;
    }
    try {
      const ok =
        apis.load(
          path.resolve(filePath),
          opts.autoplay ? 1 : 0,
          opts.loop ? 1 : 0,
          opts.rate,
          opts.volume,
          opts.muted ? 1 : 0
        ) === 1;
      if (!ok) {
        console.warn('[NativeVideo] load failed:', apis.getLastError());
      } else {
        // Re-verify child HWND Z-order gracefully in case Chromium attaches Intermediate D3D Window asynchronously
        this.clearZTimers();
        for (const delay of [60, 240, 650]) {
          this.zTimers.push(
            setTimeout(() => {
              if (!win.isDestroyed() && this.attachedWin === win) {
                try {
                  apis.attach(this.getHwnd(win));
                } catch {}
              }
            }, delay)
          );
        }
      }
      return ok;
    } catch (err) {
      console.warn('[NativeVideo] load threw:', err);
      return false;
    }
  }

  public setBounds(
    win: BrowserWindow,
    rect: { x: number; y: number; width: number; height: number; radiusPx: number }
  ): void {
    const apis = this.loadApis();
    if (!apis || win.isDestroyed() || this.attachedWin !== win) return;
    try {
      const display = screen.getDisplayMatching(win.getBounds());
      const scale = (display.scaleFactor || 1) * (win.webContents.getZoomFactor() || 1);
      const left = Math.round(rect.x * scale);
      const top = Math.round(rect.y * scale);
      const right = Math.round((rect.x + rect.width) * scale);
      const bottom = Math.round((rect.y + rect.height) * scale);
      const w = Math.max(1, right - left);
      const h = Math.max(1, bottom - top);
      const r = Math.max(0, Math.round(rect.radiusPx * scale));
      apis.setBounds(left, top, w, h, r);
    } catch {
      // Non-fatal
    }
  }

  public isDCompBlurActive(): boolean {
    const apis = this.loadApis();
    if (!apis) return false;
    try {
      return apis.isDCompBlurActive() === 1;
    } catch {
      return false;
    }
  }

  public setBlurStyle(win: BrowserWindow, blurPx: number, saturate: number): void {
    const apis = this.loadApis();
    if (!apis || win.isDestroyed()) return;
    try {
      const display = screen.getDisplayMatching(win.getBounds());
      const scale = (display.scaleFactor || 1) * (win.webContents.getZoomFactor() || 1);
      apis.setBlurStyle(Math.max(0, blurPx * scale), saturate);
    } catch {}
  }

  public setBlurRects(win: BrowserWindow, rects: NativeBlurRect[]): void {
    const apis = this.loadApis();
    if (!apis || win.isDestroyed() || this.attachedWin !== win) return;
    try {
      const count = Math.min(16, rects ? rects.length : 0);
      if (count <= 0) {
        apis.setBlurRects(this.blurBuf, 0);
        return;
      }
      const display = screen.getDisplayMatching(win.getBounds());
      const scale = (display.scaleFactor || 1) * (win.webContents.getZoomFactor() || 1);
      for (let i = 0; i < count; i++) {
        const r = rects[i];
        const base = i * 6;
        this.blurBuf[base + 0] = r.x * scale;
        this.blurBuf[base + 1] = r.y * scale;
        this.blurBuf[base + 2] = r.width * scale;
        this.blurBuf[base + 3] = r.height * scale;
        this.blurBuf[base + 4] = r.radiusPx * scale;
        this.blurBuf[base + 5] = r.opacity;
      }
      apis.setBlurRects(this.blurBuf, count);
    } catch {}
  }

  public setTheme(isDark: boolean): void {
    const apis = this.loadApis();
    if (!apis) return;
    try {
      apis.setTheme(isDark ? 1 : 0);
    } catch {}
  }

  public setHiddenForModal(hidden: boolean): void {
    const apis = this.apis;
    if (!apis) return;
    try {
      apis.setHiddenForModal(hidden ? 1 : 0);
    } catch {}
  }

  public grabFrameDataUrl(maxWidth = 1024): string | null {
    const apis = this.apis;
    if (!apis || !this.attachedHwnd) return null;
    try {
      const cap = 1024 * 1024 * 4;
      if (!this.snapBuf || this.snapBuf.length < cap) {
        this.snapBuf = Buffer.allocUnsafe(cap);
      }
      const bytes = apis.grabFrameBgra(
        Math.min(1024, Math.max(64, Math.round(maxWidth))),
        this.wBuf,
        this.hBuf,
        this.snapBuf,
        this.snapBuf.length
      );
      const w = this.wBuf[0];
      const h = this.hBuf[0];
      if (bytes <= 0 || w <= 0 || h <= 0 || bytes !== w * h * 4) return null;
      const img = nativeImage.createFromBitmap(this.snapBuf.subarray(0, bytes), {
        width: w,
        height: h,
      });
      if (img.isEmpty()) return null;
      return `data:image/jpeg;base64,${img.toJPEG(90).toString('base64')}`;
    } catch {
      return null;
    }
  }

  public hide(): void {
    this.clearZTimers();
    const apis = this.apis;
    if (!apis) return;
    try {
      apis.hide();
    } catch {}
  }

  public play(): void {
    try {
      this.apis?.play();
    } catch {}
  }

  public pause(): void {
    try {
      this.apis?.pause();
    } catch {}
  }

  public seek(timeSec: number): void {
    try {
      this.apis?.seek(timeSec);
    } catch {}
  }

  public setRate(rate: number): void {
    try {
      this.apis?.setRate(rate);
    } catch {}
  }

  public setVolume(volume: number, muted: boolean): void {
    try {
      this.apis?.setVolume(volume, muted ? 1 : 0);
    } catch {}
  }

  public setLoop(loop: boolean): void {
    try {
      this.apis?.setLoop(loop ? 1 : 0);
    } catch {}
  }

  public getState(): NativeVideoState | null {
    const apis = this.apis;
    if (!apis || !this.attachedHwnd) return null;
    try {
      apis.getState(this.ctBuf, this.durBuf, this.flagsBuf, this.wBuf, this.hBuf, this.errBuf);
      const flags = this.flagsBuf[0];
      return {
        currentTime: this.ctBuf[0],
        duration: this.durBuf[0],
        paused: (flags & 1) !== 0,
        ended: (flags & 2) !== 0,
        seeking: (flags & 4) !== 0,
        loadedMeta: (flags & 8) !== 0,
        firstFrame: (flags & 16) !== 0,
        hasError: (flags & 32) !== 0,
        errorCode: this.errBuf[0],
        width: this.wBuf[0],
        height: this.hBuf[0],
      };
    } catch {
      return null;
    }
  }

  public destroy(): void {
    this.clearZTimers();
    this.attachedHwnd = null;
    this.attachedWin = null;
    try {
      this.apis?.destroy();
    } catch {}
  }
}
