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
  protocol,
  screen,
  shell,
  Tray,
} from 'electron';
import { findWallpaperEngineExe, scanAllMedia } from './steamScanner';
import { extractMediaDetails, findProjectJsonPath } from './mediaMetadata';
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
  beginNativeWindowDrag,
  getWindowNumericHwnd,
  hideOverlayWindow,
  initWindowChrome,
  showOverlayBehindWindow,
  syncWin10RoundedCorners,
} from './windowEffects';
import {
  getAutoStartState,
  migrateElevatedScheduledTaskIfNeeded,
  setAutoStartState,
} from './startupManager';
import { getShortcutArrowHidden, setShortcutArrowHidden } from './shortcutArrow';
import { DesktopBridge, WinSnapDirection } from './desktopBridge';
import { AppUpdater } from './updater';
import {
  AppSettings,
  AutoStartState,
  LockMode,
  MaterialLevel,
  MaterialMode,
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
let snapPreviewWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let isWindowRevealed = false;
let isQuitting = false;
let isHidingToTray = false;
let sessionUnlocked = false;
let lastRevealedAt = 0;
let lastNormalBounds: Electron.Rectangle | null = null;
let snapState: 'left' | 'right' | null = null;
let suppressEdgeSnapUntil = 0;
let saveBoundsTimer: NodeJS.Timeout | null = null;
let isNativeDragging = false;
let pendingSnapZone: 'top' | 'left' | 'right' | null = null;
let pendingSnapDisplayId: number | null = null;
let wakeWatcher: fs.FSWatcher | null = null;
const isSilentLaunch = process.argv.includes('--silent');
const allowedRoots = new Set<string>();
const desktopBridge = new DesktopBridge();
let appUpdater: AppUpdater | null = null;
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
          const nodeStream = fs.createReadStream(resolved, { start, end });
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

      const nodeStream = fs.createReadStream(resolved);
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

function revealMainWindow(): void {
  lastRevealedAt = Date.now();
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow(true);
    return;
  }

  const settings = loadSettings();
  const isDark = resolveIsDark(settings.appearanceMode);

  mainWindow.setSkipTaskbar(false);
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!isWindowRevealed) {
    isWindowRevealed = true;
    initWindowChrome(mainWindow, isDark);
    applyWindowMaterial(mainWindow, settings.materialMode, settings.materialLevel, isDark);
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
  desktopBridge.setAppWindowHandle(getWindowNumericHwnd(mainWindow));
  desktopBridge.requestSync();
}

function hideToTray(): void {
  persistWindowBoundsNow();
  hideSnapPreview();
  desktopBridge.setAppWindowHandle(0);
  ensureTray();
  const settings = loadSettings();
  if (settings.lockTrigger === 'window') {
    sessionUnlocked = false;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;

  // Destroy BrowserWindow completely so Chromium frees Renderer + GPU RAM (~200MB -> ~30MB)
  // while keeping Tray, globalShortcut, and wpp-desktop-helper.exe running.
  isHidingToTray = true;
  const win = mainWindow;
  mainWindow = null;
  isWindowRevealed = false;
  try {
    win.destroy();
  } finally {
    isHidingToTray = false;
  }
}

function ensureTray(): void {
  if (tray) return;
  const iconPath = getIconPath();
  const icon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty();

  tray = new Tray(icon);
  tray.setToolTip('Wallpaper++');

  const isZh = app.getLocale().toLowerCase().startsWith('zh');
  const contextMenu = Menu.buildFromTemplate([
    {
      label: isZh ? '显示窗口' : 'Show Window',
      click: () => revealMainWindow(),
    },
    { type: 'separator' },
    {
      label: isZh ? '切换隐藏桌面' : 'Toggle Hide',
      click: () => desktopBridge.toggleLinked(),
    },
    {
      label: isZh ? '桌面图标' : 'Desktop Icons',
      click: () => {
        const cur = desktopBridge.getState();
        desktopBridge.setDesktopHidden(!cur.desktopHidden);
      },
    },
    {
      label: isZh ? '任务栏' : 'Taskbar',
      click: () => {
        const cur = desktopBridge.getState();
        desktopBridge.setTaskbarHidden(!cur.taskbarHidden);
      },
    },
    { type: 'separator' },
    {
      label: isZh ? '退出' : 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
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
    const maxW = Math.max(720, wa.width - 48);
    const maxH = Math.max(520, wa.height - 48);
    const width = Math.max(720, Math.min(Math.round(src.width), maxW));
    const height = Math.max(520, Math.min(Math.round(src.height), maxH));
    const minX = wa.x + 16;
    const maxX = Math.max(minX, wa.x + wa.width - width - 16);
    const minY = wa.y + 24;
    const maxY = Math.max(minY, wa.y + wa.height - height - 16);
    const x = Math.max(minX, Math.min(Math.round(src.x), maxX));
    const y = Math.max(minY, Math.min(Math.round(src.y), maxY));
    return { x, y, width, height };
  }
  const width = Math.max(720, Math.min(1180, fallbackRef.width - 64));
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
  if (mainWindow.isMaximized() || mainWindow.isFullScreen() || snapState) return;
  if (isWorkAreaFilled(mainWindow)) return;
  const b = mainWindow.getBounds();
  if (b.width >= 720 && b.height >= 520) {
    lastNormalBounds = { ...b };
  }
}

function reapplyWindowChromeAndMaterial(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const cur = loadSettings();
  const dark = resolveIsDark(cur.appearanceMode);
  initWindowChrome(mainWindow, dark);
  applyWindowMaterial(mainWindow, cur.materialMode, cur.materialLevel, dark);
  syncWin10RoundedCorners(mainWindow);
}

function persistWindowBoundsNow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const isMax = mainWindow.isMaximized();
  const curBounds =
    isMax || snapState || isWorkAreaFilled(mainWindow)
      ? getSafeNormalBounds(lastNormalBounds)
      : mainWindow.getBounds();
  saveSettings({
    windowBounds: {
      x: curBounds.x,
      y: curBounds.y,
      width: Math.max(720, curBounds.width),
      height: Math.max(520, curBounds.height),
      isMaximized: isMax,
    },
  });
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
  suppressEdgeSnapUntil = Date.now() + 500;
  snapState = null;
  if (!mainWindow.isMaximized()) {
    mainWindow.maximize();
  }
}

function restoreMainWindow(dragAnchor?: {
  cursor: Electron.Point;
  ratioX: number;
  clientY: number;
}): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  suppressEdgeSnapUntil = Date.now() + (dragAnchor ? 150 : 500);
  snapState = null;
  const base = getSafeNormalBounds(lastNormalBounds);
  const target: Electron.Rectangle = dragAnchor
    ? {
        x: Math.round(dragAnchor.cursor.x - base.width * dragAnchor.ratioX),
        y: Math.round(dragAnchor.cursor.y - dragAnchor.clientY),
        width: base.width,
        height: base.height,
      }
    : base;

  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  }
  mainWindow.setBounds(target);

  // Guard against Win32 SW_RESTORE asynchronously re-applying a stale full-screen rcNormalPosition
  if (!dragAnchor) {
    setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return;
      if (isWorkAreaFilled(mainWindow)) {
        suppressEdgeSnapUntil = Date.now() + 300;
        mainWindow.setBounds(target);
      }
    }, 30);
  }

  reapplyWindowChromeAndMaterial();
  schedulePersistBounds();
  mainWindow.webContents.send('window:maximizeChanged', false);
}

function toggleMaximizeMainWindow(): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (mainWindow.isMaximized() || isWorkAreaFilled(mainWindow)) {
    restoreMainWindow();
    return false;
  }
  maximizeMainWindow();
  return true;
}

function snapMainWindowHalf(side: 'left' | 'right', refPoint?: Electron.Point): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  captureNormalBoundsIfValid();
  const display = refPoint
    ? screen.getDisplayNearestPoint(refPoint)
    : screen.getDisplayMatching(mainWindow.getBounds());
  const wa = display.workArea;
  suppressEdgeSnapUntil = Date.now() + 450;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  }
  const halfW = Math.floor(wa.width / 2);
  mainWindow.setBounds({
    x: side === 'left' ? wa.x : wa.x + halfW,
    y: wa.y,
    width: side === 'left' ? halfW : wa.width - halfW,
    height: wa.height,
  });
  snapState = side;
  schedulePersistBounds();
}

function handleKeyboardSnap(dir: WinSnapDirection): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (dir === 'left') {
    if (snapState === 'right') {
      restoreMainWindow();
    } else {
      snapMainWindowHalf('left');
    }
  } else if (dir === 'right') {
    if (snapState === 'left') {
      restoreMainWindow();
    } else {
      snapMainWindowHalf('right');
    }
  } else if (dir === 'up') {
    maximizeMainWindow();
  } else if (dir === 'down') {
    if (mainWindow.isMaximized() || isWorkAreaFilled(mainWindow) || snapState) {
      restoreMainWindow();
    } else {
      mainWindow.minimize();
    }
  }
}

function ensureSnapPreviewWindow(): BrowserWindow | null {
  if (process.platform !== 'win32') return null;
  if (snapPreviewWin && !snapPreviewWin.isDestroyed()) return snapPreviewWin;
  const win = new BrowserWindow({
    width: 400,
    height: 300,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
  });
  win.setIgnoreMouseEvents(true);
  const html =
    '<!doctype html><html><body style="margin:0;padding:8px;box-sizing:border-box;width:100vw;height:100vh;background:transparent;overflow:hidden;">' +
    '<div style="width:100%;height:100%;border-radius:12px;background:rgba(125,180,255,0.16);border:2px solid rgba(145,200,255,0.72);box-shadow:inset 0 1px 0 rgba(255,255,255,0.28),0 8px 32px rgba(0,0,0,0.18);box-sizing:border-box;"></div>' +
    '</body></html>';
  void win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  win.on('closed', () => {
    if (snapPreviewWin === win) snapPreviewWin = null;
  });
  snapPreviewWin = win;
  return win;
}

function hideSnapPreview(): void {
  pendingSnapZone = null;
  pendingSnapDisplayId = null;
  if (snapPreviewWin && !snapPreviewWin.isDestroyed()) {
    hideOverlayWindow(snapPreviewWin);
  }
}

function computeSnapZone(
  cursor: Electron.Point,
  curBounds: Electron.Rectangle,
  wa: Electron.Rectangle
): 'top' | 'left' | 'right' | null {
  // Primary: cursor near screen bezel (generous 28px side / 24px top zones)
  if (cursor.x <= wa.x + 28) return 'left';
  if (cursor.x >= wa.x + wa.width - 28) return 'right';
  if (cursor.y <= wa.y + 24) return 'top';

  // Secondary: user grabbed lower part of titlebar and pushed window against top/side screen edge
  if (curBounds.y <= wa.y - 4 && cursor.y <= wa.y + 72) return 'top';
  if (curBounds.x <= wa.x - 48) return 'left';
  if (curBounds.x + curBounds.width >= wa.x + wa.width + 48) return 'right';
  return null;
}

function updateLiveSnapPreview(): void {
  if (
    !isNativeDragging ||
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.isMaximized() ||
    mainWindow.isFullScreen() ||
    Date.now() < suppressEdgeSnapUntil
  ) {
    hideSnapPreview();
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const wa = display.workArea;
  const curBounds = mainWindow.getBounds();
  const zone = computeSnapZone(cursor, curBounds, wa);

  if (!zone) {
    hideSnapPreview();
    return;
  }

  if (pendingSnapZone === zone && pendingSnapDisplayId === display.id) {
    return;
  }
  pendingSnapZone = zone;
  pendingSnapDisplayId = display.id;

  const preview = snapPreviewWin && !snapPreviewWin.isDestroyed() ? snapPreviewWin : null;
  if (!preview) return;
  const halfW = Math.floor(wa.width / 2);
  const target: Electron.Rectangle =
    zone === 'top'
      ? { x: wa.x, y: wa.y, width: wa.width, height: wa.height }
      : zone === 'left'
      ? { x: wa.x, y: wa.y, width: halfW, height: wa.height }
      : { x: wa.x + halfW, y: wa.y, width: wa.width - halfW, height: wa.height };

  showOverlayBehindWindow(preview, mainWindow, target);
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
  const initWidth = Math.max(720, Math.round(savedBounds?.width || 1180));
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

  mainWindow = new BrowserWindow({
    width: initWidth,
    height: initHeight,
    x: initX,
    y: initY,
    minWidth: 720,
    minHeight: 520,
    frame: false,
    transparent: true,
    hasShadow: false,
    roundedCorners: true,
    autoHideMenuBar: true,
    backgroundColor: '#00000000',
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
    },
  });

  mainWindow.setMenu(null);
  snapState = null;
  suppressEdgeSnapUntil = 0;
  lastNormalBounds = mainWindow.getBounds();

  let lastDragEndHandledAt = 0;
  const handleWindowDragEnded = () => {
    const activePreviewZone = pendingSnapZone;
    isNativeDragging = false;
    hideSnapPreview();
    if (
      !mainWindow ||
      mainWindow.isDestroyed() ||
      mainWindow.isMaximized() ||
      mainWindow.isFullScreen()
    ) {
      return;
    }
    const now = Date.now();
    if (now < suppressEdgeSnapUntil || now - lastDragEndHandledAt < 80) {
      return;
    }
    lastDragEndHandledAt = now;

    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const wa = display.workArea;
    const curBounds = mainWindow.getBounds();
    const zone = activePreviewZone || computeSnapZone(cursor, curBounds, wa);

    if (zone === 'top') {
      const base = getSafeNormalBounds(lastNormalBounds);
      const baseDisplay = screen.getDisplayMatching(base);
      if (baseDisplay.id !== display.id) {
        lastNormalBounds = {
          x: Math.round(wa.x + (wa.width - base.width) / 2),
          y: Math.round(wa.y + (wa.height - base.height) / 2),
          width: base.width,
          height: base.height,
        };
      } else {
        lastNormalBounds = base;
      }
      suppressEdgeSnapUntil = Date.now() + 500;
      snapState = null;
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMaximized()) {
          mainWindow.maximize();
        }
      }, 16);
      return;
    }
    if (zone === 'left' || zone === 'right') {
      suppressEdgeSnapUntil = Date.now() + 450;
      const snapPoint = { ...cursor };
      const snapSide = zone;
      setTimeout(() => snapMainWindowHalf(snapSide, snapPoint), 16);
      return;
    }
    if (snapState) {
      const base = getSafeNormalBounds(lastNormalBounds);
      suppressEdgeSnapUntil = Date.now() + 300;
      mainWindow.setBounds({
        x: curBounds.x,
        y: curBounds.y,
        width: base.width,
        height: base.height,
      });
      snapState = null;
    }
    captureNormalBoundsIfValid();
    schedulePersistBounds();
  };

  // Hook native Win32 drag lifecycle messages for live frosted snap preview & 100% reliable edge snap
  if (process.platform === 'win32') {
    mainWindow.hookWindowMessage(0x00a3, () => {
      toggleMaximizeMainWindow();
    });
    mainWindow.hookWindowMessage(0x0231, () => {
      // WM_ENTERSIZEMOVE (never create a new BrowserWindow here so Win32 mouse capture stays intact)
      isNativeDragging = true;
    });
    mainWindow.hookWindowMessage(0x0003, () => {
      // WM_MOVE (fires continuously inside native modal drag loop)
      if (isNativeDragging) {
        updateLiveSnapPreview();
      }
    });
    mainWindow.hookWindowMessage(0x0232, () => {
      // WM_EXITSIZEMOVE
      handleWindowDragEnded();
    });
  }

  // Mouse side back button (XButton1) -> Navigate back
  mainWindow.on('app-command', (_evt, cmd) => {
    if (cmd === 'browser-backward') {
      mainWindow?.webContents.send('app:navigateBack');
    }
  });

  // Keyboard window snap hotkeys: Ctrl + Alt + ArrowLeft / ArrowRight / ArrowUp / ArrowDown
  // (Native Win + ArrowLeft / ArrowRight / ArrowUp / ArrowDown is also handled by wpp-desktop-helper.exe)
  mainWindow.webContents.on('before-input-event', (evt, input) => {
    if (input.type !== 'keyDown' || !input.control || !input.alt || input.shift) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (input.key === 'ArrowLeft') {
      evt.preventDefault();
      handleKeyboardSnap('left');
    } else if (input.key === 'ArrowRight') {
      evt.preventDefault();
      handleKeyboardSnap('right');
    } else if (input.key === 'ArrowUp') {
      evt.preventDefault();
      handleKeyboardSnap('up');
    } else if (input.key === 'ArrowDown') {
      evt.preventDefault();
      handleKeyboardSnap('down');
    }
  });

  if (!showOnReady || settings.closeToTray) {
    ensureTray();
  }

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (showOnReady) {
      revealMainWindow();
      if (shouldStartMaximized && !mainWindow.isMaximized()) {
        maximizeMainWindow();
      }
      // Pre-warm hidden snap preview window after main window is shown so WM_ENTERSIZEMOVE never spawns a window
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          ensureSnapPreviewWindow();
        }
      }, 600);
    } else {
      ensureTray();
    }
  });

  mainWindow.on('close', (e) => {
    persistWindowBoundsNow();
    if (!isQuitting && !isHidingToTray && loadSettings().closeToTray) {
      e.preventDefault();
      hideToTray();
    }
  });

  mainWindow.on('closed', () => {
    if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
    saveBoundsTimer = null;
    isNativeDragging = false;
    hideSnapPreview();
    desktopBridge.setAppWindowHandle(0);
    mainWindow = null;
    isWindowRevealed = false;
  });

  mainWindow.on('maximize', () => {
    snapState = null;
    reapplyWindowChromeAndMaterial();
    schedulePersistBounds();
    mainWindow?.webContents.send('window:maximizeChanged', true);
  });
  mainWindow.on('unmaximize', () => {
    reapplyWindowChromeAndMaterial();
    schedulePersistBounds();
    mainWindow?.webContents.send('window:maximizeChanged', false);
  });
  mainWindow.on('restore', () => {
    reapplyWindowChromeAndMaterial();
    setTimeout(reapplyWindowChromeAndMaterial, 40);
  });
  mainWindow.on('show', () => {
    if (isWindowRevealed) {
      reapplyWindowChromeAndMaterial();
    }
  });
  mainWindow.on('moved', () => {
    handleWindowDragEnded();
  });
  mainWindow.on('resize', () => {
    if (mainWindow && isWindowRevealed) {
      syncWin10RoundedCorners(mainWindow);
      if (!mainWindow.isMaximized() && !snapState && Date.now() >= suppressEdgeSnapUntil) {
        captureNormalBoundsIfValid();
        schedulePersistBounds();
      }
    }
  });
  mainWindow.on('focus', () => {
    if (!mainWindow || !isWindowRevealed) return;
    desktopBridge.setAppWindowHandle(getWindowNumericHwnd(mainWindow));
    desktopBridge.requestSync();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('media:scan', () => {
    const settings = loadSettings();
    const result = scanAllMedia(settings.customFolders);
    updateAllowedRoots(result.workshopPaths, result.customFolders);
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
    const result = scanAllMedia(nextFolders);
    updateAllowedRoots(result.workshopPaths, result.customFolders);
    return result;
  });

  ipcMain.handle('media:removeFolder', (_evt, folderPath: string) => {
    const current = loadSettings();
    const target = path.resolve(folderPath).toLowerCase();
    const nextFolders = current.customFolders.filter(
      (f) => path.resolve(f).toLowerCase() !== target
    );
    saveSettings({ customFolders: nextFolders });
    const result = scanAllMedia(nextFolders);
    updateAllowedRoots(result.workshopPaths, result.customFolders);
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
    return getPublicSettings();
  });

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
  ipcMain.handle('system:getTheme', () => ({ isDark: nativeTheme.shouldUseDarkColors }));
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
  ipcMain.handle('app:setViewingMedia', (_evt, viewing: boolean) => {
    appUpdater?.setViewingMedia(Boolean(viewing));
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
        applyWindowMaterial(
          mainWindow,
          payload.mode,
          payload.level,
          payload.isDark,
          payload.tintRgb
        );
      }
      return true;
    }
  );

  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggleMaximize', () => toggleMaximizeMainWindow());
  ipcMain.handle('window:isMaximized', () =>
    mainWindow && !mainWindow.isDestroyed()
      ? mainWindow.isMaximized() || isWorkAreaFilled(mainWindow)
      : false
  );
  ipcMain.on(
    'window:startDragMove',
    (_evt, payload: { ratioX: number; clientY: number }) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const cursor = screen.getCursorScreenPoint();
      const ratioX = Math.max(0.1, Math.min(0.9, Number(payload?.ratioX) || 0.5));
      const clientY = Math.max(12, Math.min(36, Math.round(Number(payload?.clientY) || 22)));

      if (mainWindow.isMaximized() || isWorkAreaFilled(mainWindow)) {
        restoreMainWindow({ cursor, ratioX, clientY });
      } else if (snapState) {
        // Dragging away from a left/right half-snap immediately restores original width/height under cursor
        const base = getSafeNormalBounds(lastNormalBounds);
        snapState = null;
        suppressEdgeSnapUntil = Date.now() + 120;
        mainWindow.setBounds({
          x: Math.round(cursor.x - base.width * ratioX),
          y: Math.round(cursor.y - clientY),
          width: base.width,
          height: base.height,
        });
      }

      // Hand off to Windows' native DWM hardware move loop (WM_SYSCOMMAND 0xF012):
      // zero-lag 144Hz tracking + guaranteed WM_EXITSIZEMOVE on release without thickFrame/WS_CAPTION.
      beginNativeWindowDrag(mainWindow);
    }
  );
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

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.wallpaperplusplus.app');
      migrateElevatedScheduledTaskIfNeeded();
    }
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
    desktopBridge.onWinSnap((dir) => {
      handleKeyboardSnap(dir);
    });

    if (isSilentLaunch) {
      // Zero-renderer silent boot: only Tray + Desktop Helper + Global Hotkey run (~25MB RAM)
      ensureTray();
    } else {
      createWindow(true);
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
    if (snapPreviewWin && !snapPreviewWin.isDestroyed()) {
      snapPreviewWin.destroy();
      snapPreviewWin = null;
    }
    appUpdater?.applyPendingOnQuit();
    appUpdater?.stop();
    globalShortcut.unregisterAll();
    desktopBridge.shutdown();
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
