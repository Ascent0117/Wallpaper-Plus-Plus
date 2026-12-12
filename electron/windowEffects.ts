import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';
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

const GWL_EXSTYLE = -20;
const WS_EX_TRANSPARENT = 0x00000020;
const WS_EX_LAYERED = 0x00080000;

const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;

const DWMWA_TRANSITIONS_FORCEDISABLED = 3;
const DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
const DWMWA_SYSTEMBACKDROP_TYPE = 38;

const DWMWCP_ROUND = 2;
const DWMSBT_NONE = 1;
const DWMSBT_MAINWINDOW = 2; // Mica
const DWMSBT_TRANSIENTWINDOW = 3; // Acrylic

export function getOpaqueFallbackBg(isDark: boolean): string {
  return isDark ? '#14161b' : '#f2f4f8';
}

interface Win32Apis {
  dwmSetWindowAttribute: (
    hwnd: number | bigint,
    attr: number,
    valuePtr: Buffer,
    size: number
  ) => number;
  dwmExtendFrameFull: (hwnd: number | bigint) => number;
  isZoomed: (hwnd: number | bigint) => boolean;
  postSysCommand: (hwnd: number | bigint, cmd: number) => void;
  clearLayeredStyle: (hwnd: number | bigint) => boolean;
}

let cachedApis: Win32Apis | null | undefined = undefined;

interface AppliedMaterialState {
  material: 'acrylic' | 'mica' | 'none';
  isDark: boolean;
  refreshTimer: NodeJS.Timeout | null;
  settleTimer: NodeJS.Timeout | null;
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

    const MARGINS = koffi.struct('MARGINS', {
      cxLeftWidth: 'int',
      cxRightWidth: 'int',
      cyTopHeight: 'int',
      cyBottomHeight: 'int',
    });

    const user32 = koffi.load('user32.dll');
    const dwmapi = koffi.load('dwmapi.dll');

    const rawDwmSetAttr = dwmapi.func(
      'long __stdcall DwmSetWindowAttribute(uintptr_t hwnd, uint32 attr, void *pvAttribute, uint32 cbAttribute)'
    );
    const rawDwmExtendFrame = dwmapi.func(
      'long __stdcall DwmExtendFrameIntoClientArea(uintptr_t hwnd, const MARGINS *pMarInset)'
    );
    const rawIsZoomed = user32.func('int __stdcall IsZoomed(uintptr_t hwnd)');
    const rawPostMessageW = user32.func(
      'int __stdcall PostMessageW(uintptr_t hwnd, uint32 Msg, uintptr_t wParam, int64 lParam)'
    );
    const rawGetWindowLongPtrW = user32.func(
      'int64 __stdcall GetWindowLongPtrW(uintptr_t hwnd, int nIndex)'
    );
    const rawSetWindowLongPtrW = user32.func(
      'int64 __stdcall SetWindowLongPtrW(uintptr_t hwnd, int nIndex, int64 dwNewLong)'
    );
    const rawSetWindowPos = user32.func(
      'int __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t hWndInsertAfter, int X, int Y, int cx, int cy, uint32 uFlags)'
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
      postSysCommand: (hwnd, cmd) => {
        rawPostMessageW(hwnd, WM_SYSCOMMAND, cmd, 0);
      },
      clearLayeredStyle: (hwnd) => {
        const cur = BigInt(rawGetWindowLongPtrW(hwnd, GWL_EXSTYLE));
        const stripMask = BigInt(WS_EX_LAYERED | WS_EX_TRANSPARENT);
        if ((cur & stripMask) === 0n) return false;
        const next = cur & ~stripMask;
        rawSetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
        rawSetWindowPos(
          hwnd,
          0,
          0,
          0,
          0,
          0,
          SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED
        );
        return true;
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
        apis.postSysCommand(hwnd, SC_MAXIMIZE);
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
        apis.postSysCommand(hwnd, SC_RESTORE);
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

let edgeDwellInstallFn: ((hwnd: number | bigint, dwellMs: number) => number) | null | undefined =
  undefined;
let edgeDwellKeepGlassFn: ((enabled: number) => void) | null = null;

function resolveEdgeDwellDllPath(): string | null {
  const candidates = [
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', 'wpp-edge-dwell.dll'),
    path.join(app.getAppPath(), '..', 'app.asar.unpacked', 'build', 'wpp-edge-dwell.dll'),
    path.join(app.getAppPath(), 'build', 'wpp-edge-dwell.dll'),
    path.join(__dirname, '..', 'build', 'wpp-edge-dwell.dll'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function ensureEdgeDwellLoaded(): void {
  if (edgeDwellInstallFn !== undefined) return;
  try {
    const dllPath = resolveEdgeDwellDllPath();
    if (!dllPath) {
      edgeDwellInstallFn = null;
      edgeDwellKeepGlassFn = null;
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi');
    const lib = koffi.load(dllPath);
    edgeDwellInstallFn = lib.func('int __cdecl install_edge_dwell(uintptr_t hwnd, uint32 dwellMs)');
    edgeDwellKeepGlassFn = lib.func('void __cdecl set_keep_glass_frame(int enabled)');
  } catch (err) {
    console.warn('[WindowEffects] Edge dwell helper unavailable:', err);
    edgeDwellInstallFn = null;
    edgeDwellKeepGlassFn = null;
  }
}

function setEdgeDwellKeepGlass(enabled: boolean): void {
  if (process.platform !== 'win32') return;
  ensureEdgeDwellLoaded();
  try {
    edgeDwellKeepGlassFn?.(enabled ? 1 : 0);
  } catch {
    // Non-fatal
  }
}

/**
 * Installs a lock-free native Win32 SUBCLASSPROC that:
 * 1. Requires hovering on window borders for dwellMs before activating resize cursors/hit-testing,
 *    preventing accidental resize-cursor flashes when sweeping across the top edge.
 * 2. On Windows 11 with Acrylic/Mica active, synchronously preserves DwmExtendFrameIntoClientArea(-1)
 *    right inside WM_WINDOWPOSCHANGED so Chromium's frame reset never causes a black flash on
 *    maximize/restore/snap and never interrupts Win11's native Win+Arrow Snap animation.
 */
export function installEdgeResizeDwell(win: BrowserWindow, dwellMs = 240): void {
  if (process.platform !== 'win32' || win.isDestroyed()) return;
  ensureEdgeDwellLoaded();
  try {
    if (edgeDwellInstallFn) {
      edgeDwellInstallFn(getHwnd(win), dwellMs);
    }
  } catch (err) {
    console.warn('[WindowEffects] Edge dwell install failed:', err);
  }
}

export function applyWindowTransitions(win: BrowserWindow, enabled: boolean): void {
  if (process.platform !== 'win32' || win.isDestroyed()) return;
  const apis = loadWin32Apis();
  if (!apis) return;
  try {
    setDwmUInt32(apis, getHwnd(win), DWMWA_TRANSITIONS_FORCEDISABLED, enabled ? 0 : 1);
  } catch {
    // Non-fatal
  }
}

export function initWindowChrome(win: BrowserWindow, isDark: boolean): void {
  const apis = loadWin32Apis();
  if (!apis || win.isDestroyed()) return;
  try {
    const hwnd = getHwnd(win);
    if (isWindows11OrLater()) {
      // Let Windows 11 DWM natively draw both corners and the 1px theme-aware outer border:
      // 8px rounded when floating, 0px square when snapped in any layout (half/quadrant/vertical),
      // and borderless when maximized — zero CSS corner arcs peeking inside snapped edges!
      setDwmUInt32(apis, hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
    }
    // On Windows 10, keep 100% native DWM framing (never call GDI SetWindowRgn or DWMNCRP_DISABLED,
    // which causes re-entrant WM_SIZE / DirectComposition deadlocks & crashes during Aero Snap!).
    setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, isDark ? 1 : 0);
    installEdgeResizeDwell(win, 240);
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
      setEdgeDwellKeepGlass(target !== 'none');
      const materialChanged = !prev || prev.material !== target;
      if (target === 'none') {
        if (materialChanged) {
          win.setBackgroundMaterial('none');
        }
        // Use true opaque theme-matched native background when Window Material is Off
        // so Windows 11 DWM treats the window as opaque during Win+Arrow Snap animations.
        win.setBackgroundColor(getOpaqueFallbackBg(isDark));
      } else if (materialChanged) {
        // Restore alpha-transparent native backing before enabling Win11 Mica / Acrylic
        win.setBackgroundColor('#00000000');
        // When switching directly between Mica <-> Acrylic, transition cleanly through 'none'
        // so Windows 11 DWM cleanly tears down the previous backdrop brush.
        if (prev && prev.material !== 'none') {
          win.setBackgroundMaterial('none');
        }
        win.setBackgroundMaterial(target);
        if (apis) {
          apis.dwmExtendFrameFull(getHwnd(win));
        }
      } else if (target === 'acrylic' && apis) {
        // Polarity (Light <-> Dark) changed while Acrylic is active: re-attach cleanly so tint updates
        const hwnd = getHwnd(win);
        apis.dwmExtendFrameFull(hwnd);
        setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE);
        setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW);
      }
    } else {
      setEdgeDwellKeepGlass(false);
      // Windows 10: keep opaque theme-matched native background color for flicker-free Aero Snap & resize
      win.setBackgroundColor(getOpaqueFallbackBg(isDark));
    }

    windowStateMap.set(win, {
      material: target,
      isDark,
      refreshTimer: prev?.refreshTimer ?? null,
      settleTimer: prev?.settleTimer ?? null,
    });
  } catch (err) {
    console.warn('[WindowEffects] Failed to apply official backgroundMaterial:', err);
  }
}

function assertBackdropNonDestructive(
  apis: Win32Apis,
  hwnd: bigint,
  state: AppliedMaterialState
): void {
  setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, state.isDark ? 1 : 0);
  apis.dwmExtendFrameFull(hwnd);
  if (state.material === 'acrylic') {
    setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW);
  } else if (state.material === 'mica') {
    setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_MAINWINDOW);
  }
}

function reattachBackdropAtomic(
  apis: Win32Apis,
  hwnd: bigint,
  state: AppliedMaterialState
): void {
  setDwmUInt32(apis, hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, state.isDark ? 1 : 0);
  apis.dwmExtendFrameFull(hwnd);
  if (state.material === 'acrylic') {
    setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE);
    setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW);
  } else if (state.material === 'mica') {
    setDwmUInt32(apis, hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_MAINWINDOW);
  }
}

/**
 * Strips WS_EX_LAYERED / WS_EX_TRANSPARENT left behind by Electron's setOpacity(0)
 * / setIgnoreMouseEvents(true) after exiting Mini-Window "Hide on Leave", because
 * WS_EX_LAYERED interferes with Windows 11 DWM Acrylic blur during maximize/restore.
 */
export function clearLayeredWindowStyle(win: BrowserWindow): void {
  if (process.platform !== 'win32' || win.isDestroyed()) return;
  const apis = loadWin32Apis();
  if (!apis) return;
  try {
    const hwnd = getHwnd(win);
    const cleared = apis.clearLayeredStyle(hwnd);
    if (cleared) {
      const state = windowStateMap.get(win);
      if (state && state.material !== 'none') {
        reattachBackdropAtomic(apis, hwnd, state);
      }
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Keeps Windows 11 DWM Acrylic/Mica backdrop intact across maximize / unmaximize / restore / snap
 * WITHOUT tearing down DWMSBT_NONE (no transparent flash) and WITHOUT calling DWM mid-animation
 * during Win+Left/Right Aero Snap transitions (which interrupts DWM's snap clone animation and
 * causes a momentary double-window ghost!).
 * - `immediate: true` (ONLY for maximize entry): non-destructively asserts full margins at t=0ms
 *   to prevent WS_MAXIMIZE blackout, then settles quietly at t=280ms.
 * - `immediate: false` (unmaximize / restore / snap / resize): makes ZERO DWM calls during the
 *   ~220ms native Win11 snap/restore animation, settling quietly once at t=280ms (debounced).
 */
export function refreshNativeBackdropAfterStateChange(
  win: BrowserWindow,
  options?: { immediate?: boolean }
): void {
  if (win.isDestroyed() || !supportsNativeBackgroundMaterial()) return;
  const state = windowStateMap.get(win);
  if (!state || state.material === 'none') return;

  // When our native WM_WINDOWPOSCHANGED subclass is active, it already preserves
  // DwmExtendFrameIntoClientArea(-1) synchronously inside the Win32 message with 0ms lag —
  // skip redundant JS-side DWM attribute pokes so native Win+Arrow Snap animations stay seamless!
  if (edgeDwellKeepGlassFn) {
    return;
  }

  if (state.refreshTimer) {
    clearTimeout(state.refreshTimer);
    state.refreshTimer = null;
  }
  if (state.settleTimer) {
    clearTimeout(state.settleTimer);
    state.settleTimer = null;
  }

  const syncNow = () => {
    if (win.isDestroyed()) return;
    const latest = windowStateMap.get(win);
    if (!latest || latest.material === 'none') return;
    const apis = loadWin32Apis();
    if (!apis) return;
    try {
      assertBackdropNonDestructive(apis, getHwnd(win), latest);
    } catch {
      // Non-fatal
    }
  };

  if (options?.immediate) {
    syncNow();
  }

  state.settleTimer = setTimeout(() => {
    state.settleTimer = null;
    syncNow();
  }, 280);
}
