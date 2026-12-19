import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Sparkles, Trash2, X } from 'lucide-react';
import { TitleBar, AppRoute } from './components/TitleBar';
import { TitlebarBlurLayer } from './components/TitlebarBlurLayer';
import { LockScreen } from './components/LockScreen';
import { OnboardingView } from './components/OnboardingView';
import { HomeTourOverlay } from './components/HomeTourOverlay';
import { PasscodeModal, PasscodeModalPurpose } from './components/PasscodeModal';
import { MediaDetailsModal } from './components/MediaDetailsModal';
import { HiddenItemsModal } from './components/HiddenItemsModal';
import { FeedbackDraft, FeedbackModal } from './components/FeedbackModal';
import { HomePage } from './pages/HomePage';
import { PlayerPage } from './pages/PlayerPage';
import { BackgroundSubtitleStatus, ThemePage } from './pages/ThemePage';
import { getMessages, resolveEffectiveLocale, Locale } from './i18n/strings';
import { applyThemeCssVars, runRadialThemeTransition } from './theme/applyTheme';
import {
  mergeOfflineTitleTranslations,
  scoreMediaSearch,
  setOfflineTitleTranslations,
} from './utils/fuzzySearch';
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
  MediaDetails,
  MediaItem,
  MediaKind,
  PresetId,
  ScanResult,
  SettingsTab,
  SortBy,
  SortOrder,
  StartupMode,
  SubtitleMode,
  SubtitleModelDownloadEvent,
  SubtitleModelInfo,
  SubtitleModelTier,
  SubtitleSourceLang,
  UiMaterialMode,
  UpdateState,
} from './types';

const DEFAULT_SETTINGS: AppSettings = {
  appearanceMode: 'system',
  presetId: 'azure',
  materialMode: 'blur',
  materialLevel: 'medium',
  uiMaterialMode: 'blur',
  uiMaterialLevel: 'medium',
  language: 'system',
  translationLanguage: 'system',
  subtitleMode: 'off',
  subtitleSourceLang: 'auto',
  subtitleModelTier: 'auto',
  backgroundSubtitleGen: false,
  customFolders: [],
  loopMode: 'single',
  playbackRate: 1,
  volume: 0.85,
  muted: false,
  contentFilter: 'all',
  closeToTray: true,
  autoUpdate: true,
  onboardingCompleted: false,
  lockTrigger: 'app',
  sortBy: 'recent',
  sortOrder: 'asc',
  activeTab: 'video',
  recentViews: {},
  hiddenIds: [],
  desktopControl: {
    triggerDesktopDblClick: true,
    triggerCtrlDblTap: true,
    linkDesktopIcons: true,
    linkTaskbar: true,
    hotkey: '',
  },
};

function matchesContentFilter(item: MediaItem, filter: ContentFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'adult') return item.isAdult;
  return !item.isAdult;
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>('home');
  const [activeTab, setActiveTab] = useState<MediaKind>('video');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [playerQueue, setPlayerQueue] = useState<MediaItem[]>([]);
  const [playerIndex, setPlayerIndex] = useState(0);

  // Multi-select state on Home
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  // Details modal, Feedback modal & Toast state
  const [detailsItem, setDetailsItem] = useState<MediaItem | null>(null);
  const [detailsData, setDetailsData] = useState<MediaDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [hiddenModalOpen, setHiddenModalOpen] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [homeTourActive, setHomeTourActive] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackDraft, setFeedbackDraft] = useState<FeedbackDraft>({
    kind: 'bug',
    title: '',
    body: '',
  });
  const [updateState, setUpdateState] = useState<UpdateState>({
    status: 'idle',
    currentVersion: '1.3.6',
    latestVersion: null,
    releaseNotes: null,
    progress: 0,
    error: null,
  });
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastReadyToastKeyRef = useRef<string>('');
  const escLastTsRef = useRef<number>(0);
  const lastEscKeyDownTsRef = useRef<number>(0);
  const lastFullscreenExitTsRef = useRef<number>(0);
  const singleEscTimerRef = useRef<number | null>(null);
  const wasFullscreenRef = useRef<boolean>(false);

  const [systemLocaleRaw, setSystemLocaleRaw] = useState<string>(() => navigator.language || 'en');
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [supportsNativeMaterial, setSupportsNativeMaterial] = useState<boolean>(true);
  const supportsNativeMaterialRef = useRef<boolean>(true);
  supportsNativeMaterialRef.current = supportsNativeMaterial;
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  settingsRef.current = settings;

  const [autoStartState, setAutoStartState] = useState<AutoStartState>({
    mode: 'off',
    silentStart: false,
  });
  const [desktopVisibility, setDesktopVisibility] = useState<DesktopVisibilityState>({
    desktopHidden: false,
    taskbarHidden: false,
  });
  const [shortcutArrowHidden, setShortcutArrowHidden] = useState<boolean>(false);
  const [shortcutArrowConfirmTarget, setShortcutArrowConfirmTarget] = useState<boolean | null>(null);
  const [clearCacheConfirmOpen, setClearCacheConfirmOpen] = useState<boolean>(false);
  const [deleteQualityConfirmOpen, setDeleteQualityConfirmOpen] = useState<boolean>(false);
  const [lockStatus, setLockStatus] = useState<LockStatus>({ enabled: false, mode: 'pin' });
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [bootReady, setBootReady] = useState<boolean>(false);
  const [passcodeModal, setPasscodeModal] = useState<{
    purpose: PasscodeModalPurpose;
    targetMode?: LockMode;
  } | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [miniMode, setMiniMode] = useState(false);
  const [subtitleCacheStats, setSubtitleCacheStats] = useState<{
    count: number;
    totalBytes: number;
  }>({ count: 0, totalBytes: 0 });
  const [subtitleModelInfo, setSubtitleModelInfo] = useState<SubtitleModelInfo | null>(null);
  const [subtitleModelDownload, setSubtitleModelDownload] =
    useState<SubtitleModelDownloadEvent | null>(null);
  const [bgSubtitleStatus, setBgSubtitleStatus] = useState<BackgroundSubtitleStatus>({
    state: 'off',
    done: 0,
    total: 0,
    currentTitle: '',
    currentPct: 0,
  });

  const [scanResult, setScanResult] = useState<ScanResult>({
    videos: [],
    images: [],
    workshopPaths: [],
    customFolders: [],
    scannedAt: 0,
  });
  const [isScanning, setIsScanning] = useState(false);
  const [hasInitialScan, setHasInitialScan] = useState(false);

  const locale: Locale = useMemo(
    () => resolveEffectiveLocale(settings.language, systemLocaleRaw),
    [settings.language, systemLocaleRaw]
  );
  const effectiveTranslationLang: Locale = useMemo(
    () => resolveEffectiveLocale(settings.translationLanguage, systemLocaleRaw),
    [settings.translationLanguage, systemLocaleRaw]
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const messages = useMemo(() => getMessages(locale), [locale]);

  const showToast = useCallback((text: string, ms = 1800) => {
    setToastText(text);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      toastTimerRef.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (singleEscTimerRef.current !== null) window.clearTimeout(singleEscTimerRef.current);
    };
  }, []);

  // Global conflict-free Double-ESC (<=350ms -> close window, incl. fullscreen) vs Single-ESC (240ms -> wpp:single-escape)
  useEffect(() => {
    const DOUBLE_ESC_MS = 350;
    const SINGLE_ESC_DELAY_MS = 240;

    const triggerDoubleEscClose = () => {
      if (singleEscTimerRef.current !== null) {
        window.clearTimeout(singleEscTimerRef.current);
        singleEscTimerRef.current = null;
      }
      escLastTsRef.current = 0;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      void window.wpp?.close();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      // Don't hijack Escape while recording a custom hotkey or practicing Double-ESC in Onboarding
      if (document.querySelector('.hotkey-recorder.is-recording, [data-esc-practice="true"]')) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();

      const now = performance.now();
      // If Chromium natively exited fullscreen just milliseconds ago on this same physical Escape key,
      // swallow the trailing keydown so a single Escape never double-fires as Double-ESC or navigates back!
      if (now - lastFullscreenExitTsRef.current < 80) {
        lastEscKeyDownTsRef.current = now;
        return;
      }
      lastEscKeyDownTsRef.current = now;

      if (escLastTsRef.current > 0 && now - escLastTsRef.current <= DOUBLE_ESC_MS) {
        triggerDoubleEscClose();
        return;
      }

      escLastTsRef.current = now;
      if (singleEscTimerRef.current !== null) {
        window.clearTimeout(singleEscTimerRef.current);
        singleEscTimerRef.current = null;
      }

      // In fullscreen, a single Escape ONLY exits fullscreen (never queues wpp:single-escape -> onBack)
      if (document.fullscreenElement) {
        lastFullscreenExitTsRef.current = now;
        document.exitFullscreen().catch(() => {});
        return;
      }

      singleEscTimerRef.current = window.setTimeout(() => {
        singleEscTimerRef.current = null;
        window.dispatchEvent(new CustomEvent('wpp:single-escape', { cancelable: true }));
      }, SINGLE_ESC_DELAY_MS);
    };

    const onFullscreenChange = () => {
      const nowFs = Boolean(document.fullscreenElement);
      if (wasFullscreenRef.current && !nowFs) {
        const now = performance.now();
        lastFullscreenExitTsRef.current = now;
        // Cancel any pending single-ESC timer so exiting fullscreen never also navigates back to Home
        if (singleEscTimerRef.current !== null) {
          window.clearTimeout(singleEscTimerRef.current);
          singleEscTimerRef.current = null;
        }
        // Only arm the 1st Escape timestamp if Chromium consumed the keydown before JS saw it
        if (now - lastEscKeyDownTsRef.current > 80) {
          escLastTsRef.current = now;
        }
      }
      wasFullscreenRef.current = nowFs;
    };

    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  // Mouse Back side button (XButton1) -> close active modal or navigate back to Home (debounced against double-fire)
  useEffect(() => {
    let lastBackAt = 0;
    const handleBackAction = () => {
      if (isLocked) return;
      const now = performance.now();
      if (now - lastBackAt < 140) return;
      lastBackAt = now;
      if (deleteQualityConfirmOpen) {
        setDeleteQualityConfirmOpen(false);
      } else if (clearCacheConfirmOpen) {
        setClearCacheConfirmOpen(false);
      } else if (shortcutArrowConfirmTarget !== null) {
        setShortcutArrowConfirmTarget(null);
      } else if (detailsItem) {
        setDetailsItem(null);
        setDetailsData(null);
      } else if (hiddenModalOpen) {
        setHiddenModalOpen(false);
      } else if (feedbackOpen) {
        setFeedbackOpen(false);
      } else if (passcodeModal) {
        setPasscodeModal(null);
      } else if (homeTourActive) {
        setHomeTourActive(false);
      } else if (route === 'player') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setRoute('home');
        setPlayerQueue([]);
      } else if (route === 'theme') {
        setRoute('home');
      }
    };

    const cleanupIpc = window.wpp?.onNavigateBack(handleBackAction);
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        handleBackAction();
      }
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      cleanupIpc?.();
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [
    isLocked,
    deleteQualityConfirmOpen,
    clearCacheConfirmOpen,
    shortcutArrowConfirmTarget,
    detailsItem,
    hiddenModalOpen,
    feedbackOpen,
    passcodeModal,
    homeTourActive,
    route,
  ]);

  // Reset multi-select and scroll shadow state when changing tab or route
  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setIsScrolled(false);
  }, [activeTab, route, settingsTab]);

  useEffect(() => {
    const viewing = route === 'player';
    void window.wpp?.setViewingMedia(viewing);
    if (!viewing) {
      void window.wpp?.stopSubtitleEngine();
    }
    return () => {
      if (viewing) {
        void window.wpp?.setViewingMedia(false);
        void window.wpp?.stopSubtitleEngine();
      }
    };
  }, [route]);

  useEffect(() => {
    if (updateState.status !== 'ready' || !updateState.latestVersion) return;
    const key = `${updateState.latestVersion}:${route === 'player' ? 'p' : 'n'}`;
    if (lastReadyToastKeyRef.current === key) return;
    lastReadyToastKeyRef.current = key;
    showToast(
      route === 'player' ? messages.updateDeferredToast : messages.updateReadyToast,
      2400
    );
  }, [
    updateState.status,
    updateState.latestVersion,
    route,
    messages.updateDeferredToast,
    messages.updateReadyToast,
    showToast,
  ]);

  const [titleTranslationRev, setTitleTranslationRev] = useState(0);

  useEffect(() => {
    void window.wpp?.getTitleTranslations().then((data) => {
      if (data?.entries) {
        setOfflineTitleTranslations(data.entries);
        setTitleTranslationRev((v) => v + 1);
      }
    });
    const unsubUpdate = window.wpp?.onTitleTranslationsUpdated((data) => {
      if (data?.entries) {
        mergeOfflineTitleTranslations(data.entries);
        setTitleTranslationRev((v) => v + 1);
      }
    });
    const unsubReplace = window.wpp?.onTitleTranslationsReplaced((data) => {
      if (data?.entries) {
        setOfflineTitleTranslations(data.entries);
        setTitleTranslationRev((v) => v + 1);
      }
    });
    return () => {
      unsubUpdate?.();
      unsubReplace?.();
    };
  }, []);

  useEffect(() => {
    void window.wpp?.getSubtitleModelInfo().then((info) => {
      if (info) setSubtitleModelInfo(info);
    });
    void window.wpp?.getBgSubtitleStatus().then((st) => {
      if (st) setBgSubtitleStatus(st);
    });
    const unsubDl = window.wpp?.onSubtitleModelDownload((ev) => {
      setSubtitleModelDownload(ev);
      if (ev.state === 'done' || ev.state === 'error' || ev.state === 'canceled') {
        void window.wpp?.getSubtitleModelInfo().then((info) => {
          if (info) setSubtitleModelInfo(info);
        });
      }
    });
    const unsubBg = window.wpp?.onBgSubtitleStatus((st) => {
      setBgSubtitleStatus(st);
    });
    const unsubCache = window.wpp?.onSubtitleCacheUpdated((stats) => {
      setSubtitleCacheStats(stats);
    });
    return () => {
      unsubDl?.();
      unsubBg?.();
      unsubCache?.();
    };
  }, []);

  useEffect(() => {
    if (route === 'theme' && settingsTab === 'general') {
      void window.wpp?.getSubtitleCacheStats().then((st) => {
        if (st) setSubtitleCacheStats(st);
      });
      void window.wpp?.getSubtitleModelInfo().then((info) => {
        if (info) setSubtitleModelInfo(info);
      });
      void window.wpp?.getBgSubtitleStatus().then((st) => {
        if (st) setBgSubtitleStatus(st);
      });
    }
  }, [route, settingsTab, titleTranslationRev]);

  const handleClearSubtitleCache = useCallback(async () => {
    if (!window.wpp) return;
    await window.wpp.clearSubtitleCache();
    setSubtitleCacheStats({ count: 0, totalBytes: 0 });
    void window.wpp.getBgSubtitleStatus().then((st) => {
      if (st) setBgSubtitleStatus(st);
    });
    showToast(messages.subtitleCacheCleared);
  }, [messages.subtitleCacheCleared, showToast]);

  const handleDownloadQualityModels = useCallback(async () => {
    if (!window.wpp) return;
    const res = await window.wpp.downloadQualityModels();
    if (res?.info) setSubtitleModelInfo(res.info);
    if (res?.ok) {
      showToast(messages.subtitleQualityDownloadDone, 2600);
    } else if (res?.error && res.error !== 'Canceled') {
      showToast(messages.subtitleQualityDownloadFailed, 2800);
    }
  }, [messages.subtitleQualityDownloadDone, messages.subtitleQualityDownloadFailed, showToast]);

  const handleSubtitleModelTierChange = useCallback(
    async (tier: SubtitleModelTier) => {
      setSettings((prev) => ({ ...prev, subtitleModelTier: tier }));
      settingsRef.current = { ...settingsRef.current, subtitleModelTier: tier };
      const info = await window.wpp?.setSubtitleModelTier(tier);
      if (info) {
        setSubtitleModelInfo(info);
        if (tier === 'quality' && !info.qualityInstalled) {
          void handleDownloadQualityModels();
        }
      }
    },
    [handleDownloadQualityModels]
  );

  const handleCancelQualityModelsDownload = useCallback(() => {
    void window.wpp?.cancelQualityModelsDownload();
  }, []);

  const handleDeleteQualityModels = useCallback(async () => {
    const info = await window.wpp?.deleteQualityModels();
    setSubtitleModelDownload(null);
    if (info) setSubtitleModelInfo(info);
  }, []);

  const isDark = useMemo(() => {
    if (settings.appearanceMode === 'dark') return true;
    if (settings.appearanceMode === 'light') return false;
    return systemDark;
  }, [settings.appearanceMode, systemDark]);

  const syncVisualTheme = useCallback(
    (nextSettings: AppSettings, nextSystemDark: boolean, nextSupportsNative?: boolean) => {
      const dark =
        nextSettings.appearanceMode === 'dark'
          ? true
          : nextSettings.appearanceMode === 'light'
          ? false
          : nextSystemDark;

      const bgRgb = applyThemeCssVars({
        presetId: nextSettings.presetId,
        isDark: dark,
        materialMode: nextSettings.materialMode,
        materialLevel: nextSettings.materialLevel,
        uiMaterialMode: nextSettings.uiMaterialMode,
        uiMaterialLevel: nextSettings.uiMaterialLevel,
        supportsNativeMaterial: nextSupportsNative ?? supportsNativeMaterialRef.current,
      });

      void window.wpp
        ?.applyMaterial({
          mode: nextSettings.materialMode,
          level: nextSettings.materialLevel,
          isDark: dark,
          tintRgb: bgRgb,
        })
        .then((liveBackdrop) => {
          document.documentElement.classList.toggle('has-live-backdrop', Boolean(liveBackdrop));
        });
    },
    []
  );

  const scanMedia = useCallback(async () => {
    if (!window.wpp) return;
    setIsScanning(true);
    try {
      const res = await window.wpp.scanMedia();
      setScanResult(res);
      setHasInitialScan(true);
    } finally {
      setTimeout(() => setIsScanning(false), 320);
    }
  }, []);

  // Track native window focus/blur so unfocused Dark Mode stays sleek deep dark instead of Windows gray
  useEffect(() => {
    const setFocused = (focused: boolean) => {
      document.documentElement.classList.toggle('is-window-blurred', !focused);
    };
    setFocused(document.hasFocus());
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    const cleanupIpc = window.wpp?.onFocusChanged(setFocused);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      cleanupIpc?.();
    };
  }, []);

  // Initial bootstrap
  useEffect(() => {
    let cleanupTheme: (() => void) | undefined;
    let cleanupMax: (() => void) | undefined;
    let cleanupDesktop: (() => void) | undefined;
    let cleanupUpdate: (() => void) | undefined;

    const init = async () => {
      if (!window.wpp) {
        syncVisualTheme(DEFAULT_SETTINGS, systemDark);
        setBootReady(true);
        return;
      }

      const [
        rawLocale,
        sysTheme,
        savedSettings,
        savedAutoStart,
        savedLock,
        savedDesktopVis,
        savedShortcutArrowHidden,
        maxState,
        cachedScan,
      ] = await Promise.all([
        window.wpp.getLocale(),
        window.wpp.getSystemTheme(),
        window.wpp.getSettings(),
        window.wpp.getAutoStart(),
        window.wpp.getLockStatus(),
        window.wpp.getDesktopVisibility(),
        window.wpp.getShortcutArrowHidden(),
        window.wpp.isMaximized(),
        window.wpp.getCachedMediaScan(),
      ]);

      // On cold start (no in-memory tray cache yet), finish initial media scan BEFORE
      // revealing UI so HomePage NEVER flashes "暂无视频" for even a single frame.
      const initialScan = cachedScan ?? (await window.wpp.scanMedia());

      const mergedSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...savedSettings,
        recentViews: savedSettings?.recentViews || {},
        hiddenIds: Array.isArray(savedSettings?.hiddenIds) ? savedSettings.hiddenIds : [],
        desktopControl: {
          ...DEFAULT_SETTINGS.desktopControl,
          ...(savedSettings?.desktopControl || {}),
        },
      };
      settingsRef.current = mergedSettings;
      const nativeMat = sysTheme.supportsNativeMaterial ?? true;
      supportsNativeMaterialRef.current = nativeMat;
      setSupportsNativeMaterial(nativeMat);
      document.documentElement.dataset.win11 = sysTheme.isWindows11 ? 'true' : 'false';
      setSystemLocaleRaw(rawLocale || navigator.language || 'en');
      setSystemDark(sysTheme.isDark);
      setSettings(mergedSettings);
      if (mergedSettings.activeTab === 'image' || mergedSettings.activeTab === 'video') {
        setActiveTab(mergedSettings.activeTab);
      }
      if (initialScan) {
        setScanResult(initialScan);
        setHasInitialScan(true);
      }
      setAutoStartState(savedAutoStart);
      setLockStatus(savedLock);
      // Respect lockTrigger ('window' vs 'app') tracked by main process sessionUnlocked
      setIsLocked(Boolean(savedLock.enabled && !savedLock.unlocked));
      setDesktopVisibility(savedDesktopVis);
      setShortcutArrowHidden(Boolean(savedShortcutArrowHidden));
      setIsMaximized(maxState);
      syncVisualTheme(mergedSettings, sysTheme.isDark, nativeMat);
      setBootReady(true);

      cleanupTheme = window.wpp.onSystemThemeChanged(({ isDark: nextDark }) => {
        setSystemDark(nextDark);
      });
      cleanupMax = window.wpp.onMaximizeChanged((val) => {
        setIsMaximized(val);
      });
      cleanupDesktop = window.wpp.onDesktopVisibilityChanged((vis) => {
        setDesktopVisibility(vis);
      });
      const initialUpdate = await window.wpp.getUpdateState();
      if (initialUpdate) setUpdateState(initialUpdate);
      cleanupUpdate = window.wpp.onUpdateStatusChanged((nextUpdate) => {
        setUpdateState(nextUpdate);
      });

      // When waking from tray with instant cached scan, refresh silently in background
      if (cachedScan) {
        void scanMedia();
      }
    };

    init();

    return () => {
      cleanupTheme?.();
      cleanupMax?.();
      cleanupDesktop?.();
      cleanupUpdate?.();
    };
  }, []);

  useEffect(() => {
    syncVisualTheme(settings, systemDark);
  }, [settings, systemDark, syncVisualTheme]);

  const updateSettings = useCallback(
    (partial: Partial<AppSettings>, radialOrigin?: { x: number; y: number }) => {
      const next: AppSettings = {
        ...settingsRef.current,
        ...partial,
        recentViews: partial.recentViews ?? settingsRef.current.recentViews,
        desktopControl: {
          ...settingsRef.current.desktopControl,
          ...(partial.desktopControl || {}),
        },
      };
      settingsRef.current = next;
      window.wpp?.updateSettings(partial);

      if (radialOrigin) {
        runRadialThemeTransition(radialOrigin, () => {
          flushSync(() => {
            setSettings(next);
          });
          syncVisualTheme(next, systemDark);
        });
      } else {
        setSettings(next);
        syncVisualTheme(next, systemDark);
      }
    },
    [systemDark, syncVisualTheme]
  );

  const handleAppearanceChange = (mode: AppearanceMode, origin?: { x: number; y: number }) => {
    const prevDark =
      settingsRef.current.appearanceMode === 'dark'
        ? true
        : settingsRef.current.appearanceMode === 'light'
        ? false
        : systemDark;
    const nextDark = mode === 'dark' ? true : mode === 'light' ? false : systemDark;
    updateSettings({ appearanceMode: mode }, prevDark !== nextDark ? origin : undefined);
  };

  const handlePresetChange = (presetId: PresetId, origin?: { x: number; y: number }) => {
    if (presetId === settingsRef.current.presetId) return;
    updateSettings({ presetId }, origin);
  };

  const handleMaterialModeChange = (materialMode: MaterialMode) => {
    updateSettings({ materialMode });
  };

  const handleMaterialLevelChange = (materialLevel: MaterialLevel) => {
    updateSettings({ materialLevel });
  };

  const handleUiMaterialModeChange = (uiMaterialMode: UiMaterialMode) => {
    updateSettings({ uiMaterialMode });
  };

  const handleUiMaterialLevelChange = (uiMaterialLevel: MaterialLevel) => {
    updateSettings({ uiMaterialLevel });
  };

  const applyAutoStartState = async (next: AutoStartState) => {
    const normalized: AutoStartState = {
      mode: next.mode,
      silentStart: next.mode === 'off' ? false : next.silentStart,
    };
    setAutoStartState(normalized);
    if (window.wpp) {
      const actual = await window.wpp.setAutoStart(normalized);
      setAutoStartState(actual);
    }
  };

  // Silent Start defaults ON whenever enabling Auto Start from 'off', and turns off when Auto Start is disabled
  const handleStartupModeChange = (mode: StartupMode) => {
    const nextSilent =
      mode === 'off'
        ? false
        : autoStartState.mode === 'off'
        ? true
        : autoStartState.silentStart;
    applyAutoStartState({ mode, silentStart: nextSilent });
  };

  const handleSilentStartChange = (enabled: boolean) => {
    if (autoStartState.mode === 'off') return;
    applyAutoStartState({
      mode: autoStartState.mode,
      silentStart: enabled,
    });
  };

  const handleDesktopHiddenChange = async (hide: boolean) => {
    setDesktopVisibility((prev) => ({ ...prev, desktopHidden: hide }));
    if (window.wpp) {
      const next = await window.wpp.setDesktopHidden(hide);
      setDesktopVisibility(next);
    }
  };

  const handleTaskbarHiddenChange = async (hide: boolean) => {
    setDesktopVisibility((prev) => ({ ...prev, taskbarHidden: hide }));
    if (window.wpp) {
      const next = await window.wpp.setTaskbarHidden(hide);
      setDesktopVisibility(next);
    }
  };

  useEffect(() => {
    if (
      shortcutArrowConfirmTarget === null &&
      !clearCacheConfirmOpen &&
      !deleteQualityConfirmOpen
    ) {
      return;
    }
    const onEsc = (e: Event) => {
      e.preventDefault();
      if (deleteQualityConfirmOpen) {
        setDeleteQualityConfirmOpen(false);
      } else if (clearCacheConfirmOpen) {
        setClearCacheConfirmOpen(false);
      } else {
        setShortcutArrowConfirmTarget(null);
      }
    };
    window.addEventListener('wpp:single-escape', onEsc);
    return () => window.removeEventListener('wpp:single-escape', onEsc);
  }, [shortcutArrowConfirmTarget, clearCacheConfirmOpen, deleteQualityConfirmOpen]);

  const handleShortcutArrowHiddenChange = async (hide: boolean) => {
    const res = await window.wpp?.setShortcutArrowHidden(hide);
    if (res) {
      setShortcutArrowHidden(res.hidden);
    }
  };

  const handleDesktopControlChange = (partial: Partial<DesktopControlConfig>) => {
    updateSettings({
      desktopControl: {
        ...settingsRef.current.desktopControl,
        ...partial,
      },
    });
  };

  const handleDesktopHotkeyChange = async (
    accelerator: string
  ): Promise<{ ok: boolean; hotkey: string; conflict?: boolean }> => {
    if (!window.wpp) {
      handleDesktopControlChange({ hotkey: accelerator });
      return { ok: true, hotkey: accelerator };
    }
    const res = await window.wpp.setDesktopHotkey(accelerator);
    const nextSettings: AppSettings = {
      ...settingsRef.current,
      desktopControl: {
        ...settingsRef.current.desktopControl,
        hotkey: res.hotkey,
      },
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    return res;
  };

  const handleCompleteOnboarding = () => {
    updateSettings({ onboardingCompleted: true });
    setRoute('home');
    setHomeTourActive(true);
  };

  const handlePasscodeModeSelect = (next: 'off' | LockMode) => {
    if (next === 'off') {
      if (lockStatus.enabled) {
        setPasscodeModal({ purpose: 'disable' });
      }
      return;
    }
    if (!lockStatus.enabled) {
      setPasscodeModal({ purpose: 'setup', targetMode: next });
    } else if (next !== lockStatus.mode) {
      setPasscodeModal({ purpose: 'change', targetMode: next });
    }
  };

  const handleVerifySecret = async (secret: string): Promise<boolean> => {
    if (!window.wpp) return true;
    return window.wpp.verifyLock(secret);
  };

  const handleSaveNewSecret = async (mode: LockMode, secret: string): Promise<void> => {
    if (!window.wpp) {
      setLockStatus({ enabled: true, mode, unlocked: true });
      return;
    }
    const nextStatus = await window.wpp.setLock({ mode, secret });
    setLockStatus(nextStatus);
  };

  const handleDisableSecret = async (secret: string): Promise<boolean> => {
    if (!window.wpp) {
      setLockStatus({ enabled: false, mode: 'pin', unlocked: true });
      return true;
    }
    const res = await window.wpp.clearLock(secret);
    if (res.ok) {
      setLockStatus(res.status);
    }
    return res.ok;
  };

  const handleAddFolder = async () => {
    if (!window.wpp) return;
    const res = await window.wpp.addFolder();
    if (res) {
      setScanResult(res);
      setSettings((prev) => ({ ...prev, customFolders: res.customFolders }));
    }
  };

  const handleRemoveFolder = async (folder: string) => {
    if (!window.wpp) return;
    const res = await window.wpp.removeFolder(folder);
    setScanResult(res);
    setSettings((prev) => ({ ...prev, customFolders: res.customFolders }));
  };

  const recordViewTimerRef = useRef<number | null>(null);
  const recordItemView = useCallback((item: MediaItem | undefined) => {
    if (!item) return;
    if (recordViewTimerRef.current !== null) {
      window.clearTimeout(recordViewTimerRef.current);
      recordViewTimerRef.current = null;
    }
    const targetId = item.id;
    // Defer recentViews state update & disk write slightly so clicking Next/Prev
    // never stalls the switch frame with a full App/Home re-render.
    recordViewTimerRef.current = window.setTimeout(() => {
      recordViewTimerRef.current = null;
      const now = Date.now();
      const nextRecent = { ...(settingsRef.current.recentViews || {}), [targetId]: now };
      settingsRef.current = { ...settingsRef.current, recentViews: nextRecent };
      setSettings((prev) => ({
        ...prev,
        recentViews: { ...(prev.recentViews || {}), [targetId]: now },
      }));
      window.wpp?.recordMediaView(targetId);
    }, 320);
  }, []);

  const hiddenSet = useMemo(() => new Set(settings.hiddenIds || []), [settings.hiddenIds]);
  const hiddenItems: MediaItem[] = useMemo(() => {
    if (hiddenSet.size === 0) return [];
    const all = [...scanResult.videos, ...scanResult.images];
    return all.filter((item) => hiddenSet.has(item.id));
  }, [scanResult.videos, scanResult.images, hiddenSet]);

  const handleHideItems = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const nextSet = new Set(settingsRef.current.hiddenIds || []);
      for (const id of ids) nextSet.add(id);
      const nextHidden = Array.from(nextSet);
      updateSettings({ hiddenIds: nextHidden });

      if (selectionMode) {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }

      if (detailsItem && ids.includes(detailsItem.id)) {
        setDetailsItem(null);
        setDetailsData(null);
      }

      if (route === 'player') {
        const remaining = (playerQueue.length > 0 ? playerQueue : scanResult.videos).filter(
          (i) => !nextSet.has(i.id)
        );
        if (remaining.length === 0) {
          setRoute('home');
          setPlayerQueue([]);
        } else {
          setPlayerQueue(remaining);
          setPlayerIndex((prev) => Math.min(prev, remaining.length - 1));
        }
      }

      const suffix = messages.selectedSuffix ? ` ${messages.selectedSuffix}` : '';
      showToast(
        ids.length > 1
          ? `${messages.hiddenToastPrefix} ${ids.length}${suffix}`
          : messages.hiddenToastPrefix
      );
    },
    [
      updateSettings,
      selectionMode,
      detailsItem,
      route,
      playerQueue,
      scanResult.videos,
      messages.hiddenToastPrefix,
      messages.selectedSuffix,
      showToast,
    ]
  );

  const handleUnhideItems = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const removeSet = new Set(ids);
      const nextHidden = (settingsRef.current.hiddenIds || []).filter((x) => !removeSet.has(x));
      updateSettings({ hiddenIds: nextHidden });
      if (selectionMode) {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
      const suffix = messages.selectedSuffix ? ` ${messages.selectedSuffix}` : '';
      showToast(
        ids.length > 1
          ? `${messages.unhiddenToastPrefix} ${ids.length}${suffix}`
          : messages.unhiddenToastPrefix
      );
    },
    [updateSettings, selectionMode, messages.unhiddenToastPrefix, messages.selectedSuffix, showToast]
  );

  const handleUnhideItem = useCallback(
    (id: string) => {
      const nextHidden = (settingsRef.current.hiddenIds || []).filter((x) => x !== id);
      updateSettings({ hiddenIds: nextHidden });
    },
    [updateSettings]
  );

  const handleUnhideAll = useCallback(() => {
    updateSettings({ hiddenIds: [] });
    showToast(messages.restoredAllToast);
  }, [updateSettings, showToast, messages.restoredAllToast]);

  const rawTabItems = activeTab === 'video' ? scanResult.videos : scanResult.images;
  const visibleRawTabItems = useMemo(
    () => (showHidden ? rawTabItems : rawTabItems.filter((item) => !hiddenSet.has(item.id))),
    [rawTabItems, hiddenSet, showHidden]
  );
  const activeItems: MediaItem[] = useMemo(() => {
    const q = searchQuery.trim();
    const scoreMap = q ? new Map<string, number>() : null;
    const filtered = visibleRawTabItems.filter((item) => {
      if (!matchesContentFilter(item, settings.contentFilter)) return false;
      if (q) {
        const s = scoreMediaSearch(item, q);
        if (s <= 0) return false;
        scoreMap!.set(item.id, s);
      }
      return true;
    });

    const isAsc = settings.sortOrder === 'asc';
    const collatorLocale = locale;
    const rv = settings.recentViews || {};
    const cmpNameAsc = (a: MediaItem, b: MediaItem) =>
      a.title.localeCompare(b.title, collatorLocale, {
        numeric: true,
        sensitivity: 'base',
      });

    return [...filtered].sort((a, b) => {
      if (scoreMap) {
        const sa = scoreMap.get(a.id) ?? 0;
        const sb = scoreMap.get(b.id) ?? 0;
        if (Math.abs(sb - sa) > 0.5) return sb - sa;
      }

      if (settings.sortBy === 'recent') {
        const ra = rv[a.id] ?? 0;
        const rb = rv[b.id] ?? 0;
        const aPlayed = ra > 0;
        const bPlayed = rb > 0;
        if (aPlayed && !bPlayed) return -1;
        if (!aPlayed && bPlayed) return 1;
        if (aPlayed && bPlayed) {
          // 正序(asc): 最近播放的排最前; 倒序(desc): 最早播放的排最前
          return isAsc ? rb - ra : ra - rb;
        }
        // 未播放项按文件名称排列（正序 A→Z，倒序 Z→A）
        return isAsc ? cmpNameAsc(a, b) : cmpNameAsc(b, a);
      }

      if (settings.sortBy === 'name') {
        // 正序(asc): A→Z; 倒序(desc): Z→A
        return isAsc ? cmpNameAsc(a, b) : cmpNameAsc(b, a);
      }

      // 文件日期: 正序(asc): 最新在前; 倒序(desc): 最早在前
      return isAsc ? b.mtimeMs - a.mtimeMs : a.mtimeMs - b.mtimeMs;
    });
  }, [
    locale,
    visibleRawTabItems,
    searchQuery,
    titleTranslationRev,
    settings.contentFilter,
    settings.recentViews,
    settings.sortBy,
    settings.sortOrder,
  ]);

  const allSelected =
    activeItems.length > 0 && activeItems.every((item) => selectedIds.has(item.id));

  const handleSelectionChange = useCallback((nextIds: Set<string>, active: boolean) => {
    setSelectedIds(nextIds);
    setSelectionMode(active);
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(activeItems.map((i) => i.id)));
      setSelectionMode(true);
    }
  }, [activeItems, allSelected]);

  const handleExportSelected = useCallback(async () => {
    if (!window.wpp || selectedIds.size === 0) return;
    const paths = activeItems
      .filter((i) => selectedIds.has(i.id))
      .map((i) => i.filePath);
    if (paths.length === 0) return;
    const res = await window.wpp.exportMediaBatch(paths);
    if (res.ok) {
      showToast(
        `${messages.exportedPrefix} ${res.count}${
          messages.selectedSuffix ? ` ${messages.selectedSuffix}` : ''
        }`
      );
      setSelectionMode(false);
      setSelectedIds(new Set());
    }
  }, [activeItems, messages.exportedPrefix, messages.selectedSuffix, selectedIds, showToast]);

  const handleOpenDetails = useCallback(async (item: MediaItem) => {
    setDetailsItem(item);
    setDetailsData(null);
    if (!window.wpp) return;
    setDetailsLoading(true);
    try {
      const data = await window.wpp.getMediaDetails({
        filePath: item.filePath,
        folderPath: item.folderPath,
        workshopId: item.workshopId,
      });
      setDetailsData(data);
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  const handleSaveAs = useCallback(
    async (item: MediaItem) => {
      if (!window.wpp) return;
      const res = await window.wpp.saveMediaAs({
        filePath: item.filePath,
        defaultName: item.title,
      });
      if (res.ok) {
        showToast(messages.savedSuccess);
      }
    },
    [messages.savedSuccess, showToast]
  );

  const handleOpenExplorer = useCallback((item: MediaItem) => {
    window.wpp?.openInExplorer(item.filePath);
  }, []);

  const handleOpenSteam = useCallback((item: MediaItem) => {
    if (item.workshopId) {
      window.wpp?.openInSteam(item.workshopId);
    }
  }, []);

  const handleOpenWorkshopSearch = useCallback(() => {
    void window.wpp?.openWorkshopSearch(searchQuery.trim(), activeTab);
  }, [activeTab, searchQuery]);

  const handleApplyWallpaperEngine = useCallback(
    async (item: MediaItem) => {
      if (!window.wpp) return;
      const res = await window.wpp.applyInWallpaperEngine({
        folderPath: item.folderPath,
        filePath: item.filePath,
      });
      if (res.ok) {
        showToast(messages.appliedInWe);
      } else {
        showToast(messages.weNotInstalled);
      }
    },
    [messages.appliedInWe, messages.weNotInstalled, showToast]
  );

  const effectivePlayerItems = playerQueue.length > 0 ? playerQueue : activeItems;
  const safePlayerIndex =
    effectivePlayerItems.length > 0 ? Math.min(playerIndex, effectivePlayerItems.length - 1) : 0;
  const currentPlayerItem = effectivePlayerItems[safePlayerIndex];

  const workshopCount = useMemo(() => {
    const v = scanResult.videos.filter((i) => i.source === 'workshop').length;
    const img = scanResult.images.filter((i) => i.source === 'workshop').length;
    return v + img;
  }, [scanResult.images, scanResult.videos]);

  const showOnboarding = bootReady && !isLocked && !settings.onboardingCompleted;

  const tourDemoItems: MediaItem[] = useMemo(() => {
    if (!homeTourActive || activeItems.length > 0) return [];
    const makeSvgThumb = (c1: string, c2: string, c3: string) =>
      `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="52%" stop-color="${c2}"/><stop offset="100%" stop-color="${c3}"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="160" cy="110" r="130" fill="#ffffff" fill-opacity="0.16"/><circle cx="510" cy="280" r="160" fill="#ffffff" fill-opacity="0.12"/></svg>`
      )}`;
    const samples = [
      { id: '__demo_1', title: 'Neon Rain · 4K 60fps', c: ['#0F2027', '#203A43', '#2C5364'] },
      { id: '__demo_2', title: 'Aurora Horizon', c: ['#1D2B64', '#0A84FF', '#64D2FF'] },
      { id: '__demo_3', title: 'Sakura Twilight', c: ['#4B134F', '#C94B4B', '#F2994A'] },
      { id: '__demo_4', title: 'Emerald Mist Forest', c: ['#134E5E', '#1F8A70', '#71B280'] },
      { id: '__demo_5', title: 'Midnight Cyber City', c: ['#1A1336', '#5856D6', '#A78BFA'] },
      { id: '__demo_6', title: 'Golden Coastline', c: ['#3B2667', '#BC78EC', '#F6D365'] },
    ];
    return samples.map((s, idx) => {
      const thumb = makeSvgThumb(s.c[0], s.c[1], s.c[2]);
      return {
        id: s.id,
        title: s.title,
        kind: activeTab,
        filePath: '',
        folderPath: '',
        mediaUrl: thumb,
        previewUrl: thumb,
        source: 'workshop',
        contentRating: 'everyone',
        isAdult: false,
        sizeBytes: 0,
        ext: activeTab === 'video' ? '.mp4' : '.jpg',
        mtimeMs: Date.now() - idx * 1000,
      };
    });
  }, [homeTourActive, activeItems.length, activeTab]);

  const homeDisplayItems = tourDemoItems.length > 0 ? tourDemoItems : activeItems;

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    const applied = await window.wpp?.setAlwaysOnTop(next);
    if (typeof applied === 'boolean') {
      setAlwaysOnTop(applied);
    }
  }, [alwaysOnTop]);

  const handleSetMiniMode = useCallback(async (enabled: boolean) => {
    setMiniMode(enabled);
    const res = await window.wpp?.setMiniMode(enabled);
    if (res) {
      setMiniMode(res.enabled);
      setAlwaysOnTop(res.alwaysOnTop);
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.alwaysOnTop = alwaysOnTop ? 'true' : 'false';
  }, [alwaysOnTop]);

  useEffect(() => {
    if (route !== 'player' || isLocked || showOnboarding) {
      if (miniMode) {
        void handleSetMiniMode(false);
      } else if (alwaysOnTop) {
        setAlwaysOnTop(false);
        void window.wpp?.setAlwaysOnTop(false);
      }
    }
  }, [alwaysOnTop, handleSetMiniMode, isLocked, miniMode, route, showOnboarding]);

  const shellRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLElement>(null);
  const blurScrollSyncRef = useRef<((scrollTop: number) => void) | null>(null);
  const scrollHideTimerRef = useRef<number | null>(null);
  const scrollbarHoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollHideTimerRef.current !== null) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
      if (scrollbarHoverTimerRef.current !== null) {
        window.clearTimeout(scrollbarHoverTimerRef.current);
      }
    };
  }, []);

  // Notify Electron main process after bootReady + 2 animation frames so window.show() reveals
  // a fully rendered UI with dark DWM border & Acrylic/Mica on frame 0 (zero empty white-frame flash!)
  useEffect(() => {
    if (!bootReady) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        window.wpp?.notifyRendererReady();
      });
    });
    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [bootReady]);

  const isPlayerMiniActive =
    miniMode && route === 'player' && !isLocked && !showOnboarding;

  const hasFloatingTitlebar =
    bootReady && !isLocked && !showOnboarding && (route === 'home' || route === 'theme');

  const hasOpenModal =
    !isLocked &&
    Boolean(
      passcodeModal ||
        detailsItem ||
        hiddenModalOpen ||
        feedbackOpen ||
        shortcutArrowConfirmTarget !== null ||
        clearCacheConfirmOpen ||
        deleteQualityConfirmOpen
    );

  const enableTitlebarPillBlur =
    hasFloatingTitlebar && settings.uiMaterialMode === 'blur';

  const titlebarMirrorSyncKey = `${route}:${activeTab}:${settingsTab}:${searchQuery}:${selectionMode ? 1 : 0}:${homeDisplayItems.length}:${settings.sortBy}:${settings.sortOrder}:${settings.contentFilter}:${showHidden ? 1 : 0}:${settings.presetId}:${isDark ? 1 : 0}:${settings.uiMaterialMode}:${settings.uiMaterialLevel}:${settings.materialMode}:${settings.materialLevel}`;

  // Keep empty window regions & translucent cards natural so live Acrylic/Mica color always
  // harmonizes, while smoothly boosting dense card/thumbnail blur so sharp edges never leak.
  const blurAlphaTable =
    settings.materialMode === 'off'
      ? '0 0.14 0.28 0.44 0.62 0.92 1 1'
      : settings.materialLevel === 'high'
        ? '0 0.06 0.14 0.34 0.78 0.96 1 1 1 1 1'
        : settings.materialLevel === 'medium'
          ? '0 0.07 0.16 0.30 0.68 0.94 1 1 1 1 1'
          : '0 0.08 0.18 0.28 0.44 0.80 0.96 1 1 1 1';

  return (
    <div
      ref={shellRef}
      className={`app-shell${isMaximized ? ' is-maximized' : ''}${
        route === 'player' && !isLocked && !showOnboarding ? ' is-player-route' : ''
      }${isPlayerMiniActive ? ' is-mini-mode' : ''}${
        hasFloatingTitlebar ? ' has-floating-titlebar' : ''
      }${hasFloatingTitlebar && isScrolled ? ' is-scrolled' : ''}${
        hasOpenModal ? ' has-open-modal' : ''
      }`}
    >
      {/* Hidden SVG alpha-curve filter: prevents Chromium backdrop-filter from leaking unblurred
       * card/text edges over semi-transparent Windows 11 Acrylic/Mica backgrounds! */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        style={{ position: 'fixed', pointerEvents: 'none', opacity: 0 }}
      >
        <defs>
          <filter id="wpp-blur-alpha-fix" colorInterpolationFilters="sRGB">
            <feComponentTransfer>
              <feFuncA key={blurAlphaTable} type="table" tableValues={blurAlphaTable} />
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>

      {!isPlayerMiniActive && <div className="app-ambient" aria-hidden="true" />}

      {!isPlayerMiniActive && (
        <TitleBar
          route={route}
          isLocked={isLocked}
          isOnboarding={showOnboarding}
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            setPlayerQueue([]);
            updateSettings({ activeTab: tab });
          }}
          settingsTab={settingsTab}
          onSettingsTabChange={setSettingsTab}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortBy={settings.sortBy}
          sortOrder={settings.sortOrder}
          onSortByChange={(sortBy: SortBy) => updateSettings({ sortBy })}
          onSortOrderChange={(sortOrder: SortOrder) => updateSettings({ sortOrder })}
          contentFilter={settings.contentFilter}
          onContentFilterChange={(contentFilter: ContentFilter) => {
            setPlayerIndex(0);
            setPlayerQueue([]);
            updateSettings({ contentFilter });
          }}
          showHidden={showHidden}
          onShowHiddenChange={setShowHidden}
          selectionMode={selectionMode}
          allSelected={allSelected}
          onToggleSelectAll={handleToggleSelectAll}
          onOpenTheme={() => setRoute('theme')}
          onOpenPlayerDetails={
            currentPlayerItem ? () => handleOpenDetails(currentPlayerItem) : undefined
          }
          onEnterMiniPlayer={
            currentPlayerItem?.kind === 'video' ? () => void handleSetMiniMode(true) : undefined
          }
          alwaysOnTop={alwaysOnTop}
          onToggleAlwaysOnTop={() => void handleToggleAlwaysOnTop()}
          onBack={() => {
            setRoute('home');
            setPlayerQueue([]);
          }}
          onRefresh={scanMedia}
          isScanning={isScanning}
          playerTitle={currentPlayerItem?.title}
          isMaximized={isMaximized}
          messages={messages}
        />
      )}

      {!bootReady ? null : isLocked ? (
        <LockScreen
          mode={lockStatus.mode}
          messages={messages}
          onVerify={handleVerifySecret}
          onUnlocked={() => setIsLocked(false)}
        />
      ) : showOnboarding ? (
        <OnboardingView
          settings={settings}
          isDark={isDark}
          supportsNativeMaterial={supportsNativeMaterial}
          desktopVisibility={desktopVisibility}
          lockStatus={lockStatus}
          workshopCount={workshopCount}
          messages={messages}
          onLanguageChange={(language: LanguageSetting) => updateSettings({ language })}
          onTranslationLanguageChange={(translationLanguage: LanguageSetting) =>
            updateSettings({ translationLanguage })
          }
          onEnableBackgroundSubtitleGen={() => updateSettings({ backgroundSubtitleGen: true })}
          onAppearanceChange={handleAppearanceChange}
          onPresetChange={handlePresetChange}
          onMaterialModeChange={handleMaterialModeChange}
          onMaterialLevelChange={handleMaterialLevelChange}
          onUiMaterialModeChange={handleUiMaterialModeChange}
          onUiMaterialLevelChange={handleUiMaterialLevelChange}
          onContentFilterChange={(contentFilter) => {
            setPlayerIndex(0);
            updateSettings({ contentFilter });
          }}
          onAddFolder={handleAddFolder}
          onRemoveFolder={handleRemoveFolder}
          onDesktopHotkeyChange={handleDesktopHotkeyChange}
          onEnableShortcutArrowHide={() => handleShortcutArrowHiddenChange(true)}
          onEnableScheduledAutoStart={() =>
            applyAutoStartState({ mode: 'scheduled', silentStart: true })
          }
          onOpenPasscodeSetup={() =>
            setPasscodeModal({ purpose: lockStatus.enabled ? 'change' : 'setup' })
          }
          onComplete={handleCompleteOnboarding}
        />
      ) : route === 'player' ? (
        <PlayerPage
          items={effectivePlayerItems}
          currentIndex={safePlayerIndex}
          onIndexChange={(nextIdx) => {
            setPlayerIndex(nextIdx);
            recordItemView(effectivePlayerItems[nextIdx]);
          }}
          onBack={() => {
            setRoute('home');
            setPlayerQueue([]);
          }}
          loopMode={settings.loopMode}
          onLoopModeChange={(loopMode) => updateSettings({ loopMode })}
          playbackRate={settings.playbackRate}
          onPlaybackRateChange={(playbackRate) => updateSettings({ playbackRate })}
          volume={settings.volume}
          muted={settings.muted}
          onVolumeChange={(volume, muted) => updateSettings({ volume, muted })}
          externalPaused={Boolean(detailsItem)}
          isDark={isDark}
          miniMode={isPlayerMiniActive}
          alwaysOnTop={alwaysOnTop}
          onToggleAlwaysOnTop={() => void handleToggleAlwaysOnTop()}
          onExitMiniMode={() => void handleSetMiniMode(false)}
          subtitleMode={settings.subtitleMode}
          subtitleSourceLang={settings.subtitleSourceLang}
          translationLanguage={effectiveTranslationLang}
          onSubtitleModeChange={(subtitleMode: SubtitleMode) => updateSettings({ subtitleMode })}
          onSubtitleSourceLangChange={(subtitleSourceLang: SubtitleSourceLang) =>
            updateSettings({ subtitleSourceLang })
          }
          messages={messages}
        />
      ) : (
        <main
          ref={scrollAreaRef}
          className="scroll-area"
          onScroll={(e) => {
            const el = e.currentTarget;
            const top = el.scrollTop;
            blurScrollSyncRef.current?.(top);
            const scrolled = top > 4;
            setIsScrolled((prev) => (prev === scrolled ? prev : scrolled));
            el.classList.add('is-scrolling');
            if (scrollHideTimerRef.current !== null) {
              window.clearTimeout(scrollHideTimerRef.current);
            }
            scrollHideTimerRef.current = window.setTimeout(() => {
              el.classList.remove('is-scrolling');
              scrollHideTimerRef.current = null;
            }, 900);
          }}
          onPointerMove={(e) => {
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const nearRightRail = rect.right - e.clientX <= 16;
            if (nearRightRail) {
              // Require a short hover dwell so moving the cursor in from outside the right edge never flashes the scrollbar
              if (
                !el.classList.contains('is-scrollbar-hover') &&
                scrollbarHoverTimerRef.current === null
              ) {
                scrollbarHoverTimerRef.current = window.setTimeout(() => {
                  scrollbarHoverTimerRef.current = null;
                  el.classList.add('is-scrollbar-hover');
                }, 180);
              }
            } else {
              if (scrollbarHoverTimerRef.current !== null) {
                window.clearTimeout(scrollbarHoverTimerRef.current);
                scrollbarHoverTimerRef.current = null;
              }
              el.classList.remove('is-scrollbar-hover');
            }
          }}
          onPointerLeave={(e) => {
            if (scrollbarHoverTimerRef.current !== null) {
              window.clearTimeout(scrollbarHoverTimerRef.current);
              scrollbarHoverTimerRef.current = null;
            }
            e.currentTarget.classList.remove('is-scrollbar-hover');
          }}
        >
          {route === 'home' ? (
            <HomePage
              activeTab={activeTab}
              hasInitialScan={hasInitialScan}
              items={homeDisplayItems}
              totalInTab={tourDemoItems.length > 0 ? tourDemoItems.length : visibleRawTabItems.length}
              searchQuery={searchQuery}
              selectionMode={selectionMode}
              selectedIds={selectedIds}
              hiddenIdsSet={hiddenSet}
              onSelectionChange={handleSelectionChange}
              onExportSelected={handleExportSelected}
              onHideSelected={() => handleHideItems(Array.from(selectedIds))}
              onUnhideSelected={() => handleUnhideItems(Array.from(selectedIds))}
              onHideItem={(item) => handleHideItems([item.id])}
              onUnhideItem={(item) => handleUnhideItems([item.id])}
              onOpenWorkshopSearch={handleOpenWorkshopSearch}
              onShowAllFilter={() => updateSettings({ contentFilter: 'all' })}
              onSelect={(item) => {
                // Snapshot current sorted list so recording recentView never shifts the playing video
                const snapshot = [...activeItems];
                const idx = snapshot.findIndex((i) => i.id === item.id);
                setPlayerQueue(snapshot);
                setPlayerIndex(idx >= 0 ? idx : 0);
                recordItemView(item);
                setRoute('player');
              }}
              onOpenDetails={handleOpenDetails}
              onSaveAs={handleSaveAs}
              onOpenExplorer={handleOpenExplorer}
              onOpenSteam={handleOpenSteam}
              onApplyWallpaperEngine={handleApplyWallpaperEngine}
              onAddFolder={handleAddFolder}
              onRefresh={scanMedia}
              messages={messages}
            />
          ) : (
            <ThemePage
              activeTab={settingsTab}
              settings={settings}
              isDark={isDark}
              supportsNativeMaterial={supportsNativeMaterial}
              autoStartState={autoStartState}
              lockStatus={lockStatus}
              desktopVisibility={desktopVisibility}
              shortcutArrowHidden={shortcutArrowHidden}
              workshopCount={workshopCount}
              hiddenCount={hiddenItems.length}
              subtitleCacheStats={subtitleCacheStats}
              subtitleModelInfo={subtitleModelInfo}
              subtitleModelDownload={subtitleModelDownload}
              bgSubtitleStatus={bgSubtitleStatus}
              updateState={updateState}
              messages={messages}
              onOpenHiddenManager={() => setHiddenModalOpen(true)}
              onClearSubtitleCache={() => setClearCacheConfirmOpen(true)}
              onSubtitleModelTierChange={(tier) => void handleSubtitleModelTierChange(tier)}
              onDownloadQualityModels={() => void handleDownloadQualityModels()}
              onCancelQualityModelsDownload={handleCancelQualityModelsDownload}
              onDeleteQualityModels={() => setDeleteQualityConfirmOpen(true)}
              onBackgroundSubtitleGenChange={(backgroundSubtitleGen) =>
                updateSettings({ backgroundSubtitleGen })
              }
              onAppearanceChange={handleAppearanceChange}
              onPresetChange={handlePresetChange}
              onMaterialModeChange={handleMaterialModeChange}
              onMaterialLevelChange={handleMaterialLevelChange}
              onUiMaterialModeChange={handleUiMaterialModeChange}
              onUiMaterialLevelChange={handleUiMaterialLevelChange}
              onLanguageChange={(language: LanguageSetting) => updateSettings({ language })}
              onTranslationLanguageChange={(translationLanguage: LanguageSetting) =>
                updateSettings({ translationLanguage })
              }
              onStartupModeChange={handleStartupModeChange}
              onSilentStartChange={handleSilentStartChange}
              onCloseToTrayChange={(closeToTray) => updateSettings({ closeToTray })}
              onAutoUpdateChange={(autoUpdate) => {
                updateSettings({ autoUpdate });
                if (autoUpdate && updateState.status === 'available') {
                  void window.wpp?.installUpdate();
                }
              }}
              onCheckUpdate={() => {
                void window.wpp?.checkForUpdates();
              }}
              onInstallUpdate={() => {
                void window.wpp?.installUpdate();
              }}
              onCancelUpdate={() => {
                void window.wpp?.cancelUpdate();
              }}
              onOpenFeedback={() => setFeedbackOpen(true)}
              onPasscodeModeSelect={handlePasscodeModeSelect}
              onPasscodeChangeClick={() =>
                setPasscodeModal({ purpose: 'change', targetMode: lockStatus.mode })
              }
              onLockTriggerChange={(lockTrigger: LockTrigger) => updateSettings({ lockTrigger })}
              onContentFilterChange={(contentFilter) => {
                setPlayerIndex(0);
                updateSettings({ contentFilter });
              }}
              onDesktopHiddenChange={handleDesktopHiddenChange}
              onTaskbarHiddenChange={handleTaskbarHiddenChange}
              onShortcutArrowHiddenChange={(hide) => setShortcutArrowConfirmTarget(hide)}
              onDesktopControlChange={handleDesktopControlChange}
              onDesktopHotkeyChange={handleDesktopHotkeyChange}
              onAddFolder={handleAddFolder}
              onRemoveFolder={handleRemoveFolder}
              onRefresh={scanMedia}
            />
          )}
        </main>
      )}

      {hasFloatingTitlebar && (
        <TitlebarBlurLayer
          enabled={hasFloatingTitlebar}
          pillBlurEnabled={enableTitlebarPillBlur}
          shellRef={shellRef}
          scrollAreaRef={scrollAreaRef}
          scrollSyncRef={blurScrollSyncRef}
          syncKey={titlebarMirrorSyncKey}
        />
      )}

      {!isLocked && passcodeModal && (
        <PasscodeModal
          purpose={passcodeModal.purpose}
          currentMode={lockStatus.mode}
          targetMode={passcodeModal.targetMode}
          messages={messages}
          onVerifyCurrent={handleVerifySecret}
          onSaveNew={handleSaveNewSecret}
          onDisableConfirmed={handleDisableSecret}
          onClose={() => setPasscodeModal(null)}
        />
      )}

      {!isLocked && detailsItem && (
        <MediaDetailsModal
          item={detailsItem}
          details={detailsData}
          loading={detailsLoading}
          messages={messages}
          onSaveAs={() => handleSaveAs(detailsItem)}
          onOpenExplorer={() => handleOpenExplorer(detailsItem)}
          onOpenSteam={() => handleOpenSteam(detailsItem)}
          onApplyWallpaperEngine={() => handleApplyWallpaperEngine(detailsItem)}
          onHide={() => handleHideItems([detailsItem.id])}
          onClose={() => {
            setDetailsItem(null);
            setDetailsData(null);
          }}
        />
      )}

      {!isLocked && hiddenModalOpen && (
        <HiddenItemsModal
          items={hiddenItems}
          messages={messages}
          onRestore={handleUnhideItem}
          onRestoreAll={handleUnhideAll}
          onClose={() => setHiddenModalOpen(false)}
        />
      )}

      {!isLocked && feedbackOpen && (
        <FeedbackModal
          appVersion={updateState.currentVersion}
          draft={feedbackDraft}
          messages={messages}
          onDraftChange={setFeedbackDraft}
          onClearDraft={() => setFeedbackDraft({ kind: 'bug', title: '', body: '' })}
          onSubmitted={(msg) => showToast(msg)}
          onClose={() => setFeedbackOpen(false)}
        />
      )}

      {!isLocked && shortcutArrowConfirmTarget !== null && (
        <div
          className="passcode-backdrop"
          onClick={() => setShortcutArrowConfirmTarget(null)}
        >
          <div
            className="details-modal feedback-modal glass-floating"
            style={{ width: 'min(430px, calc(100vw - 48px))' }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="details-modal-head">
              <div className="feedback-modal-icon">
                <Sparkles size={18} strokeWidth={2} />
              </div>
              <div className="details-modal-heading">
                <h3 className="details-modal-title">
                  {shortcutArrowConfirmTarget
                    ? messages.hideShortcutArrow
                    : messages.restoreShortcutArrow}
                </h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShortcutArrowConfirmTarget(null)}
                aria-label={messages.cancel}
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                lineHeight: 1.6,
                color: 'var(--text-secondary)',
              }}
            >
              {messages.shortcutArrowConfirmDesc}
            </p>

            <div className="details-modal-footer">
              <button
                type="button"
                className="pill-btn"
                onClick={() => setShortcutArrowConfirmTarget(null)}
              >
                <span>{messages.cancel}</span>
              </button>
              <button
                type="button"
                className="pill-btn pill-btn--accent"
                onClick={() => {
                  const next = shortcutArrowConfirmTarget;
                  setShortcutArrowConfirmTarget(null);
                  void handleShortcutArrowHiddenChange(next);
                }}
              >
                <span>{messages.confirmContinue}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!isLocked && clearCacheConfirmOpen && (
        <div
          className="passcode-backdrop"
          onClick={() => setClearCacheConfirmOpen(false)}
        >
          <div
            className="details-modal feedback-modal glass-floating"
            style={{ width: 'min(430px, calc(100vw - 48px))' }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="details-modal-head">
              <div className="feedback-modal-icon feedback-modal-icon--danger">
                <Trash2 size={18} strokeWidth={2} />
              </div>
              <div className="details-modal-heading">
                <h3 className="details-modal-title">{messages.clearCacheConfirmTitle}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setClearCacheConfirmOpen(false)}
                aria-label={messages.cancel}
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                lineHeight: 1.6,
                color: 'var(--text-secondary)',
              }}
            >
              {messages.clearCacheConfirmDesc}
            </p>

            <div className="details-modal-footer">
              <button
                type="button"
                className="pill-btn"
                onClick={() => setClearCacheConfirmOpen(false)}
              >
                <span>{messages.cancel}</span>
              </button>
              <button
                type="button"
                className="pill-btn pill-btn--danger"
                onClick={() => {
                  setClearCacheConfirmOpen(false);
                  void handleClearSubtitleCache();
                }}
              >
                <span>{messages.clear}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!isLocked && deleteQualityConfirmOpen && (
        <div
          className="passcode-backdrop"
          onClick={() => setDeleteQualityConfirmOpen(false)}
        >
          <div
            className="details-modal feedback-modal glass-floating"
            style={{ width: 'min(430px, calc(100vw - 48px))' }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="details-modal-head">
              <div className="feedback-modal-icon feedback-modal-icon--danger">
                <Trash2 size={18} strokeWidth={2} />
              </div>
              <div className="details-modal-heading">
                <h3 className="details-modal-title">{messages.deleteQualityConfirmTitle}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDeleteQualityConfirmOpen(false)}
                aria-label={messages.cancel}
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                lineHeight: 1.6,
                color: 'var(--text-secondary)',
              }}
            >
              {messages.deleteQualityConfirmDesc}
            </p>

            <div className="details-modal-footer">
              <button
                type="button"
                className="pill-btn"
                onClick={() => setDeleteQualityConfirmOpen(false)}
              >
                <span>{messages.cancel}</span>
              </button>
              <button
                type="button"
                className="pill-btn pill-btn--danger"
                onClick={() => {
                  setDeleteQualityConfirmOpen(false);
                  void handleDeleteQualityModels();
                }}
              >
                <span>{messages.subtitleQualityRemove}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!isLocked && !showOnboarding && route === 'home' && homeTourActive && (
        <HomeTourOverlay messages={messages} onFinish={() => setHomeTourActive(false)} />
      )}

      {toastText && (
        <div className="app-toast glass-floating" role="status" aria-live="polite">
          {toastText}
        </div>
      )}
    </div>
  );
};
