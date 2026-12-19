import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppLocale,
  AppSettings,
  AutoStartState,
  BackgroundSubtitleStatus,
  DesktopVisibilityState,
  LockMode,
  LockStatus,
  MaterialLevel,
  MaterialMode,
  MediaDetails,
  ScanResult,
  SubtitleCue,
  SubtitleModelDownloadEvent,
  SubtitleModelInfo,
  SubtitleModelTier,
  SubtitleProgressEvent,
  SubtitleSourceLang,
  SubtitleStatusEvent,
  UpdateState,
} from './types';

const api = {
  scanMedia: (): Promise<ScanResult> => ipcRenderer.invoke('media:scan'),
  getCachedMediaScan: (): Promise<ScanResult | null> =>
    ipcRenderer.invoke('media:getCachedScan'),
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
  openWorkshopSearch: (query: string, mediaKind?: 'video' | 'image'): Promise<boolean> =>
    ipcRenderer.invoke('media:openWorkshopSearch', { query, mediaKind }),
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
  onMiniHoverChanged: (cb: (hovered: boolean) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:miniHoverChanged', listener);
    return () => ipcRenderer.removeListener('window:miniHoverChanged', listener);
  },
  notifyRendererReady: (): void => {
    ipcRenderer.send('window:rendererReady');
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

  getSubtitleStatus: (): Promise<SubtitleStatusEvent> =>
    ipcRenderer.invoke('subtitle:getStatus'),
  getSubtitleCacheStats: (): Promise<{ count: number; totalBytes: number }> =>
    ipcRenderer.invoke('subtitle:getCacheStats'),
  clearSubtitleCache: (): Promise<{ removed: number; freedBytes: number }> =>
    ipcRenderer.invoke('subtitle:clearCache'),
  deleteSubtitleCache: (payload: {
    filePath: string;
    sourceLang: SubtitleSourceLang;
    targetLang: AppLocale;
  }): Promise<boolean> => ipcRenderer.invoke('subtitle:deleteCache', payload),
  startSubtitleEngine: (needTranslate: boolean): Promise<SubtitleStatusEvent> =>
    ipcRenderer.invoke('subtitle:start', needTranslate),
  stopSubtitleEngine: (): Promise<void> => ipcRenderer.invoke('subtitle:stop'),
  loadSubtitleCache: (payload: {
    filePath: string;
    sourceLang: SubtitleSourceLang;
    targetLang: AppLocale;
  }): Promise<{ complete: boolean; translatedComplete?: boolean; cues: SubtitleCue[] } | null> =>
    ipcRenderer.invoke('subtitle:loadCache', payload),
  saveSubtitleCache: (payload: {
    filePath: string;
    sourceLang: SubtitleSourceLang;
    targetLang: AppLocale;
    cues: SubtitleCue[];
    complete: boolean;
    translatedComplete?: boolean;
  }): Promise<boolean> => ipcRenderer.invoke('subtitle:saveCache', payload),
  prepareSubtitleAudio: (
    filePath: string
  ): Promise<{
    ok: boolean;
    sessionId?: string;
    windows: Array<{ index: number; startSec: number; endSec: number }>;
  }> => ipcRenderer.invoke('subtitle:prepareAudio', filePath),
  releaseSubtitleAudio: (sessionId: string): Promise<void> =>
    ipcRenderer.invoke('subtitle:releaseAudio', sessionId),
  transcribeSubtitleChunk: (payload: {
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
  }): Promise<{ ok: boolean; cues: SubtitleCue[]; detectedLang?: string; error?: string }> =>
    ipcRenderer.invoke('subtitle:transcribeChunk', payload),
  translateSubtitleText: (payload: {
    text: string;
    targetLang: AppLocale;
    detectedSourceLang?: string;
  }): Promise<string> => ipcRenderer.invoke('subtitle:translateText', payload),
  translateSubtitleCues: (payload: {
    filePath?: string;
    cues: SubtitleCue[];
    targetLang: AppLocale;
    detectedSourceLang?: string;
  }): Promise<SubtitleCue[]> => ipcRenderer.invoke('subtitle:translateCues', payload),
  onSubtitleStatusChanged: (cb: (status: SubtitleStatusEvent) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, st: SubtitleStatusEvent) => cb(st);
    ipcRenderer.on('subtitle:statusChanged', listener);
    return () => ipcRenderer.removeListener('subtitle:statusChanged', listener);
  },
  onSubtitleProgress: (cb: (progress: SubtitleProgressEvent) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, pr: SubtitleProgressEvent) => cb(pr);
    ipcRenderer.on('subtitle:progress', listener);
    return () => ipcRenderer.removeListener('subtitle:progress', listener);
  },
  getSubtitleModelInfo: (): Promise<SubtitleModelInfo> =>
    ipcRenderer.invoke('subtitle:getModelInfo'),
  setSubtitleModelTier: (tier: SubtitleModelTier): Promise<SubtitleModelInfo> =>
    ipcRenderer.invoke('subtitle:setModelTier', tier),
  downloadQualityModels: (): Promise<{ ok: boolean; error?: string; info: SubtitleModelInfo }> =>
    ipcRenderer.invoke('subtitle:downloadQualityModels'),
  cancelQualityModelsDownload: (): Promise<void> =>
    ipcRenderer.invoke('subtitle:cancelQualityModelsDownload'),
  deleteQualityModels: (): Promise<SubtitleModelInfo> =>
    ipcRenderer.invoke('subtitle:deleteQualityModels'),
  onSubtitleModelDownload: (cb: (ev: SubtitleModelDownloadEvent) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, ev: SubtitleModelDownloadEvent) => cb(ev);
    ipcRenderer.on('subtitle:modelDownload', listener);
    return () => ipcRenderer.removeListener('subtitle:modelDownload', listener);
  },
  getBgSubtitleStatus: (): Promise<BackgroundSubtitleStatus> =>
    ipcRenderer.invoke('subtitle:getBgStatus'),
  onBgSubtitleStatus: (cb: (status: BackgroundSubtitleStatus) => void): (() => void) => {
    const listener = (_evt: Electron.IpcRendererEvent, status: BackgroundSubtitleStatus) =>
      cb(status);
    ipcRenderer.on('subtitle:bgStatusChanged', listener);
    return () => ipcRenderer.removeListener('subtitle:bgStatusChanged', listener);
  },
  onSubtitleCacheUpdated: (
    cb: (stats: { count: number; totalBytes: number }) => void
  ): (() => void) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      stats: { count: number; totalBytes: number }
    ) => cb(stats);
    ipcRenderer.on('subtitle:cacheUpdated', listener);
    return () => ipcRenderer.removeListener('subtitle:cacheUpdated', listener);
  },
  getSystemIdleTime: (): Promise<number> => ipcRenderer.invoke('system:getIdleTime'),
  getTitleTranslations: (): Promise<{ locale: AppLocale; entries: Record<string, string> }> =>
    ipcRenderer.invoke('search:getTitleTranslations'),
  onTitleTranslationsUpdated: (
    cb: (data: { locale: AppLocale; entries: Record<string, string> }) => void
  ): (() => void) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      data: { locale: AppLocale; entries: Record<string, string> }
    ) => cb(data);
    ipcRenderer.on('search:titleTranslationsUpdated', listener);
    return () => ipcRenderer.removeListener('search:titleTranslationsUpdated', listener);
  },
  onTitleTranslationsReplaced: (
    cb: (data: { locale: AppLocale; entries: Record<string, string> }) => void
  ): (() => void) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      data: { locale: AppLocale; entries: Record<string, string> }
    ) => cb(data);
    ipcRenderer.on('search:titleTranslationsReplaced', listener);
    return () => ipcRenderer.removeListener('search:titleTranslationsReplaced', listener);
  },
  nativeVideo: {
    isAvailable: (): Promise<boolean> => ipcRenderer.invoke('nativeVideo:isAvailable'),
    attach: (): Promise<boolean> => ipcRenderer.invoke('nativeVideo:attach'),
    load: (payload: {
      filePath: string;
      autoplay: boolean;
      loop: boolean;
      rate: number;
      volume: number;
      muted: boolean;
    }): Promise<boolean> => ipcRenderer.invoke('nativeVideo:load', payload),
    setBounds: (rect: {
      x: number;
      y: number;
      width: number;
      height: number;
      radiusPx: number;
    }): Promise<void> => ipcRenderer.invoke('nativeVideo:setBounds', rect),
    setTheme: (isDark: boolean): Promise<void> => ipcRenderer.invoke('nativeVideo:setTheme', isDark),
    isDCompBlurActive: (): Promise<boolean> =>
      ipcRenderer.invoke('nativeVideo:isDCompBlurActive'),
    setBlurStyle: (payload: { blurPx: number; saturate: number }): Promise<void> =>
      ipcRenderer.invoke('nativeVideo:setBlurStyle', payload),
    setBlurRects: (
      rects: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
        radiusPx: number;
        opacity: number;
      }>
    ): Promise<void> => ipcRenderer.invoke('nativeVideo:setBlurRects', rects),
    hide: (): Promise<void> => ipcRenderer.invoke('nativeVideo:hide'),
    play: (): Promise<void> => ipcRenderer.invoke('nativeVideo:play'),
    pause: (): Promise<void> => ipcRenderer.invoke('nativeVideo:pause'),
    seek: (timeSec: number): Promise<void> => ipcRenderer.invoke('nativeVideo:seek', timeSec),
    setRate: (rate: number): Promise<void> => ipcRenderer.invoke('nativeVideo:setRate', rate),
    setVolume: (payload: { volume: number; muted: boolean }): Promise<void> =>
      ipcRenderer.invoke('nativeVideo:setVolume', payload),
    setLoop: (loop: boolean): Promise<void> => ipcRenderer.invoke('nativeVideo:setLoop', loop),
    setHiddenForModal: (hidden: boolean): Promise<void> =>
      ipcRenderer.invoke('nativeVideo:setHiddenForModal', hidden),
    grabFrameDataUrl: (maxWidth?: number): Promise<string | null> =>
      ipcRenderer.invoke('nativeVideo:grabFrameDataUrl', maxWidth),
    getState: (): Promise<{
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
    } | null> => ipcRenderer.invoke('nativeVideo:getState'),
    destroy: (): Promise<void> => ipcRenderer.invoke('nativeVideo:destroy'),
  },
};

contextBridge.exposeInMainWorld('wpp', api);
