import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AutoStartState,
  DesktopVisibilityState,
  LockMode,
  LockStatus,
  MaterialLevel,
  MaterialMode,
  MediaDetails,
  ScanResult,
  UpdateState,
} from './types';

const api = {
  scanMedia: (): Promise<ScanResult> => ipcRenderer.invoke('media:scan'),
  addFolder: (): Promise<ScanResult | null> => ipcRenderer.invoke('media:addFolder'),
  removeFolder: (folderPath: string): Promise<ScanResult> =>
    ipcRenderer.invoke('media:removeFolder', folderPath),
  recordMediaView: (itemId: string): Promise<Record<string, number>> =>
    ipcRenderer.invoke('media:recordView', itemId),
  getMediaDetails: (payload: {
    filePath: string;
    folderPath: string;
    workshopId?: string;
  }): Promise<MediaDetails> => ipcRenderer.invoke('media:getDetails', payload),
  getMediaEnergyProfile: (filePath: string): Promise<number[] | null> =>
    ipcRenderer.invoke('media:getEnergyProfile', filePath),
  saveMediaAs: (payload: {
    filePath: string;
    defaultName?: string;
  }): Promise<{ ok: boolean; canceled?: boolean; destPath?: string }> =>
    ipcRenderer.invoke('media:saveAs', payload),
  exportMediaBatch: (
    filePaths: string[]
  ): Promise<{ ok: boolean; canceled?: boolean; count: number; destDir?: string }> =>
    ipcRenderer.invoke('media:exportBatch', filePaths),
  openInExplorer: (filePath: string): Promise<boolean> =>
    ipcRenderer.invoke('media:openInExplorer', filePath),
  openInSteam: (workshopId: string): Promise<boolean> =>
    ipcRenderer.invoke('media:openInSteam', workshopId),
  applyInWallpaperEngine: (payload: {
    folderPath: string;
    filePath: string;
  }): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('media:applyInWallpaperEngine', payload),

  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:update', partial),

  getLockStatus: (): Promise<LockStatus> => ipcRenderer.invoke('lock:getStatus'),
  setLock: (payload: { mode: LockMode; secret: string }): Promise<LockStatus> =>
    ipcRenderer.invoke('lock:set', payload),
  verifyLock: (secret: string): Promise<boolean> => ipcRenderer.invoke('lock:verify', secret),
  clearLock: (secret: string): Promise<{ ok: boolean; status: LockStatus }> =>
    ipcRenderer.invoke('lock:clear', secret),

  getDesktopVisibility: (): Promise<DesktopVisibilityState> =>
    ipcRenderer.invoke('desktop:getVisibility'),
  setDesktopHidden: (hide: boolean): Promise<DesktopVisibilityState> =>
    ipcRenderer.invoke('desktop:setDesktopHidden', hide),
  setTaskbarHidden: (hide: boolean): Promise<DesktopVisibilityState> =>
    ipcRenderer.invoke('desktop:setTaskbarHidden', hide),
  getShortcutArrowHidden: (): Promise<boolean> =>
    ipcRenderer.invoke('desktop:getShortcutArrowHidden'),
  setShortcutArrowHidden: (
    hide: boolean
  ): Promise<{ ok: boolean; hidden: boolean; canceled?: boolean }> =>
    ipcRenderer.invoke('desktop:setShortcutArrowHidden', hide),
  setDesktopHotkey: (
    accelerator: string
  ): Promise<{ ok: boolean; hotkey: string; conflict?: boolean }> =>
    ipcRenderer.invoke('desktop:setHotkey', accelerator),
  setHotkeyRecording: (recording: boolean): Promise<void> =>
    ipcRenderer.invoke('desktop:setHotkeyRecording', recording),
  onDesktopVisibilityChanged: (cb: (state: DesktopVisibilityState) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, state: DesktopVisibilityState) => cb(state);
    ipcRenderer.on('desktop:visibilityChanged', listener);
    return () => ipcRenderer.removeListener('desktop:visibilityChanged', listener);
  },

  getLocale: (): Promise<string> => ipcRenderer.invoke('system:getLocale'),
  getSystemTheme: (): Promise<{
    isDark: boolean;
    supportsNativeMaterial: boolean;
    isWindows11: boolean;
  }> => ipcRenderer.invoke('system:getTheme'),
  onSystemThemeChanged: (cb: (data: { isDark: boolean }) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, data: { isDark: boolean }) => cb(data);
    ipcRenderer.on('system:themeChanged', listener);
    return () => ipcRenderer.removeListener('system:themeChanged', listener);
  },

  getAutoStart: (): Promise<AutoStartState> => ipcRenderer.invoke('system:getAutoStart'),
  setAutoStart: (next: AutoStartState): Promise<AutoStartState> =>
    ipcRenderer.invoke('system:setAutoStart', next),
  openExternal: (url: string): Promise<boolean> =>
    ipcRenderer.invoke('system:openExternal', url),

  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  setViewingMedia: (viewing: boolean): Promise<void> =>
    ipcRenderer.invoke('app:setViewingMedia', viewing),
  getUpdateState: (): Promise<UpdateState> => ipcRenderer.invoke('update:getState'),
  checkForUpdates: (): Promise<UpdateState> => ipcRenderer.invoke('update:check'),
  installUpdate: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('update:install'),
  cancelUpdate: (): Promise<UpdateState> => ipcRenderer.invoke('update:cancel'),
  onUpdateStatusChanged: (cb: (state: UpdateState) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, state: UpdateState) => cb(state);
    ipcRenderer.on('update:statusChanged', listener);
    return () => ipcRenderer.removeListener('update:statusChanged', listener);
  },

  applyMaterial: (payload: {
    mode: MaterialMode;
    level: MaterialLevel;
    isDark: boolean;
    tintRgb?: [number, number, number];
  }): Promise<boolean> => ipcRenderer.invoke('window:applyMaterial', payload),

  minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:toggleMaximize'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
  setAlwaysOnTop: (flag: boolean): Promise<boolean> =>
    ipcRenderer.invoke('window:setAlwaysOnTop', flag),
  getAlwaysOnTop: (): Promise<boolean> => ipcRenderer.invoke('window:getAlwaysOnTop'),
  setMiniMode: (enabled: boolean): Promise<{ enabled: boolean; alwaysOnTop: boolean }> =>
    ipcRenderer.invoke('window:setMiniMode', enabled),
  setMiniAutoHide: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('window:setMiniAutoHide', enabled),
  setMiniInteracting: (busy: boolean): Promise<void> =>
    ipcRenderer.invoke('window:setMiniInteracting', busy),
  onMiniAutoHideChanged: (cb: (enabled: boolean) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:miniAutoHideChanged', listener);
    return () => ipcRenderer.removeListener('window:miniAutoHideChanged', listener);
  },
  onMiniAutoHiddenChanged: (cb: (hidden: boolean) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:miniAutoHiddenChanged', listener);
    return () => ipcRenderer.removeListener('window:miniAutoHiddenChanged', listener);
  },
  close: (): Promise<void> => ipcRenderer.invoke('window:close'),
  onMaximizeChanged: (cb: (isMaximized: boolean) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:maximizeChanged', listener);
    return () => ipcRenderer.removeListener('window:maximizeChanged', listener);
  },
  onFocusChanged: (cb: (isFocused: boolean) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:focusChanged', listener);
    return () => ipcRenderer.removeListener('window:focusChanged', listener);
  },
  onNavigateBack: (cb: () => void): (() => void) => {
    const listener = () => cb();
    ipcRenderer.on('app:navigateBack', listener);
    return () => ipcRenderer.removeListener('app:navigateBack', listener);
  },
};

contextBridge.exposeInMainWorld('wpp', api);
