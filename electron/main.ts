import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  powerMonitor,
  protocol,
  screen,
  shell,
  Tray,
} from 'electron';
import { findWallpaperEngineExe, scanAllMedia } from './steamScanner';
import { extractMediaDetails, findProjectJsonPath } from './mediaMetadata';
import { extractMediaEnergyProfile } from './mediaEnergy';
import { getMainStrings, resolveEffectiveLocale } from './i18n';
import { LocalSubtitleEngine } from './subtitleEngine';
import { BackgroundSubtitleWorker } from './bgSubtitleWorker';
import { TitleTranslationIndex } from './titleTranslationIndex';
import { LocalMediaServer } from './localMediaServer';
import { NativeVideoBridge } from './nativeVideo';
import {
  clearLockSecret,
  getLockStatus,
  getPublicSettings,
  loadSettings,
  recordRecentView,
  saveSettings,
  setLockSecret,
  verifyLockSecret,
} from './settingsStore';
import {
  applyWindowMaterial,
  clearLayeredWindowStyle,
  destroyWindowBackdrop,
  getOpaqueFallbackBg,
  initWindowChrome,
  isNativeMaximized,
  isWasdkBackdropAvailable,
  isWindows11OrLater,
  nativeMaximizeWindow,
  nativeRestoreWindow,
  prewarmWindowBackdrop,
  refreshNativeBackdropAfterStateChange,
  resizeWindowBackdrop,
  resolveBackgroundMaterial,
  setNativeVideoActive,
  shutdownWindowBackdrops,
  supportsNativeBackgroundMaterial,
  syncWindowBackground,
  trimCurrentProcessWorkingSet,
} from './windowEffects';
import {
  getAutoStartState,
  migrateElevatedScheduledTaskIfNeeded,
  setAutoStartState,
} from './startupManager';
import { getShortcutArrowHidden, setShortcutArrowHidden } from './shortcutArrow';
import { DesktopBridge } from './desktopBridge';
import { AppUpdater } from './updater';
import {
  AppLocale,
  AppSettings,
  AutoStartState,
  LockMode,
  MaterialLevel,
  MaterialMode,
  SubtitleCue,
  SubtitleModelTier,
  SubtitleSourceLang,
} from './types';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'wpp-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: false,
    },
  },
]);

const MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.ogv': 'video/ogg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
};

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isWindowRevealed = false;
let isQuitting = false;
let isHidingToTray = false;
let sessionUnlocked = false;
let lastRevealedAt = 0;
let lastNormalBounds: Electron.Rectangle | null = null;
let saveBoundsTimer: NodeJS.Timeout | null = null;
let isMiniMode = false;
let preMiniState: {
  bounds: Electron.Rectangle;
  wasMaximized: boolean;
  wasAlwaysOnTop: boolean;
} | null = null;
let lastMiniBounds: Electron.Rectangle | null = null;
let miniAutoHideEnabled = false;
let miniAutoHidden = false;
let miniLayeredActive = false;
let miniInteracting = false;
let miniAutoHideTimer: NodeJS.Timeout | null = null;
let miniHoverTimer: NodeJS.Timeout | null = null;
let lastMiniHoverSent: boolean | null = null;
let miniLastMoveAt = 0;
let needsBackdropSettleAfterMove = false;
let wakeWatcher: fs.FSWatcher | null = null;
const isSilentLaunch = process.argv.includes('--silent');
const allowedRoots = new Set<string>();
const desktopBridge = new DesktopBridge();
const subtitleEngine = new LocalSubtitleEngine();
const titleTranslationIndex = new TitleTranslationIndex(subtitleEngine);
const localMediaServer = new LocalMediaServer(MIME_MAP, isPathAllowed);
const nativeVideoBridge = new NativeVideoBridge();
let lastScannedTitles: string[] = [];
let lastScannedVideos: Array<{ filePath: string; title: string }> = [];
let isViewingMedia = false;
let appUpdater: AppUpdater | null = null;

const bgSubtitleWorker = new BackgroundSubtitleWorker(subtitleEngine, {
  isWindowVisible: () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()),
  onStatus: (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('subtitle:bgStatusChanged', status);
    }
  },
  onCacheUpdated: () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const sub = subtitleEngine.getCacheStats();
      const titles = titleTranslationIndex.getCacheStats();
      mainWindow.webContents.send('subtitle:cacheUpdated', {
        count: sub.count + titles.count,
        totalBytes: sub.totalBytes + titles.totalBytes,
      });
    }
  },
});

function syncBgSubtitleWorker(forceRestart = false): void {
  const s = loadSettings();
  const enabled = Boolean(s.onboardingCompleted && s.backgroundSubtitleGen);
  const targetLang = resolveEffectiveLocale(s.translationLanguage, app.getLocale());
  bgSubtitleWorker.reconfigure(
    {
      enabled,
      paused: isViewingMedia,
      sourceLang: s.subtitleSourceLang || 'auto',
      targetLang,
      videos: lastScannedVideos,
    },
    forceRestart
  );
}
let activeHotkeyAccelerator = '';
let isRecordingHotkey = false;

function unregisterActiveHotkey(): void {
  if (activeHotkeyAccelerator) {
    try {
      globalShortcut.unregister(activeHotkeyAccelerator);
    } catch {
      // Ignore invalid/already unregistered accelerator
    }
    activeHotkeyAccelerator = '';
  }
}

function applyGlobalHotkey(accelerator: string): boolean {
  unregisterActiveHotkey();
  if (!accelerator || isRecordingHotkey) return true;
  try {
    const ok = globalShortcut.register(accelerator, () => {
      desktopBridge.toggleLinked();
    });
    if (ok) {
      activeHotkeyAccelerator = accelerator;
    }
    return ok;
  } catch {
    return false;
  }
}

function updateAllowedRoots(workshopPaths: string[], customFolders: string[]): void {
  allowedRoots.clear();
  for (const p of [...workshopPaths, ...customFolders]) {
    allowedRoots.add(path.resolve(p).toLowerCase());
  }
}

function isPathAllowed(filePath: string): boolean {
  const resolved = path.resolve(filePath).toLowerCase();
  for (const root of allowedRoots) {
    if (resolved === root || resolved.startsWith(root + path.sep)) {
      return true;
    }
  }
  return false;
}

function registerMediaProtocol(): void {
  protocol.handle('wpp-media', async (request) => {
    try {
      const url = new URL(request.url);
      const rawPath = url.searchParams.get('path');
      if (!rawPath) return new Response('Missing path', { status: 400 });

      const resolved = path.resolve(rawPath);
      if (!isPathAllowed(resolved)) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(resolved)) {
        return new Response('Not found', { status: 404 });
      }

      const stat = fs.statSync(resolved);
      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_MAP[ext] || 'application/octet-stream';
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;

          if (start >= stat.size || start > end) {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${stat.size}` },
            });
          }

          const chunkSize = end - start + 1;
          const nodeStream = fs.createReadStream(resolved, {
            start,
            end,
            highWaterMark: 512 * 1024,
          });
          const onAbort = () => {
            if (!nodeStream.destroyed) nodeStream.destroy();
          };
          request.signal.addEventListener('abort', onAbort, { once: true });
          nodeStream.once('close', () => request.signal.removeEventListener('abort', onAbort));
          nodeStream.on('error', () => {
            if (!nodeStream.destroyed) nodeStream.destroy();
          });
          const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;

          return new Response(webStream, {
            status: 206,
            headers: {
              'Content-Type': contentType,
              'Content-Length': String(chunkSize),
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'private, max-age=3600',
            },
          });
        }
      }

      const nodeStream = fs.createReadStream(resolved, { highWaterMark: 512 * 1024 });
      const onAbort = () => {
        if (!nodeStream.destroyed) nodeStream.destroy();
      };
      request.signal.addEventListener('abort', onAbort, { once: true });
      nodeStream.once('close', () => request.signal.removeEventListener('abort', onAbort));
      nodeStream.on('error', () => {
        if (!nodeStream.destroyed) nodeStream.destroy();
      });
      const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(stat.size),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, max-age=3600',
        },
      });
    } catch (err) {
      console.error('[wpp-media] Protocol error:', err);
      return new Response('Internal error', { status: 500 });
    }
  });
}

function resolveIsDark(mode: AppSettings['appearanceMode']): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return nativeTheme.shouldUseDarkColors;
}

function getIconPath(): string {
  const raw = path.join(__dirname, '..', 'build', 'icon.ico');
  const unpacked = raw.replace('app.asar', 'app.asar.unpacked');
  return fs.existsSync(unpacked) ? unpacked : raw;
}

function getBlankIconPath(): string {
  const raw = path.join(__dirname, '..', 'build', 'blank.ico');
  const unpacked = raw.replace('app.asar', 'app.asar.unpacked');
  return fs.existsSync(unpacked) ? unpacked : raw;
}

function revealMainWindow(options?: { maximize?: boolean }): void {
  lastRevealedAt = Date.now();
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow(true);
    return;
  }

  const win = mainWindow;
  const settings = loadSettings();
  const isDark = resolveIsDark(settings.appearanceMode);

  // Clicking tray / waking app always disables mini auto-hide and restores taskbar visibility
  stopMiniAutoHideLoop(false);
  win.setSkipTaskbar(false);
  if (miniLayeredActive) {
    win.setIgnoreMouseEvents(false);
    try {
      win.setOpacity(1);
    } catch {
      // Ignore
    }
    clearLayeredWindowStyle(win);
    miniLayeredActive = false;
  }
  if (win.isMinimized()) {
    win.restore();
  }

  if (!isWindowRevealed) {
    // Pre-apply chrome & native Acrylic/Mica BEFORE win.show() without toggling WS_EX_LAYERED
    // (stripping WS_EX_LAYERED on a visible window causes Windows DWM to flash white WM_ERASEBKGND!).
    isWindowRevealed = true;
    initWindowChrome(win, isDark);
    prewarmWindowBackdrop(win, settings.materialMode, settings.materialLevel, isDark);
    applyWindowMaterial(win, settings.materialMode, settings.materialLevel, isDark);
    if (!win.isVisible()) {
      win.show();
    }
    if (options?.maximize && !isNativeMaximized(win)) {
      maximizeMainWindow();
    }
    win.focus();
    desktopBridge.requestSync();
    return;
  }

  if (!win.isVisible()) {
    win.show();
  }
  if (options?.maximize && !isNativeMaximized(win)) {
    maximizeMainWindow();
  }
  win.focus();
  desktopBridge.requestSync();
}

function hideToTray(): void {
  persistWindowBoundsNow();
  ensureTray();
  const settings = loadSettings();
  if (settings.lockTrigger === 'window') {
    sessionUnlocked = false;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;

  // Destroy BrowserWindow completely so Chromium frees Renderer + GPU RAM (~450MB -> ~45MB)
  // AND immediately release idle AI servers (~2-3GB -> 0MB) while keeping Tray,
  // globalShortcut, and wpp-desktop-helper.exe 100% alive for desktop hide features.
  isHidingToTray = true;
  isViewingMedia = false;
  stopMiniHoverPoll();
  const win = mainWindow;
  mainWindow = null;
  isWindowRevealed = false;
  try {
    nativeVideoBridge.destroy();
    destroyWindowBackdrop(win);
    win.destroy();
  } finally {
    isHidingToTray = false;
  }
  bgSubtitleWorker.stop();
  subtitleEngine.shutdownNow();
  // Re-arm main-process idle subtitle worker so uncached videos still finish quietly in Tray
  // when the computer is idle (if all videos are already cached, zero AI servers will start!)
  syncBgSubtitleWorker(true);
  setTimeout(() => {
    if (!mainWindow) {
      trimCurrentProcessWorkingSet();
    }
  }, 600);
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const locale = resolveEffectiveLocale(loadSettings().language, app.getLocale());
  const t = getMainStrings(locale);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: t.showWindow,
      click: () => revealMainWindow(),
    },
    { type: 'separator' },
    {
      label: t.toggleHide,
      click: () => desktopBridge.toggleLinked(),
    },
    {
      label: t.desktopIcons,
      click: () => {
        const cur = desktopBridge.getState();
        desktopBridge.setDesktopHidden(!cur.desktopHidden);
      },
    },
    {
      label: t.taskbar,
      click: () => {
        const cur = desktopBridge.getState();
        desktopBridge.setTaskbarHidden(!cur.taskbarHidden);
      },
    },
    { type: 'separator' },
    {
      label: t.quit,
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function ensureTray(): void {
  if (tray) return;
  const iconPath = getIconPath();
  const icon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty();

  tray = new Tray(icon);
  tray.setToolTip('Wallpaper++');
  rebuildTrayMenu();
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      revealMainWindow();
      return;
    }
    if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
      // Guard against double-click firing click twice (which flashed open -> hide -> open)
      if (Date.now() - lastRevealedAt > 650) {
        hideToTray();
      }
    } else {
      revealMainWindow();
    }
  });
  tray.on('double-click', () => revealMainWindow());
}

function isWorkAreaFilled(win: BrowserWindow): boolean {
  const b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  return b.width >= wa.width - 16 && b.height >= wa.height - 16;
}

function getSafeNormalBounds(preferred?: Electron.Rectangle | null): Electron.Rectangle {
  const fallbackRef =
    mainWindow && !mainWindow.isDestroyed()
      ? screen.getDisplayMatching(mainWindow.getBounds()).workArea
      : screen.getPrimaryDisplay().workArea;
  const src = preferred || lastNormalBounds;
  if (src) {
    const wa = screen.getDisplayMatching(src).workArea;
    const maxW = Math.max(840, wa.width - 48);
    const maxH = Math.max(520, wa.height - 48);
    const width = Math.max(840, Math.min(Math.round(src.width), maxW));
    const height = Math.max(520, Math.min(Math.round(src.height), maxH));
    const minX = wa.x + 16;
    const maxX = Math.max(minX, wa.x + wa.width - width - 16);
    const minY = wa.y + 24;
    const maxY = Math.max(minY, wa.y + wa.height - height - 16);
    const x = Math.max(minX, Math.min(Math.round(src.x), maxX));
    const y = Math.max(minY, Math.min(Math.round(src.y), maxY));
    return { x, y, width, height };
  }
  const width = Math.max(840, Math.min(1180, fallbackRef.width - 64));
  const height = Math.max(520, Math.min(760, fallbackRef.height - 64));
  return {
    x: Math.round(fallbackRef.x + (fallbackRef.width - width) / 2),
    y: Math.round(fallbackRef.y + (fallbackRef.height - height) / 2),
    width,
    height,
  };
}

function captureNormalBoundsIfValid(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (isMiniMode) {
    const b = mainWindow.getBounds();
    if (b.width >= 260 && b.height >= 150) {
      lastMiniBounds = { ...b };
      miniLastMoveAt = Date.now();
    }
    return;
  }
  if (isNativeMaximized(mainWindow) || mainWindow.isFullScreen()) return;
  if (isWorkAreaFilled(mainWindow)) return;
  const b = mainWindow.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  // Don't overwrite normal bounds with a Windows Aero-snapped half-height/full-height strip
  if (b.height >= wa.height - 16 && b.width <= wa.width * 0.6) return;
  if (b.width >= 840 && b.height >= 520) {
    lastNormalBounds = { ...b };
  }
}

function persistWindowBoundsNow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (isMiniMode) {
    const restored = getSafeNormalBounds(preMiniState?.bounds || lastNormalBounds);
    saveSettings({
      windowBounds: {
        x: restored.x,
        y: restored.y,
        width: Math.max(840, restored.width),
        height: Math.max(520, restored.height),
        isMaximized: Boolean(preMiniState?.wasMaximized),
      },
    });
    return;
  }
  const isMax = isNativeMaximized(mainWindow);
  const curBounds =
    isMax || isWorkAreaFilled(mainWindow)
      ? getSafeNormalBounds(lastNormalBounds)
      : mainWindow.getBounds();
  saveSettings({
    windowBounds: {
      x: curBounds.x,
      y: curBounds.y,
      width: Math.max(840, curBounds.width),
      height: Math.max(520, curBounds.height),
      isMaximized: isMax,
    },
  });
}

function stopMiniHoverPoll(): void {
  if (miniHoverTimer) {
    clearInterval(miniHoverTimer);
    miniHoverTimer = null;
  }
  lastMiniHoverSent = null;
}

function startMiniHoverPoll(): void {
  stopMiniHoverPoll();
  if (!mainWindow || mainWindow.isDestroyed() || !isMiniMode) return;
  // OS-level cursor bounds check is immune to Chromium's spurious mouseleave when
  // moving from HTCLIENT (bottom) into -webkit-app-region: drag HTCAPTION (.mini-topbar).
  miniHoverTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !isMiniMode) {
      stopMiniHoverPoll();
      return;
    }
    const b = mainWindow.getBounds();
    const pt = screen.getCursorScreenPoint();
    const inside =
      !miniAutoHidden &&
      pt.x >= b.x &&
      pt.x <= b.x + b.width &&
      pt.y >= b.y &&
      pt.y <= b.y + b.height;
    if (inside !== lastMiniHoverSent) {
      lastMiniHoverSent = inside;
      try {
        mainWindow.webContents.send('window:miniHoverChanged', inside);
      } catch {
        // Ignore
      }
    }
  }, 60);
}

function stopMiniAutoHideLoop(restoreVisibility = true): void {
  if (miniAutoHideTimer) {
    clearInterval(miniAutoHideTimer);
    miniAutoHideTimer = null;
  }
  miniAutoHideEnabled = false;
  miniAutoHidden = false;
  miniInteracting = false;

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (restoreVisibility) {
      mainWindow.setSkipTaskbar(false);
      if (miniLayeredActive) {
        mainWindow.setIgnoreMouseEvents(false);
        try {
          mainWindow.setOpacity(1);
        } catch {
          // Ignore
        }
        clearLayeredWindowStyle(mainWindow);
        miniLayeredActive = false;
      }
      if (!mainWindow.isVisible()) {
        mainWindow.showInactive();
      }
    }
    try {
      mainWindow.webContents.send('window:miniAutoHideChanged', false);
      mainWindow.webContents.send('window:miniAutoHiddenChanged', false);
    } catch {
      // Ignore
    }
  }
}

function setMiniAutoHideMode(enabled: boolean): boolean {
  if (!mainWindow || mainWindow.isDestroyed() || !isMiniMode) {
    stopMiniAutoHideLoop(true);
    return false;
  }

  if (!enabled) {
    stopMiniAutoHideLoop(true);
    return false;
  }

  miniAutoHideEnabled = true;
  miniAutoHidden = false;
  // Hide taskbar icon immediately when Mini-Window "Hide on Leave" is active
  mainWindow.setSkipTaskbar(true);

  if (miniAutoHideTimer) {
    clearInterval(miniAutoHideTimer);
  }

  // Use layered opacity(0) + setIgnoreMouseEvents(true) instead of ShowWindow(SW_HIDE/SW_SHOW):
  // 100% invisible & 100% click-through on leave, and 100% instant full-size reappear on enter
  // with ZERO Windows DWM zoom-in animation and ZERO Chromium GPU swapchain rebuild!
  miniAutoHideTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !isMiniMode || !miniAutoHideEnabled) {
      stopMiniAutoHideLoop(false);
      return;
    }

    const refBounds = mainWindow.getBounds();
    const pt = screen.getCursorScreenPoint();
    const inside =
      pt.x >= refBounds.x &&
      pt.x <= refBounds.x + refBounds.width &&
      pt.y >= refBounds.y &&
      pt.y <= refBounds.y + refBounds.height;

    if (!inside && !miniAutoHidden && !miniInteracting && Date.now() - miniLastMoveAt > 260) {
      miniAutoHidden = true;
      miniLayeredActive = true;
      mainWindow.setIgnoreMouseEvents(true);
      try {
        mainWindow.setOpacity(0);
      } catch {
        // Ignore
      }
      try {
        mainWindow.webContents.send('window:miniAutoHiddenChanged', true);
      } catch {
        // Ignore
      }
    } else if (inside && miniAutoHidden) {
      miniAutoHidden = false;
      try {
        mainWindow.setOpacity(1);
      } catch {
        // Ignore
      }
      mainWindow.setIgnoreMouseEvents(false);
      try {
        mainWindow.webContents.send('window:miniAutoHiddenChanged', false);
      } catch {
        // Ignore
      }
    }
  }, 80);

  return true;
}

function getSafeMiniBounds(originBounds?: Electron.Rectangle | null): Electron.Rectangle {
  const refBounds =
    originBounds ||
    (mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : getSafeNormalBounds());
  const wa = screen.getDisplayMatching(refBounds).workArea;
  const width = lastMiniBounds
    ? Math.max(260, Math.min(Math.round(lastMiniBounds.width), wa.width - 32))
    : Math.min(640, Math.max(440, Math.round(wa.width * 0.28)));
  const height = lastMiniBounds
    ? Math.max(150, Math.min(Math.round(lastMiniBounds.height), wa.height - 32))
    : Math.round((width * 9) / 16);

  // Spawn Mini-Window right where the big window currently sits (centered on originBounds)
  const rawX = Math.round(refBounds.x + (refBounds.width - width) / 2);
  const rawY = Math.round(refBounds.y + (refBounds.height - height) / 2);
  const x = Math.max(wa.x + 8, Math.min(wa.x + wa.width - width - 8, rawX));
  const y = Math.max(wa.y + 8, Math.min(wa.y + wa.height - height - 8, rawY));
  return { x, y, width, height };
}

async function setMiniWindowMode(enabled: boolean): Promise<{ enabled: boolean; alwaysOnTop: boolean }> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    isMiniMode = false;
    return { enabled: false, alwaysOnTop: false };
  }
  if (enabled === isMiniMode) {
    return { enabled: isMiniMode, alwaysOnTop: mainWindow.isAlwaysOnTop() };
  }

  if (enabled) {
    if (mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
    }
    const currentBigBounds = mainWindow.getBounds();
    const wasMax = isNativeMaximized(mainWindow) || isWorkAreaFilled(mainWindow);
    if (!wasMax) {
      captureNormalBoundsIfValid();
    }
    preMiniState = {
      bounds: getSafeNormalBounds(lastNormalBounds),
      wasMaximized: wasMax,
      wasAlwaysOnTop: mainWindow.isAlwaysOnTop(),
    };
    isMiniMode = true;
    if (isNativeMaximized(mainWindow)) {
      nativeRestoreWindow(mainWindow);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    if (!mainWindow || mainWindow.isDestroyed()) {
      isMiniMode = false;
      return { enabled: false, alwaysOnTop: false };
    }
    mainWindow.setMaximizable(false);
    mainWindow.setMinimumSize(260, 150);
    mainWindow.setBounds(getSafeMiniBounds(currentBigBounds));
    mainWindow.setAlwaysOnTop(true, 'floating');
    startMiniHoverPoll();
    return { enabled: true, alwaysOnTop: true };
  }

  // Exit Mini-Window -> restore normal player bounds, taskbar icon & previous Always-on-Top state
  stopMiniHoverPoll();
  stopMiniAutoHideLoop(true);
  isMiniMode = false;
  mainWindow.setSkipTaskbar(false);
  if (miniLayeredActive) {
    mainWindow.setIgnoreMouseEvents(false);
    try {
      mainWindow.setOpacity(1);
    } catch {
      // Ignore
    }
    clearLayeredWindowStyle(mainWindow);
    miniLayeredActive = false;
  }
  mainWindow.setMaximizable(true);
  mainWindow.setMinimumSize(840, 520);
  const restoreTop = Boolean(preMiniState?.wasAlwaysOnTop);
  const restoreBounds = getSafeNormalBounds(preMiniState?.bounds || lastNormalBounds);
  const shouldMaximize = Boolean(preMiniState?.wasMaximized);
  preMiniState = null;

  mainWindow.setAlwaysOnTop(restoreTop, 'floating');
  mainWindow.setBounds(restoreBounds);
  if (shouldMaximize) {
    nativeMaximizeWindow(mainWindow);
  }
  refreshNativeBackdropAfterStateChange(mainWindow, { immediate: shouldMaximize });
  return { enabled: false, alwaysOnTop: restoreTop };
}

function schedulePersistBounds(): void {
  if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
  saveBoundsTimer = setTimeout(() => {
    saveBoundsTimer = null;
    persistWindowBoundsNow();
  }, 350);
}

function maximizeMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  captureNormalBoundsIfValid();
  if (!isNativeMaximized(mainWindow)) {
    nativeMaximizeWindow(mainWindow);
  }
}

function restoreMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const target = getSafeNormalBounds(lastNormalBounds);
  if (isNativeMaximized(mainWindow)) {
    nativeRestoreWindow(mainWindow);
  }
  // Safety net only if window was NOT WS_MAXIMIZE yet filled workArea
  setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed() || isNativeMaximized(mainWindow)) return;
    if (isWorkAreaFilled(mainWindow)) {
      mainWindow.setBounds(target);
    }
  }, 80);
  schedulePersistBounds();
}

function toggleMaximizeMainWindow(): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (isNativeMaximized(mainWindow) || isWorkAreaFilled(mainWindow)) {
    restoreMainWindow();
    return false;
  }
  maximizeMainWindow();
  return true;
}

function createWindow(showOnReady = true): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (showOnReady) revealMainWindow();
    return;
  }
  const iconPath = getIconPath();
  const settings = loadSettings();
  isWindowRevealed = false;

  const savedBounds = settings.windowBounds;
  const initWidth = Math.max(840, Math.round(savedBounds?.width || 1180));
  const initHeight = Math.max(520, Math.round(savedBounds?.height || 760));
  let initX: number | undefined;
  let initY: number | undefined;
  if (typeof savedBounds?.x === 'number' && typeof savedBounds?.y === 'number') {
    const sx = Math.round(savedBounds.x);
    const sy = Math.round(savedBounds.y);
    const visibleOnAnyDisplay = screen.getAllDisplays().some((d) => {
      const wa = d.workArea;
      return sx + initWidth >= wa.x + 80 && sx <= wa.x + wa.width - 80 && sy >= wa.y - 20 && sy <= wa.y + wa.height - 60;
    });
    if (visibleOnAnyDisplay) {
      initX = sx;
      initY = sy;
    }
  }
  const shouldStartMaximized = Boolean(savedBounds?.isMaximized);

  const isDarkInit = resolveIsDark(settings.appearanceMode);
  const supportsBackdrop = supportsNativeBackgroundMaterial();
  const useWasdkBackdrop = supportsBackdrop && isWasdkBackdropAvailable();
  const initBgMaterial = resolveBackgroundMaterial(settings.materialMode);

  mainWindow = new BrowserWindow({
    width: initWidth,
    height: initHeight,
    x: initX,
    y: initY,
    minWidth: 840,
    minHeight: 520,
    frame: false,
    transparent: false,
    thickFrame: true,
    roundedCorners: isWindows11OrLater(),
    autoHideMenuBar: true,
    backgroundColor:
      supportsBackdrop && initBgMaterial !== 'none'
        ? '#00000000'
        : getOpaqueFallbackBg(isDarkInit),
    ...(!useWasdkBackdrop && supportsBackdrop && initBgMaterial !== 'none'
      ? { backgroundMaterial: initBgMaterial }
      : {}),
    show: false,
    skipTaskbar: !showOnReady,
    title: 'Wallpaper++',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setMenu(null);
  lastNormalBounds = mainWindow.getBounds();
  // Pre-apply Win11 dark border, rounded corners, and DWM Acrylic/Mica while still hidden
  prewarmWindowBackdrop(mainWindow, settings.materialMode, settings.materialLevel, isDarkInit);

  // Mouse side back button (XButton1) -> Navigate back
  mainWindow.on('app-command', (_evt, cmd) => {
    if (cmd === 'browser-backward') {
      mainWindow?.webContents.send('app:navigateBack');
    }
  });

  if (!showOnReady || settings.closeToTray) {
    ensureTray();
  }

  let readyToShowFired = false;
  let rendererPainted = false;
  let revealFallbackTimer: NodeJS.Timeout | null = null;
  let initialRevealDone = false;

  const tryInitialReveal = () => {
    if (initialRevealDone || !mainWindow || mainWindow.isDestroyed()) return;
    initialRevealDone = true;
    if (revealFallbackTimer) {
      clearTimeout(revealFallbackTimer);
      revealFallbackTimer = null;
    }
    if (showOnReady) {
      revealMainWindow({ maximize: shouldStartMaximized });
    } else {
      ensureTray();
    }
  };

  const onRendererReady = (evt: Electron.IpcMainEvent) => {
    if (!mainWindow || mainWindow.isDestroyed() || evt.sender !== mainWindow.webContents) return;
    rendererPainted = true;
    if (readyToShowFired) {
      tryInitialReveal();
    }
  };
  ipcMain.on('window:rendererReady', onRendererReady);
  mainWindow.once('closed', () => {
    ipcMain.removeListener('window:rendererReady', onRendererReady);
    if (revealFallbackTimer) {
      clearTimeout(revealFallbackTimer);
      revealFallbackTimer = null;
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    readyToShowFired = true;
    if (!showOnReady) {
      ensureTray();
      return;
    }
    if (rendererPainted) {
      tryInitialReveal();
    } else {
      // Wait for React bootReady + initial media scan + first real UI paint (safe 1200ms ceiling)
      revealFallbackTimer = setTimeout(() => {
        tryInitialReveal();
      }, 1200);
    }
  });

  mainWindow.on('close', (e) => {
    persistWindowBoundsNow();
    if (!isQuitting && !isHidingToTray && loadSettings().closeToTray) {
      e.preventDefault();
      hideToTray();
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      nativeVideoBridge.destroy();
      destroyWindowBackdrop(mainWindow);
    }
  });

  mainWindow.on('closed', () => {
    if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
    saveBoundsTimer = null;
    stopMiniHoverPoll();
    if (miniAutoHideTimer) clearInterval(miniAutoHideTimer);
    miniAutoHideTimer = null;
    miniAutoHideEnabled = false;
    miniAutoHidden = false;
    miniLayeredActive = false;
    miniInteracting = false;
    needsBackdropSettleAfterMove = false;
    isMiniMode = false;
    preMiniState = null;
    mainWindow = null;
    isWindowRevealed = false;
  });

  mainWindow.on('maximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    needsBackdropSettleAfterMove = false;
    refreshNativeBackdropAfterStateChange(mainWindow, { immediate: true });
    schedulePersistBounds();
    mainWindow.webContents.send('window:maximizeChanged', true);
  });
  mainWindow.on('unmaximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    needsBackdropSettleAfterMove = true;
    refreshNativeBackdropAfterStateChange(mainWindow, { immediate: false });
    schedulePersistBounds();
    mainWindow.webContents.send('window:maximizeChanged', false);
  });
  mainWindow.on('restore', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    needsBackdropSettleAfterMove = false;
    refreshNativeBackdropAfterStateChange(mainWindow, { immediate: false });
    mainWindow.webContents.send('window:maximizeChanged', isNativeMaximized(mainWindow));
  });
  // Electron resets the compositor background during the native fullscreen
  // transition. Reapply it after the event, using the current playback/material state.
  const playerWindow = mainWindow;
  const restoreBackground = () => setImmediate(() => syncWindowBackground(playerWindow));
  mainWindow.on('enter-full-screen', restoreBackground);
  mainWindow.on('leave-full-screen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    restoreBackground();
    refreshNativeBackdropAfterStateChange(mainWindow, { immediate: false });
  });
  mainWindow.on('moved', () => {
    if (mainWindow && isWindowRevealed && !isNativeMaximized(mainWindow)) {
      if (needsBackdropSettleAfterMove) {
        needsBackdropSettleAfterMove = false;
        refreshNativeBackdropAfterStateChange(mainWindow, { immediate: false });
      }
      captureNormalBoundsIfValid();
      schedulePersistBounds();
    }
  });
  mainWindow.on('resize', () => {
    if (!mainWindow || mainWindow.isDestroyed() || !isWindowRevealed) return;
    resizeWindowBackdrop(mainWindow);
  });
  // On resize completion, persist bounds and settle DWM Acrylic cleanly after native animations finish
  mainWindow.on('resized', () => {
    if (!mainWindow || mainWindow.isDestroyed() || !isWindowRevealed) return;
    needsBackdropSettleAfterMove = false;
    refreshNativeBackdropAfterStateChange(mainWindow, { immediate: false });
    if (!isNativeMaximized(mainWindow)) {
      captureNormalBoundsIfValid();
      schedulePersistBounds();
    }
  });
  mainWindow.on('focus', () => {
    if (!mainWindow || mainWindow.isDestroyed() || !isWindowRevealed) return;
    resizeWindowBackdrop(mainWindow);
    mainWindow.webContents.send('window:focusChanged', true);
    desktopBridge.requestSync();
  });
  mainWindow.on('blur', () => {
    if (!mainWindow || mainWindow.isDestroyed() || !isWindowRevealed) return;
    mainWindow.webContents.send('window:focusChanged', false);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  const isTitleIndexingPaused = (): boolean => {
    if (isViewingMedia) return true;
    try {
      return powerMonitor.getSystemIdleTime() < 10;
    } catch {
      return false;
    }
  };

  let lastScanResultCache: ReturnType<typeof scanAllMedia> | null = null;

  const syncScannedTitles = (result: {
    videos: Array<{ filePath: string; title: string }>;
    images: Array<{ title: string }>;
  }) => {
    lastScannedVideos = result.videos
      .filter((v) => Boolean(v.filePath))
      .map((v) => ({ filePath: v.filePath, title: v.title }));
    lastScannedTitles = [
      ...result.videos.map((v) => v.title),
      ...result.images.map((img) => img.title),
    ];
    syncBgSubtitleWorker();
    const current = loadSettings();
    if (!current.backgroundSubtitleGen) {
      titleTranslationIndex.stop();
      return;
    }
    const activeLocale = resolveEffectiveLocale(current.language, app.getLocale());
    titleTranslationIndex.syncLibrary(lastScannedTitles, activeLocale, isTitleIndexingPaused);
  };

  const attachStreamUrls = (result: ReturnType<typeof scanAllMedia>) => {
    for (const v of result.videos) {
      const u = localMediaServer.buildStreamUrl(v.filePath);
      if (u) v.streamUrl = u;
    }
    return result;
  };

  ipcMain.handle('media:getCachedScan', () => {
    return lastScanResultCache ? attachStreamUrls(lastScanResultCache) : null;
  });

  ipcMain.handle('media:scan', () => {
    const settings = loadSettings();
    const result = attachStreamUrls(scanAllMedia(settings.customFolders));
    lastScanResultCache = result;
    updateAllowedRoots(result.workshopPaths, result.customFolders);
    subtitleEngine.pruneDeletedSubtitleCaches();
    syncScannedTitles(result);
    return result;
  });

  ipcMain.handle('media:addFolder', async () => {
    if (!mainWindow) return null;
    const picked = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return null;
    }
    const chosen = path.resolve(picked.filePaths[0]);
    const current = loadSettings();
    const existing = new Set(current.customFolders.map((f) => path.resolve(f).toLowerCase()));
    const nextFolders = existing.has(chosen.toLowerCase())
      ? current.customFolders
      : [...current.customFolders, chosen];
    saveSettings({ customFolders: nextFolders });
    const result = attachStreamUrls(scanAllMedia(nextFolders));
    lastScanResultCache = result;
    updateAllowedRoots(result.workshopPaths, result.customFolders);
    syncScannedTitles(result);
    return result;
  });

  ipcMain.handle('media:removeFolder', (_evt, folderPath: string) => {
    const current = loadSettings();
    const target = path.resolve(folderPath).toLowerCase();
    const nextFolders = current.customFolders.filter(
      (f) => path.resolve(f).toLowerCase() !== target
    );
    saveSettings({ customFolders: nextFolders });
    const result = attachStreamUrls(scanAllMedia(nextFolders));
    lastScanResultCache = result;
    updateAllowedRoots(result.workshopPaths, result.customFolders);
    syncScannedTitles(result);
    return result;
  });

  ipcMain.handle('settings:get', () => {
    return getPublicSettings();
  });

  ipcMain.handle('settings:update', (_evt, partial: Partial<AppSettings>) => {
    const { lock: _blocked, ...safePartial } = partial;
    const updated = saveSettings(safePartial);
    if (safePartial.desktopControl) {
      desktopBridge.syncConfig(updated.desktopControl);
    }
    if (safePartial.closeToTray) {
      ensureTray();
    }
    if (typeof safePartial.language === 'string') {
      rebuildTrayMenu();
      const nextLocale = resolveEffectiveLocale(updated.language, app.getLocale());
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('search:titleTranslationsReplaced', {
          locale: nextLocale,
          entries: titleTranslationIndex.getMapForLocale(nextLocale),
        });
      }
      if (updated.backgroundSubtitleGen && lastScannedTitles.length > 0) {
        titleTranslationIndex.syncLibrary(lastScannedTitles, nextLocale, isTitleIndexingPaused);
      } else {
        titleTranslationIndex.stop();
      }
    }
    if (typeof safePartial.backgroundSubtitleGen === 'boolean') {
      if (updated.backgroundSubtitleGen && lastScannedTitles.length > 0) {
        const activeLocale = resolveEffectiveLocale(updated.language, app.getLocale());
        titleTranslationIndex.syncLibrary(lastScannedTitles, activeLocale, isTitleIndexingPaused);
      } else if (!updated.backgroundSubtitleGen) {
        titleTranslationIndex.stop();
      }
    }
    if (
      safePartial.subtitleModelTier === 'auto' ||
      safePartial.subtitleModelTier === 'quality' ||
      safePartial.subtitleModelTier === 'fast'
    ) {
      subtitleEngine.setPreferredModelTier(safePartial.subtitleModelTier);
    }
    if (
      typeof safePartial.backgroundSubtitleGen === 'boolean' ||
      typeof safePartial.subtitleSourceLang === 'string' ||
      typeof safePartial.translationLanguage === 'string' ||
      typeof safePartial.subtitleModelTier === 'string' ||
      typeof safePartial.onboardingCompleted === 'boolean'
    ) {
      syncBgSubtitleWorker();
    }
    return getPublicSettings();
  });

  // Offline Whisper + Qwen2.5 Subtitle & Translation IPC
  ipcMain.handle('subtitle:getStatus', () => subtitleEngine.getStatus());
  ipcMain.handle('subtitle:getBgStatus', () => bgSubtitleWorker.getStatus());
  ipcMain.handle('subtitle:getModelInfo', () => subtitleEngine.getModelInfo());
  ipcMain.handle('subtitle:setModelTier', (_evt, tier: SubtitleModelTier) => {
    const safeTier: SubtitleModelTier =
      tier === 'quality' || tier === 'fast' ? tier : 'auto';
    saveSettings({ subtitleModelTier: safeTier });
    const info = subtitleEngine.setPreferredModelTier(safeTier);
    syncBgSubtitleWorker(true);
    return info;
  });
  ipcMain.handle('subtitle:downloadQualityModels', async () => {
    const res = await subtitleEngine.downloadQualityModels();
    if (res?.ok) syncBgSubtitleWorker(true);
    return res;
  });
  ipcMain.handle('subtitle:cancelQualityModelsDownload', () => {
    subtitleEngine.cancelQualityDownload();
  });
  ipcMain.handle('subtitle:deleteQualityModels', () => {
    const info = subtitleEngine.deleteQualityModels();
    syncBgSubtitleWorker(true);
    return info;
  });
  ipcMain.handle('system:getIdleTime', () => {
    try {
      return powerMonitor.getSystemIdleTime();
    } catch {
      return 0;
    }
  });
  ipcMain.handle('subtitle:getCacheStats', () => {
    const sub = subtitleEngine.getCacheStats();
    const titles = titleTranslationIndex.getCacheStats();
    return {
      count: sub.count + titles.count,
      totalBytes: sub.totalBytes + titles.totalBytes,
    };
  });
  ipcMain.handle('subtitle:clearCache', () => {
    bgSubtitleWorker.stop();
    const sub = subtitleEngine.clearAllCaches();
    const titles = titleTranslationIndex.clear();
    const activeLocale = resolveEffectiveLocale(loadSettings().language, app.getLocale());
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('search:titleTranslationsReplaced', {
        locale: activeLocale,
        entries: {},
      });
    }
    syncBgSubtitleWorker(true);
    return {
      removed: sub.removed + titles.removed,
      freedBytes: sub.freedBytes + titles.freedBytes,
    };
  });
  ipcMain.handle(
    'subtitle:deleteCache',
    (
      _evt,
      payload: {
        filePath: string;
        sourceLang: SubtitleSourceLang;
        targetLang: AppLocale;
      }
    ) =>
      subtitleEngine.deleteCachedSubtitles(
        payload.filePath,
        payload.sourceLang,
        payload.targetLang
      )
  );
  ipcMain.handle('subtitle:start', (_evt, needTranslate: boolean) =>
    subtitleEngine.ensureStarted(Boolean(needTranslate))
  );
  ipcMain.handle('subtitle:stop', () => {
    // Release AI engines automatically after 15s of inactivity so idle RAM drops to 0 MB
    subtitleEngine.scheduleIdleShutdown(15 * 1000);
  });
  ipcMain.handle(
    'subtitle:loadCache',
    (
      _evt,
      payload: {
        filePath: string;
        sourceLang: SubtitleSourceLang;
        targetLang: AppLocale;
      }
    ) => {
      if (!payload?.filePath) return null;
      const resolved = path.resolve(payload.filePath);
      if (!isPathAllowed(resolved)) return null;
      return subtitleEngine.loadCachedSubtitles(resolved, payload.sourceLang, payload.targetLang);
    }
  );
  ipcMain.handle(
    'subtitle:saveCache',
    (
      _evt,
      payload: {
        filePath: string;
        sourceLang: SubtitleSourceLang;
        targetLang: AppLocale;
        cues: SubtitleCue[];
        complete: boolean;
        translatedComplete?: boolean;
      }
    ) => {
      if (!payload?.filePath) return false;
      const resolved = path.resolve(payload.filePath);
      if (!isPathAllowed(resolved)) return false;
      return subtitleEngine.saveCachedSubtitles(
        resolved,
        payload.sourceLang,
        payload.targetLang,
        Array.isArray(payload.cues) ? payload.cues : [],
        Boolean(payload.complete),
        Boolean(payload.translatedComplete)
      );
    }
  );
  ipcMain.handle('subtitle:prepareAudio', (_evt, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath) return { ok: false, windows: [] };
    const resolved = path.resolve(filePath);
    if (!isPathAllowed(resolved)) return { ok: false, windows: [] };
    return subtitleEngine.prepareAudioSession(resolved, false);
  });
  ipcMain.handle('subtitle:releaseAudio', (_evt, sessionId: string) => {
    if (typeof sessionId === 'string' && sessionId) {
      subtitleEngine.releaseAudioSession(sessionId);
    }
  });
  ipcMain.handle(
    'subtitle:transcribeChunk',
    (
      _evt,
      payload: {
        filePath?: string;
        wavBytes?: Uint8Array;
        sessionId?: string;
        windowIndex?: number;
        startSec: number;
        endSec: number;
        sourceLang: SubtitleSourceLang;
        targetLang: AppLocale;
        needTranslate: boolean;
        prompt?: string;
      }
    ) => {
      return subtitleEngine.transcribeChunk({
        filePath: payload.filePath,
        wavBytes: payload.wavBytes,
        sessionId: payload.sessionId,
        windowIndex: payload.windowIndex,
        startSec: Number(payload.startSec) || 0,
        endSec: Number(payload.endSec) || 0,
        sourceLang: payload.sourceLang || 'auto',
        targetLang: payload.targetLang || 'zh-CN',
        needTranslate: Boolean(payload.needTranslate),
        prompt: typeof payload.prompt === 'string' ? payload.prompt : undefined,
      });
    }
  );
  ipcMain.handle(
    'subtitle:translateText',
    (
      _evt,
      payload: {
        text: string;
        targetLang: AppLocale;
        detectedSourceLang?: string;
      }
    ) => {
      return subtitleEngine.translateText(
        String(payload?.text || ''),
        payload.targetLang || 'zh-CN',
        payload?.detectedSourceLang
      );
    }
  );
  ipcMain.handle(
    'subtitle:translateCues',
    (
      _evt,
      payload: {
        filePath?: string;
        cues: SubtitleCue[];
        targetLang: AppLocale;
        detectedSourceLang?: string;
      }
    ) => {
      return subtitleEngine.translateCues(
        Array.isArray(payload?.cues) ? payload.cues : [],
        payload?.targetLang || 'zh-CN',
        payload?.detectedSourceLang,
        payload?.filePath
      );
    }
  );

  ipcMain.handle('media:recordView', (_evt, itemId: string) => {
    if (typeof itemId !== 'string' || !itemId) return loadSettings().recentViews;
    return recordRecentView(itemId);
  });

  ipcMain.handle(
    'media:getDetails',
    (_evt, payload: { filePath: string; folderPath: string; workshopId?: string }) => {
      return extractMediaDetails(payload);
    }
  );

  ipcMain.handle('media:getEnergyProfile', (_evt, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath) return null;
    const resolved = path.resolve(filePath);
    if (!isPathAllowed(resolved)) return null;
    return extractMediaEnergyProfile(resolved);
  });

  ipcMain.handle(
    'media:saveAs',
    async (_evt, payload: { filePath: string; defaultName?: string }) => {
      if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
      const src = path.resolve(payload.filePath);
      if (!fs.existsSync(src)) return { ok: false };
      const ext = path.extname(src);
      const fallbackName = path.basename(src);
      const suggested = payload.defaultName
        ? payload.defaultName.endsWith(ext)
          ? payload.defaultName
          : `${payload.defaultName.replace(/[<>:"/\\|?*]+/g, '_')}${ext}`
        : fallbackName;

      const picked = await dialog.showSaveDialog(mainWindow, {
        defaultPath: suggested,
      });
      if (picked.canceled || !picked.filePath) {
        return { ok: false, canceled: true };
      }
      await fs.promises.copyFile(src, picked.filePath);
      return { ok: true, destPath: picked.filePath };
    }
  );

  ipcMain.handle('media:exportBatch', async (_evt, filePaths: string[]) => {
    if (!mainWindow || mainWindow.isDestroyed() || !Array.isArray(filePaths) || filePaths.length === 0) {
      return { ok: false, count: 0 };
    }
    const picked = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, canceled: true, count: 0 };
    }
    const destDir = path.resolve(picked.filePaths[0]);
    let copied = 0;
    for (const raw of filePaths) {
      const src = path.resolve(raw);
      if (!fs.existsSync(src)) continue;
      const parsed = path.parse(src);
      let target = path.join(destDir, parsed.base);
      let suffix = 1;
      while (fs.existsSync(target)) {
        target = path.join(destDir, `${parsed.name} (${suffix})${parsed.ext}`);
        suffix++;
      }
      try {
        await fs.promises.copyFile(src, target);
        copied++;
      } catch {
        // Continue copying remaining items
      }
    }
    return { ok: copied > 0, count: copied, destDir };
  });

  ipcMain.handle('media:openInExplorer', (_evt, filePath: string) => {
    const resolved = path.resolve(filePath);
    if (fs.existsSync(resolved)) {
      shell.showItemInFolder(resolved);
      return true;
    }
    return false;
  });

  ipcMain.handle('media:openInSteam', async (_evt, workshopId: string) => {
    const cleanId = String(workshopId || '').replace(/[^0-9]/g, '');
    if (!cleanId) return false;
    await shell.openExternal(`steam://url/CommunityFilePage/${cleanId}`);
    return true;
  });

  ipcMain.handle(
    'media:openWorkshopSearch',
    async (_evt, payload?: { query?: string; mediaKind?: 'video' | 'image' }) => {
      const q = String(payload?.query || '')
        .trim()
        .slice(0, 200);
      const params = ['appid=431960', 'section=readytouseitems'];
      if (q) {
        params.push(`searchtext=${encodeURIComponent(q)}`, 'browsesort=textsearch');
      }
      if (payload?.mediaKind === 'video') {
        params.push('requiredtags%5B%5D=Video');
      } else if (payload?.mediaKind === 'image') {
        params.push('excludedtags%5B%5D=Video');
      }
      const webUrl = `https://steamcommunity.com/workshop/browse/?${params.join('&')}`;
      try {
        await shell.openExternal(`steam://openurl/${webUrl}`);
        return true;
      } catch {
        try {
          await shell.openExternal(webUrl);
          return true;
        } catch {
          return false;
        }
      }
    }
  );

  ipcMain.handle(
    'media:applyInWallpaperEngine',
    (_evt, payload: { folderPath: string; filePath: string }) => {
      const projPath = findProjectJsonPath(payload.folderPath, payload.filePath);
      if (!projPath) return { ok: false, reason: 'no_project' };
      const exe = findWallpaperEngineExe();
      if (!exe) return { ok: false, reason: 'not_installed' };
      try {
        const child = execFile(exe, ['-control', 'openWallpaper', '-file', projPath], {
          windowsHide: true,
        });
        child.unref();
        return { ok: true };
      } catch {
        return { ok: false, reason: 'launch_failed' };
      }
    }
  );

  ipcMain.handle('lock:getStatus', () => {
    const status = getLockStatus();
    return { ...status, unlocked: !status.enabled || sessionUnlocked };
  });
  ipcMain.handle('lock:set', (_evt, payload: { mode: LockMode; secret: string }) => {
    const status = setLockSecret(payload.mode, payload.secret);
    sessionUnlocked = true;
    return { ...status, unlocked: true };
  });
  ipcMain.handle('lock:verify', (_evt, secret: string) => {
    const ok = verifyLockSecret(secret);
    if (ok) sessionUnlocked = true;
    return ok;
  });
  ipcMain.handle('lock:clear', (_evt, secret: string) => {
    const res = clearLockSecret(secret);
    if (res.ok) sessionUnlocked = true;
    return { ...res, status: { ...res.status, unlocked: true } };
  });

  // Desktop Hide (Veil integration) IPC
  ipcMain.handle('desktop:getVisibility', () => {
    desktopBridge.requestSync();
    return desktopBridge.getState();
  });

  ipcMain.handle('desktop:setDesktopHidden', (_evt, hide: boolean) => {
    desktopBridge.setDesktopHidden(Boolean(hide));
    return desktopBridge.getState();
  });

  ipcMain.handle('desktop:setTaskbarHidden', (_evt, hide: boolean) => {
    desktopBridge.setTaskbarHidden(Boolean(hide));
    return desktopBridge.getState();
  });
  ipcMain.handle('desktop:getShortcutArrowHidden', () => getShortcutArrowHidden());
  ipcMain.handle('desktop:setShortcutArrowHidden', (_evt, hide: boolean) =>
    setShortcutArrowHidden(Boolean(hide), getBlankIconPath())
  );

  ipcMain.handle('desktop:setHotkey', (_evt, rawAccelerator: string) => {
    const accelerator = typeof rawAccelerator === 'string' ? rawAccelerator.trim() : '';
    const current = loadSettings();
    const prevHotkey = current.desktopControl.hotkey || '';

    if (!accelerator) {
      unregisterActiveHotkey();
      saveSettings({
        desktopControl: { ...current.desktopControl, hotkey: '' },
      });
      return { ok: true, hotkey: '' };
    }

    const ok = applyGlobalHotkey(accelerator);
    if (ok) {
      saveSettings({
        desktopControl: { ...current.desktopControl, hotkey: accelerator },
      });
      return { ok: true, hotkey: accelerator };
    }

    // Restore previous hotkey if new one conflicts
    if (prevHotkey && !isRecordingHotkey) {
      applyGlobalHotkey(prevHotkey);
    }
    return { ok: false, hotkey: prevHotkey, conflict: true };
  });

  ipcMain.handle('desktop:setHotkeyRecording', (_evt, recording: boolean) => {
    isRecordingHotkey = Boolean(recording);
    if (isRecordingHotkey) {
      unregisterActiveHotkey();
    } else {
      const saved = loadSettings().desktopControl.hotkey || '';
      if (saved) {
        applyGlobalHotkey(saved);
      }
    }
  });

  ipcMain.handle('system:getLocale', () => app.getLocale());
  ipcMain.handle('system:getTheme', () => ({
    isDark: nativeTheme.shouldUseDarkColors,
    supportsNativeMaterial: supportsNativeBackgroundMaterial(),
    isWindows11: isWindows11OrLater(),
  }));
  ipcMain.handle('system:getAutoStart', () => getAutoStartState());
  ipcMain.handle('system:setAutoStart', (_evt, next: AutoStartState) => setAutoStartState(next));
  ipcMain.handle('system:openExternal', async (_evt, rawUrl: string) => {
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      await shell.openExternal(parsed.toString());
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('app:getVersion', () => app.getVersion());
  ipcMain.handle('update:getState', () =>
    appUpdater
      ? appUpdater.getState()
      : {
          status: 'idle',
          currentVersion: app.getVersion(),
          latestVersion: null,
          releaseNotes: null,
          progress: 0,
          error: null,
        }
  );
  ipcMain.handle('update:check', async () => {
    if (!appUpdater) {
      return {
        status: 'idle',
        currentVersion: app.getVersion(),
        latestVersion: null,
        releaseNotes: null,
        progress: 0,
        error: null,
      };
    }
    return appUpdater.checkForUpdates({ background: false });
  });
  ipcMain.handle('update:install', async () => {
    if (!appUpdater) return { ok: false, error: 'Updater unavailable' };
    return appUpdater.downloadAndInstall({ manual: true });
  });
  ipcMain.handle('update:cancel', () => {
    if (!appUpdater) {
      return {
        status: 'idle',
        currentVersion: app.getVersion(),
        latestVersion: null,
        releaseNotes: null,
        progress: 0,
        error: null,
      };
    }
    return appUpdater.cancelDownload();
  });
  ipcMain.handle('search:getTitleTranslations', () => {
    const settings = loadSettings();
    const activeLocale = resolveEffectiveLocale(settings.language, app.getLocale());
    return {
      locale: activeLocale,
      entries: titleTranslationIndex.getMapForLocale(activeLocale),
    };
  });

  ipcMain.handle('app:setViewingMedia', (_evt, viewing: boolean) => {
    isViewingMedia = Boolean(viewing);
    appUpdater?.setViewingMedia(isViewingMedia);
    syncBgSubtitleWorker();
  });

  ipcMain.handle('nativeVideo:isAvailable', () => nativeVideoBridge.isAvailable());
  ipcMain.handle('nativeVideo:attach', () =>
    mainWindow && !mainWindow.isDestroyed() ? nativeVideoBridge.attach(mainWindow) : false
  );
  ipcMain.handle(
    'nativeVideo:load',
    (
      _evt,
      payload: {
        filePath: string;
        autoplay: boolean;
        loop: boolean;
        rate: number;
        volume: number;
        muted: boolean;
      }
    ) => {
      if (!mainWindow || mainWindow.isDestroyed() || !payload?.filePath) return false;
      const resolved = path.resolve(payload.filePath);
      if (!isPathAllowed(resolved)) return false;
      const loaded = nativeVideoBridge.load(mainWindow, resolved, {
        autoplay: Boolean(payload.autoplay),
        loop: Boolean(payload.loop),
        rate: payload.rate || 1,
        volume: typeof payload.volume === 'number' ? payload.volume : 1,
        muted: Boolean(payload.muted),
      });
      setNativeVideoActive(mainWindow, loaded);
      return loaded;
    }
  );
  ipcMain.handle(
    'nativeVideo:setBounds',
    (
      _evt,
      rect: { x: number; y: number; width: number; height: number; radiusPx: number }
    ) => {
      if (mainWindow && !mainWindow.isDestroyed() && rect) {
        nativeVideoBridge.setBounds(mainWindow, rect);
      }
    }
  );
  ipcMain.handle('nativeVideo:hide', () => {
    nativeVideoBridge.hide();
    if (mainWindow) setNativeVideoActive(mainWindow, false);
  });
  ipcMain.handle('nativeVideo:setTheme', (_evt, isDark: boolean) => {
    nativeVideoBridge.setTheme(Boolean(isDark));
  });
  ipcMain.handle('nativeVideo:isDCompBlurActive', () => nativeVideoBridge.isDCompBlurActive());
  ipcMain.handle(
    'nativeVideo:setBlurStyle',
    (_evt, payload: { blurPx: number; saturate: number }) => {
      if (mainWindow && !mainWindow.isDestroyed() && payload) {
        nativeVideoBridge.setBlurStyle(
          mainWindow,
          Number(payload.blurPx) || 0,
          Number(payload.saturate) || 1
        );
      }
    }
  );
  ipcMain.handle(
    'nativeVideo:setBlurRects',
    (
      _evt,
      rects: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
        radiusPx: number;
        opacity: number;
      }>
    ) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        nativeVideoBridge.setBlurRects(mainWindow, Array.isArray(rects) ? rects : []);
      }
    }
  );
  ipcMain.handle('nativeVideo:play', () => {
    nativeVideoBridge.play();
  });
  ipcMain.handle('nativeVideo:pause', () => {
    nativeVideoBridge.pause();
  });
  ipcMain.handle('nativeVideo:seek', (_evt, timeSec: number) => {
    nativeVideoBridge.seek(timeSec);
  });
  ipcMain.handle('nativeVideo:setRate', (_evt, rate: number) => {
    nativeVideoBridge.setRate(rate);
  });
  ipcMain.handle('nativeVideo:setVolume', (_evt, payload: { volume: number; muted: boolean }) => {
    nativeVideoBridge.setVolume(payload.volume, Boolean(payload.muted));
  });
  ipcMain.handle('nativeVideo:setLoop', (_evt, loop: boolean) => {
    nativeVideoBridge.setLoop(Boolean(loop));
  });
  ipcMain.handle('nativeVideo:getState', () => nativeVideoBridge.getState());
  ipcMain.handle('nativeVideo:setHiddenForModal', (_evt, hidden: boolean) => {
    nativeVideoBridge.setHiddenForModal(Boolean(hidden));
  });
  ipcMain.handle('nativeVideo:grabFrameDataUrl', (_evt, maxWidth?: number) =>
    nativeVideoBridge.grabFrameDataUrl(maxWidth ?? 1024)
  );
  ipcMain.handle('nativeVideo:destroy', () => {
    nativeVideoBridge.destroy();
    if (mainWindow) setNativeVideoActive(mainWindow, false);
  });

  ipcMain.handle(
    'window:applyMaterial',
    (
      _evt,
      payload: {
        mode: MaterialMode;
        level: MaterialLevel;
        isDark: boolean;
        tintRgb?: [number, number, number];
      }
    ) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (!isWindowRevealed) {
          return (
            supportsNativeBackgroundMaterial() &&
            isWasdkBackdropAvailable() &&
            resolveBackgroundMaterial(payload.mode) !== 'none'
          );
        }
        return applyWindowMaterial(
          mainWindow,
          payload.mode,
          payload.level,
          payload.isDark,
          payload.tintRgb
        );
      }
      return false;
    }
  );

  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggleMaximize', () => toggleMaximizeMainWindow());
  ipcMain.handle('window:isMaximized', () =>
    mainWindow && !mainWindow.isDestroyed()
      ? isNativeMaximized(mainWindow) || isWorkAreaFilled(mainWindow)
      : false
  );
  ipcMain.handle('window:setAlwaysOnTop', (_evt, flag: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = Boolean(flag);
    mainWindow.setAlwaysOnTop(next, 'floating');
    return mainWindow.isAlwaysOnTop();
  });
  ipcMain.handle('window:getAlwaysOnTop', () =>
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.isAlwaysOnTop() : false
  );
  ipcMain.handle('window:setMiniMode', (_evt, enabled: boolean) =>
    setMiniWindowMode(Boolean(enabled))
  );
  ipcMain.handle('window:setMiniAutoHide', (_evt, enabled: boolean) =>
    setMiniAutoHideMode(Boolean(enabled))
  );
  ipcMain.handle('window:setMiniInteracting', (_evt, busy: boolean) => {
    miniInteracting = Boolean(busy);
  });
  ipcMain.handle('window:close', () => {
    if (loadSettings().closeToTray) {
      hideToTray();
    } else {
      isQuitting = true;
      mainWindow?.close();
    }
  });
}

function getWakeSignalPath(): string {
  return path.join(app.getPath('userData'), '.wake');
}

function signalExistingInstanceWake(): void {
  try {
    const wakeFile = getWakeSignalPath();
    fs.mkdirSync(path.dirname(wakeFile), { recursive: true });
    fs.writeFileSync(wakeFile, `${Date.now()}\n`, 'utf8');
  } catch {
    // Non-fatal
  }
}

function startWakeFileWatcher(): void {
  if (wakeWatcher) return;
  try {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    let lastHandled = 0;
    wakeWatcher = fs.watch(dir, (_evt, filename) => {
      if (filename !== '.wake') return;
      const now = Date.now();
      if (now - lastHandled < 250) return;
      lastHandled = now;
      revealMainWindow();
    });
    wakeWatcher.on('error', () => {
      // Ignore transient watcher errors
    });
  } catch {
    // Non-fatal
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // Always signal the running instance via a UIPI-proof file touch when launched from a shortcut
  // (covers elevated-vs-standard integrity mismatches after reboot/logout)
  if (!isSilentLaunch) {
    signalExistingInstanceWake();
  }
  app.quit();
} else {
  app.on('second-instance', (_evt, argv) => {
    if (!argv.includes('--silent')) {
      revealMainWindow();
    }
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.wallpaperplusplus.app');
      migrateElevatedScheduledTaskIfNeeded();
    }
    await localMediaServer.start();
    startWakeFileWatcher();
    registerMediaProtocol();
    registerIpcHandlers();

    appUpdater = new AppUpdater({
      getAutoUpdate: () => Boolean(loadSettings().autoUpdate),
      onBeforeInstallQuit: () => {
        isQuitting = true;
      },
      getIconPath,
    });
    appUpdater.onStatusChanged((state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:statusChanged', state);
      }
    });
    appUpdater.startAutoCheckSchedule();

    const initial = loadSettings();
    desktopBridge.start(initial.desktopControl);
    if (initial.desktopControl.hotkey) {
      applyGlobalHotkey(initial.desktopControl.hotkey);
    }
    desktopBridge.onVisibilityChanged((vis) => {
      mainWindow?.webContents.send('desktop:visibilityChanged', vis);
    });
    subtitleEngine.setPreferredModelTier(initial.subtitleModelTier || 'auto');
    subtitleEngine.startOrphanMonitor();
    subtitleEngine.onStatus((st) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('subtitle:statusChanged', st);
      }
    });
    subtitleEngine.onProgress((pr) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('subtitle:progress', pr);
      }
    });
    subtitleEngine.onModelDownload((ev) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('subtitle:modelDownload', ev);
      }
    });
    titleTranslationIndex.onUpdate((locale, entries) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('search:titleTranslationsUpdated', { locale, entries });
      }
    });

    if (isSilentLaunch) {
      // Zero-renderer silent boot: only Tray + Desktop Helper + Global Hotkey run (~25MB RAM)
      ensureTray();
      if (initial.onboardingCompleted && initial.backgroundSubtitleGen) {
        const res = scanAllMedia(initial.customFolders);
        lastScannedVideos = res.videos
          .filter((v) => Boolean(v.filePath))
          .map((v) => ({ filePath: v.filePath, title: v.title }));
        lastScannedTitles = [
          ...res.videos.map((v) => v.title),
          ...res.images.map((img) => img.title),
        ];
        syncBgSubtitleWorker(true);
      }
    } else {
      createWindow(true);
      // On-demand AI startup only: Whisper & Qwen load only when a video actually needs subtitles/translation
      // and shut down automatically after 15s idle so resting RAM stays minimal.
    }

    nativeTheme.on('updated', () => {
      mainWindow?.webContents.send('system:themeChanged', {
        isDark: nativeTheme.shouldUseDarkColors,
      });
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    try {
      wakeWatcher?.close();
      wakeWatcher = null;
    } catch {}
    appUpdater?.applyPendingOnQuit();
    appUpdater?.stop();
    globalShortcut.unregisterAll();
    bgSubtitleWorker.stop();
    titleTranslationIndex.stop();
    subtitleEngine.shutdownNow();
    nativeVideoBridge.destroy();
    localMediaServer.stop();
    desktopBridge.shutdown();
    shutdownWindowBackdrops();
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  app.on('window-all-closed', () => {
    if ((!loadSettings().closeToTray && !isHidingToTray) || isQuitting) {
      app.quit();
    }
  });
}
