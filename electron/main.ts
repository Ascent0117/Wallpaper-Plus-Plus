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
  initWindowChrome,
  syncWin10RoundedCorners,
} from './windowEffects';
import { getAutoStartState, setAutoStartState } from './startupManager';
import { getShortcutArrowHidden, setShortcutArrowHidden } from './shortcutArrow';
import { DesktopBridge } from './desktopBridge';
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
let tray: Tray | null = null;
let isWindowRevealed = false;
let isQuitting = false;
let isHidingToTray = false;
let sessionUnlocked = false;
let lastRevealedAt = 0;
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
  desktopBridge.requestSync();
}

function hideToTray(): void {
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

function createWindow(showOnReady = true): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (showOnReady) revealMainWindow();
    return;
  }
  const iconPath = getIconPath();
  const settings = loadSettings();
  isWindowRevealed = false;

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    frame: false,
    transparent: true,
    thickFrame: true,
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

  if (!showOnReady || settings.closeToTray) {
    ensureTray();
  }

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (showOnReady) {
      revealMainWindow();
    } else {
      ensureTray();
    }
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && !isHidingToTray && loadSettings().closeToTray) {
      e.preventDefault();
      hideToTray();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    isWindowRevealed = false;
  });

  const reapplyWindowChromeAndMaterial = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const cur = loadSettings();
    const dark = resolveIsDark(cur.appearanceMode);
    initWindowChrome(mainWindow, dark);
    applyWindowMaterial(mainWindow, cur.materialMode, cur.materialLevel, dark);
    syncWin10RoundedCorners(mainWindow);
  };

  mainWindow.on('maximize', () => {
    reapplyWindowChromeAndMaterial();
    mainWindow?.webContents.send('window:maximizeChanged', true);
  });
  mainWindow.on('unmaximize', () => {
    reapplyWindowChromeAndMaterial();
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
  mainWindow.on('resize', () => {
    if (mainWindow && isWindowRevealed) {
      syncWin10RoundedCorners(mainWindow);
    }
  });
  mainWindow.on('focus', () => {
    if (!mainWindow || !isWindowRevealed) return;
    reapplyWindowChromeAndMaterial();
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
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle(
    'window:startDragMove',
    (_evt, payload: { ratioX: number; clientY: number }) => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      const cursor = screen.getCursorScreenPoint();
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        const bounds = mainWindow.getBounds();
        const ratio = Math.max(0.1, Math.min(0.9, Number(payload?.ratioX) || 0.5));
        const offsetY = Math.max(12, Math.min(36, Math.round(Number(payload?.clientY) || 22)));
        const nextX = Math.round(cursor.x - bounds.width * ratio);
        const nextY = Math.round(cursor.y - offsetY);
        mainWindow.setPosition(nextX, nextY);
      }
      beginNativeWindowDrag(mainWindow);
      return true;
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

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    revealMainWindow();
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.wallpaperplusplus.app');
    }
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
