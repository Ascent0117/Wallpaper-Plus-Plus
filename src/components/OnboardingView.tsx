import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Command,
  Film,
  FolderOpen,
  FolderPlus,
  Globe,
  Keyboard,
  Languages,
  Layers,
  LayoutGrid,
  Lock,
  Monitor,
  Moon,
  MousePointerClick,
  Palette,
  Power,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { CapsuleTabs } from './CapsuleTabs';
import { Card3D } from './Card3D';
import { GlassSelect } from './GlassSelect';
import { HotkeyRecorder } from './HotkeyRecorder';
import { LANGUAGE_OPTIONS, Messages } from '../i18n/strings';
import { THEME_PRESETS } from '../theme/presets';
import appIconUrl from '../assets/app-icon.png';
import {
  AppearanceMode,
  AppSettings,
  ContentFilter,
  DesktopVisibilityState,
  LanguageSetting,
  LockStatus,
  MaterialLevel,
  MaterialMode,
  PresetId,
  UiMaterialMode,
} from '../types';

interface OnboardingViewProps {
  settings: AppSettings;
  isDark: boolean;
  supportsNativeMaterial: boolean;
  desktopVisibility: DesktopVisibilityState;
  lockStatus: LockStatus;
  workshopCount: number;
  messages: Messages;
  onLanguageChange: (language: LanguageSetting) => void;
  onTranslationLanguageChange: (language: LanguageSetting) => void;
  onEnableBackgroundSubtitleGen: () => void;
  onAppearanceChange: (mode: AppearanceMode, origin?: { x: number; y: number }) => void;
  onPresetChange: (presetId: PresetId, origin?: { x: number; y: number }) => void;
  onMaterialModeChange: (mode: MaterialMode) => void;
  onMaterialLevelChange: (level: MaterialLevel) => void;
  onUiMaterialModeChange: (mode: UiMaterialMode) => void;
  onUiMaterialLevelChange: (level: MaterialLevel) => void;
  onContentFilterChange: (filter: ContentFilter) => void;
  onAddFolder: () => void;
  onRemoveFolder: (folder: string) => void;
  onDesktopHotkeyChange: (
    accelerator: string
  ) => Promise<{ ok: boolean; hotkey: string; conflict?: boolean }>;
  onEnableShortcutArrowHide: () => Promise<void>;
  onEnableScheduledAutoStart: () => Promise<void>;
  onOpenPasscodeSetup: () => void;
  onComplete: () => void;
}

const TOTAL_STEPS = 13;

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  settings,
  isDark,
  supportsNativeMaterial,
  desktopVisibility,
  lockStatus,
  workshopCount,
  messages,
  onLanguageChange,
  onTranslationLanguageChange,
  onEnableBackgroundSubtitleGen,
  onAppearanceChange,
  onPresetChange,
  onMaterialModeChange,
  onMaterialLevelChange,
  onUiMaterialModeChange,
  onUiMaterialLevelChange,
  onContentFilterChange,
  onAddFolder,
  onRemoveFolder,
  onDesktopHotkeyChange,
  onEnableShortcutArrowHide,
  onEnableScheduledAutoStart,
  onOpenPasscodeSetup,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [triedDblDesktop, setTriedDblDesktop] = useState(false);
  const [triedDblCtrl, setTriedDblCtrl] = useState(false);
  const [ctrlTapCount, setCtrlTapCount] = useState(0);
  const [triedDblEsc, setTriedDblEsc] = useState(false);
  const [escTapCount, setEscTapCount] = useState(0);
  const [enablingShortcutArrow, setEnablingShortcutArrow] = useState(false);
  const [enablingAutoStart, setEnablingAutoStart] = useState(false);

  const lastSeqRef = useRef<number>(desktopVisibility.seq ?? 0);
  const lastCtrlTsRef = useRef<number>(0);
  const lastEscPracticeTsRef = useRef<number>(0);

  const showMaterialLevel = settings.materialMode !== 'off';
  const showUiMaterialLevel = settings.uiMaterialMode !== 'off';
  const dc = settings.desktopControl;

  // Interactive detection strictly scoped to each step's own trigger source:
  // Step 5 ONLY reacts to real 'desktop_dblclick'; Step 6 ONLY reacts to 'ctrl_dbltap' (or local Ctrl double-tap).
  useEffect(() => {
    const seq = desktopVisibility.seq ?? 0;
    if (seq === lastSeqRef.current) return;
    lastSeqRef.current = seq;

    if (step === 5 && desktopVisibility.source === 'desktop_dblclick') {
      setTriedDblDesktop(true);
    } else if (step === 6 && desktopVisibility.source === 'ctrl_dbltap') {
      setCtrlTapCount(2);
      setTriedDblCtrl(true);
    }
  }, [desktopVisibility.seq, desktopVisibility.source, step]);

  // Local double-tap Ctrl key detection on Step 6 for immediate tactile keycap feedback
  useEffect(() => {
    if (step !== 6) {
      setCtrlTapCount(0);
      lastCtrlTsRef.current = 0;
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Control' || e.repeat) return;
      const now = performance.now();
      if (lastCtrlTsRef.current > 0 && now - lastCtrlTsRef.current <= 460) {
        setCtrlTapCount(2);
        setTriedDblCtrl(true);
        lastCtrlTsRef.current = 0;
      } else {
        setCtrlTapCount(1);
        lastCtrlTsRef.current = now;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);

  const stepMeta = [
    { icon: null, title: messages.onboardingWelcome },
    { icon: <Globe size={17} strokeWidth={2} />, title: messages.onboardingStepLanguage },
    { icon: <Layers size={17} strokeWidth={2} />, title: messages.onboardingStepAppearance },
    { icon: <Palette size={17} strokeWidth={2} />, title: messages.onboardingStepPresets },
    { icon: <FolderOpen size={17} strokeWidth={2} />, title: messages.onboardingStepMedia },
    {
      icon: <MousePointerClick size={17} strokeWidth={2} />,
      title: messages.onboardingStepDblDesktop,
    },
    { icon: <Keyboard size={17} strokeWidth={2} />, title: messages.onboardingStepDblCtrl },
    { icon: <Command size={17} strokeWidth={2} />, title: messages.onboardingStepHotkey },
    { icon: <Keyboard size={17} strokeWidth={2} />, title: messages.onboardingStepDblEsc },
    { icon: <Sparkles size={17} strokeWidth={2} />, title: messages.onboardingStepShortcutArrow },
    { icon: <Power size={17} strokeWidth={2} />, title: messages.onboardingStepAutoStart },
    { icon: <Captions size={17} strokeWidth={2} />, title: messages.onboardingStepBgSubtitle },
    { icon: <Lock size={17} strokeWidth={2} />, title: messages.onboardingStepSecurity },
  ];

  // Local double-tap Esc practice detection on Step 8
  useEffect(() => {
    if (step !== 8) {
      setEscTapCount(0);
      lastEscPracticeTsRef.current = 0;
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      e.preventDefault();
      const now = performance.now();
      if (lastEscPracticeTsRef.current > 0 && now - lastEscPracticeTsRef.current <= 420) {
        setEscTapCount(2);
        setTriedDblEsc(true);
        lastEscPracticeTsRef.current = 0;
      } else {
        setEscTapCount(1);
        lastEscPracticeTsRef.current = now;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);

  const isLastStep = step === TOTAL_STEPS - 1;
  const languageSelectOptions: { value: LanguageSetting; label: string }[] = [
    { value: 'system', label: messages.languageSystem },
    ...LANGUAGE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.nativeLabel })),
  ];

  const handleEnableShortcutArrowAndNext = async () => {
    if (enablingShortcutArrow) return;
    setEnablingShortcutArrow(true);
    try {
      await onEnableShortcutArrowHide();
    } finally {
      setEnablingShortcutArrow(false);
      setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
    }
  };

  const handleEnableAutoStartAndNext = async () => {
    if (enablingAutoStart) return;
    setEnablingAutoStart(true);
    try {
      await onEnableScheduledAutoStart();
    } finally {
      setEnablingAutoStart(false);
      setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
    }
  };

  const handleEnableBgSubtitleAndNext = () => {
    onEnableBackgroundSubtitleGen();
    setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
  };

  return (
    <div className="onboarding-shell">
      <div className={`onboarding-card glass-surface${step === 3 ? ' is-wide' : ''}`}>
        {/* Top bar inside card: step indicator dots + skip */}
        <div className="onboarding-top">
          <div className="onboarding-dots" role="tablist" aria-label="Setup Steps">
            {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`onboarding-dot${idx === step ? ' is-active' : ''}${
                  idx < step ? ' is-done' : ''
                }`}
                onClick={() => setStep(idx)}
                aria-label={`Step ${idx + 1}`}
              />
            ))}
          </div>

          <button type="button" className="onboarding-skip" onClick={onComplete}>
            {messages.onboardingSkip}
          </button>
        </div>

        {/* Step body */}
        <div className="onboarding-body" key={step}>
          {/* Step 0: Welcome */}
          {step === 0 && (
            <div className="onboarding-welcome">
              <div className="onboarding-logo-wrap">
                <img
                  src={appIconUrl}
                  alt="Wallpaper++"
                  className="onboarding-logo"
                  draggable={false}
                />
              </div>

              <h1 className="onboarding-title">{messages.onboardingWelcome}</h1>

              <div className="onboarding-feature-pills">
                <span className="onboarding-feature-chip">
                  <Film size={14} strokeWidth={2} />
                  <span>{messages.videos}</span>
                </span>
                <span className="onboarding-feature-chip">
                  <Captions size={14} strokeWidth={2} />
                  <span>{messages.subtitles}</span>
                </span>
                <span className="onboarding-feature-chip">
                  <LayoutGrid size={14} strokeWidth={2} />
                  <span>{messages.desktop}</span>
                </span>
                <span className="onboarding-feature-chip">
                  <Palette size={14} strokeWidth={2} />
                  <span>{messages.presets}</span>
                </span>
                <span className="onboarding-feature-chip">
                  <Lock size={14} strokeWidth={2} />
                  <span>{messages.passcode}</span>
                </span>
              </div>
            </div>
          )}

          {step > 0 && step < 5 && (
            <div className="onboarding-step-header">
              <span className="onboarding-step-icon">{stepMeta[step].icon}</span>
              <h2 className="onboarding-step-title">{stepMeta[step].title}</h2>
            </div>
          )}

          {/* Step 1: Language & Translation */}
          {step === 1 && (
            <div className="onboarding-group">
              <div className="onboarding-panel">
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
                    minWidth={168}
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
                    minWidth={168}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Appearance & Material */}
          {step === 2 && (
            <div className="onboarding-group">
              <div className="onboarding-panel">
                <div className="setting-row">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      {isDark ? (
                        <Moon size={16} strokeWidth={2} />
                      ) : (
                        <Sun size={16} strokeWidth={2} />
                      )}
                    </span>
                    <span>{messages.appearance}</span>
                  </span>
                  <CapsuleTabs<AppearanceMode>
                    compact
                    value={settings.appearanceMode}
                    onChange={(val, origin) => onAppearanceChange(val, origin)}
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

              {supportsNativeMaterial && (
                <div className="onboarding-panel onboarding-panel--collapsible">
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
                      onChange={(val) => onMaterialModeChange(val)}
                      options={[
                        { value: 'off', label: messages.matOff },
                        { value: 'transparent', label: messages.matClear },
                        { value: 'blur', label: messages.matBlur },
                      ]}
                    />
                  </div>

                  <div className={`level-collapse${showMaterialLevel ? ' is-open' : ''}`}>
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
                          onChange={(val) => onMaterialLevelChange(val)}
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
              )}

              <div className="onboarding-panel onboarding-panel--collapsible">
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
                    onChange={(val) => onUiMaterialModeChange(val)}
                    options={[
                      { value: 'off', label: messages.uiMatOff },
                      { value: 'glass', label: messages.uiMatGlass },
                      { value: 'blur', label: messages.uiMatBlur },
                    ]}
                  />
                </div>

                <div className={`level-collapse${showUiMaterialLevel ? ' is-open' : ''}`}>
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
                        onChange={(val) => onUiMaterialLevelChange(val)}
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
            </div>
          )}

          {/* Step 3: Dedicated Theme Presets Step (Full Card3D tilt, glare, spring return & radial wave) */}
          {step === 3 && (
            <div className="preset-grid onboarding-preset-grid">
              {THEME_PRESETS.map((preset) => {
                const selected = settings.presetId === preset.id;
                const palette = isDark ? preset.dark : preset.light;
                return (
                  <Card3D
                    key={preset.id}
                    maxTilt={11}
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
          )}

          {/* Step 4: Media & Content Rating */}
          {step === 4 && (
            <div className="onboarding-group">
              <div className="onboarding-panel">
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
                    onChange={(val) => onContentFilterChange(val)}
                    options={[
                      { value: 'all', label: messages.filterAll },
                      { value: 'safe', label: messages.filterSafe },
                      { value: 'adult', label: messages.filterAdult },
                    ]}
                  />
                </div>

                <div className="setting-row">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      <FolderOpen size={16} strokeWidth={2} />
                    </span>
                    <span>{messages.folders}</span>
                  </span>
                  <button type="button" className="pill-btn" onClick={onAddFolder}>
                    <span className="inline-label-icon">
                      <FolderPlus size={14} strokeWidth={2} />
                    </span>
                    <span>{messages.addFolder}</span>
                  </button>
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
            </div>
          )}

          {/* Step 5: Interactive Guide — Double-Click Desktop */}
          {step === 5 && (
            <div className="onboarding-guide">
              <div className={`onboarding-hero-badge${triedDblDesktop ? ' is-success' : ''}`}>
                {triedDblDesktop ? (
                  <Check size={30} strokeWidth={2.5} />
                ) : (
                  <MousePointerClick size={30} strokeWidth={1.9} />
                )}
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepDblDesktop}</h2>
              <p className="onboarding-desc">{messages.onboardingDescDblDesktop}</p>

              <div className={`onboarding-try-pill${triedDblDesktop ? ' is-done' : ''}`}>
                {triedDblDesktop ? (
                  <>
                    <Check size={14} strokeWidth={2.6} />
                    <span>{messages.onboardingTriedDone}</span>
                  </>
                ) : (
                  <span>{messages.onboardingTryHint}</span>
                )}
              </div>
            </div>
          )}

          {/* Step 6: Interactive Guide — Double-Tap Ctrl */}
          {step === 6 && (
            <div className="onboarding-guide">
              <div className="onboarding-keycap-pair" aria-hidden="true">
                <span
                  className={`onboarding-keycap${
                    ctrlTapCount >= 1 || triedDblCtrl ? ' is-lit' : ''
                  }`}
                >
                  Ctrl
                </span>
                <span className="onboarding-keycap-plus">×</span>
                <span
                  className={`onboarding-keycap${
                    ctrlTapCount >= 2 || triedDblCtrl ? ' is-lit' : ''
                  }`}
                >
                  Ctrl
                </span>
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepDblCtrl}</h2>
              <p className="onboarding-desc">{messages.onboardingDescDblCtrl}</p>

              <div className={`onboarding-try-pill${triedDblCtrl ? ' is-done' : ''}`}>
                {triedDblCtrl ? (
                  <>
                    <Check size={14} strokeWidth={2.6} />
                    <span>{messages.onboardingTriedDone}</span>
                  </>
                ) : (
                  <span>{messages.onboardingTryHint}</span>
                )}
              </div>
            </div>
          )}

          {/* Step 7: Interactive Guide — Custom Global Hotkey */}
          {step === 7 && (
            <div className="onboarding-guide">
              <div className={`onboarding-hero-badge${dc.hotkey ? ' is-success' : ''}`}>
                <Command size={28} strokeWidth={2} />
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepHotkey}</h2>
              <p className="onboarding-desc">{messages.onboardingDescHotkey}</p>

              <div className="onboarding-hotkey-stage">
                <HotkeyRecorder
                  value={dc.hotkey}
                  onChange={onDesktopHotkeyChange}
                  messages={messages}
                />
              </div>
            </div>
          )}

          {/* Step 8: Interactive Guide — Double-Tap ESC to Close Window */}
          {step === 8 && (
            <div className="onboarding-guide" data-esc-practice="true">
              <div className="onboarding-keycap-pair" aria-hidden="true">
                <span
                  className={`onboarding-keycap${
                    escTapCount >= 1 || triedDblEsc ? ' is-lit' : ''
                  }`}
                >
                  Esc
                </span>
                <span className="onboarding-keycap-plus">×</span>
                <span
                  className={`onboarding-keycap${
                    escTapCount >= 2 || triedDblEsc ? ' is-lit' : ''
                  }`}
                >
                  Esc
                </span>
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepDblEsc}</h2>
              <p className="onboarding-desc">{messages.onboardingDescDblEsc}</p>

              <div className={`onboarding-try-pill${triedDblEsc ? ' is-done' : ''}`}>
                {triedDblEsc ? (
                  <>
                    <Check size={14} strokeWidth={2.6} />
                    <span>{messages.onboardingTriedDone}</span>
                  </>
                ) : (
                  <span>{messages.onboardingTryHint}</span>
                )}
              </div>
            </div>
          )}

          {/* Step 9: Optional Hide Desktop Shortcut Arrow */}
          {step === 9 && (
            <div className="onboarding-guide">
              <div className="onboarding-hero-badge">
                <Sparkles size={28} strokeWidth={2} />
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepShortcutArrow}</h2>
              <p className="onboarding-desc">{messages.onboardingDescShortcutArrow}</p>
            </div>
          )}

          {/* Step 10: Dedicated Auto Start Recommendation */}
          {step === 10 && (
            <div className="onboarding-guide">
              <div className="onboarding-hero-badge">
                <Power size={28} strokeWidth={2} />
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepAutoStart}</h2>
              <p className="onboarding-desc">{messages.onboardingDescAutoStart}</p>
            </div>
          )}

          {/* Step 11: Dedicated Idle Background Subtitles Recommendation */}
          {step === 11 && (
            <div className="onboarding-guide">
              <div className="onboarding-hero-badge">
                <Captions size={28} strokeWidth={2} />
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepBgSubtitle}</h2>
              <p className="onboarding-desc">{messages.onboardingDescBgSubtitle}</p>
            </div>
          )}

          {/* Step 12: Optional Privacy Passcode */}
          {step === 12 && (
            <div className="onboarding-security">
              <div className={`onboarding-lock-badge${lockStatus.enabled ? ' is-enabled' : ''}`}>
                {lockStatus.enabled ? (
                  <Check size={28} strokeWidth={2.4} />
                ) : (
                  <Lock size={26} strokeWidth={2} />
                )}
              </div>

              <h2 className="onboarding-guide-title">{messages.onboardingStepSecurity}</h2>

              <div className="onboarding-panel" style={{ width: '100%' }}>
                <div className="setting-row">
                  <span className="setting-row-label">
                    <span className="inline-label-icon">
                      <Lock size={16} strokeWidth={2} />
                    </span>
                    <span>{messages.passcode}</span>
                  </span>
                  {lockStatus.enabled ? (
                    <div className="onboarding-lock-actions">
                      <span className="onboarding-status-badge">
                        {messages.onboardingPasscodeDone}
                      </span>
                      <button type="button" className="pill-btn" onClick={onOpenPasscodeSetup}>
                        {messages.passcodeChange}
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="pill-btn" onClick={onOpenPasscodeSetup}>
                      {messages.onboardingPasscodeSet}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Navigation Footer */}
        <div className="onboarding-footer">
          {step === 0 ? (
            <button
              type="button"
              className="onboarding-primary-btn onboarding-primary-btn--wide"
              onClick={() => setStep(1)}
            >
              <span>{messages.onboardingStart}</span>
              <ArrowRight size={16} strokeWidth={2.2} />
            </button>
          ) : step === 9 || step === 10 || step === 11 ? (
            <>
              <button
                type="button"
                className="pill-btn onboarding-nav-btn"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <ChevronLeft size={15} strokeWidth={2.2} />
                <span>{messages.onboardingPrev}</span>
              </button>

              <div className="onboarding-footer-actions">
                <button
                  type="button"
                  className="pill-btn onboarding-nav-btn"
                  onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
                >
                  <span>{messages.onboardingNoThanks}</span>
                </button>
                <button
                  type="button"
                  className="onboarding-primary-btn"
                  disabled={step === 9 ? enablingShortcutArrow : step === 10 ? enablingAutoStart : false}
                  onClick={
                    step === 9
                      ? handleEnableShortcutArrowAndNext
                      : step === 10
                      ? handleEnableAutoStartAndNext
                      : handleEnableBgSubtitleAndNext
                  }
                >
                  <span>{messages.onboardingEnable}</span>
                  <Check size={16} strokeWidth={2.4} />
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="pill-btn onboarding-nav-btn"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <ChevronLeft size={15} strokeWidth={2.2} />
                <span>{messages.onboardingPrev}</span>
              </button>

              {isLastStep ? (
                <button type="button" className="onboarding-primary-btn" onClick={onComplete}>
                  <span>{messages.onboardingFinish}</span>
                  <Check size={16} strokeWidth={2.4} />
                </button>
              ) : (
                <button
                  type="button"
                  className="onboarding-primary-btn"
                  onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
                >
                  <span>{messages.onboardingNext}</span>
                  <ChevronRight size={16} strokeWidth={2.2} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
