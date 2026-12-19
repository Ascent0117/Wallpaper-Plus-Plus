export type MediaKind = 'video' | 'image';
export type ContentRating = 'everyone' | 'questionable' | 'mature';
export type ContentFilter = 'all' | 'safe' | 'adult';

export interface MediaItem {
  id: string;
  kind: MediaKind;
  title: string;
  filePath: string;
  mediaUrl: string;
  streamUrl?: string;
  previewUrl: string | null;
  source: 'workshop' | 'custom';
  workshopId?: string;
  tags?: string[];
  folderPath: string;
  sizeBytes: number;
  mtimeMs: number;
  ext: string;
  contentRating: ContentRating;
  isAdult: boolean;
}

export interface ScanResult {
  videos: MediaItem[];
  images: MediaItem[];
  workshopPaths: string[];
  customFolders: string[];
  scannedAt: number;
}

export type AppearanceMode = 'system' | 'light' | 'dark';
export type AppLocale = 'zh-CN' | 'zh-TW' | 'en' | 'ja' | 'ko' | 'ru' | 'es';
export type LanguageSetting = 'system' | AppLocale;
export type SubtitleMode = 'off' | 'original' | 'bilingual' | 'translated';
export type SubtitleSourceLang = 'auto' | 'zh' | 'en' | 'ja' | 'ko' | 'ru' | 'es';
export type SubtitleModelTier = 'auto' | 'quality' | 'fast';
export type PresetId = 'azure' | 'graphite' | 'sage' | 'apricot' | 'iris' | 'rose';

export interface SubtitleModelInfo {
  preferredTier: SubtitleModelTier;
  activeTier: 'quality' | 'fast';
  recommendedTier: 'quality' | 'fast';
  qualityInstalled: boolean;
  qualityUpgradeAvailable?: boolean;
  fastInstalled: boolean;
  vramMb: number;
  ramMb: number;
  gpuName: string;
  qualityTotalBytes: number;
}

export interface SubtitleModelDownloadEvent {
  state: 'idle' | 'downloading' | 'done' | 'error' | 'canceled';
  fileIndex: number;
  fileTotal: number;
  fileName: string;
  downloadedBytes: number;
  totalBytes: number;
  pct: number;
  error?: string;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  translated?: string;
}

export interface SubtitleStatusEvent {
  state: 'idle' | 'starting' | 'ready' | 'error';
  asrAvailable: boolean;
  translatorAvailable: boolean;
  message?: string;
}

export interface SubtitleProgressEvent {
  filePath?: string;
  stage: 'asr' | 'translating' | 'done';
  asrDone: number;
  asrTotal: number;
  translateDone: number;
  translateTotal: number;
}

export interface BackgroundSubtitleStatus {
  state: 'off' | 'waiting' | 'running' | 'done';
  done: number;
  total: number;
  currentTitle: string;
  currentPct: number;
}
export type MaterialMode = 'off' | 'transparent' | 'blur';
export type UiMaterialMode = 'off' | 'glass' | 'blur';
export type MaterialLevel = 'low' | 'medium' | 'high';
export type LoopMode = 'single' | 'list';
export type LockMode = 'pin' | 'pattern';
export type LockTrigger = 'window' | 'app';
export type SettingsTab = 'general' | 'desktop' | 'presets';
export type StartupMode = 'off' | 'normal' | 'scheduled';
export type SortBy = 'recent' | 'name' | 'date';
export type SortOrder = 'asc' | 'desc';

export interface LockStatus {
  enabled: boolean;
  mode: LockMode;
  unlocked?: boolean;
}

export interface MediaDetailField {
  key: string;
  value: string;
}

export interface MediaDetails {
  fileName: string;
  filePath: string;
  folderPath: string;
  workshopId?: string;
  hasProjectJson: boolean;
  fileFields: MediaDetailField[];
  mediaFields: MediaDetailField[];
  projectFields: MediaDetailField[];
}

export interface AutoStartState {
  mode: StartupMode;
  silentStart: boolean;
}

export interface DesktopControlConfig {
  triggerDesktopDblClick: boolean;
  triggerCtrlDblTap: boolean;
  linkDesktopIcons: boolean;
  linkTaskbar: boolean;
  hotkey: string;
}

export type DesktopTriggerSource = 'desktop_dblclick' | 'ctrl_dbltap' | 'manual' | 'ready' | 'state';

export interface DesktopVisibilityState {
  desktopHidden: boolean;
  taskbarHidden: boolean;
  source?: DesktopTriggerSource;
  seq?: number;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string | null;
  releaseNotes: string | null;
  progress: number;
  error: string | null;
}

export interface AppSettings {
  appearanceMode: AppearanceMode;
  language: LanguageSetting;
  translationLanguage: LanguageSetting;
  subtitleMode: SubtitleMode;
  subtitleSourceLang: SubtitleSourceLang;
  subtitleModelTier: SubtitleModelTier;
  backgroundSubtitleGen: boolean;
  presetId: PresetId;
  materialMode: MaterialMode;
  materialLevel: MaterialLevel;
  uiMaterialMode: UiMaterialMode;
  uiMaterialLevel: MaterialLevel;
  customFolders: string[];
  loopMode: LoopMode;
  playbackRate: number;
  volume: number;
  muted: boolean;
  contentFilter: ContentFilter;
  closeToTray: boolean;
  autoUpdate: boolean;
  onboardingCompleted: boolean;
  lockTrigger: LockTrigger;
  sortBy: SortBy;
  sortOrder: SortOrder;
  activeTab?: MediaKind;
  recentViews: Record<string, number>;
  hiddenIds: string[];
  desktopControl: DesktopControlConfig;
}

export interface WppApi {
  scanMedia: () => Promise<ScanResult>;
  getCachedMediaScan: () => Promise<ScanResult | null>;
  addFolder: () => Promise<ScanResult | null>;
  removeFolder: (folderPath: string) => Promise<ScanResult>;
  recordMediaView: (itemId: string) => Promise<Record<string, number>>;
  getMediaDetails: (payload: {
    filePath: string;
    folderPath: string;
    workshopId?: string;
  }) => Promise<MediaDetails>;
  getMediaEnergyProfile: (filePath: string) => Promise<number[] | null>;
  saveMediaAs: (payload: {
    filePath: string;
    defaultName?: string;
  }) => Promise<{ ok: boolean; canceled?: boolean; destPath?: string }>;
  exportMediaBatch: (
    filePaths: string[]
  ) => Promise<{ ok: boolean; canceled?: boolean; count: number; destDir?: string }>;
  openInExplorer: (filePath: string) => Promise<boolean>;
  openInSteam: (workshopId: string) => Promise<boolean>;
  openWorkshopSearch: (query: string, mediaKind?: MediaKind) => Promise<boolean>;
  applyInWallpaperEngine: (payload: {
    folderPath: string;
    filePath: string;
  }) => Promise<{ ok: boolean; reason?: string }>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  getLockStatus: () => Promise<LockStatus>;
  setLock: (payload: { mode: LockMode; secret: string }) => Promise<LockStatus>;
  verifyLock: (secret: string) => Promise<boolean>;
  clearLock: (secret: string) => Promise<{ ok: boolean; status: LockStatus }>;
  getDesktopVisibility: () => Promise<DesktopVisibilityState>;
  setDesktopHidden: (hide: boolean) => Promise<DesktopVisibilityState>;
  setTaskbarHidden: (hide: boolean) => Promise<DesktopVisibilityState>;
  getShortcutArrowHidden: () => Promise<boolean>;
  setShortcutArrowHidden: (
    hide: boolean
  ) => Promise<{ ok: boolean; hidden: boolean; canceled?: boolean }>;
  setDesktopHotkey: (
    accelerator: string
  ) => Promise<{ ok: boolean; hotkey: string; conflict?: boolean }>;
  setHotkeyRecording: (recording: boolean) => Promise<void>;
  onDesktopVisibilityChanged: (cb: (state: DesktopVisibilityState) => void) => () => void;
  getLocale: () => Promise<string>;
  getSystemTheme: () => Promise<{
    isDark: boolean;
    supportsNativeMaterial?: boolean;
    isWindows11?: boolean;
  }>;
  onSystemThemeChanged: (cb: (data: { isDark: boolean }) => void) => () => void;
  getAutoStart: () => Promise<AutoStartState>;
  setAutoStart: (next: AutoStartState) => Promise<AutoStartState>;
  openExternal: (url: string) => Promise<boolean>;
  getAppVersion: () => Promise<string>;
  setViewingMedia: (viewing: boolean) => Promise<void>;
  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: () => Promise<UpdateState>;
  installUpdate: () => Promise<{ ok: boolean; error?: string }>;
  cancelUpdate: () => Promise<UpdateState>;
  onUpdateStatusChanged: (cb: (state: UpdateState) => void) => () => void;
  applyMaterial: (payload: {
    mode: MaterialMode;
    level: MaterialLevel;
    isDark: boolean;
    tintRgb?: [number, number, number];
  }) => Promise<boolean>;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  isMaximized: () => Promise<boolean>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  getAlwaysOnTop: () => Promise<boolean>;
  setMiniMode: (enabled: boolean) => Promise<{ enabled: boolean; alwaysOnTop: boolean }>;
  setMiniAutoHide: (enabled: boolean) => Promise<boolean>;
  setMiniInteracting: (busy: boolean) => Promise<void>;
  onMiniAutoHideChanged: (cb: (enabled: boolean) => void) => () => void;
  onMiniAutoHiddenChanged: (cb: (hidden: boolean) => void) => () => void;
  onMiniHoverChanged: (cb: (hovered: boolean) => void) => () => void;
  notifyRendererReady: () => void;
  close: () => Promise<void>;
  onMaximizeChanged: (cb: (isMaximized: boolean) => void) => () => void;
  onFocusChanged: (cb: (isFocused: boolean) => void) => () => void;
  onNavigateBack: (cb: () => void) => () => void;
  getSubtitleStatus: () => Promise<SubtitleStatusEvent>;
  getSubtitleCacheStats: () => Promise<{ count: number; totalBytes: number }>;
  clearSubtitleCache: () => Promise<{ removed: number; freedBytes: number }>;
  deleteSubtitleCache: (payload: {
    filePath: string;
    sourceLang: SubtitleSourceLang;
    targetLang: AppLocale;
  }) => Promise<boolean>;
  startSubtitleEngine: (needTranslate: boolean) => Promise<SubtitleStatusEvent>;
  stopSubtitleEngine: () => Promise<void>;
  loadSubtitleCache: (payload: {
    filePath: string;
    sourceLang: SubtitleSourceLang;
    targetLang: AppLocale;
  }) => Promise<{ complete: boolean; translatedComplete?: boolean; cues: SubtitleCue[] } | null>;
  saveSubtitleCache: (payload: {
    filePath: string;
    sourceLang: SubtitleSourceLang;
    targetLang: AppLocale;
    cues: SubtitleCue[];
    complete: boolean;
    translatedComplete?: boolean;
  }) => Promise<boolean>;
  prepareSubtitleAudio: (
    filePath: string
  ) => Promise<{
    ok: boolean;
    sessionId?: string;
    windows: Array<{ index: number; startSec: number; endSec: number }>;
  }>;
  releaseSubtitleAudio: (sessionId: string) => Promise<void>;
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
  }) => Promise<{ ok: boolean; cues: SubtitleCue[]; detectedLang?: string; error?: string }>;
  translateSubtitleText: (payload: {
    text: string;
    targetLang: AppLocale;
    detectedSourceLang?: string;
  }) => Promise<string>;
  translateSubtitleCues: (payload: {
    filePath?: string;
    cues: SubtitleCue[];
    targetLang: AppLocale;
    detectedSourceLang?: string;
  }) => Promise<SubtitleCue[]>;
  onSubtitleStatusChanged: (cb: (status: SubtitleStatusEvent) => void) => () => void;
  onSubtitleProgress: (cb: (progress: SubtitleProgressEvent) => void) => () => void;
  getSubtitleModelInfo: () => Promise<SubtitleModelInfo>;
  setSubtitleModelTier: (tier: SubtitleModelTier) => Promise<SubtitleModelInfo>;
  downloadQualityModels: () => Promise<{ ok: boolean; error?: string; info: SubtitleModelInfo }>;
  cancelQualityModelsDownload: () => Promise<void>;
  deleteQualityModels: () => Promise<SubtitleModelInfo>;
  onSubtitleModelDownload: (cb: (ev: SubtitleModelDownloadEvent) => void) => () => void;
  getBgSubtitleStatus: () => Promise<BackgroundSubtitleStatus>;
  onBgSubtitleStatus: (cb: (status: BackgroundSubtitleStatus) => void) => () => void;
  onSubtitleCacheUpdated: (cb: (stats: { count: number; totalBytes: number }) => void) => () => void;
  getSystemIdleTime: () => Promise<number>;
  getTitleTranslations: () => Promise<{ locale: AppLocale; entries: Record<string, string> }>;
  onTitleTranslationsUpdated: (
    cb: (data: { locale: AppLocale; entries: Record<string, string> }) => void
  ) => () => void;
  onTitleTranslationsReplaced: (
    cb: (data: { locale: AppLocale; entries: Record<string, string> }) => void
  ) => () => void;
  nativeVideo?: {
    isAvailable: () => Promise<boolean>;
    attach: () => Promise<boolean>;
    load: (payload: {
      filePath: string;
      autoplay: boolean;
      loop: boolean;
      rate: number;
      volume: number;
      muted: boolean;
    }) => Promise<boolean>;
    setBounds: (rect: {
      x: number;
      y: number;
      width: number;
      height: number;
      radiusPx: number;
    }) => Promise<void>;
    setTheme: (isDark: boolean) => Promise<void>;
    isDCompBlurActive: () => Promise<boolean>;
    setBlurStyle: (payload: { blurPx: number; saturate: number }) => Promise<void>;
    setBlurRects: (
      rects: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
        radiusPx: number;
        opacity: number;
      }>
    ) => Promise<void>;
    hide: () => Promise<void>;
    play: () => Promise<void>;
    pause: () => Promise<void>;
    seek: (timeSec: number) => Promise<void>;
    setRate: (rate: number) => Promise<void>;
    setVolume: (payload: { volume: number; muted: boolean }) => Promise<void>;
    setLoop: (loop: boolean) => Promise<void>;
    setHiddenForModal: (hidden: boolean) => Promise<void>;
    grabFrameDataUrl: (maxWidth?: number) => Promise<string | null>;
    getState: () => Promise<{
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
    } | null>;
    destroy: () => Promise<void>;
  };
}

declare global {
  interface Window {
    wpp?: WppApi;
  }
}
