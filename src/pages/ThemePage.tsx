import React from 'react';
import {
  BellOff,
  Captions,
  Check,
  Command,
  Cpu,
  Download,
  EyeOff,
  FolderOpen,
  FolderPlus,
  Globe,
  Keyboard,
  Languages,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  MessageSquarePlus,
  Monitor,
  Moon,
  MousePointerClick,
  Palette,
  PanelBottom,
  PanelBottomClose,
  Power,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { CapsuleTabs } from '../components/CapsuleTabs';
import { Card3D } from '../components/Card3D';
import { GlassSelect } from '../components/GlassSelect';
import { HotkeyRecorder } from '../components/HotkeyRecorder';
import { JellyToggle } from '../components/JellyToggle';
import { LANGUAGE_OPTIONS, Messages } from '../i18n/strings';
import { THEME_PRESETS } from '../theme/presets';
import {
  AppearanceMode,
  AppSettings,
  AutoStartState,
  ContentFilter,
  DesktopControlConfig,
  DesktopVisibilityState,
  LanguageSetting,
  LockMode,
  LockStatus,
  LockTrigger,
  MaterialLevel,
  MaterialMode,
  PresetId,
  SettingsTab,
  StartupMode,
  SubtitleModelDownloadEvent,
  SubtitleModelInfo,
  SubtitleModelTier,
  UiMaterialMode,
  UpdateState,
} from '../types';

export interface BackgroundSubtitleStatus {
  state: 'off' | 'waiting' | 'running' | 'done';
  done: number;
  total: number;
  currentTitle: string;
  currentPct: number;
}

interface ThemePageProps {
  activeTab: SettingsTab;
  settings: AppSettings;
  isDark: boolean;
  supportsNativeMaterial: boolean;
  autoStartState: AutoStartState;
  lockStatus: LockStatus;
  desktopVisibility: DesktopVisibilityState;
  shortcutArrowHidden: boolean;
  workshopCount: number;
  hiddenCount: number;
  subtitleCacheStats: { count: number; totalBytes: number };
  subtitleModelInfo: SubtitleModelInfo | null;
  subtitleModelDownload: SubtitleModelDownloadEvent | null;
  bgSubtitleStatus: BackgroundSubtitleStatus;
  updateState: UpdateState;
  messages: Messages;
  onOpenHiddenManager: () => void;
  onClearSubtitleCache: () => void;
  onSubtitleModelTierChange: (tier: SubtitleModelTier) => void;
  onDownloadQualityModels: () => void;
  onCancelQualityModelsDownload: () => void;
  onDeleteQualityModels: () => void;
  onBackgroundSubtitleGenChange: (enabled: boolean) => void;
  onAppearanceChange: (mode: AppearanceMode, origin?: { x: number; y: number }) => void;
  onPresetChange: (presetId: PresetId, origin?: { x: number; y: number }) => void;
  onMaterialModeChange: (mode: MaterialMode) => void;
  onMaterialLevelChange: (level: MaterialLevel) => void;
  onUiMaterialModeChange: (mode: UiMaterialMode) => void;
  onUiMaterialLevelChange: (level: MaterialLevel) => void;
  onLanguageChange: (language: LanguageSetting) => void;
  onTranslationLanguageChange: (language: LanguageSetting) => void;
  onStartupModeChange: (mode: StartupMode) => void;
  onSilentStartChange: (enabled: boolean) => void;
  onCloseToTrayChange: (enabled: boolean) => void;
  onAutoUpdateChange: (enabled: boolean) => void;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onCancelUpdate: () => void;
  onOpenFeedback: () => void;
  onPasscodeModeSelect: (next: 'off' | LockMode) => void;
  onPasscodeChangeClick: () => void;
  onLockTriggerChange: (trigger: LockTrigger) => void;
  onContentFilterChange: (filter: ContentFilter) => void;
  onDesktopHiddenChange: (hide: boolean) => void;
  onTaskbarHiddenChange: (hide: boolean) => void;
  onShortcutArrowHiddenChange: (hide: boolean) => void;
  onDesktopControlChange: (partial: Partial<DesktopControlConfig>) => void;
  onDesktopHotkeyChange: (
    accelerator: string
  ) => Promise<{ ok: boolean; hotkey: string; conflict?: boolean }>;
  onAddFolder: () => void;
  onRemoveFolder: (folder: string) => void;
  onRefresh: () => void;
}

export const ThemePage: React.FC<ThemePageProps> = ({
  activeTab,
  settings,
  isDark,
  supportsNativeMaterial,
  autoStartState,
  lockStatus,
  desktopVisibility,
  shortcutArrowHidden,
  workshopCount,
  hiddenCount,
  subtitleCacheStats,
  subtitleModelInfo,
  subtitleModelDownload,
  bgSubtitleStatus,
  updateState,
  messages,
  onOpenHiddenManager,
  onClearSubtitleCache,
  onSubtitleModelTierChange,
  onDownloadQualityModels,
  onCancelQualityModelsDownload,
  onDeleteQualityModels,
  onBackgroundSubtitleGenChange,
  onAppearanceChange,
  onPresetChange,
  onMaterialModeChange,
  onMaterialLevelChange,
  onUiMaterialModeChange,
  onUiMaterialLevelChange,
  onLanguageChange,
  onTranslationLanguageChange,
  onStartupModeChange,
  onSilentStartChange,
  onCloseToTrayChange,
  onAutoUpdateChange,
  onCheckUpdate,
  onInstallUpdate,
  onCancelUpdate,
  onOpenFeedback,
  onPasscodeModeSelect,
  onPasscodeChangeClick,
  onLockTriggerChange,
  onContentFilterChange,
  onDesktopHiddenChange,
  onTaskbarHiddenChange,
  onShortcutArrowHiddenChange,
  onDesktopControlChange,
  onDesktopHotkeyChange,
  onAddFolder,
  onRemoveFolder,
  onRefresh,
}) => {
  const showWindowIntensity = settings.materialMode !== 'off';
  const showUiIntensity = settings.uiMaterialMode !== 'off';
  const showSilentStart = autoStartState.mode !== 'off';
  const passcodeSegmentValue: 'off' | LockMode = lockStatus.enabled ? lockStatus.mode : 'off';

  if (activeTab === 'general') {
    const languageSelectOptions: { value: LanguageSetting; label: string }[] = [
      { value: 'system', label: messages.languageSystem },
      ...LANGUAGE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.nativeLabel })),
    ];

    return (
      <div className="theme-page" key="general">
        {/* Language & Translation Card */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Globe size={16} strokeWidth={2} />
                </span>
                <span>{messages.language}</span>
              </span>

              <GlassSelect<LanguageSetting>
                value={settings.language}
                options={languageSelectOptions}
                onChange={onLanguageChange}
                ariaLabel={messages.language}
                minWidth={164}
              />
            </div>

            <div className="setting-row setting-row--spaced">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Languages size={16} strokeWidth={2} />
                </span>
                <span>{messages.translationLanguage}</span>
              </span>

              <GlassSelect<LanguageSetting>
                value={settings.translationLanguage}
                options={languageSelectOptions}
                onChange={onTranslationLanguageChange}
                ariaLabel={messages.translationLanguage}
                minWidth={164}
              />
            </div>

            <div className="setting-row setting-row--spaced">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Cpu size={16} strokeWidth={2} />
                </span>
                <span>{messages.subtitleModelTier}</span>
                {subtitleModelInfo && (
                  <span className="update-version-badge">
                    {subtitleModelInfo.activeTier === 'quality'
                      ? messages.subtitleTierQuality
                      : messages.subtitleTierFast}
                    {subtitleModelInfo.vramMb >= 1024
                      ? ` · ${Math.round(subtitleModelInfo.vramMb / 1024)}GB VRAM`
                      : ''}
                  </span>
                )}
              </span>

              <CapsuleTabs<SubtitleModelTier>
                compact
                value={settings.subtitleModelTier}
                onChange={onSubtitleModelTierChange}
                options={[
                  { value: 'auto', label: messages.subtitleTierAuto },
                  { value: 'quality', label: messages.subtitleTierQuality },
                  { value: 'fast', label: messages.subtitleTierFast },
                ]}
              />
            </div>

            {subtitleModelInfo &&
              (subtitleModelDownload?.state === 'downloading' ||
                subtitleModelDownload?.state === 'error' ||
                subtitleModelInfo.qualityInstalled ||
                settings.subtitleModelTier === 'quality' ||
                (settings.subtitleModelTier === 'auto' &&
                  subtitleModelInfo.recommendedTier === 'quality')) && (
                <div className="setting-row setting-row--spaced">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      <Download size={16} strokeWidth={2} />
                    </span>
                    <span>{messages.subtitleQualityModel}</span>
                    <span className="update-version-badge">
                      {subtitleModelInfo.qualityUpgradeAvailable ? '1.0 GB' : '2.1 GB'}
                    </span>
                  </span>

                  <div className="update-row-right">
                    {subtitleModelDownload?.state === 'downloading' ? (
                      <button
                        type="button"
                        className="update-progress-pill update-progress-pill--cancelable"
                        role="progressbar"
                        aria-valuenow={subtitleModelDownload.pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${subtitleModelDownload.pct}% — ${messages.cancel}`}
                        onClick={onCancelQualityModelsDownload}
                        style={{ '--dl-pct': subtitleModelDownload.pct } as React.CSSProperties}
                      >
                        <span className="update-progress-fill" aria-hidden="true">
                          <span
                            className="update-progress-fill-bar"
                            style={{ width: `${subtitleModelDownload.pct}%` }}
                          />
                        </span>
                        <span className="update-progress-label update-progress-label--pct">
                          {subtitleModelDownload.pct}%
                        </span>
                        <span className="update-progress-label update-progress-label--cancel">
                          <X size={13} strokeWidth={2.4} />
                          <span>{messages.cancel}</span>
                        </span>
                      </button>
                    ) : subtitleModelDownload?.state === 'error' ? (
                      <button
                        type="button"
                        className="pill-btn update-swap-btn update-swap-btn--error"
                        onClick={onDownloadQualityModels}
                        aria-label={messages.updateRetry}
                      >
                        <span className="update-swap-default">{messages.updateDownloadFailed}</span>
                        <span className="update-swap-hover">
                          <RefreshCw size={13} strokeWidth={2.2} />
                          <span>{messages.updateRetry}</span>
                        </span>
                      </button>
                    ) : subtitleModelInfo.qualityInstalled &&
                      subtitleModelInfo.qualityUpgradeAvailable ? (
                      <button
                        type="button"
                        className="pill-btn pill-btn--accent"
                        onClick={onDownloadQualityModels}
                      >
                        <span className="inline-label-icon">
                          <RefreshCw size={13} strokeWidth={2.2} />
                        </span>
                        <span>{messages.subtitleQualityUpdate}</span>
                      </button>
                    ) : subtitleModelInfo.qualityInstalled ? (
                      <button
                        type="button"
                        className="pill-btn update-swap-btn update-swap-btn--danger"
                        onClick={onDeleteQualityModels}
                        aria-label={messages.subtitleQualityRemove}
                      >
                        <span className="update-swap-default">
                          {messages.subtitleQualityInstalled}
                        </span>
                        <span className="update-swap-hover">
                          <X size={13} strokeWidth={2.4} />
                          <span>{messages.subtitleQualityRemove}</span>
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="pill-btn pill-btn--accent"
                        onClick={onDownloadQualityModels}
                      >
                        <span className="inline-label-icon">
                          <Download size={14} strokeWidth={2.2} />
                        </span>
                        <span>{messages.subtitleQualityDownload}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

            <div className="setting-row setting-row--spaced">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Captions size={16} strokeWidth={2} />
                </span>
                <span>{messages.subtitleBgGen}</span>
                {settings.backgroundSubtitleGen && bgSubtitleStatus.total > 0 && (
                  <span className="update-version-badge">
                    {bgSubtitleStatus.state === 'running'
                      ? `${messages.subtitleBgRunning} ${bgSubtitleStatus.currentPct}% · ${bgSubtitleStatus.done}/${bgSubtitleStatus.total}`
                      : bgSubtitleStatus.state === 'done'
                      ? `${messages.subtitleBgDone} · ${bgSubtitleStatus.done}/${bgSubtitleStatus.total}`
                      : `${messages.subtitleBgWaiting} · ${bgSubtitleStatus.done}/${bgSubtitleStatus.total}`}
                  </span>
                )}
              </span>

              <JellyToggle
                checked={settings.backgroundSubtitleGen}
                onChange={onBackgroundSubtitleGenChange}
                ariaLabel={messages.subtitleBgGen}
              />
            </div>

            <div className="setting-row setting-row--spaced">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Trash2 size={16} strokeWidth={2} />
                </span>
                <span>{messages.subtitleCache}</span>
              </span>

              <div className="update-row-right">
                {subtitleCacheStats.count > 0 ? (
                  <button
                    type="button"
                    className="pill-btn update-swap-btn update-swap-btn--danger"
                    onClick={onClearSubtitleCache}
                    aria-label={messages.clear}
                  >
                    <span className="update-swap-default">
                      {subtitleCacheStats.totalBytes >= 1024 * 1024
                        ? `${(subtitleCacheStats.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(subtitleCacheStats.totalBytes / 1024))} KB`}
                    </span>
                    <span className="update-swap-hover">
                      <Trash2 size={13} strokeWidth={2.2} />
                      <span>{messages.clear}</span>
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pill-btn"
                    disabled
                    style={{ opacity: 0.55 }}
                  >
                    <span>{messages.subtitleCacheEmpty}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Startup & Tray Card: grouped together (Auto Start 3-segment + collapsible Silent Start + Tray Residence) */}
        <section className="theme-section">
          <div className="theme-card theme-card--collapsible glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Power size={16} strokeWidth={2} />
                </span>
                <span>{messages.autoStart}</span>
              </span>

              <CapsuleTabs<StartupMode>
                compact
                value={autoStartState.mode}
                onChange={(mode) => onStartupModeChange(mode)}
                options={[
                  { value: 'off', label: messages.startupOff },
                  { value: 'normal', label: messages.startupNormal },
                  { value: 'scheduled', label: messages.startupScheduled },
                ]}
              />
            </div>

            <div className={`level-collapse${showSilentStart ? ' is-open' : ''}`}>
              <div className="level-collapse-inner">
                <div className="level-collapse-content">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      <BellOff size={16} strokeWidth={2} />
                    </span>
                    <span>{messages.silentStart}</span>
                  </span>
                  <JellyToggle
                    checked={autoStartState.silentStart}
                    onChange={onSilentStartChange}
                    ariaLabel={messages.silentStart}
                  />
                </div>
              </div>
            </div>

            <div className="setting-row setting-row--spaced">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <PanelBottomClose size={16} strokeWidth={2} />
                </span>
                <span>{messages.closeToTray}</span>
              </span>
              <JellyToggle
                checked={settings.closeToTray}
                onChange={onCloseToTrayChange}
                ariaLabel={messages.closeToTray}
              />
            </div>
          </div>
        </section>

        {/* Passcode Card: 3-segment capsule (Off / PIN / Pattern) + collapsible Lock Trigger */}
        <section className="theme-section">
          <div className="theme-card theme-card--collapsible glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Lock size={16} strokeWidth={2} />
                </span>
                <span>{messages.passcode}</span>
              </span>

              <div className="passcode-row-controls">
                {lockStatus.enabled && (
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={onPasscodeChangeClick}
                  >
                    {messages.passcodeChange}
                  </button>
                )}
                <CapsuleTabs<'off' | LockMode>
                  compact
                  value={passcodeSegmentValue}
                  onChange={(next) => onPasscodeModeSelect(next)}
                  options={[
                    { value: 'off', label: messages.passcodeOff },
                    { value: 'pin', label: messages.passcodePin },
                    { value: 'pattern', label: messages.passcodePattern },
                  ]}
                />
              </div>
            </div>

            <div className={`level-collapse${lockStatus.enabled ? ' is-open' : ''}`}>
              <div className="level-collapse-inner">
                <div className="level-collapse-content">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      <ShieldCheck size={16} strokeWidth={2} />
                    </span>
                    <span>{messages.lockTrigger}</span>
                  </span>
                  <CapsuleTabs<LockTrigger>
                    compact
                    value={settings.lockTrigger}
                    onChange={(trigger) => onLockTriggerChange(trigger)}
                    options={[
                      { value: 'window', label: messages.lockOnWindow },
                      { value: 'app', label: messages.lockOnApp },
                    ]}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Content Rating Filter */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Shield size={16} strokeWidth={2} />
                </span>
                <span>{messages.contentFilter}</span>
              </span>

              <CapsuleTabs<ContentFilter>
                compact
                value={settings.contentFilter}
                onChange={(filter) => onContentFilterChange(filter)}
                options={[
                  { value: 'all', label: messages.filterAll },
                  { value: 'safe', label: messages.filterSafe },
                  { value: 'adult', label: messages.filterAdult },
                ]}
              />
            </div>

            <div className="setting-row setting-row--spaced">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <EyeOff size={16} strokeWidth={2} />
                </span>
                <span>{messages.hiddenItems}</span>
                {hiddenCount > 0 && (
                  <span className="update-version-badge">{hiddenCount}</span>
                )}
              </span>

              <button type="button" className="pill-btn" onClick={onOpenHiddenManager}>
                <span>{messages.manageHidden}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Folders Section */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <FolderOpen size={16} strokeWidth={2} />
                </span>
                <span>{messages.folders}</span>
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-8)' }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onRefresh}
                  aria-label={messages.refresh}
                >
                  <RefreshCw size={15} strokeWidth={2} />
                </button>
                <button type="button" className="pill-btn" onClick={onAddFolder}>
                  <span className="inline-label-icon">
                    <FolderPlus size={14} strokeWidth={2} />
                  </span>
                  <span>{messages.addFolder}</span>
                </button>
              </div>
            </div>

            <div className="folder-list">
              <div className="folder-chip">
                <span>{messages.workshop}</span>
                <span style={{ color: 'var(--text-secondary)' }}>{workshopCount}</span>
              </div>

              {settings.customFolders.map((folder) => {
                const shortName = folder.split(/[/\\]/).filter(Boolean).pop() || folder;
                return (
                  <div className="folder-chip" key={folder} title={folder}>
                    <span className="folder-chip-text">{shortName}</span>
                    <button
                      type="button"
                      className="folder-chip-remove"
                      onClick={() => onRemoveFolder(folder)}
                      aria-label="Remove"
                    >
                      <X size={12} strokeWidth={2.4} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Software Update Card */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Download size={16} strokeWidth={2} />
                </span>
                <span>{messages.checkUpdate}</span>
                <span className="update-version-badge">v{updateState.currentVersion}</span>
              </span>

              <div className="update-row-right">
                {updateState.status === 'available' && updateState.latestVersion ? (
                  <button
                    type="button"
                    className="pill-btn pill-btn--accent"
                    onClick={onInstallUpdate}
                  >
                    <span className="inline-label-icon">
                      <Download size={14} strokeWidth={2.2} />
                    </span>
                    <span>
                      {messages.updateNewVersion} v{updateState.latestVersion}
                    </span>
                  </button>
                ) : updateState.status === 'ready' && updateState.latestVersion ? (
                  <button
                    type="button"
                    className="pill-btn pill-btn--accent"
                    onClick={onInstallUpdate}
                  >
                    <span className="inline-label-icon">
                      <Download size={14} strokeWidth={2.2} />
                    </span>
                    <span>
                      {messages.updateReady} v{updateState.latestVersion}
                    </span>
                  </button>
                ) : updateState.status === 'downloading' ? (
                  <button
                    type="button"
                    className="update-progress-pill update-progress-pill--cancelable"
                    role="progressbar"
                    aria-valuenow={updateState.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${updateState.progress}% — ${messages.cancel}`}
                    onClick={onCancelUpdate}
                    style={{ '--dl-pct': updateState.progress } as React.CSSProperties}
                  >
                    <span className="update-progress-fill" aria-hidden="true">
                      <span
                        className="update-progress-fill-bar"
                        style={{ width: `${updateState.progress}%` }}
                      />
                    </span>
                    <span className="update-progress-label update-progress-label--pct">
                      {updateState.progress}%
                    </span>
                    <span className="update-progress-label update-progress-label--cancel">
                      <X size={13} strokeWidth={2.4} />
                      <span>{messages.cancel}</span>
                    </span>
                  </button>
                ) : updateState.status === 'installing' ? (
                  <div
                    className="update-progress-pill"
                    role="progressbar"
                    aria-valuenow={100}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    style={{ '--dl-pct': 100 } as React.CSSProperties}
                  >
                    <span className="update-progress-fill" aria-hidden="true">
                      <span className="update-progress-fill-bar" style={{ width: '100%' }} />
                    </span>
                    <span className="update-progress-label">{messages.updateInstalling}</span>
                  </div>
                ) : updateState.status === 'error' ? (
                  <button
                    type="button"
                    className="pill-btn update-swap-btn update-swap-btn--error"
                    onClick={updateState.latestVersion ? onInstallUpdate : onCheckUpdate}
                    aria-label={messages.updateRetry}
                  >
                    <span className="update-swap-default">
                      {updateState.latestVersion
                        ? messages.updateDownloadFailed
                        : messages.updateFailed}
                    </span>
                    <span className="update-swap-hover">
                      <RefreshCw size={13} strokeWidth={2.2} />
                      <span>{messages.updateRetry}</span>
                    </span>
                  </button>
                ) : updateState.status === 'up-to-date' ? (
                  <button
                    type="button"
                    className="pill-btn update-swap-btn"
                    onClick={onCheckUpdate}
                    aria-label={messages.checkUpdate}
                  >
                    <span className="update-swap-default">{messages.updateUpToDate}</span>
                    <span className="update-swap-hover">
                      <RefreshCw size={13} strokeWidth={2.2} />
                      <span>{messages.checkUpdate}</span>
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={onCheckUpdate}
                    disabled={updateState.status === 'checking'}
                    aria-label={messages.checkUpdate}
                  >
                    <span className="inline-label-icon">
                      <RefreshCw
                        size={14}
                        strokeWidth={2}
                        className={updateState.status === 'checking' ? 'wpp-spin' : undefined}
                      />
                    </span>
                    <span>
                      {updateState.status === 'checking'
                        ? messages.updateChecking
                        : messages.checkUpdate}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Sparkles size={16} strokeWidth={2} />
                </span>
                <span>{messages.autoUpdate}</span>
              </span>
              <JellyToggle
                checked={settings.autoUpdate}
                onChange={onAutoUpdateChange}
                ariaLabel={messages.autoUpdate}
              />
            </div>
          </div>
        </section>

        {/* Feedback Card */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <MessageSquarePlus size={16} strokeWidth={2} />
                </span>
                <span>{messages.feedback}</span>
              </span>
              <button type="button" className="pill-btn" onClick={onOpenFeedback}>
                <span>{messages.feedbackOpen}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (activeTab === 'desktop') {
    const dc = settings.desktopControl;
    return (
      <div className="theme-page" key="desktop">
        {/* Group 1: Desktop Icons & Taskbar Direct Visibility */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <LayoutGrid size={16} strokeWidth={2} />
                </span>
                <span>{messages.desktopIcons}</span>
              </span>
              <JellyToggle
                checked={!desktopVisibility.desktopHidden}
                onChange={(show) => onDesktopHiddenChange(!show)}
                ariaLabel={messages.desktopIcons}
              />
            </div>

            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <PanelBottom size={16} strokeWidth={2} />
                </span>
                <span>{messages.taskbar}</span>
              </span>
              <JellyToggle
                checked={!desktopVisibility.taskbarHidden}
                onChange={(show) => onTaskbarHiddenChange(!show)}
                ariaLabel={messages.taskbar}
              />
            </div>

            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Sparkles size={16} strokeWidth={2} />
                </span>
                <span>{messages.hideShortcutArrow}</span>
              </span>
              <JellyToggle
                checked={shortcutArrowHidden}
                onChange={onShortcutArrowHiddenChange}
                ariaLabel={messages.hideShortcutArrow}
              />
            </div>
          </div>
        </section>

        {/* Group 2: Global Triggers & Linked Targets */}
        <section className="theme-section">
          <div className="theme-card glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <MousePointerClick size={16} strokeWidth={2} />
                </span>
                <span>{messages.dblDesktop}</span>
              </span>
              <JellyToggle
                checked={dc.triggerDesktopDblClick}
                onChange={(val) => onDesktopControlChange({ triggerDesktopDblClick: val })}
                ariaLabel={messages.dblDesktop}
              />
            </div>

            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Keyboard size={16} strokeWidth={2} />
                </span>
                <span>{messages.dblCtrl}</span>
              </span>
              <JellyToggle
                checked={dc.triggerCtrlDblTap}
                onChange={(val) => onDesktopControlChange({ triggerCtrlDblTap: val })}
                ariaLabel={messages.dblCtrl}
              />
            </div>

            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Command size={16} strokeWidth={2} />
                </span>
                <span>{messages.hotkey}</span>
              </span>
              <HotkeyRecorder
                value={dc.hotkey}
                onChange={onDesktopHotkeyChange}
                messages={messages}
              />
            </div>

            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Link2 size={16} strokeWidth={2} />
                </span>
                <span>{messages.linkTarget}</span>
              </span>

              <div className="link-chip-group">
                <button
                  type="button"
                  className={`link-chip${dc.linkDesktopIcons ? ' is-active' : ''}`}
                  onClick={() =>
                    onDesktopControlChange({ linkDesktopIcons: !dc.linkDesktopIcons })
                  }
                >
                  {messages.chipIcons}
                </button>
                <button
                  type="button"
                  className={`link-chip${dc.linkTaskbar ? ' is-active' : ''}`}
                  onClick={() => onDesktopControlChange({ linkTaskbar: !dc.linkTaskbar })}
                >
                  {messages.chipTaskbar}
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="theme-page" key="presets">
      {/* Preset Cards Section */}
      <section className="theme-section">
        <div className="theme-section-header">
          <h2 className="theme-section-title">
            <span className="inline-label-icon inline-label-icon--section">
              <Palette size={16} strokeWidth={2} />
            </span>
            <span>{messages.presets}</span>
          </h2>
        </div>

        <div className="preset-grid">
          {THEME_PRESETS.map((preset) => {
            const palette = isDark ? preset.dark : preset.light;
            const selected = settings.presetId === preset.id;
            return (
              <Card3D
                key={preset.id}
                maxTilt={9}
                hoverScale={1.022}
                glareOpacity={0.44}
                className={`preset-card glass-surface${selected ? ' is-selected' : ''}`}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onPresetChange(preset.id, {
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    onPresetChange(preset.id, {
                      x: rect.left + rect.width / 2,
                      y: rect.top + rect.height / 2,
                    });
                  }
                }}
              >
                <div
                  className="preset-preview"
                  style={{ background: palette.swatchGradient }}
                >
                  <div className="preset-preview-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="preset-preview-bar" />
                </div>

                <div className="preset-card-footer">
                  <span className="preset-card-name">
                    {messages.presetNames[preset.id]}
                  </span>
                  <span className="preset-check">
                    <Check size={14} strokeWidth={2.6} />
                  </span>
                </div>
              </Card3D>
            );
          })}
        </div>
      </section>

      {/* Appearance Section */}
      <section className="theme-section">
        <div className="theme-card glass-surface">
          <div className="setting-row">
            <span className="setting-row-label">
              <span className="inline-label-icon">
                {isDark ? <Moon size={16} strokeWidth={2} /> : <Sun size={16} strokeWidth={2} />}
              </span>
              <span>{messages.appearance}</span>
            </span>

            <CapsuleTabs<AppearanceMode>
              compact
              value={settings.appearanceMode}
              onChange={(mode, origin) => onAppearanceChange(mode, origin)}
              options={[
                {
                  value: 'system',
                  label: messages.auto,
                  icon: <Monitor size={13} strokeWidth={2} />,
                },
                {
                  value: 'light',
                  label: messages.light,
                  icon: <Sun size={13} strokeWidth={2} />,
                },
                {
                  value: 'dark',
                  label: messages.dark,
                  icon: <Moon size={13} strokeWidth={2} />,
                },
              ]}
            />
          </div>
        </div>
      </section>

      {/* Window Material Section (Windows 11+ native Mica / Acrylic; hidden on Windows 10) */}
      {supportsNativeMaterial && (
        <section className="theme-section">
          <div className="theme-card theme-card--collapsible glass-surface">
            <div className="setting-row">
              <span className="setting-row-label">
                <span className="inline-label-icon">
                  <Layers size={16} strokeWidth={2} />
                </span>
                <span>{messages.windowMaterial}</span>
              </span>

              <CapsuleTabs<MaterialMode>
                compact
                value={settings.materialMode}
                onChange={(mode) => onMaterialModeChange(mode)}
                options={[
                  { value: 'off', label: messages.matOff },
                  { value: 'transparent', label: messages.matClear },
                  { value: 'blur', label: messages.matBlur },
                ]}
              />
            </div>

            <div className={`level-collapse${showWindowIntensity ? ' is-open' : ''}`}>
              <div className="level-collapse-inner">
                <div className="level-collapse-content">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      <Sliders size={16} strokeWidth={2} />
                    </span>
                    <span>
                      {settings.materialMode === 'transparent'
                        ? messages.matClear
                        : messages.matBlur}
                    </span>
                  </span>

                  <CapsuleTabs<MaterialLevel>
                    compact
                    value={settings.materialLevel}
                    onChange={(lvl) => onMaterialLevelChange(lvl)}
                    options={[
                      { value: 'low', label: messages.low },
                      { value: 'medium', label: messages.medium },
                      { value: 'high', label: messages.high },
                    ]}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* In-App Material Section (Controls / Cards / Popovers / Player / TitleBar: Off / Glass / Blur) */}
      <section className="theme-section">
        <div className="theme-card theme-card--collapsible glass-surface">
          <div className="setting-row">
            <span className="setting-row-label">
              <span className="inline-label-icon">
                <Sparkles size={16} strokeWidth={2} />
              </span>
              <span>{messages.uiMaterial}</span>
            </span>

            <CapsuleTabs<UiMaterialMode>
              compact
              value={settings.uiMaterialMode}
              onChange={(mode) => onUiMaterialModeChange(mode)}
              options={[
                { value: 'off', label: messages.uiMatOff },
                { value: 'glass', label: messages.uiMatGlass },
                { value: 'blur', label: messages.uiMatBlur },
              ]}
            />
          </div>

          <div className={`level-collapse${showUiIntensity ? ' is-open' : ''}`}>
            <div className="level-collapse-inner">
              <div className="level-collapse-content">
                <span className="setting-row-label">
                  <span className="inline-label-icon">
                    <Sliders size={16} strokeWidth={2} />
                  </span>
                  <span>
                    {settings.uiMaterialMode === 'glass'
                      ? messages.uiMatGlass
                      : messages.uiMatBlur}
                  </span>
                </span>

                <CapsuleTabs<MaterialLevel>
                  compact
                  value={settings.uiMaterialLevel}
                  onChange={(lvl) => onUiMaterialLevelChange(lvl)}
                  options={[
                    { value: 'low', label: messages.low },
                    { value: 'medium', label: messages.medium },
                    { value: 'high', label: messages.high },
                  ]}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
