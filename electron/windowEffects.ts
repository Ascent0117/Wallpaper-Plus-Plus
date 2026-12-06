import os from 'node:os';
import { BrowserWindow, screen } from 'electron';
import { MaterialLevel, MaterialMode } from './types';

function isWindows11OrLater(): boolean {
  if (process.platform !== 'win32') return false;
  const parts = os.release().split('.');
  const build = parseInt(parts[2] || '0', 10);
  return build >= 22000;
}

// Windows DWM & Composition Attribute constants
const WCA_ACCENT_POLICY = 19;
const ACCENT_DISABLED = 0;
const ACCENT_ENABLE_BLURBEHIND = 3;
const ACCENT_ENABLE_ACRYLICBLURBEHIND = 4;
// AccentFlags = 2 activates Acrylic luminosity composite (no border)
const ACCENT_FLAG_DRAW_ALL_BORDERS = 2;

const DWMWA_NCRENDERING_POLICY = 2;
const DWMNCRP_DISABLED = 1;
const DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
const DWMWA_BORDER_COLOR = 34;
const DWMWA_CAPTION_COLOR = 35;

const DWMWCP_DONOTROUND = 1;
const DWMWCP_ROUND = 2;
const DWMWA_COLOR_NONE = 0xfffffffe;

// Win32 GWL_STYLE & SetWindowPos constants
const GWL_STYLE = -16;
const WS_CAPTION = 0x00c00000;
const WS_BORDER = 0x00800000;
const WS_DLGFRAME = 0x00400000;
const WS_SYSMENU = 0x00080000;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;
const SWP_SHOWWINDOW = 0x0040;
const SWP_HIDEWINDOW = 0x0080;
const WM_SYSCOMMAND = 0x0112;
const SC_DRAGMOVE = 0xf012; // SC_MOVE (0xF010) | HTCAPTION (0x0002): native DWM drag without WS_CAPTION

interface Win32Apis {
  setWindowCompositionAttribute: (hwnd: number | bigint, data: unknown) => boolean;
  dwmSetWindowAttribute: (
    hwnd: number | bigint,
    attr: number,
    valuePtr: Buffer,
    size: number
  ) => number;
  dwmSetMargins: (hwnd: number | bigint, margin: number) => number;
  stripNativeCaption: (hwnd: number | bigint, isWin10: boolean) => void;
  beginNativeDrag: (hwnd: number | bigint) => void;
  showWindowBehind: (
    hwnd: number | bigint,
    insertAfterHwnd: number | bigint,
    x: number,
    y: number,
    w: number,
    h: number
  ) => void;
  hideWindowNoActivate: (hwnd: number | bigint) => void;
  setWin10RoundRegion: (hwnd: number | bigint, fallbackW: number, fallbackH: number, radiusPx: number) => void;
  clearWin10Region: (hwnd: number | bigint) => void;
}

let cachedApis: Win32Apis | null | undefined = undefined;

function loadWin32Apis(): Win32Apis | null {
  if (cachedApis !== undefined) return cachedApis;
  if (process.platform !== 'win32') {
    cachedApis = null;
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');

    const ACCENT_POLICY = koffi.struct('ACCENT_POLICY', {
      AccentState: 'int',
      AccentFlags: 'int',
      GradientColor: 'uint32',
      AnimationId: 'int',
    });

    const WINDOWCOMPOSITIONATTRIBDATA = koffi.struct('WINDOWCOMPOSITIONATTRIBDATA', {
      Attrib: 'int',
      pvData: koffi.pointer(ACCENT_POLICY),
      cbData: 'size_t',
    });

    const MARGINS = koffi.struct('MARGINS', {
      cxLeftWidth: 'int',
      cxRightWidth: 'int',
      cyTopHeight: 'int',
      cyBottomHeight: 'int',
    });

    const RECT = koffi.struct('RECT', {
      left: 'long',
      top: 'long',
      right: 'long',
      bottom: 'long',
    });

    const POINT = koffi.struct('POINT', {
      x: 'long',
      y: 'long',
    });

    const user32 = koffi.load('user32.dll');
    const dwmapi = koffi.load('dwmapi.dll');
    const gdi32 = koffi.load('gdi32.dll');

    const rawSetWCA = user32.func(
      'int __stdcall SetWindowCompositionAttribute(uintptr_t hwnd, WINDOWCOMPOSITIONATTRIBDATA *data)'
    );
    const rawDwmSetAttr = dwmapi.func(
      'long __stdcall DwmSetWindowAttribute(uintptr_t hwnd, uint32 attr, void *pvAttribute, uint32 cbAttribute)'
    );
    const rawDwmExtend = dwmapi.func(
      'long __stdcall DwmExtendFrameIntoClientArea(uintptr_t hwnd, MARGINS *pMarInset)'
    );
    const rawGetWindowLong = user32.func('long __stdcall GetWindowLongW(uintptr_t hwnd, int nIndex)');
    const rawSetWindowLong = user32.func(
      'long __stdcall SetWindowLongW(uintptr_t hwnd, int nIndex, long dwNewLong)'
    );
    const rawSetWindowPos = user32.func(
      'int __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t hwndInsertAfter, int X, int Y, int cx, int cy, uint32 uFlags)'
    );
    const rawGetWindowRect = user32.func('int __stdcall GetWindowRect(uintptr_t hwnd, _Out_ RECT *lpRect)');
    const rawGetClientRect = user32.func('int __stdcall GetClientRect(uintptr_t hwnd, _Out_ RECT *lpRect)');
    const rawCreateRoundRectRgn = gdi32.func(
      'uintptr_t __stdcall CreateRoundRectRgn(int x1, int y1, int x2, int y2, int w, int h)'
    );
    const rawSetWindowRgn = user32.func(
      'int __stdcall SetWindowRgn(uintptr_t hwnd, uintptr_t hRgn, int bRedraw)'
    );
    const rawReleaseCapture = user32.func('int __stdcall ReleaseCapture()');
    const rawGetCursorPos = user32.func('int __stdcall GetCursorPos(_Out_ POINT *lpPoint)');
    const rawPostMessage = user32.func(
      'int __stdcall PostMessageW(uintptr_t hwnd, uint32 msg, uintptr_t wParam, intptr_t lParam)'
    );

    const accentSize = koffi.sizeof(ACCENT_POLICY);

    cachedApis = {
      setWindowCompositionAttribute: (hwnd, policy) => {
        const data = {
          Attrib: WCA_ACCENT_POLICY,
          pvData: policy,
          cbData: accentSize,
        };
        return Boolean(rawSetWCA(hwnd, data));
      },
      dwmSetWindowAttribute: (hwnd, attr, buf, size) => {
        return rawDwmSetAttr(hwnd, attr, buf, size);
      },
      dwmSetMargins: (hwnd, margin) => {
        return rawDwmExtend(hwnd, {
          cxLeftWidth: margin,
          cxRightWidth: margin,
          cyTopHeight: margin,
          cyBottomHeight: margin,
        });
      },
      stripNativeCaption: (hwnd, isWin10) => {
        const style = Number(rawGetWindowLong(hwnd, GWL_STYLE));
        // Strip WS_CAPTION & WS_SYSMENU (and Win10 borders) WITHOUT adding WS_THICKFRAME,
        // because WS_THICKFRAME disables per-pixel transparency on Electron transparent:true windows
        // and causes DWM to paint a gray native titlebar on screenshots/focus.
        const mask = isWin10
          ? WS_CAPTION | WS_SYSMENU | WS_BORDER | WS_DLGFRAME
          : WS_CAPTION | WS_SYSMENU;
        const nextStyle = style & ~mask;
        if (nextStyle !== style) {
          rawSetWindowLong(hwnd, GWL_STYLE, nextStyle);
          rawSetWindowPos(
            hwnd,
            0,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED
          );
        }
      },
      beginNativeDrag: (hwnd) => {
        const pt = { x: 0, y: 0 };
        rawGetCursorPos(pt);
        const lParam = (((pt.y & 0xffff) << 16) | (pt.x & 0xffff)) | 0;
        rawReleaseCapture();
        rawPostMessage(hwnd, WM_SYSCOMMAND, SC_DRAGMOVE, lParam);
      },
      showWindowBehind: (hwnd, insertAfterHwnd, x, y, w, h) => {
        rawSetWindowPos(
          hwnd,
          insertAfterHwnd,
          x,
          y,
          w,
          h,
          SWP_NOACTIVATE | SWP_SHOWWINDOW
        );
      },
      hideWindowNoActivate: (hwnd) => {
        rawSetWindowPos(
          hwnd,
          0,
          0,
          0,
          0,
          0,
          SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_HIDEWINDOW
        );
      },
      setWin10RoundRegion: (hwnd, fallbackW, fallbackH, radiusPx) => {
        const winRect = { left: 0, top: 0, right: 0, bottom: 0 };
        const cliRect = { left: 0, top: 0, right: 0, bottom: 0 };
        const gotWin = Boolean(rawGetWindowRect(hwnd, winRect));
        const gotCli = Boolean(rawGetClientRect(hwnd, cliRect));

        const winW = gotWin ? Math.max(1, winRect.right - winRect.left) : fallbackW;
        const winH = gotWin ? Math.max(1, winRect.bottom - winRect.top) : fallbackH;
        const cliW = gotCli ? Math.max(1, cliRect.right - cliRect.left) : winW;
        const cliH = gotCli ? Math.max(1, cliRect.bottom - cliRect.top) : winH;

        // Clip precisely to the client area inside HWND coordinates so Win10's protruding
        // non-client border / resize overhang never peeks outside the rounded corners.
        const insetX = Math.max(0, Math.floor((winW - cliW) / 2));
        const insetY = Math.max(0, Math.floor((winH - cliH) / 2));
        const diameter = Math.max(2, Math.round(radiusPx * 2));
        const hrgn = rawCreateRoundRectRgn(
          insetX,
          insetY,
          insetX + cliW,
          insetY + cliH,
          diameter,
          diameter
        );
        if (hrgn) {
          // Windows owns hRgn after SetWindowRgn succeeds
          rawSetWindowRgn(hwnd, hrgn, 1);
        }
      },
      clearWin10Region: (hwnd) => {
        rawSetWindowRgn(hwnd, 0, 1);
      },
    };
  } catch (err) {
    console.warn('[WindowEffects] Native Win32 backdrop unavailable:', err);
    cachedApis = null;
  }

  return cachedApis;
}

function getHwnd(win: BrowserWindow): bigint {
  const buf = win.getNativeWindowHandle();
  if (buf.length >= 8) {
    return buf.readBigUInt64LE(0);
  }
  return BigInt(buf.readUInt32LE(0));
}

function makeAbgr(r: number, g: number, b: number, a: number): number {
  return (((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff)) >>> 0;
}

function setDwmUInt32(
  apis: Win32Apis,
  hwnd: bigint,
  attr: number,
  val: number
): void {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(val >>> 0, 0);
  apis.dwmSetWindowAttribute(hwnd, attr, buf, 4);
}

export function syncWin10RoundedCorners(win: BrowserWindow): void {
  if (isWindows11OrLater() || win.isDestroyed()) return;
  const apis = loadWin32Apis();
  if (!apis) return;
  try {
    const hwnd = getHwnd(win);
    if (win.isMaximized() || win.isFullScreen()) {
      apis.clearWin10Region(hwnd);
      return;
    }
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const scale = display?.scaleFactor || 1;
    const physW = Math.round(bounds.width * scale);
    const physH = Math.round(bounds.height * scale);
    apis.setWin10RoundRegion(hwnd, physW, physH, Math.round(8 * scale));
  } catch {
    // Non-fatal
  }
}

export function beginNativeWindowDrag(win: BrowserWindow): void {
  const apis = loadWin32Apis();
  if (!apis || win.isDestroyed()) return;
  try {
    apis.beginNativeDrag(getHwnd(win));
  } catch {
    // Non-fatal
  }
}

export function getWindowNumericHwnd(win: BrowserWindow): number {
  if (win.isDestroyed()) return 0;
  try {
    return Number(getHwnd(win));
  } catch {
    return 0;
  }
}

/**
 * Atomically positions and shows an overlay window directly behind `anchorWin`
 * without stealing focus or disrupting an active Win32 modal drag loop.
 */
export function showOverlayBehindWindow(
  overlayWin: BrowserWindow,
  anchorWin: BrowserWindow,
  dipBounds: Electron.Rectangle
): void {
  const apis = loadWin32Apis();
  if (!apis || overlayWin.isDestroyed() || anchorWin.isDestroyed()) return;
  try {
    const phys = screen.dipToScreenRect(overlayWin, dipBounds);
    apis.showWindowBehind(
      getHwnd(overlayWin),
      getHwnd(anchorWin),
      phys.x,
      phys.y,
      phys.width,
      phys.height
    );
  } catch {
    // Non-fatal
  }
}

export function hideOverlayWindow(overlayWin: BrowserWindow): void {
  const apis = loadWin32Apis();
  if (!apis || overlayWin.isDestroyed()) return;
  try {
    apis.hideWindowNoActivate(getHwnd(overlayWin));
  } catch {
    // Non-fatal
  }
}

export function initWindowChrome(win: BrowserWindow, isDark: boolean): void {
  const apis = loadWin32Apis();
  if (!apis || win.isDestroyed()) return;
  try {
    const hwnd = getHwnd(win);
    const win11 = isWindows11OrLater();
    apis.stripNativeCaption(hwnd, !win11);
    if (win11) {
      const corner = win.isMaximized() || win.isFullScreen() ? DWMWCP_DONOTROUND : DWMWCP_ROUND;
      setDwmUInt32(apis, hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, corner);
      setDwmUInt32(apis, hwnd, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
      setDwmUInt32(apis, hwnd, DWMWA_CAPTION_COLOR, DWMWA_COLOR_NONE);
    } else {
      // Disable Win10 native DWM non-client frame rendering so no square native border protrudes
      setDwmUInt32(apis, hwnd, DWMWA_NCRENDERING_POLICY, DWMNCRP_DISABLED);
      syncWin10RoundedCorners(win);
    }
    setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, isDark ? 1 : 0);
  } catch {
    // Non-fatal
  }
}

export function applyWindowMaterial(
  win: BrowserWindow,
  mode: MaterialMode,
  level: MaterialLevel,
  isDark: boolean,
  tintRgb?: [number, number, number]
): void {
  const apis = loadWin32Apis();
  if (!apis || win.isDestroyed()) return;

  try {
    const hwnd = getHwnd(win);
    const win11 = isWindows11OrLater();

    if (win11) {
      const corner = win.isMaximized() || win.isFullScreen() ? DWMWCP_DONOTROUND : DWMWCP_ROUND;
      setDwmUInt32(apis, hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, corner);
      setDwmUInt32(apis, hwnd, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE);
      setDwmUInt32(apis, hwnd, DWMWA_CAPTION_COLOR, DWMWA_COLOR_NONE);
    }
    setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, isDark ? 1 : 0);

    if (mode === 'off' || mode === 'transparent') {
      // Disable Acrylic blur while preserving Chromium's native per-pixel DWM alpha sheet (-1)
      // so 'transparent' mode cleanly reveals the desktop behind the window with zero gray bar.
      apis.setWindowCompositionAttribute(hwnd, {
        AccentState: ACCENT_DISABLED,
        AccentFlags: 0,
        GradientColor: 0,
        AnimationId: 0,
      });
      apis.dwmSetMargins(hwnd, -1);
      return;
    }

    // Blur mode: extend DWM glass sheet (-1) and engage Windows hardware Acrylic Gaussian blur
    apis.dwmSetMargins(hwnd, -1);
    const [r, g, b] = tintRgb ?? (isDark ? [20, 22, 28] : [244, 246, 251]);
    const alphaByLevel: Record<MaterialLevel, number> = isDark
      ? { low: 0x1c, medium: 0x42, high: 0x72 }
      : { low: 0x1a, medium: 0x3e, high: 0x6c };

    const ok = apis.setWindowCompositionAttribute(hwnd, {
      AccentState: ACCENT_ENABLE_ACRYLICBLURBEHIND,
      AccentFlags: ACCENT_FLAG_DRAW_ALL_BORDERS,
      GradientColor: makeAbgr(r, g, b, alphaByLevel[level]),
      AnimationId: 0,
    });

    if (!ok) {
      apis.setWindowCompositionAttribute(hwnd, {
        AccentState: ACCENT_ENABLE_BLURBEHIND,
        AccentFlags: 0,
        GradientColor: 0,
        AnimationId: 0,
      });
    }
  } catch (err) {
    console.warn('[WindowEffects] Failed to apply material:', err);
  }
}
