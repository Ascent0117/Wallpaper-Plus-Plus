import os from 'node:os';
import { BrowserWindow, screen } from 'electron';
import { MaterialLevel, MaterialMode } from './types';

function getWindowsBuild(): number {
  if (process.platform !== 'win32') return 0;
  const parts = os.release().split('.');
  return parseInt(parts[2] || '0', 10);
}

export function isWindows11OrLater(): boolean {
  return getWindowsBuild() >= 22000;
}

// Windows 11 22H2+ (Build 22621+) officially supports DWMWA_SYSTEMBACKDROP_TYPE (Acrylic & Mica)
export function supportsNativeBackgroundMaterial(): boolean {
  return getWindowsBuild() >= 22621;
}

export function resolveBackgroundMaterial(
  mode: MaterialMode
): 'acrylic' | 'mica' | 'none' {
  if (!supportsNativeBackgroundMaterial()) return 'none';
  if (mode === 'blur') return 'acrylic';
  if (mode === 'transparent') return 'mica';
  return 'none';
}

// Documented Microsoft Win32 & DWM Constants (zero undocumented WCA hacks!)
const WM_SYSCOMMAND = 0x0112;
const SC_MAXIMIZE = 0xf030;
const SC_RESTORE = 0xf120;

const DWMWA_NCRENDERING_POLICY = 2;
const DWMNCRP_DISABLED = 1;
const DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
const DWMWA_SYSTEMBACKDROP_TYPE = 38;

const DWMWCP_ROUND = 2;
const DWMSBT_NONE = 1;
const DWMSBT_TRANSIENTWINDOW = 3; // Acrylic

interface Win32Apis {
  dwmSetWindowAttribute: (
    hwnd: number | bigint,
    attr: number,
    valuePtr: Buffer,
    size: number
  ) => number;
  dwmExtendFrameFull: (hwnd: number | bigint) => number;
  isZoomed: (hwnd: number | bigint) => boolean;
  sendSysCommand: (hwnd: number | bigint, cmd: number) => void;
  setWin10RoundRegion: (
    hwnd: number | bigint,
    fallbackW: number,
    fallbackH: number,
    radiusPx: number
  ) => void;
  clearWin10Region: (hwnd: number | bigint) => void;
}

let cachedApis: Win32Apis | null | undefined = undefined;

interface AppliedMaterialState {
  material: 'acrylic' | 'mica' | 'none';
  isDark: boolean;
  refreshTimer: NodeJS.Timeout | null;
}

const windowStateMap = new WeakMap<BrowserWindow, AppliedMaterialState>();

function loadWin32Apis(): Win32Apis | null {
  if (cachedApis !== undefined) return cachedApis;
  if (process.platform !== 'win32') {
    cachedApis = null;
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');

    const RECT = koffi.struct('RECT', {
      left: 'long',
      top: 'long',
      right: 'long',
      bottom: 'long',
    });

    const MARGINS = koffi.struct('MARGINS', {
      cxLeftWidth: 'int',
      cxRightWidth: 'int',
      cyTopHeight: 'int',
      cyBottomHeight: 'int',
    });

    const user32 = koffi.load('user32.dll');
    const dwmapi = koffi.load('dwmapi.dll');
    const gdi32 = koffi.load('gdi32.dll');

    const rawDwmSetAttr = dwmapi.func(
      'long __stdcall DwmSetWindowAttribute(uintptr_t hwnd, uint32 attr, void *pvAttribute, uint32 cbAttribute)'
    );
    const rawDwmExtendFrame = dwmapi.func(
      'long __stdcall DwmExtendFrameIntoClientArea(uintptr_t hwnd, const MARGINS *pMarInset)'
    );
    const rawIsZoomed = user32.func('int __stdcall IsZoomed(uintptr_t hwnd)');
    const rawSendMessageW = user32.func(
      'int64 __stdcall SendMessageW(uintptr_t hwnd, uint32 Msg, uintptr_t wParam, int64 lParam)'
    );
    const rawGetWindowRect = user32.func('int __stdcall GetWindowRect(uintptr_t hwnd, _Out_ RECT *lpRect)');
    const rawGetClientRect = user32.func('int __stdcall GetClientRect(uintptr_t hwnd, _Out_ RECT *lpRect)');
    const rawCreateRoundRectRgn = gdi32.func(
      'uintptr_t __stdcall CreateRoundRectRgn(int x1, int y1, int x2, int y2, int w, int h)'
    );
    const rawSetWindowRgn = user32.func(
      'int __stdcall SetWindowRgn(uintptr_t hwnd, uintptr_t hRgn, int bRedraw)'
    );

    const FULL_MARGINS = {
      cxLeftWidth: -1,
      cxRightWidth: -1,
      cyTopHeight: -1,
      cyBottomHeight: -1,
    };

    cachedApis = {
      dwmSetWindowAttribute: (hwnd, attr, buf, size) => {
        return rawDwmSetAttr(hwnd, attr, buf, size);
      },
      dwmExtendFrameFull: (hwnd) => {
        return rawDwmExtendFrame(hwnd, FULL_MARGINS);
      },
      isZoomed: (hwnd) => Boolean(rawIsZoomed(hwnd)),
      sendSysCommand: (hwnd, cmd) => {
        rawSendMessageW(hwnd, WM_SYSCOMMAND, cmd, 0);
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
          rawSetWindowRgn(hwnd, hrgn, 1);
        }
      },
      clearWin10Region: (hwnd) => {
        rawSetWindowRgn(hwnd, 0, 1);
      },
    };
  } catch (err) {
    console.warn('[WindowEffects] Native Win32 DWM helpers unavailable:', err);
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

/**
 * True native Windows maximize check (IsZoomed handles real WS_MAXIMIZE set by
 * double-clicking titlebar, Aero Snap drag-to-top, Win+Up, and SC_MAXIMIZE).
 */
export function isNativeMaximized(win: BrowserWindow): boolean {
  if (win.isDestroyed()) return false;
  const apis = loadWin32Apis();
  if (apis) {
    try {
      if (apis.isZoomed(getHwnd(win))) return true;
    } catch {
      // Fallback below
    }
  }
  return win.isMaximized();
}

/**
 * Uses Win32 WM_SYSCOMMAND/SC_MAXIMIZE instead of Electron's frameless win.maximize(),
 * because Electron 35's frameless win.maximize() simulates maximize without WS_MAXIMIZE,
 * which breaks native drag-down Aero restore and leaves win.unmaximize() out of sync
 * with double-click / drag-to-top maximization.
 */
export function nativeMaximizeWindow(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const apis = loadWin32Apis();
  if (apis) {
    try {
      const hwnd = getHwnd(win);
      if (!apis.isZoomed(hwnd)) {
        apis.sendSysCommand(hwnd, SC_MAXIMIZE);
      }
      return;
    } catch {
      // Fallback below
    }
  }
  if (!win.isMaximized()) {
    win.maximize();
  }
}

/**
 * Uses Win32 WM_SYSCOMMAND/SC_RESTORE so clicking the top-right Restore button
 * properly shrinks windows that were maximized via double-click, drag-to-top,
 * Win+Up, or SC_MAXIMIZE back to their exact original rcNormalPosition.
 */
export function nativeRestoreWindow(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const apis = loadWin32Apis();
  if (apis) {
    try {
      const hwnd = getHwnd(win);
      if (apis.isZoomed(hwnd)) {
        apis.sendSysCommand(hwnd, SC_RESTORE);
        return;
      }
    } catch {
      // Fallback below
    }
  }
  if (win.isMaximized()) {
    win.unmaximize();
  }
}

export function syncWin10RoundedCorners(win: BrowserWindow): void {
  if (isWindows11OrLater() || win.isDestroyed()) return;
  const apis = loadWin32Apis();
  if (!apis) return;
  try {
    const hwnd = getHwnd(win);
    if (isNativeMaximized(win) || win.isFullScreen()) {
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

export function initWindowChrome(win: BrowserWindow, isDark: boolean): void {
  const apis = loadWin32Apis();
  if (!apis || win.isDestroyed()) return;
  try {
    const hwnd = getHwnd(win);
    const win11 = isWindows11OrLater();
    if (win11) {
      // Let Windows 11 DWM natively draw both corners and the 1px theme-aware outer border:
      // 8px rounded when floating, 0px square when snapped in any layout (half/quadrant/vertical),
      // and borderless when maximized — zero CSS corner arcs peeking inside snapped edges!
      setDwmUInt32(apis, hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
    } else {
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
  _level: MaterialLevel,
  isDark: boolean,
  _tintRgb?: [number, number, number]
): void {
  if (win.isDestroyed()) return;
  const apis = loadWin32Apis();
  const target = resolveBackgroundMaterial(mode);
  const prev = windowStateMap.get(win);

  // Skip redundant native DWM / setBackgroundMaterial calls when neither material nor
  // light/dark polarity changed (prevents Win11 Acrylic from collapsing to solid #000!).
  if (prev && prev.material === target && prev.isDark === isDark) {
    return;
  }

  try {
    if (apis) {
      const hwnd = getHwnd(win);
      // Always sync immersive dark mode BEFORE setting DWM system backdrop so Acrylic/Mica match polarity
      setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, isDark ? 1 : 0);
    }

    if (supportsNativeBackgroundMaterial()) {
      const materialChanged = !prev || prev.material !== target;
      if (materialChanged) {
        // When switching directly between Mica <-> Acrylic, transition cleanly through 'none'
        // so Windows 11 DWM cleanly tears down the previous backdrop brush.
        if (prev && prev.material !== 'none' && target !== 'none') {
          win.setBackgroundMaterial('none');
        }
        win.setBackgroundMaterial(target);
        if (apis && target !== 'none') {
          apis.dwmExtendFrameFull(getHwnd(win));
        }
      } else if (target === 'acrylic' && apis) {
        // Polarity (Light <-> Dark) changed while Acrylic is active: re-attach cleanly so tint updates
        const hwnd = getHwnd(win);
        apis.dwmExtendFrameFull(hwnd);
        setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE);
        setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW);
      }
    }

    windowStateMap.set(win, {
      material: target,
      isDark,
      refreshTimer: prev?.refreshTimer ?? null,
    });
  } catch (err) {
    console.warn('[WindowEffects] Failed to apply official backgroundMaterial:', err);
  }
}

/**
 * Recovers Windows 11 DWM Acrylic backdrop after maximize / unmaximize / restore / snap,
 * because Windows 11 DWM drops DWMSBT_TRANSIENTWINDOW to solid #000000 (or stale half-blur)
 * when a frameless Electron window transitions into/out of WS_MAXIMIZE.
 * Uses a single-frame (16ms) debounced re-attach so recovery is virtually instant with zero blackout.
 */
export function refreshNativeBackdropAfterStateChange(win: BrowserWindow): void {
  if (win.isDestroyed() || !supportsNativeBackgroundMaterial()) return;
  const state = windowStateMap.get(win);
  if (!state || state.material === 'none') return;

  if (state.refreshTimer) {
    clearTimeout(state.refreshTimer);
  }
  state.refreshTimer = setTimeout(() => {
    state.refreshTimer = null;
    if (win.isDestroyed()) return;
    const apis = loadWin32Apis();
    if (!apis) return;
    try {
      const hwnd = getHwnd(win);
      setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, state.isDark ? 1 : 0);
      apis.dwmExtendFrameFull(hwnd);
      if (state.material === 'acrylic') {
        setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE);
        setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW);
      }
    } catch {
      // Non-fatal
    }
  }, 16);
}
