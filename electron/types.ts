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

export interface StoredLockConfig {
  enabled: boolean;
  mode: LockMode;
  salt: string;
  hash: string;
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

export interface WindowBoundsState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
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
  windowBounds?: WindowBoundsState;
  lock?: StoredLockConfig;
}
