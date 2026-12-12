export type MediaKind = 'video' | 'image';
export type ContentRating = 'everyone' | 'questionable' | 'mature';
export type ContentFilter = 'all' | 'safe' | 'adult';

export interface MediaItem {
  id: string;
  kind: MediaKind;
  title: string;
  filePath: string;
  mediaUrl: string;
  previewUrl: string | null;
  source: 'workshop' | 'custom';
  workshopId?: string;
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
export type PresetId = 'azure' | 'graphite' | 'sage' | 'apricot' | 'iris' | 'rose';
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
  presetId: PresetId;
  materialMode: MaterialMode;
  materialLevel: MaterialLevel;
  uiMaterialMode: UiMaterialMode;
  uiMaterialLevel: MaterialLevel;
  windowTransitions: boolean;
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
  recentViews: Record<string, number>;
  hiddenIds: string[];
  desktopControl: DesktopControlConfig;
}

export interface WppApi {
  scanMedia: () => Promise<ScanResult>;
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
  close: () => Promise<void>;
  onMaximizeChanged: (cb: (isMaximized: boolean) => void) => () => void;
  onFocusChanged: (cb: (isFocused: boolean) => void) => () => void;
  onNavigateBack: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    wpp?: WppApi;
  }
}
