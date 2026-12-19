import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Pin,
  Play,
  Repeat,
  Repeat1,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Messages } from '../i18n/strings';
import {
  AppLocale,
  LoopMode,
  MediaItem,
  SubtitleCue,
  SubtitleMode,
  SubtitleSourceLang,
} from '../types';
import { buildSmoothWaveformPath, extractAudioWaveform } from '../utils/audioWaveform';
import { generateSubtitlesOneShot } from '../utils/subtitleGenerator';
import { NativeVideoAdapter } from '../utils/nativeVideoAdapter';

interface PlayerPageProps {
  items: MediaItem[];
  currentIndex: number;
  onIndexChange: (nextIndex: number) => void;
  onBack: () => void;
  loopMode: LoopMode;
  onLoopModeChange: (mode: LoopMode) => void;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  volume: number;
  muted: boolean;
  onVolumeChange: (volume: number, muted: boolean) => void;
  externalPaused?: boolean;
  isDark?: boolean;
  miniMode?: boolean;
  alwaysOnTop?: boolean;
  onToggleAlwaysOnTop?: () => void;
  onExitMiniMode?: () => void;
  subtitleMode: SubtitleMode;
  subtitleSourceLang: SubtitleSourceLang;
  translationLanguage: AppLocale;
  onSubtitleModeChange: (mode: SubtitleMode) => void;
  onSubtitleSourceLangChange: (lang: SubtitleSourceLang) => void;
  messages: Messages;
}

const SUBTITLE_SOURCE_OPTIONS: { value: SubtitleSourceLang; label: string }[] = [
  { value: 'auto', label: '' },
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'ru', label: 'Русский' },
  { value: 'es', label: 'Español' },
];

const SEEK_STEP_SECONDS = 3;
const REWIND_HOLD_RATE = 4;
const LONG_PRESS_MS = 240;
const SCRUB_DRAG_THRESHOLD = 10;
const CAPSULE_HIDE_DELAY_MS = 360;
const STAGE_IDLE_HIDE_MS = 1000;
const BOTTOM_PROXIMITY_PX = 96;
const EDGE_HOTZONE_WIDTH_RATIO = 0.1;
const EDGE_HOTZONE_MAX_WIDTH_PX = 108;
const EDGE_HOTZONE_HALF_HEIGHT_RATIO = 0.18;
const EDGE_HOTZONE_MAX_HALF_HEIGHT_PX = 90;
const PLAYBACK_RATES = [3, 2, 1.5, 1.25, 1, 0.75, 0.5] as const;

function CcIcon({ size = 17, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="14" x="3" y="5" rx="2" ry="2" />
      <path d="M10.6 10.2a2.4 2.4 0 1 0 0 3.6" />
      <path d="M16.8 10.2a2.4 2.4 0 1 0 0 3.6" />
    </svg>
  );
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatRate(rate: number): string {
  return `${rate}x`;
}

function getLongPressTargetRate(baseRate: number): number {
  if (baseRate === 2) return 3;
  if (baseRate === 3) return 2;
  return 2;
}

export const PlayerPage: React.FC<PlayerPageProps> = ({
  items,
  currentIndex,
  onIndexChange,
  onBack,
  loopMode,
  onLoopModeChange,
  playbackRate,
  onPlaybackRateChange,
  volume,
  muted,
  onVolumeChange,
  externalPaused = false,
  isDark = false,
  miniMode = false,
  alwaysOnTop = false,
  onToggleAlwaysOnTop,
  onExitMiniMode,
  subtitleMode,
  subtitleSourceLang,
  translationLanguage,
  onSubtitleModeChange,
  onSubtitleSourceLangChange,
  messages,
}) => {
  const item = items[currentIndex];
  const hasMultiple = items.length > 1;

  const stageRef = useRef<HTMLDivElement>(null);
  const subtitleSharpLayerRef = useRef<HTMLDivElement>(null);
  const subtitleBlurLayerRef = useRef<HTMLDivElement>(null);
  const subtitleMaskGroupRef = useRef<SVGGElement>(null);
  const subtitleClipRef = useRef<SVGClipPathElement>(null);
  const videoRef = useRef<HTMLVideoElement | NativeVideoAdapter | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const nativeAdapterRef = useRef<NativeVideoAdapter | null>(null);
  const [nativeAvailable, setNativeAvailable] = useState<boolean>(() =>
    Boolean(window.wpp?.nativeVideo)
  );
  const nativeFallbackIdsRef = useRef<Set<string>>(new Set());
  const [nativeFallbackNonce, setNativeFallbackNonce] = useState(0);
  const [nativeReady, setNativeReady] = useState(false);
  const [dcompBlurActive, setDcompBlurActive] = useState(false);
  const [modalSnapshotUrl, setModalSnapshotUrl] = useState<string | null>(null);
  const [modalSnapshotActive, setModalSnapshotActive] = useState(false);
  const modalSnapshotActiveRef = useRef(false);
  modalSnapshotActiveRef.current = modalSnapshotActive;
  const useNativeVideo = Boolean(
    item?.kind === 'video' &&
      item.filePath &&
      nativeAvailable &&
      !nativeFallbackIdsRef.current.has(item.id)
  );
  const useNativeVideoRef = useRef(useNativeVideo);
  useNativeVideoRef.current = useNativeVideo;
  const timelineTrackRef = useRef<HTMLDivElement>(null);
  const volumeTrackRef = useRef<HTMLDivElement>(null);
  const playbackRateRef = useRef<number>(playbackRate);
  playbackRateRef.current = playbackRate;
  const loopModeRef = useRef<LoopMode>(loopMode);
  loopModeRef.current = loopMode;
  const hasMultipleRef = useRef<boolean>(hasMultiple);
  hasMultipleRef.current = hasMultiple;
  const goNextRef = useRef<() => void>(() => {});

  // Automatic seek-paced playback fallback for videos whose D3D11 hardware decoder
  // deadlocks at high playbackRate (e.g. silent 4K60 H.264 @ 3x)
  const fallbackActiveRef = useRef<boolean>(false);
  const fallbackPausedRef = useRef<boolean>(false);
  const fallbackRateRef = useRef<number>(1);
  const fallbackVirtualTimeRef = useRef<number>(0);
  const fallbackLastTsRef = useRef<number>(0);
  const fallbackLastWriteTsRef = useRef<number>(0);
  const fallbackRafRef = useRef<number | null>(null);

  // Edge arrow reveal state
  const [edgeSide, setEdgeSide] = useState<'left' | 'right' | null>(null);
  const edgeArrowHoverRef = useRef(false);

  // Bottom capsule auto-hide state (pops up on bottom proximity, retracts briskly when away,
  // and auto-hides after 2s if mouse stays idle in hot zone without hovering a control)
  const [controlsVisible, setControlsVisible] = useState(false);
  const capsuleRef = useRef<HTMLDivElement | null>(null);
  const capsuleHoverRef = useRef(false);
  const nearBottomRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);

  // Stage idle cursor & hotzone auto-hide (1s idle anywhere on stage, both windowed & fullscreen)
  const [cursorHidden, setCursorHidden] = useState(false);
  const stageIdleTimerRef = useRef<number | null>(null);
  const stageHoverRef = useRef(false);
  const isFullscreenRef = useRef(false);

  // Video playback state
  const [isPlaying, setIsPlaying] = useState(true);
  const wasPlayingBeforeExternalPauseRef = useRef(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const speedHoldActiveRef = useRef(false);
  const keyHoldDirRef = useRef<1 | -1 | null>(null);
  const keyHoldTimerRef = useRef<number | null>(null);
  const keyHoldTriggeredRef = useRef(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const playlistOpenRef = useRef(false);
  playlistOpenRef.current = playlistOpen;
  const activePlaylistItemRef = useRef<HTMLButtonElement | null>(null);

  // Timeline drag state & zero-rerender 60fps progress bar refs
  const [isTimelineDragging, setIsTimelineDragging] = useState(false);
  const timelineDraggingRef = useRef(false);
  const timelineWasPlayingRef = useRef(false);
  const videoScrubWasPlayingRef = useRef(false);
  const wavePlayedRef = useRef<SVGSVGElement>(null);
  const bottomTrackFillRef = useRef<HTMLDivElement>(null);
  const bottomThumbRef = useRef<HTMLDivElement>(null);
  const miniTrackFillRef = useRef<HTMLDivElement>(null);
  const lastSeekWriteTsRef = useRef(0);
  const lastSeekWrittenTimeRef = useRef(-1);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const lastDisplayedSecRef = useRef(-1);
  const lastSubtitleCueIdxRef = useRef(-2);
  const durationRef = useRef(0);

  // Top floating pill (rate / loop / zoom + animated speed-up HUD)
  const [topHudText, setTopHudText] = useState<string | null>(null);
  const topHudTimerRef = useRef<number | null>(null);
  const [speedBoostHudVisible, setSpeedBoostHudVisible] = useState(false);

  // High-energy audio loudness waveform peaks for current video
  const [waveformPeaks, setWaveformPeaks] = useState<number[] | null>(null);

  // Mini-window hover & "Hide on Leave" toggle state
  const [miniHovered, setMiniHovered] = useState(true);
  const [miniAutoHideWindow, setMiniAutoHideWindow] = useState(false);
  const [miniAutoHidden, setMiniAutoHidden] = useState(false);

  // Centered Volume HUD (shown in middle of stage on wheel or vertical slider)
  const [volumeHudPct, setVolumeHudPct] = useState<number | null>(null);
  const volumeHudTimerRef = useRef<number | null>(null);

  // Vertical volume popover drag state
  const [volumePopoverOpen, setVolumePopoverOpen] = useState(false);
  const volumeDraggingRef = useRef(false);

  // Playback rate popover state (hover to reveal, click trigger to toggle)
  const [ratePopoverOpen, setRatePopoverOpen] = useState(false);
  const [rateHoverSuppressed, setRateHoverSuppressed] = useState(false);
  const rateControlRef = useRef<HTMLDivElement>(null);
  const ratePopoverOpenRef = useRef(false);
  ratePopoverOpenRef.current = ratePopoverOpen;

  // Offline real-time + preload subtitle state
  const [subtitlePopoverOpen, setSubtitlePopoverOpen] = useState(false);
  const [subtitleHoverSuppressed, setSubtitleHoverSuppressed] = useState(false);
  const subtitleControlRef = useRef<HTMLDivElement>(null);
  const subtitlePopoverOpenRef = useRef(false);
  subtitlePopoverOpenRef.current = subtitlePopoverOpen;
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const subtitleCuesRef = useRef<SubtitleCue[]>([]);
  subtitleCuesRef.current = subtitleCues;
  const subtitleModeRef = useRef<SubtitleMode>(subtitleMode);
  subtitleModeRef.current = subtitleMode;
  const [subtitleUiState, setSubtitleUiState] = useState<
    'idle' | 'starting' | 'decoding' | 'asr' | 'translating' | 'ready' | 'unavailable'
  >('idle');
  const [subtitleAsrPct, setSubtitleAsrPct] = useState(0);
  const [subtitleTranslatePct, setSubtitleTranslatePct] = useState(0);
  const [subtitleRegenNonce, setSubtitleRegenNonce] = useState(0);
  const subtitleRunIdRef = useRef(0);
  const subtitleMemCacheRef = useRef<
    Map<
      string,
      {
        cues: SubtitleCue[];
        asrComplete: boolean;
        transComplete: boolean;
      }
    >
  >(new Map());
  const lastActiveSubtitleModeRef = useRef<Exclude<SubtitleMode, 'off'>>(
    (() => {
      try {
        const saved = window.localStorage.getItem('wpp:lastSubtitleMode');
        if (saved === 'original' || saved === 'bilingual' || saved === 'translated') {
          return saved;
        }
      } catch {
        // Ignore storage errors
      }
      return 'bilingual';
    })()
  );
  useEffect(() => {
    if (subtitleMode !== 'off') {
      lastActiveSubtitleModeRef.current = subtitleMode;
      try {
        window.localStorage.setItem('wpp:lastSubtitleMode', subtitleMode);
      } catch {
        // Ignore storage errors
      }
    }
  }, [subtitleMode]);

  // Long-press timers & seek-gated 5x forward/reverse hold loop (never overflows 4K decoder)
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const holdSeekRafRef = useRef<number | null>(null);
  const holdSeekStartTsRef = useRef<number>(0);
  const holdSeekLastWriteTsRef = useRef<number>(0);
  const holdSeekOriginTimeRef = useRef<number>(0);
  const holdSeekTargetTimeRef = useRef<number>(0);
  const holdSeekWasPlayingRef = useRef<boolean>(true);
  const holdSeekActiveRef = useRef<boolean>(false);

  const videoGestureRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    originTime: number;
    scrubbing: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    originTime: 0,
    scrubbing: false,
  });

  // Image zoom & pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const cancelHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const cancelStageIdleTimer = useCallback(() => {
    if (stageIdleTimerRef.current !== null) {
      window.clearTimeout(stageIdleTimerRef.current);
      stageIdleTimerRef.current = null;
    }
  }, []);

  const resetStageIdleTimer = useCallback(() => {
    cancelStageIdleTimer();
    setCursorHidden(false);
    if (!stageHoverRef.current) return;
    if (
      playlistOpenRef.current ||
      capsuleHoverRef.current ||
      edgeArrowHoverRef.current ||
      timelineDraggingRef.current ||
      volumeDraggingRef.current ||
      ratePopoverOpenRef.current ||
      subtitlePopoverOpenRef.current ||
      holdSeekActiveRef.current
    ) {
      return;
    }
    stageIdleTimerRef.current = window.setTimeout(() => {
      if (
        stageHoverRef.current &&
        !playlistOpenRef.current &&
        !capsuleHoverRef.current &&
        !edgeArrowHoverRef.current &&
        !timelineDraggingRef.current &&
        !volumeDraggingRef.current &&
        !ratePopoverOpenRef.current &&
        !subtitlePopoverOpenRef.current &&
        !holdSeekActiveRef.current
      ) {
        setCursorHidden(true);
        setControlsVisible(false);
        setVolumePopoverOpen(false);
        setRatePopoverOpen(false);
        setSubtitlePopoverOpen(false);
        setEdgeSide(null);
      }
      stageIdleTimerRef.current = null;
    }, STAGE_IDLE_HIDE_MS);
  }, [cancelStageIdleTimer]);

  const scheduleHideControls = useCallback((delayMs = CAPSULE_HIDE_DELAY_MS) => {
    cancelHideTimer();
    if (
      playlistOpenRef.current ||
      capsuleHoverRef.current ||
      nearBottomRef.current ||
      timelineDraggingRef.current ||
      volumeDraggingRef.current ||
      ratePopoverOpenRef.current ||
      subtitlePopoverOpenRef.current ||
      holdSeekActiveRef.current
    ) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (
        !playlistOpenRef.current &&
        !capsuleHoverRef.current &&
        !nearBottomRef.current &&
        !timelineDraggingRef.current &&
        !volumeDraggingRef.current &&
        !ratePopoverOpenRef.current &&
        !subtitlePopoverOpenRef.current &&
        !holdSeekActiveRef.current
      ) {
        setControlsVisible(false);
        setVolumePopoverOpen(false);
        setRatePopoverOpen(false);
        setSubtitlePopoverOpen(false);
      }
      hideTimerRef.current = null;
    }, delayMs);
  }, [cancelHideTimer]);

  const revealControls = useCallback(() => {
    cancelHideTimer();
    setControlsVisible(true);
  }, [cancelHideTimer]);

  const revealControlsBriefly = useCallback(
    (delayMs = 1400) => {
      cancelHideTimer();
      setControlsVisible(true);
      scheduleHideControls(delayMs);
    },
    [cancelHideTimer, scheduleHideControls]
  );

  const showTopHud = useCallback((text: string, ms = 950) => {
    setTopHudText(text);
    if (topHudTimerRef.current !== null) window.clearTimeout(topHudTimerRef.current);
    topHudTimerRef.current = window.setTimeout(() => {
      setTopHudText(null);
      topHudTimerRef.current = null;
    }, ms);
  }, []);

  const showVolumeHud = useCallback((pct: number, ms = 950) => {
    setVolumeHudPct(Math.round(pct));
    if (volumeHudTimerRef.current !== null) window.clearTimeout(volumeHudTimerRef.current);
    volumeHudTimerRef.current = window.setTimeout(() => {
      setVolumeHudPct(null);
      volumeHudTimerRef.current = null;
    }, ms);
  }, []);

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    onIndexChange((currentIndex - 1 + items.length) % items.length);
  }, [currentIndex, hasMultiple, items.length, onIndexChange]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    onIndexChange((currentIndex + 1) % items.length);
  }, [currentIndex, hasMultiple, items.length, onIndexChange]);
  goNextRef.current = goNext;

  const stopFallbackRaf = useCallback(() => {
    if (fallbackRafRef.current !== null) {
      cancelAnimationFrame(fallbackRafRef.current);
      fallbackRafRef.current = null;
    }
  }, []);

  const findActiveSubtitleCueIndex = useCallback(
    (cues: SubtitleCue[], mode: SubtitleMode, t: number): number => {
      if (mode === 'off' || cues.length === 0) return -1;
      for (let i = cues.length - 1; i >= 0; i--) {
        const cue = cues[i];
        const nextCue = cues[i + 1];
        const maxEnd = nextCue
          ? Math.min(cue.endSec + 0.06, nextCue.startSec - 0.02)
          : cue.endSec + 0.06;
        if (t >= cue.startSec - 0.02 && t <= maxEnd) {
          return i;
        }
      }
      return -1;
    },
    []
  );

  const applyProgressVisual = useCallback(
    (timeSec: number, durSec: number, forceState = false) => {
      const safeDur = Number.isFinite(durSec) && durSec > 0 ? durSec : 0;
      const clampedT = safeDur > 0 ? Math.max(0, Math.min(safeDur, timeSec)) : Math.max(0, timeSec);
      const pct = safeDur > 0 ? Math.max(0, Math.min(100, (clampedT / safeDur) * 100)) : 0;
      const clipValue = `inset(0 ${(100 - pct).toFixed(4)}% 0 0)`;

      if (wavePlayedRef.current) {
        wavePlayedRef.current.style.clipPath = clipValue;
      }
      if (bottomTrackFillRef.current) {
        bottomTrackFillRef.current.style.clipPath = clipValue;
      }
      if (bottomThumbRef.current) {
        bottomThumbRef.current.style.left = `${pct.toFixed(4)}%`;
      }
      if (miniTrackFillRef.current) {
        miniTrackFillRef.current.style.width = `${pct.toFixed(4)}%`;
      }

      const wholeSec = Math.floor(clampedT);
      const cueIdx = findActiveSubtitleCueIndex(
        subtitleCuesRef.current,
        subtitleModeRef.current,
        clampedT
      );
      if (
        forceState ||
        wholeSec !== lastDisplayedSecRef.current ||
        cueIdx !== lastSubtitleCueIdxRef.current
      ) {
        lastDisplayedSecRef.current = wholeSec;
        lastSubtitleCueIdxRef.current = cueIdx;
        setCurrentTime(clampedT);
      }
    },
    [findActiveSubtitleCueIndex]
  );

  const requestVideoSeek = useCallback(
    (
      v: HTMLVideoElement | NativeVideoAdapter,
      targetTime: number,
      durSec: number,
      force = false
    ) => {
      const clamped = durSec > 0 ? Math.max(0, Math.min(durSec, targetTime)) : Math.max(0, targetTime);
      // Skip duplicate seeks (e.g. mouse jiggling while clamped at 0:00 or end of track)
      if (
        !force &&
        lastSeekWrittenTimeRef.current >= 0 &&
        Math.abs(clamped - lastSeekWrittenTimeRef.current) < 0.015
      ) {
        pendingSeekTimeRef.current = null;
        return;
      }
      if (
        force &&
        lastSeekWrittenTimeRef.current >= 0 &&
        Math.abs(clamped - lastSeekWrittenTimeRef.current) < 0.005
      ) {
        pendingSeekTimeRef.current = null;
        return;
      }

      const now = performance.now();
      if (!force && (v.seeking || now - lastSeekWriteTsRef.current < 48)) {
        pendingSeekTimeRef.current = clamped;
        return;
      }

      pendingSeekTimeRef.current = null;
      lastSeekWrittenTimeRef.current = clamped;
      lastSeekWriteTsRef.current = now;
      fallbackVirtualTimeRef.current = clamped;
      v.currentTime = clamped;
    },
    []
  );

  const flushPendingSeek = useCallback(
    (v: HTMLVideoElement | NativeVideoAdapter, force = false) => {
      const pending = pendingSeekTimeRef.current;
      if (pending === null) return;
      if (!force && (v.seeking || performance.now() - lastSeekWriteTsRef.current < 40)) {
        return;
      }
      pendingSeekTimeRef.current = null;
      if (
        lastSeekWrittenTimeRef.current >= 0 &&
        Math.abs(pending - lastSeekWrittenTimeRef.current) < 0.01
      ) {
        return;
      }
      lastSeekWrittenTimeRef.current = pending;
      lastSeekWriteTsRef.current = performance.now();
      fallbackVirtualTimeRef.current = pending;
      v.currentTime = pending;
    },
    []
  );

  const runFallbackLoop = useCallback(() => {
    stopFallbackRaf();
    fallbackLastTsRef.current = performance.now();

    const step = (now: number) => {
      if (!fallbackActiveRef.current || fallbackPausedRef.current) {
        fallbackRafRef.current = null;
        return;
      }
      const vid = videoRef.current;
      if (!vid) {
        fallbackRafRef.current = null;
        return;
      }
      const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
      if (dur <= 0) {
        fallbackRafRef.current = requestAnimationFrame(step);
        return;
      }

      const dt = Math.min(0.1, Math.max(0, (now - fallbackLastTsRef.current) / 1000));
      fallbackLastTsRef.current = now;

      let nextT = fallbackVirtualTimeRef.current + dt * fallbackRateRef.current;
      if (nextT >= dur) {
        if (loopModeRef.current === 'list' && hasMultipleRef.current) {
          fallbackActiveRef.current = false;
          fallbackPausedRef.current = false;
          fallbackRafRef.current = null;
          goNextRef.current();
          return;
        }
        nextT = nextT % dur;
      }

      fallbackVirtualTimeRef.current = nextT;

      if (
        !timelineDraggingRef.current &&
        !videoGestureRef.current.scrubbing &&
        !holdSeekActiveRef.current
      ) {
        applyProgressVisual(nextT, dur);
        if (!vid.seeking && now - fallbackLastWriteTsRef.current >= 60) {
          vid.currentTime = nextT;
          fallbackLastWriteTsRef.current = now;
        }
      }

      fallbackRafRef.current = requestAnimationFrame(step);
    };

    fallbackRafRef.current = requestAnimationFrame(step);
  }, [applyProgressVisual, stopFallbackRaf]);

  const stopSeekFallback = useCallback(
    (resumeNative: boolean) => {
      stopFallbackRaf();
      if (!fallbackActiveRef.current) return;
      const lastVirtual = fallbackVirtualTimeRef.current;
      fallbackActiveRef.current = false;
      fallbackPausedRef.current = false;

      const v = videoRef.current;
      if (v) {
        if (Number.isFinite(lastVirtual) && Number.isFinite(v.duration) && v.duration > 0) {
          v.currentTime = Math.max(0, Math.min(v.duration, lastVirtual));
        }
        v.playbackRate = playbackRateRef.current;
        if (resumeNative) {
          v.play().catch(() => {});
        }
      }
    },
    [stopFallbackRaf]
  );

  const startSeekFallback = useCallback(
    (rate: number, startTime: number) => {
      const v = videoRef.current;
      if (!v) return;
      stopFallbackRaf();
      fallbackActiveRef.current = true;
      fallbackPausedRef.current = false;
      fallbackRateRef.current = rate;
      fallbackVirtualTimeRef.current = startTime;
      fallbackLastWriteTsRef.current = 0;
      v.pause();
      setIsPlaying(true);
      runFallbackLoop();
    },
    [runFallbackLoop, stopFallbackRaf]
  );

  const endLongPressSpeed = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    if (holdSeekRafRef.current !== null) {
      cancelAnimationFrame(holdSeekRafRef.current);
      holdSeekRafRef.current = null;
    }

    const v = videoRef.current;
    if (holdSeekActiveRef.current) {
      holdSeekActiveRef.current = false;
      if (v) {
        const finalTarget = holdSeekTargetTimeRef.current;
        if (Number.isFinite(finalTarget)) {
          v.currentTime = finalTarget;
          const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationRef.current;
          applyProgressVisual(finalTarget, dur, true);
          fallbackVirtualTimeRef.current = finalTarget;
        }
        if (fallbackActiveRef.current) {
          if (holdSeekWasPlayingRef.current) {
            fallbackPausedRef.current = false;
            setIsPlaying(true);
            runFallbackLoop();
          } else {
            fallbackPausedRef.current = true;
            setIsPlaying(false);
          }
        } else {
          v.playbackRate = playbackRateRef.current;
          if (holdSeekWasPlayingRef.current) {
            v.play().catch(() => {});
          }
        }
      }
    } else if (v) {
      if (fallbackActiveRef.current) {
        stopSeekFallback(!fallbackPausedRef.current);
      } else {
        v.playbackRate = playbackRateRef.current;
      }
    }

    speedHoldActiveRef.current = false;
    setSpeedBoostHudVisible(false);
    scheduleHideControls(1200);
    resetStageIdleTimer();
  }, [resetStageIdleTimer, runFallbackLoop, scheduleHideControls, stopSeekFallback]);

  // Decode video audio loudness asynchronously for the High-Energy Progress Bar
  useEffect(() => {
    if (!item || item.kind !== 'video') {
      setWaveformPeaks(null);
      return;
    }
    const ctrl = new AbortController();
    setWaveformPeaks(null);
    // Delay waveform decoding slightly so disk I/O & CPU never compete with video switching/decoder startup
    const timer = window.setTimeout(() => {
      if (ctrl.signal.aborted) return;
      void extractAudioWaveform(
        item.id,
        item.mediaUrl,
        item.filePath,
        ctrl.signal,
        item.sizeBytes
      ).then((peaks) => {
        if (!ctrl.signal.aborted) {
          setWaveformPeaks(peaks);
        }
      });
    }, 380);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [item?.id, item?.kind, item?.mediaUrl, item?.filePath, item?.sizeBytes]);

  // Sync Mini-Window auto-hide (full hide + skip taskbar + auto-pause) cleanly with Electron main process
  useEffect(() => {
    if (!miniMode) {
      setMiniHovered(true);
      setMiniAutoHideWindow(false);
      setMiniAutoHidden(false);
      void window.wpp?.setMiniAutoHide(false);
      return;
    }
    setPlaylistOpen(false);
    setRatePopoverOpen(false);
    setVolumePopoverOpen(false);
    const cleanupAutoHide = window.wpp?.onMiniAutoHideChanged?.((enabled) => {
      setMiniAutoHideWindow(enabled);
    });
    const cleanupHidden = window.wpp?.onMiniAutoHiddenChanged?.((hidden) => {
      setMiniAutoHidden(hidden);
      if (!hidden) {
        setMiniHovered(true);
      }
    });
    const cleanupHover = window.wpp?.onMiniHoverChanged?.((hovered) => {
      setMiniHovered(hovered);
    });
    return () => {
      cleanupAutoHide?.();
      cleanupHidden?.();
      cleanupHover?.();
    };
  }, [miniMode]);

  useEffect(() => {
    if (!miniMode) return;
    void window.wpp?.setMiniInteracting(isTimelineDragging);
  }, [isTimelineDragging, miniMode]);

  useEffect(() => {
    return () => {
      void window.wpp?.setMiniAutoHide(false);
    };
  }, []);

  // Check once on mount whether Windows native Media Foundation video DLL is available
  useEffect(() => {
    let alive = true;
    if (!window.wpp?.nativeVideo) {
      setNativeAvailable(false);
      return;
    }
    void window.wpp.nativeVideo.isAvailable().then((ok) => {
      if (alive && !ok) setNativeAvailable(false);
    });
    return () => {
      alive = false;
      nativeAdapterRef.current?.stopPolling();
      void window.wpp?.nativeVideo?.hide();
    };
  }, []);

  // Keep Windows native Media Foundation stage background synced with Light/Dark theme
  useEffect(() => {
    if (!nativeAvailable) return;
    void window.wpp?.nativeVideo?.setTheme?.(isDark);
  }, [nativeAvailable, isDark]);

  // Sync real-time DirectComposition GPU Gaussian blur patches behind player overlays
  // so controls use the exact original translucent material over live hardware video (0 Chromium cost).
  useEffect(() => {
    if (!useNativeVideo || !dcompBlurActive) {
      void window.wpp?.nativeVideo?.setBlurRects?.([]);
      return;
    }
    const stage = stageRef.current;
    if (!stage || !window.wpp?.nativeVideo?.setBlurRects) return;

    let cancelled = false;
    let rafId: number | null = null;
    let animateUntil = 0;
    let lastSig = '';

    const shell = stage.closest<HTMLElement>('.app-shell');

    const syncBlurStyle = (modalOpen = false) => {
      const rootCs = window.getComputedStyle(document.documentElement);
      const baseBlurPx = parseFloat(rootCs.getPropertyValue('--glass-blur-floating')) || 20;
      const modalBlurPx = parseFloat(rootCs.getPropertyValue('--modal-backdrop-blur')) || 10;
      // DirectComposition uses sigma = blurPx * 0.5; boost modal blur to match CSS filter feel
      const blurPx = modalOpen ? Math.max(baseBlurPx, modalBlurPx * 2) : baseBlurPx;
      const saturate = parseFloat(rootCs.getPropertyValue('--glass-saturate')) || 1.38;
      void window.wpp?.nativeVideo?.setBlurStyle?.({ blurPx, saturate });
    };

    const OVERLAY_SELECTORS = [
      '.player-capsule',
      '.player-playlist-drawer',
      '.player-status-pill:not(.is-mini-boost)',
      '.player-center-hud',
      '.edge-arrow--left',
      '.edge-arrow--right',
      '.volume-popover',
      '.rate-popover',
      '.subtitle-popover',
    ];
    // Fixed slot map (0..12) keeps every DComp visual permanently bound to its own overlay element
    // so appearing/disappearing tooltips, pills, or arrows never shift another overlay's slot index.
    const TOAST_SLOT_IDX = 9;
    const TOOLTIP_SLOT_IDX = 10;
    const MODAL_SLOT_IDX = 11;
    const MODAL_CARD_SLOT_IDX = 12;
    const TOTAL_BLUR_SLOTS = 13;
    const EMPTY_SLOT = { x: 0, y: 0, width: 0, height: 0, radiusPx: 0, opacity: 0 };

    let lastModalOpen = false;
    let lastSubSig = '';

    const collectAndSend = () => {
      if (cancelled) return;
      const uiMat = document.documentElement.dataset.uiMaterial || 'blur';
      if (uiMat !== 'blur') {
        if (lastSig !== '') {
          lastSig = '';
          lastSubSig = '';
          void window.wpp?.nativeVideo?.setBlurRects?.([]);
          subtitleMaskGroupRef.current?.replaceChildren();
          subtitleClipRef.current?.replaceChildren();
          subtitleSharpLayerRef.current?.classList.remove('has-sub-cutout');
          if (subtitleBlurLayerRef.current) {
            subtitleBlurLayerRef.current.style.opacity = '0';
            subtitleBlurLayerRef.current.style.visibility = 'hidden';
          }
        }
        return;
      }

      const stageRect = stage.getBoundingClientRect();
      const stageCs = window.getComputedStyle(stage);
      const isFlush = Boolean(document.fullscreenElement) || miniMode;
      const bl = isFlush ? 0 : parseFloat(stageCs.borderLeftWidth) || 0;
      const bt = isFlush ? 0 : parseFloat(stageCs.borderTopWidth) || 0;
      const originX = stageRect.left + bl;
      const originY = stageRect.top + bt;
      const maxW = Math.max(1, stageRect.width - bl - (isFlush ? 0 : parseFloat(stageCs.borderRightWidth) || 0));
      const maxH = Math.max(1, stageRect.height - bt - (isFlush ? 0 : parseFloat(stageCs.borderBottomWidth) || 0));
      const rawStageRadius = isFlush ? 0 : parseFloat(stageCs.borderTopLeftRadius) || 0;
      const stageRadius = Math.max(0, rawStageRadius - Math.max(bl, bt));

      const modalOpen = Boolean(shell?.classList.contains('has-open-modal'));
      if (modalOpen !== lastModalOpen) {
        lastModalOpen = modalOpen;
        syncBlurStyle(modalOpen);
      }

      // When any modal is open and the frame snapshot <img> is active in DOM, g_videoHwnd is hidden
      // and Chromium's real CSS filter: blur() + backdrop-filter blur the ENTIRE window seamlessly
      // (titlebar, outer 8px border, video, and modal card) with ZERO sharp edge cliffs.
      if (modalOpen) {
        if (modalSnapshotActiveRef.current) {
          if (lastSig !== '') {
            lastSig = '';
            void window.wpp?.nativeVideo?.setBlurRects?.([]);
          }
          return;
        }
        const modalSig = `MODAL:${Math.round(maxW * 2)},${Math.round(maxH * 2)},${Math.round(stageRadius * 2)}`;
        if (modalSig !== lastSig) {
          lastSig = modalSig;
          const modalSlots = Array.from({ length: TOTAL_BLUR_SLOTS }, () => EMPTY_SLOT);
          modalSlots[MODAL_SLOT_IDX] = { x: 0, y: 0, width: maxW, height: maxH, radiusPx: stageRadius, opacity: 1 };
          void window.wpp?.nativeVideo?.setBlurRects?.(modalSlots);
        }
        return;
      }

      const slots = Array.from({ length: TOTAL_BLUR_SLOTS }, () => EMPTY_SLOT);
      const activeRects: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
        radiusPx: number;
        opacity: number;
      }> = [];

      let sig = '';
      let subSig = '';
      const capsuleEl = stage.querySelector<HTMLElement>('.player-capsule');
      const capsuleVisible = capsuleEl
        ? window.getComputedStyle(capsuleEl).visibility !== 'hidden'
        : false;

      const setSlotFromEl = (slotIdx: number, el: HTMLElement | null, isCapsule = false) => {
        if (!el) return;
        const cs = window.getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return;

        const opacity = isCapsule
          ? parseFloat(window.getComputedStyle(el, '::before').opacity) || 0
          : parseFloat(cs.opacity) || 0;
        if (opacity <= 0.015) return;

        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;

        // Snap to whole integer pixels so hover micro-scales never spam DComp commits (zero drawer twitch)
        const x1 = Math.max(0, Math.round(r.left - originX));
        const y1 = Math.max(0, Math.round(r.top - originY));
        const x2 = Math.min(Math.round(maxW), Math.round(r.right - originX));
        const y2 = Math.min(Math.round(maxH), Math.round(r.bottom - originY));
        const w = x2 - x1;
        const h = y2 - y1;
        if (w < 1 || h < 1) return;

        const radiusPx = Math.round(Math.min(parseFloat(cs.borderTopLeftRadius) || 0, Math.min(w, h) * 0.5));
        const snappedOp = opacity >= 0.98 ? 1 : Math.round(opacity * 25) / 25;
        const rectObj = { x: x1, y: y1, width: w, height: h, radiusPx, opacity: snappedOp };
        slots[slotIdx] = rectObj;
        activeRects.push(rectObj);
        const key = `${slotIdx}:${x1},${y1},${w},${h},${radiusPx},${Math.round(snappedOp * 25)};`;
        sig += key;
        if (slotIdx !== TOOLTIP_SLOT_IDX) subSig += key;
      };

      for (let i = 0; i < OVERLAY_SELECTORS.length; i++) {
        const sel = OVERLAY_SELECTORS[i];
        const el = stage.querySelector<HTMLElement>(sel);
        if (!el) continue;
        const isPopover =
          sel === '.volume-popover' || sel === '.rate-popover' || sel === '.subtitle-popover';
        if (isPopover && !capsuleVisible) continue;
        setSlotFromEl(i, el, sel === '.player-capsule');
      }

      // Include floating toast notifications (.app-toast) rendered as siblings inside .app-shell
      const toastEl = shell?.querySelector<HTMLElement>('.app-toast') ?? null;
      setSlotFromEl(TOAST_SLOT_IDX, toastEl, false);

      // Include hovered custom tooltip pill ([data-tooltip]:hover::after) in BOTH Player & Mini-Window
      // so tooltip bubbles get genuine real-time DirectComposition GPU blur over live video!
      const tipHost = stage.querySelector<HTMLElement>('[data-tooltip]:hover');
      if (tipHost) {
        const hostCs = window.getComputedStyle(tipHost);
        const miniOverlay = tipHost.closest<HTMLElement>('.mini-overlay');
        const hostVisible =
          hostCs.visibility !== 'hidden' &&
          hostCs.display !== 'none' &&
          (!miniOverlay || (parseFloat(window.getComputedStyle(miniOverlay).opacity) || 0) > 0.05);
        if (hostVisible) {
          const tipCs = window.getComputedStyle(tipHost, '::after');
          const tipOp = parseFloat(tipCs.opacity) || 0;
          const tw = parseFloat(tipCs.width) || 0;
          const th = parseFloat(tipCs.height) || 0;
          if (tipOp > 0.015 && tw >= 1 && th >= 1) {
            const hr = tipHost.getBoundingClientRect();
            const pos = tipHost.dataset.tooltipPos;
            const align = tipHost.dataset.tooltipAlign;
            let tx = hr.left + (hr.width - tw) / 2;
            if (align === 'right') tx = hr.right - tw;
            else if (align === 'left') tx = hr.left;
            const ty = pos === 'top' ? hr.top - 10 - th : hr.bottom + 8;
            const x1 = Math.max(0, Math.round(tx - originX));
            const y1 = Math.max(0, Math.round(ty - originY));
            const x2 = Math.min(Math.round(maxW), Math.round(tx + tw - originX));
            const y2 = Math.min(Math.round(maxH), Math.round(ty + th - originY));
            const w = x2 - x1;
            const h = y2 - y1;
            if (w >= 1 && h >= 1) {
              const radiusPx = Math.round(Math.min(w, h) * 0.5);
              const snappedOp = tipOp >= 0.98 ? 1 : Math.round(Math.min(1, Math.max(0, tipOp)) * 25) / 25;
              const rectObj = { x: x1, y: y1, width: w, height: h, radiusPx, opacity: snappedOp };
              slots[TOOLTIP_SLOT_IDX] = rectObj;
              sig += `T${x1},${y1},${w},${h},${Math.round(snappedOp * 25)};`;
            }
          }
        }
      }

      const updateSubtitleBlurMirror = (
        mirrorRects: Array<{
          x: number;
          y: number;
          width: number;
          height: number;
          radiusPx: number;
          opacity: number;
        }>
      ) => {
        const maskG = subtitleMaskGroupRef.current;
        const clipEl = subtitleClipRef.current;
        const sharpEl = subtitleSharpLayerRef.current;
        const blurEl = subtitleBlurLayerRef.current;
        if (!maskG || !clipEl || !sharpEl || !blurEl) return;

        const SVG_NS = 'http://www.w3.org/2000/svg';
        maskG.replaceChildren();
        clipEl.replaceChildren();

        if (mirrorRects.length === 0) {
          sharpEl.classList.remove('has-sub-cutout');
          blurEl.style.opacity = '0';
          blurEl.style.visibility = 'hidden';
          return;
        }

        let maxOp = 0;
        for (const r of mirrorRects) {
          if (r.opacity > maxOp) maxOp = r.opacity;
          const mRect = document.createElementNS(SVG_NS, 'rect');
          mRect.setAttribute('x', String(r.x));
          mRect.setAttribute('y', String(r.y));
          mRect.setAttribute('width', String(r.width));
          mRect.setAttribute('height', String(r.height));
          mRect.setAttribute('rx', String(r.radiusPx));
          mRect.setAttribute('ry', String(r.radiusPx));
          const cutGray = Math.round(255 * (1 - r.opacity));
          mRect.setAttribute('fill', `rgb(${cutGray},${cutGray},${cutGray})`);
          maskG.appendChild(mRect);

          const cRect = document.createElementNS(SVG_NS, 'rect');
          cRect.setAttribute('x', String(r.x));
          cRect.setAttribute('y', String(r.y));
          cRect.setAttribute('width', String(r.width));
          cRect.setAttribute('height', String(r.height));
          cRect.setAttribute('rx', String(r.radiusPx));
          cRect.setAttribute('ry', String(r.radiusPx));
          clipEl.appendChild(cRect);
        }

        sharpEl.classList.add('has-sub-cutout');
        blurEl.style.visibility = maxOp > 0.015 ? 'visible' : 'hidden';
        blurEl.style.opacity = String(Math.min(1, Math.max(0, maxOp)));
      };

      if (sig !== lastSig) {
        lastSig = sig;
        void window.wpp?.nativeVideo?.setBlurRects?.(activeRects.length > 0 || slots[TOOLTIP_SLOT_IDX].opacity > 0 ? slots : []);
      }
      if (subSig !== lastSubSig) {
        lastSubSig = subSig;
        updateSubtitleBlurMirror(activeRects);
      }
    };

    const tick = () => {
      rafId = null;
      if (cancelled) return;
      collectAndSend();
      if (performance.now() < animateUntil) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const kick = (durationMs = 340) => {
      if (cancelled) return;
      const until = performance.now() + durationMs;
      if (until > animateUntil) animateUntil = until;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    lastModalOpen = Boolean(shell?.classList.contains('has-open-modal'));
    syncBlurStyle(lastModalOpen);
    collectAndSend();
    kick(360);

    const mo = new MutationObserver(() => {
      syncBlurStyle(Boolean(shell?.classList.contains('has-open-modal')));
      kick(220);
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-ui-material', 'data-theme', 'style'],
    });

    const shellMo = new MutationObserver(() => {
      kick(360);
    });
    if (shell) {
      shellMo.observe(shell, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
      });
    }

    // Only kick rAF sync when an actual blur target (or tooltip host) transitions — avoids spamming DComp commits
    const isBlurRelevantTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.hasAttribute('data-tooltip')) return true;
      for (const sel of OVERLAY_SELECTORS) {
        if (target.matches(sel)) return true;
      }
      return target.classList.contains('mini-overlay') || target.classList.contains('app-toast');
    };

    const onTransition = (e: Event) => {
      const te = e as TransitionEvent;
      // Ignore pure transform hover micro-scales on already-visible edge arrows (prevents playlist twitch!)
      if (
        te.propertyName === 'transform' &&
        te.target instanceof HTMLElement &&
        te.target.classList.contains('edge-arrow') &&
        te.target.classList.contains('is-visible')
      ) {
        return;
      }
      if (isBlurRelevantTarget(e.target)) kick(360);
    };
    let tipDelayTimer: number | null = null;
    const onPointerOver = (e: MouseEvent) => {
      const t = e.target instanceof HTMLElement ? e.target.closest('[data-tooltip]') : null;
      if (!t) return;
      if (tipDelayTimer !== null) window.clearTimeout(tipDelayTimer);
      kick(120);
      tipDelayTimer = window.setTimeout(() => {
        tipDelayTimer = null;
        kick(280);
      }, 260);
    };
    const onPointerOut = (e: MouseEvent) => {
      const t = e.target instanceof HTMLElement ? e.target.closest('[data-tooltip]') : null;
      if (!t) return;
      if (tipDelayTimer !== null) {
        window.clearTimeout(tipDelayTimer);
        tipDelayTimer = null;
      }
      kick(220);
    };
    const onResize = () => {
      collectAndSend();
      kick(240);
    };
    const ro = new ResizeObserver(() => {
      // Sync immediately in the same frame so capsule height collapse (e.g. waveform reset on Next/Prev)
      // never leaves a taller ghost blur box protruding above the capsule!
      collectAndSend();
      kick(240);
    });
    ro.observe(stage);
    const capsuleNode = stage.querySelector<HTMLElement>('.player-capsule');
    if (capsuleNode) ro.observe(capsuleNode);
    const drawerNode = stage.querySelector<HTMLElement>('.player-playlist-drawer');
    if (drawerNode) ro.observe(drawerNode);
    const waveNode = stage.querySelector<HTMLElement>('.player-wave-timeline');
    if (waveNode) ro.observe(waveNode);
    const capsuleMo = new MutationObserver(() => {
      collectAndSend();
      kick(260);
    });
    if (capsuleNode) {
      capsuleMo.observe(capsuleNode, {
        attributes: true,
        attributeFilter: ['class', 'style'],
        childList: true,
        subtree: true,
      });
    }
    stage.addEventListener('transitionrun', onTransition, true);
    stage.addEventListener('transitionstart', onTransition, true);
    stage.addEventListener('transitionend', onTransition, true);
    stage.addEventListener('animationstart', onTransition, true);
    stage.addEventListener('mouseover', onPointerOver, true);
    stage.addEventListener('mouseout', onPointerOut, true);
    window.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onResize);

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (tipDelayTimer !== null) window.clearTimeout(tipDelayTimer);
      mo.disconnect();
      shellMo.disconnect();
      capsuleMo.disconnect();
      ro.disconnect();
      stage.removeEventListener('transitionrun', onTransition, true);
      stage.removeEventListener('transitionstart', onTransition, true);
      stage.removeEventListener('transitionend', onTransition, true);
      stage.removeEventListener('animationstart', onTransition, true);
      stage.removeEventListener('mouseover', onPointerOver, true);
      stage.removeEventListener('mouseout', onPointerOut, true);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onResize);
      void window.wpp?.nativeVideo?.setBlurRects?.([]);
      subtitleMaskGroupRef.current?.replaceChildren();
      subtitleClipRef.current?.replaceChildren();
      subtitleSharpLayerRef.current?.classList.remove('has-sub-cutout');
      if (subtitleBlurLayerRef.current) {
        subtitleBlurLayerRef.current.style.opacity = '0';
        subtitleBlurLayerRef.current.style.visibility = 'hidden';
      }
    };
  }, [useNativeVideo, dcompBlurActive, miniMode]);

  const miniModeRef = useRef(miniMode);
  miniModeRef.current = miniMode;
  const wasNativeVideoRef = useRef(false);

  // When any modal opens over native video, capture the current paused frame into a DOM <img>
  // and hide g_videoHwnd so Chromium's native filter: blur() + backdrop-filter blur the ENTIRE
  // window (titlebar, outer border, video, and modal card) with zero sharp HWND edge cliffs.
  useEffect(() => {
    const shell = stageRef.current?.closest<HTMLElement>('.app-shell') ?? null;
    if (!useNativeVideo || !shell || !window.wpp?.nativeVideo?.grabFrameDataUrl) {
      setModalSnapshotActive(false);
      setModalSnapshotUrl(null);
      void window.wpp?.nativeVideo?.setHiddenForModal?.(false);
      return;
    }

    let cancelled = false;
    let lastOpen = false;
    let reqSeq = 0;

    const syncModalSnapshot = () => {
      const open = shell.classList.contains('has-open-modal');
      if (open === lastOpen) return;
      lastOpen = open;
      const mySeq = ++reqSeq;
      if (open) {
        void window.wpp?.nativeVideo?.grabFrameDataUrl?.(1024).then((url) => {
          if (cancelled || mySeq !== reqSeq || !shell.classList.contains('has-open-modal')) return;
          if (url) {
            setModalSnapshotUrl(url);
          }
        });
      } else {
        void window.wpp?.nativeVideo?.setHiddenForModal?.(false);
        setModalSnapshotActive(false);
        setModalSnapshotUrl(null);
      }
    };

    syncModalSnapshot();
    const mo = new MutationObserver(syncModalSnapshot);
    mo.observe(shell, { attributes: true, attributeFilter: ['class'] });
    return () => {
      cancelled = true;
      reqSeq++;
      mo.disconnect();
      void window.wpp?.nativeVideo?.setHiddenForModal?.(false);
      setModalSnapshotActive(false);
      setModalSnapshotUrl(null);
    };
  }, [useNativeVideo]);

  // Load current video into Windows native libmpv engine + keep HWND bounds synced
  useEffect(() => {
    if (!useNativeVideo || !item || item.kind !== 'video' || !item.filePath) {
      wasNativeVideoRef.current = false;
      setNativeReady(false);
      nativeAdapterRef.current?.stopPolling();
      void window.wpp?.nativeVideo?.hide();
      videoRef.current = htmlVideoRef.current;
      return;
    }

    let cancelled = false;
    // Keep nativeReady=true during native->native video switches so the stage NEVER flashes
    // opaque white/black or pops .app-ambient back in between videos (instant seamless swap!).
    if (!wasNativeVideoRef.current) {
      setNativeReady(false);
    }
    wasNativeVideoRef.current = true;
    if (!nativeAdapterRef.current) {
      nativeAdapterRef.current = new NativeVideoAdapter({});
    }
    const adapter = nativeAdapterRef.current;
    videoRef.current = adapter;

    const syncBounds = () => {
      const stage = stageRef.current;
      if (!stage || cancelled) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cs = window.getComputedStyle(stage);
      const isFlush = Boolean(document.fullscreenElement) || miniModeRef.current;
      const bl = isFlush ? 0 : parseFloat(cs.borderLeftWidth) || 0;
      const bt = isFlush ? 0 : parseFloat(cs.borderTopWidth) || 0;
      const br = isFlush ? 0 : parseFloat(cs.borderRightWidth) || 0;
      const bb = isFlush ? 0 : parseFloat(cs.borderBottomWidth) || 0;
      const rawRadius = isFlush ? 0 : parseFloat(cs.borderTopLeftRadius) || 0;
      const radiusPx = Math.max(0, rawRadius - Math.max(bl, bt));
      void window.wpp?.nativeVideo?.setBounds({
        x: rect.left + bl,
        y: rect.top + bt,
        width: Math.max(1, rect.width - bl - br),
        height: Math.max(1, rect.height - bt - bb),
        radiusPx,
      });
    };

    adapter.setCallbacks({
      onLoadedMetadata: (dur) => {
        if (cancelled) return;
        durationRef.current = dur;
        setDuration(dur);
        applyProgressVisual(adapter.currentTime, dur, true);
        syncBounds();
      },
      onFirstFrame: () => {
        if (cancelled) return;
        syncBounds();
        setNativeReady(true);
      },
      onPlay: () => {
        if (!cancelled) setIsPlaying(true);
      },
      onPause: () => {
        if (
          !cancelled &&
          !(fallbackActiveRef.current && !fallbackPausedRef.current) &&
          !holdSeekActiveRef.current &&
          !timelineDraggingRef.current &&
          !videoGestureRef.current.scrubbing
        ) {
          setIsPlaying(false);
        }
      },
      onSeeked: () => {
        if (cancelled) return;
        if (holdSeekActiveRef.current) return;
        if (timelineDraggingRef.current || videoGestureRef.current.scrubbing) {
          flushPendingSeek(adapter, false);
        } else {
          const d = adapter.duration > 0 ? adapter.duration : durationRef.current;
          applyProgressVisual(adapter.currentTime, d);
        }
      },
      onEnded: () => {
        if (cancelled) return;
        if (loopModeRef.current === 'list') {
          if (hasMultipleRef.current) {
            goNextRef.current();
          } else {
            adapter.currentTime = 0;
            void adapter.play();
          }
        }
      },
      onError: () => {
        if (cancelled) return;
        // Seamless fallback to HTML5 <video> for exotic formats libmpv cannot decode
        wasNativeVideoRef.current = false;
        setNativeReady(false);
        adapter.stopPolling();
        void window.wpp?.nativeVideo?.hide();
        nativeFallbackIdsRef.current.add(item.id);
        setNativeFallbackNonce((n) => n + 1);
      },
    });

    adapter.resetForNewLoad({
      autoplay: true,
      loop: loopModeRef.current === 'single',
      rate: playbackRateRef.current,
      volume,
      muted,
    });

    const loadNow = async () => {
      syncBounds();
      const ok = await window.wpp?.nativeVideo?.load({
        filePath: item.filePath,
        autoplay: true,
        loop: loopModeRef.current === 'single',
        rate: playbackRateRef.current,
        volume,
        muted,
      });
      if (cancelled) return;
      if (!ok) {
        wasNativeVideoRef.current = false;
        setNativeReady(false);
        setDcompBlurActive(false);
        nativeFallbackIdsRef.current.add(item.id);
        setNativeFallbackNonce((n) => n + 1);
        return;
      }
      if (!dcompBlurActive) {
        const dcompOk = await window.wpp?.nativeVideo?.isDCompBlurActive?.();
        if (!cancelled) setDcompBlurActive(Boolean(dcompOk));
      }
      adapter.startPolling();
    };
    void loadNow();

    const ro = new ResizeObserver(() => syncBounds());
    if (stageRef.current) ro.observe(stageRef.current);
    const rafId = window.requestAnimationFrame(syncBounds);
    const settleTimers = [80, 260, 600].map((ms) => window.setTimeout(syncBounds, ms));
    const onResize = () => syncBounds();
    const onFs = () => {
      syncBounds();
      window.requestAnimationFrame(syncBounds);
      window.setTimeout(syncBounds, 120);
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onFs);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      settleTimers.forEach((t) => window.clearTimeout(t));
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFs);
      adapter.stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNativeVideo, item?.id, item?.kind, item?.filePath, nativeFallbackNonce]);

  // Re-sync native video HWND bounds when toggling Mini-Window WITHOUT reloading playback from 0:00
  useEffect(() => {
    if (!useNativeVideo) return;
    const syncNow = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cs = window.getComputedStyle(stage);
      const isFlush = Boolean(document.fullscreenElement) || miniMode;
      const bl = isFlush ? 0 : parseFloat(cs.borderLeftWidth) || 0;
      const bt = isFlush ? 0 : parseFloat(cs.borderTopWidth) || 0;
      const br = isFlush ? 0 : parseFloat(cs.borderRightWidth) || 0;
      const bb = isFlush ? 0 : parseFloat(cs.borderBottomWidth) || 0;
      const rawRadius = isFlush ? 0 : parseFloat(cs.borderTopLeftRadius) || 0;
      const radiusPx = Math.max(0, rawRadius - Math.max(bl, bt));
      void window.wpp?.nativeVideo?.setBounds({
        x: rect.left + bl,
        y: rect.top + bt,
        width: Math.max(1, rect.width - bl - br),
        height: Math.max(1, rect.height - bt - bb),
        radiusPx,
      });
    };
    syncNow();
    const rafId = window.requestAnimationFrame(syncNow);
    const timers = [60, 180, 420].map((ms) => window.setTimeout(syncNow, ms));
    return () => {
      window.cancelAnimationFrame(rafId);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [useNativeVideo, miniMode]);

  // Sync single-loop toggle cleanly to native Media Foundation engine
  useEffect(() => {
    if (useNativeVideo && nativeAdapterRef.current) {
      nativeAdapterRef.current.setLoop(loopMode === 'single');
    }
  }, [useNativeVideo, loopMode]);

  // Reset states ONLY when actually switching media item (never on playbackRate change!)
  useEffect(() => {
    stopSeekFallback(false);
    endLongPressSpeed();
    videoGestureRef.current.active = false;
    videoGestureRef.current.scrubbing = false;
    timelineDraggingRef.current = false;
    timelineWasPlayingRef.current = false;
    videoScrubWasPlayingRef.current = false;
    lastSeekWrittenTimeRef.current = -1;
    pendingSeekTimeRef.current = null;
    lastDisplayedSecRef.current = -1;
    lastSubtitleCueIdxRef.current = -2;
    durationRef.current = 0;
    setIsTimelineDragging(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(true);
    applyProgressVisual(0, 0);
    if (!capsuleHoverRef.current && !nearBottomRef.current) {
      setControlsVisible(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  // Sync volume, muted & base playbackRate to video element
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted, item?.id]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || speedHoldActiveRef.current) return;
    if (fallbackActiveRef.current) {
      const shouldResume = !fallbackPausedRef.current;
      stopSeekFallback(shouldResume);
    }
    v.playbackRate = playbackRate;
  }, [playbackRate, item?.id, stopSeekFallback]);

  // Auto-pause video when Details modal opens OR when Mini-Window hides on mouse leave, and resume on restore
  const effectiveExternalPaused = externalPaused || miniAutoHidden;
  useEffect(() => {
    if (item?.kind !== 'video') return;
    const v = videoRef.current;
    if (!v) return;

    if (effectiveExternalPaused) {
      const currentlyPlaying = fallbackActiveRef.current ? !fallbackPausedRef.current : !v.paused;
      wasPlayingBeforeExternalPauseRef.current = currentlyPlaying;
      if (currentlyPlaying) {
        if (fallbackActiveRef.current) {
          fallbackPausedRef.current = true;
          stopFallbackRaf();
        } else {
          v.pause();
        }
        setIsPlaying(false);
      }
    } else if (wasPlayingBeforeExternalPauseRef.current) {
      wasPlayingBeforeExternalPauseRef.current = false;
      if (fallbackActiveRef.current) {
        fallbackPausedRef.current = false;
        runFallbackLoop();
        setIsPlaying(true);
      } else {
        v.play().catch(() => {});
        setIsPlaying(true);
      }
    }
  }, [effectiveExternalPaused, item?.kind, runFallbackLoop, stopFallbackRaf]);

  // Watchdog: detect Chromium D3D11 hardware-decoder deadlock at high playbackRate (e.g. silent 4K60 @ 3x)
  // while the media is already buffered locally, and seamlessly hand off to seek-paced playback.
  useEffect(() => {
    if (item?.kind !== 'video' || useNativeVideo) return;
    let lastTime = -1;
    let stallStartTs = 0;

    const timer = window.setInterval(() => {
      const v = videoRef.current;
      if (
        !v ||
        fallbackActiveRef.current ||
        holdSeekActiveRef.current ||
        timelineDraggingRef.current ||
        videoGestureRef.current.scrubbing ||
        v.paused ||
        v.ended ||
        v.seeking ||
        v.playbackRate < 2 ||
        !Number.isFinite(v.duration) ||
        v.duration <= 0
      ) {
        stallStartTs = 0;
        lastTime = v ? v.currentTime : -1;
        return;
      }

      const t = v.currentTime;
      const now = performance.now();
      if (lastTime < 0 || Math.abs(t - lastTime) >= 0.015) {
        lastTime = t;
        stallStartTs = 0;
        return;
      }

      if (stallStartTs === 0) {
        stallStartTs = now;
        return;
      }

      let isBufferedAhead = false;
      const targetEdge = Math.min(v.duration - 0.05, t + 0.15);
      for (let i = 0; i < v.buffered.length; i++) {
        if (v.buffered.start(i) <= t + 0.1 && v.buffered.end(i) >= targetEdge) {
          isBufferedAhead = true;
          break;
        }
      }

      const stuckMs = now - stallStartTs;
      if (isBufferedAhead && ((v.readyState <= 1 && stuckMs >= 900) || stuckMs >= 1200)) {
        stallStartTs = 0;
        startSeekFallback(v.playbackRate, t);
      }
    }, 140);

    return () => window.clearInterval(timer);
  }, [item?.id, item?.kind, useNativeVideo, startSeekFallback]);

  // Track fullscreen state & manage fullscreen cursor auto-hide
  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      isFullscreenRef.current = fs;
      setIsFullscreen(fs);
      resetStageIdleTimer();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [resetStageIdleTimer]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
      if (keyHoldTimerRef.current !== null) window.clearTimeout(keyHoldTimerRef.current);
      if (holdSeekRafRef.current !== null) cancelAnimationFrame(holdSeekRafRef.current);
      if (fallbackRafRef.current !== null) cancelAnimationFrame(fallbackRafRef.current);
      if (topHudTimerRef.current !== null) window.clearTimeout(topHudTimerRef.current);
      if (volumeHudTimerRef.current !== null) window.clearTimeout(volumeHudTimerRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (stageIdleTimerRef.current !== null) window.clearTimeout(stageIdleTimerRef.current);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (fallbackActiveRef.current) {
      if (fallbackPausedRef.current) {
        fallbackPausedRef.current = false;
        setIsPlaying(true);
        runFallbackLoop();
      } else {
        fallbackPausedRef.current = true;
        stopFallbackRaf();
        setIsPlaying(false);
      }
      revealControlsBriefly();
      return;
    }
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
    revealControlsBriefly();
  }, [revealControlsBriefly, runFallbackLoop, stopFallbackRaf]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v) return;
      const baseT = fallbackActiveRef.current ? fallbackVirtualTimeRef.current : v.currentTime;
      const maxT = Number.isFinite(v.duration) ? v.duration : baseT + Math.max(0, delta);
      const nextT = Math.max(0, Math.min(maxT, baseT + delta));
      v.currentTime = nextT;
      fallbackVirtualTimeRef.current = nextT;
      applyProgressVisual(nextT, Number.isFinite(v.duration) ? v.duration : durationRef.current, true);
      revealControlsBriefly();
    },
    [applyProgressVisual, revealControlsBriefly]
  );

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      stage.requestFullscreen().catch(() => {});
    }
  }, []);

  const selectPlaybackRate = useCallback(
    (nextRate: number) => {
      onPlaybackRateChange(nextRate);
      showTopHud(formatRate(nextRate), 850);
      setRatePopoverOpen(false);
      setRateHoverSuppressed(true);
      revealControls();
    },
    [onPlaybackRateChange, revealControls, showTopHud]
  );

  useEffect(() => {
    if (!ratePopoverOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (rateControlRef.current && !rateControlRef.current.contains(e.target as Node)) {
        setRatePopoverOpen(false);
        scheduleHideControls();
        resetStageIdleTimer();
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside, true);
    return () => window.removeEventListener('pointerdown', onPointerDownOutside, true);
  }, [ratePopoverOpen, resetStageIdleTimer, scheduleHideControls]);

  useEffect(() => {
    if (!subtitlePopoverOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (subtitleControlRef.current && !subtitleControlRef.current.contains(e.target as Node)) {
        setSubtitlePopoverOpen(false);
        scheduleHideControls();
        resetStageIdleTimer();
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside, true);
    return () => window.removeEventListener('pointerdown', onPointerDownOutside, true);
  }, [subtitlePopoverOpen, resetStageIdleTimer, scheduleHideControls]);

  const subtitleActive = subtitleMode !== 'off';
  const subtitleNeedTranslate = subtitleMode === 'bilingual' || subtitleMode === 'translated';

  // Offline Full-Video Whisper + Qwen2.5 Subtitle Recognition & Translation + 0ms Memory/Disk Cache Reuse
  useEffect(() => {
    const runId = ++subtitleRunIdRef.current;
    const abortCtrl = new AbortController();
    let disposed = false;

    const isStale = () => disposed || subtitleRunIdRef.current !== runId;

    if (!item || item.kind !== 'video' || !item.filePath) {
      setSubtitleCues([]);
      setSubtitleUiState('idle');
      setSubtitleAsrPct(0);
      setSubtitleTranslatePct(0);
      return () => {
        disposed = true;
        abortCtrl.abort();
      };
    }

    const filePath = item.filePath;
    const mediaUrl = item.mediaUrl;
    const sizeBytes = item.sizeBytes;
    const needTranslate = subtitleNeedTranslate;
    const memKey = `${filePath.toLowerCase()}|${subtitleSourceLang}|${translationLanguage}`;

    // Turning subtitles OFF simply hides the overlay without wiping cached data or killing warm GPU servers
    if (!subtitleActive) {
      return () => {
        disposed = true;
        abortCtrl.abort();
      };
    }

    // Fast Path 1: 0ms synchronous in-memory cache hit (toggling CC OFF/ON or switching modes NEVER regenerates)
    const memHit = subtitleMemCacheRef.current.get(memKey);
    if (memHit && memHit.asrComplete && (!needTranslate || memHit.transComplete)) {
      setSubtitleCues(memHit.cues);
      setSubtitleUiState('ready');
      setSubtitleAsrPct(100);
      setSubtitleTranslatePct(memHit.transComplete ? 100 : 0);
      return () => {
        disposed = true;
        abortCtrl.abort();
      };
    }

    setSubtitleUiState('decoding');
    if (memHit && memHit.cues.length > 0) {
      setSubtitleCues(memHit.cues);
    } else {
      setSubtitleCues([]);
    }
    setSubtitleAsrPct(0);
    setSubtitleTranslatePct(0);

    const runPipeline = async () => {
      const res = await generateSubtitlesOneShot({
        filePath,
        mediaUrl,
        sizeBytes,
        sourceLang: subtitleSourceLang,
        targetLang: translationLanguage,
        needTranslate,
        signal: abortCtrl.signal,
        initialCues: memHit?.cues,
        onProgress: (p) => {
          if (isStale()) return;
          if (p.stage === 'oversized') {
            setSubtitleUiState('ready');
            setSubtitleAsrPct(100);
            setSubtitleTranslatePct(needTranslate ? 100 : 0);
            return;
          }
          setSubtitleUiState(p.stage);
          setSubtitleAsrPct(p.asrPct);
          setSubtitleTranslatePct(p.transPct);
        },
        onCues: (cues) => {
          if (isStale()) return;
          setSubtitleCues(cues);
        },
      });
      if (isStale()) return;

      if (res.status === 'ready') {
        subtitleMemCacheRef.current.set(memKey, {
          cues: res.cues,
          asrComplete: res.asrComplete,
          transComplete: res.transComplete,
        });
        setSubtitleCues(res.cues);
        setSubtitleUiState('ready');
        setSubtitleAsrPct(100);
        setSubtitleTranslatePct(res.transComplete ? 100 : 0);
      } else if (res.status === 'oversized') {
        setSubtitleCues([]);
        setSubtitleUiState('ready');
        setSubtitleAsrPct(100);
        setSubtitleTranslatePct(needTranslate ? 100 : 0);
      } else if (res.status === 'unavailable') {
        setSubtitleUiState('unavailable');
      }
    };

    void runPipeline();

    return () => {
      disposed = true;
      abortCtrl.abort();
    };
  }, [
    item?.id,
    item?.kind,
    item?.filePath,
    item?.mediaUrl,
    item?.sizeBytes,
    subtitleActive,
    subtitleNeedTranslate,
    subtitleSourceLang,
    translationLanguage,
    subtitleRegenNonce,
  ]);

  const handleRegenerateSubtitles = useCallback(async () => {
    if (!item?.filePath || subtitleMode === 'off') return;
    const memKey = `${item.filePath.toLowerCase()}|${subtitleSourceLang}|${translationLanguage}`;
    subtitleMemCacheRef.current.delete(memKey);
    setSubtitleUiState('decoding');
    await window.wpp?.deleteSubtitleCache({
      filePath: item.filePath,
      sourceLang: subtitleSourceLang,
      targetLang: translationLanguage,
    });
    setSubtitleCues([]);
    setSubtitleAsrPct(0);
    setSubtitleTranslatePct(0);
    setSubtitleRegenNonce((n) => n + 1);
  }, [item?.filePath, subtitleMode, subtitleSourceLang, translationLanguage]);

  // Zero-rerender 60fps playhead sync while timeline controls are visible (direct DOM mutation on
  // progress bar & waveform), updating React state only when whole second or subtitle cue changes.
  useEffect(() => {
    if (!isPlaying || item?.kind !== 'video') return;
    const timelineVisible = miniMode ? miniHovered : controlsVisible;
    if (!timelineVisible && subtitleMode === 'off') return;

    if (timelineVisible) {
      let rafId = 0;
      const tick = () => {
        const v = videoRef.current;
        if (
          v &&
          !v.paused &&
          !v.seeking &&
          !fallbackActiveRef.current &&
          !videoGestureRef.current.scrubbing &&
          !timelineDraggingRef.current &&
          !holdSeekActiveRef.current
        ) {
          const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationRef.current;
          applyProgressVisual(v.currentTime, dur);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    }

    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (
        v &&
        !v.paused &&
        !v.seeking &&
        !fallbackActiveRef.current &&
        !videoGestureRef.current.scrubbing &&
        !timelineDraggingRef.current &&
        !holdSeekActiveRef.current
      ) {
        const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationRef.current;
        applyProgressVisual(v.currentTime, dur);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [applyProgressVisual, controlsVisible, miniMode, miniHovered, subtitleMode, isPlaying, item?.kind]);

  const activeSubtitleCue = useMemo<SubtitleCue | null>(() => {
    if (subtitleMode === 'off' || subtitleCues.length === 0) return null;
    for (let i = subtitleCues.length - 1; i >= 0; i--) {
      const cue = subtitleCues[i];
      const nextCue = subtitleCues[i + 1];
      const maxEnd = nextCue
        ? Math.min(cue.endSec + 0.06, nextCue.startSec - 0.02)
        : cue.endSec + 0.06;
      if (currentTime >= cue.startSec - 0.02 && currentTime <= maxEnd) {
        return cue;
      }
    }
    return null;
  }, [subtitleMode, subtitleCues, currentTime]);

  const toggleLoopMode = useCallback(() => {
    const next: LoopMode = loopMode === 'single' ? 'list' : 'single';
    onLoopModeChange(next);
    showTopHud(next === 'single' ? messages.loopSingle : messages.loopList, 1000);
    revealControlsBriefly();
  }, [loopMode, messages.loopList, messages.loopSingle, onLoopModeChange, revealControlsBriefly, showTopHud]);

  const adjustVolumeByStep = useCallback(
    (delta: number) => {
      const base = muted ? 0 : volume;
      const next = Math.max(0, Math.min(1, Math.round((base + delta) * 100) / 100));
      onVolumeChange(next, next === 0);
      showVolumeHud(next * 100, 950);
    },
    [muted, onVolumeChange, showVolumeHud, volume]
  );

  // Unified seek-gated hold loop (5x for FF/RW buttons, 2x for keyboard ArrowLeft rewind).
  // Guards writes with !v.seeking and a 75ms throttle so heavy 4K decoders never stall or deadlock.
  const startSeekHoldLoop = useCallback(
    (direction: 1 | -1, rate: number) => {
      const v = videoRef.current;
      if (!v) return;
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : duration;
      if (dur <= 0) return;

      holdSeekWasPlayingRef.current = fallbackActiveRef.current
        ? !fallbackPausedRef.current
        : !v.paused;
      stopFallbackRaf();
      holdSeekActiveRef.current = true;
      revealControls();
      holdSeekStartTsRef.current = performance.now();
      holdSeekLastWriteTsRef.current = 0;
      const originT = fallbackActiveRef.current ? fallbackVirtualTimeRef.current : v.currentTime;
      holdSeekOriginTimeRef.current = originT;
      holdSeekTargetTimeRef.current = originT;
      v.pause();

      const step = (now: number) => {
        if (!holdSeekActiveRef.current || !videoRef.current) return;
        const vid = videoRef.current;
        const elapsedSec = (now - holdSeekStartTsRef.current) / 1000;
        const nextTime = Math.max(
          0,
          Math.min(dur, holdSeekOriginTimeRef.current + direction * elapsedSec * rate)
        );
        holdSeekTargetTimeRef.current = nextTime;
        applyProgressVisual(nextTime, dur);

        if (!vid.seeking && now - holdSeekLastWriteTsRef.current >= 90) {
          vid.currentTime = nextTime;
          holdSeekLastWriteTsRef.current = now;
        }

        if ((direction < 0 && nextTime <= 0) || (direction > 0 && nextTime >= dur)) {
          if (!vid.seeking) {
            vid.currentTime = nextTime;
          }
          holdSeekRafRef.current = null;
          return;
        }

        holdSeekRafRef.current = requestAnimationFrame(step);
      };

      holdSeekRafRef.current = requestAnimationFrame(step);
    },
    [applyProgressVisual, duration, revealControls, stopFallbackRaf]
  );

  // Keyboard shortcuts:
  // - [ / ] (physical BracketLeft / BracketRight, works in any IME): Prev / Next media
  // - ArrowUp / ArrowDown (tap or hold): Volume +/- 5%
  // - ArrowLeft / ArrowRight (video): Tap -> +/- 5s seek; Hold -> 2x fast-rewind / fast-forward (no top HUD)
  // - Space: Play/Pause | F: Fullscreen | Escape: Exit Fullscreen / Back
  useEffect(() => {
    const finishKeySeek = (cancelled: boolean) => {
      const dir = keyHoldDirRef.current;
      if (dir === null) return;
      keyHoldDirRef.current = null;
      if (keyHoldTimerRef.current !== null) {
        window.clearTimeout(keyHoldTimerRef.current);
        keyHoldTimerRef.current = null;
      }
      const wasLong = keyHoldTriggeredRef.current;
      keyHoldTriggeredRef.current = false;
      if (wasLong) {
        endLongPressSpeed();
      } else if (!cancelled) {
        seekBy(dir * SEEK_STEP_SECONDS);
      }
    };

    const onSingleEsc = (e: Event) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      if (miniMode) {
        onExitMiniMode?.();
      } else if (playlistOpenRef.current) {
        setPlaylistOpen(false);
        resetStageIdleTimer();
        scheduleHideControls();
      } else if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        onBack();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'BracketLeft') {
        e.preventDefault();
        goPrev();
        return;
      }
      if (e.code === 'BracketRight') {
        e.preventDefault();
        goNext();
        return;
      }

      if (item?.kind !== 'video') return;

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        adjustVolumeByStep(e.key === 'ArrowUp' ? 0.05 : -0.05);
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.repeat || keyHoldDirRef.current !== null) return;
        const dir: 1 | -1 = e.key === 'ArrowRight' ? 1 : -1;
        keyHoldDirRef.current = dir;
        keyHoldTriggeredRef.current = false;
        keyHoldTimerRef.current = window.setTimeout(() => {
          keyHoldTimerRef.current = null;
          if (keyHoldDirRef.current !== dir) return;
          keyHoldTriggeredRef.current = true;
          if (dir === 1) {
            const v = videoRef.current;
            if (v) {
              if (fallbackActiveRef.current) stopSeekFallback(true);
              if (v.paused) v.play().catch(() => {});
              speedHoldActiveRef.current = true;
              v.playbackRate = getLongPressTargetRate(playbackRateRef.current);
              setSpeedBoostHudVisible(true);
            }
          } else {
            startSeekHoldLoop(-1, REWIND_HOLD_RATE);
          }
        }, LONG_PRESS_MS);
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        (e.key === 'ArrowLeft' && keyHoldDirRef.current === -1) ||
        (e.key === 'ArrowRight' && keyHoldDirRef.current === 1)
      ) {
        finishKeySeek(false);
      }
    };

    const onBlur = () => finishKeySeek(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('wpp:single-escape', onSingleEsc);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('wpp:single-escape', onSingleEsc);
      finishKeySeek(true);
    };
  }, [
    adjustVolumeByStep,
    endLongPressSpeed,
    goNext,
    goPrev,
    item?.kind,
    miniMode,
    onBack,
    onExitMiniMode,
    seekBy,
    startSeekHoldLoop,
    stopSeekFallback,
    toggleFullscreen,
    togglePlay,
  ]);

  // Narrowed edge & bottom proximity hotzones + unified 1s stage idle cursor & control auto-hide
  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    stageHoverRef.current = true;
    resetStageIdleTimer();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const capsuleRect = capsuleRef.current?.getBoundingClientRect();
    const bottomHotzonePx = Math.max(
      BOTTOM_PROXIMITY_PX,
      Math.min(Math.round(rect.height * 0.145), 185),
      capsuleRect && capsuleRect.height > 0
        ? Math.min(Math.ceil(rect.bottom - capsuleRect.top + 18), Math.round(rect.height * 0.28))
        : 0
    );
    const isNearBottom =
      item?.kind === 'video' && e.clientY >= rect.bottom - bottomHotzonePx;
    nearBottomRef.current = isNearBottom;
    if (isNearBottom || capsuleHoverRef.current) {
      revealControls();
    } else {
      scheduleHideControls();
    }

    if (!hasMultiple) {
      setEdgeSide(null);
      return;
    }

    if (edgeArrowHoverRef.current) return;

    const edgeW = Math.min(rect.width * EDGE_HOTZONE_WIDTH_RATIO, EDGE_HOTZONE_MAX_WIDTH_PX);
    const halfH = Math.min(
      rect.height * EDGE_HOTZONE_HALF_HEIGHT_RATIO,
      EDGE_HOTZONE_MAX_HALF_HEIGHT_PX
    );
    const midY = rect.top + rect.height / 2;
    const inVertBand = Math.abs(e.clientY - midY) <= halfH;

    if (inVertBand && e.clientX <= rect.left + edgeW) {
      setEdgeSide('left');
    } else if (inVertBand && e.clientX >= rect.right - edgeW) {
      setEdgeSide('right');
    } else {
      setEdgeSide(null);
    }
  };

  // Auto-scroll active item into view when playlist drawer opens
  useEffect(() => {
    if (!playlistOpen) return;
    cancelStageIdleTimer();
    cancelHideTimer();
    setCursorHidden(false);
    setControlsVisible(true);
    const id = window.requestAnimationFrame(() => {
      activePlaylistItemRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [playlistOpen, currentIndex, cancelHideTimer, cancelStageIdleTimer]);

  // Unified Video Surface Gesture:
  // Tap -> Play/Pause | Hold Still -> 2x/3x Speed (shows animated HUD) | Horizontal Drag -> Scrub Progress
  const handleVideoSurfacePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || item?.kind !== 'video') return;
    if (playlistOpenRef.current) {
      setPlaylistOpen(false);
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    const v = videoRef.current;
    videoGestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      originTime: fallbackActiveRef.current
        ? fallbackVirtualTimeRef.current
        : v
        ? v.currentTime
        : 0,
      scrubbing: false,
    };

    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      if (!videoGestureRef.current.active || videoGestureRef.current.scrubbing) return;
      longPressTriggeredRef.current = true;
      const targetRate = getLongPressTargetRate(playbackRate);
      if (v) {
        if (fallbackActiveRef.current) {
          stopSeekFallback(true);
        }
        if (v.paused) v.play().catch(() => {});
        speedHoldActiveRef.current = true;
        v.playbackRate = targetRate;
        setSpeedBoostHudVisible(true);
      }
    }, LONG_PRESS_MS);
  };

  const handleVideoSurfacePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const g = videoGestureRef.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    if (longPressTriggeredRef.current) return;

    const dx = e.clientX - g.startX;
    if (!g.scrubbing && Math.abs(dx) >= SCRUB_DRAG_THRESHOLD) {
      g.scrubbing = true;
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      const vPause = videoRef.current;
      if (vPause) {
        videoScrubWasPlayingRef.current = fallbackActiveRef.current
          ? !fallbackPausedRef.current
          : !vPause.paused;
        lastSeekWrittenTimeRef.current = -1;
        pendingSeekTimeRef.current = null;
        if (fallbackActiveRef.current) {
          fallbackPausedRef.current = true;
          stopFallbackRaf();
        } else {
          vPause.pause();
        }
      }
      revealControls();
    }

    if (!g.scrubbing) return;

    const v = videoRef.current;
    const stageWidth = stageRef.current?.clientWidth || 800;
    const dur = v && Number.isFinite(v.duration) && v.duration > 0 ? v.duration : duration;
    if (!v || dur <= 0) return;

    const spanSeconds = Math.min(90, Math.max(12, dur));
    const deltaSeconds = (dx / (stageWidth * 0.7)) * spanSeconds;
    const targetTime = Math.max(0, Math.min(dur, g.originTime + deltaSeconds));

    applyProgressVisual(targetTime, dur);
    requestVideoSeek(v, targetTime, dur, false);
  };

  const finishVideoSurfacePointer = (
    e: React.PointerEvent<HTMLElement>,
    cancelled: boolean
  ) => {
    const g = videoGestureRef.current;
    if (!g.active || e.pointerId !== g.pointerId) return;

    const wasScrubbing = g.scrubbing;
    const wasLong = longPressTriggeredRef.current;

    g.active = false;
    g.scrubbing = false;
    endLongPressSpeed();

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (wasScrubbing) {
      const v = videoRef.current;
      if (v) {
        flushPendingSeek(v, true);
        if (videoScrubWasPlayingRef.current) {
          if (fallbackActiveRef.current) {
            fallbackPausedRef.current = false;
            runFallbackLoop();
            setIsPlaying(true);
          } else {
            v.play().catch(() => {});
            setIsPlaying(true);
          }
        }
      }
      videoScrubWasPlayingRef.current = false;
      lastSeekWrittenTimeRef.current = -1;
      return;
    }

    if (!cancelled && !wasLong) {
      togglePlay();
    }
  };

  // Custom precision timeline scrubbing (pauses while dragging & deduplicates seeks so
  // dragging to 0:00 or rapidly across GOPs never twitches or deadlocks the decoder)
  const scrubTimelineFromClientX = (clientX: number, forceSeek = false) => {
    const track = timelineTrackRef.current;
    const v = videoRef.current;
    if (!track || !v) return;
    const rect = track.getBoundingClientRect();
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationRef.current;
    if (rect.width <= 0 || dur <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nextTime = ratio * dur;
    applyProgressVisual(nextTime, dur);
    requestVideoSeek(v, nextTime, dur, forceSeek);
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    cancelHideTimer();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    const v = videoRef.current;
    if (v) {
      timelineWasPlayingRef.current = fallbackActiveRef.current
        ? !fallbackPausedRef.current
        : !v.paused;
      lastSeekWrittenTimeRef.current = -1;
      pendingSeekTimeRef.current = null;
      if (fallbackActiveRef.current) {
        fallbackPausedRef.current = true;
        stopFallbackRaf();
      } else {
        v.pause();
      }
    } else {
      timelineWasPlayingRef.current = false;
    }
    timelineDraggingRef.current = true;
    setIsTimelineDragging(true);
    scrubTimelineFromClientX(e.clientX, true);
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!timelineDraggingRef.current) return;
    e.stopPropagation();
    scrubTimelineFromClientX(e.clientX, false);
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!timelineDraggingRef.current) return;
    e.stopPropagation();
    const v = videoRef.current;
    if (v) {
      scrubTimelineFromClientX(e.clientX, true);
      flushPendingSeek(v, true);
    }
    timelineDraggingRef.current = false;
    setIsTimelineDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (v && timelineWasPlayingRef.current) {
      if (fallbackActiveRef.current) {
        fallbackPausedRef.current = false;
        runFallbackLoop();
        setIsPlaying(true);
      } else {
        v.play().catch(() => {});
        setIsPlaying(true);
      }
    }
    timelineWasPlayingRef.current = false;
    lastSeekWrittenTimeRef.current = -1;
    scheduleHideControls();
  };

  // Non-passive wheel listener on stage so preventDefault works cleanly with zero passive warnings
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !item) return;

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      // Let native wheel scrolling work inside the right-side playlist drawer instead of hijacking volume
      if (target?.closest('.player-playlist-drawer')) return;
      e.preventDefault();
      if (item.kind === 'video') {
        const step = e.deltaY < 0 ? 0.05 : -0.05;
        adjustVolumeByStep(step);
      } else {
        const factor = e.deltaY < 0 ? 1.14 : 0.88;
        setZoom((prev) => {
          const next = Math.max(0.5, Math.min(5, Number((prev * factor).toFixed(3))));
          if (next <= 1) {
            setPan({ x: 0, y: 0 });
          }
          showTopHud(`${Math.round(next * 100)}%`, 900);
          return next;
        });
      }
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [adjustVolumeByStep, item, showTopHud]);

  // Vertical volume slider pointer scrub
  const updateVolumeFromClientY = (clientY: number) => {
    const track = volumeTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const rounded = Math.round(ratio * 100) / 100;
    onVolumeChange(rounded, rounded === 0);
    showVolumeHud(rounded * 100, 950);
  };

  const handleVolumeTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    cancelHideTimer();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    volumeDraggingRef.current = true;
    setVolumePopoverOpen(true);
    updateVolumeFromClientY(e.clientY);
  };

  const handleVolumeTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!volumeDraggingRef.current) return;
    e.stopPropagation();
    updateVolumeFromClientY(e.clientY);
  };

  const handleVolumeTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!volumeDraggingRef.current) return;
    e.stopPropagation();
    volumeDraggingRef.current = false;
    setVolumePopoverOpen(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    scheduleHideControls();
  };

  const handleVideoEnded = () => {
    if (loopMode === 'list') {
      if (hasMultiple) {
        goNext();
      } else if (videoRef.current) {
        videoRef.current.currentTime = 0;
        videoRef.current.play().catch(() => {});
      }
    }
  };

  const handleImagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    panDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handleImagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = panDragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    setPan({
      x: st.originX + (e.clientX - st.startX),
      y: st.originY + (e.clientY - st.startY),
    });
  };

  const handleImagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = panDragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    st.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const wavePath = useMemo(
    () => (waveformPeaks ? buildSmoothWaveformPath(waveformPeaks, 480, 22) : ''),
    [waveformPeaks]
  );

  if (!item) return null;

  const effectiveVolume = muted ? 0 : volume;
  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
  const topStatusVisible = speedBoostHudVisible || Boolean(topHudText);

  return (
    <div
      className={`player-page${miniMode ? ' is-mini-mode' : ''}${
        useNativeVideo ? ' is-native-video' : ''
      }${useNativeVideo && nativeReady ? ' is-native-ready' : ''}${
        useNativeVideo && dcompBlurActive ? ' has-dcomp-blur' : ''
      }${useNativeVideo && modalSnapshotActive ? ' is-modal-snapshot' : ''}`}
    >
      <div
        ref={stageRef}
        className={`player-stage${cursorHidden && !miniMode ? ' is-cursor-hidden' : ''}`}
        onMouseEnter={() => {
          stageHoverRef.current = true;
          if (miniMode) {
            setMiniHovered(true);
          } else {
            resetStageIdleTimer();
          }
        }}
        onMouseMove={(e) => {
          if (miniMode) {
            if (!miniHovered) setMiniHovered(true);
            return;
          }
          handleStageMouseMove(e);
        }}
        onPointerDown={() => {
          stageHoverRef.current = true;
          if (miniMode) {
            setMiniHovered(true);
          } else {
            resetStageIdleTimer();
          }
        }}
        onMouseLeave={(e) => {
          stageHoverRef.current = false;
          if (miniMode) {
            // In Electron, OS-level onMiniHoverChanged tracks true cursor bounds (immune to
            // spurious mouseleave when entering -webkit-app-region: drag .mini-topbar).
            if (!window.wpp?.onMiniHoverChanged) {
              const rect = stageRef.current?.getBoundingClientRect();
              const stillInside =
                rect &&
                e.clientX > rect.left + 2 &&
                e.clientX < rect.right - 2 &&
                e.clientY > rect.top + 2 &&
                e.clientY < rect.bottom - 2;
              if (!stillInside) setMiniHovered(false);
            }
            return;
          }
          setEdgeSide(null);
          edgeArrowHoverRef.current = false;
          nearBottomRef.current = false;
          capsuleHoverRef.current = false;
          cancelStageIdleTimer();
          setCursorHidden(false);
          scheduleHideControls();
        }}
      >
        {/* Video or Image Viewport */}
        {item.kind === 'video' ? (
          useNativeVideo ? (
            <>
              {modalSnapshotUrl && (
                <img
                  className="player-modal-snapshot"
                  src={modalSnapshotUrl}
                  alt=""
                  draggable={false}
                  onLoad={() => {
                    const shell = stageRef.current?.closest<HTMLElement>('.app-shell');
                    if (shell?.classList.contains('has-open-modal')) {
                      setModalSnapshotActive(true);
                      void window.wpp?.nativeVideo?.setHiddenForModal?.(true);
                      void window.wpp?.nativeVideo?.setBlurRects?.([]);
                    }
                  }}
                />
              )}
              <div
                className="player-video-hitarea"
                onPointerDown={handleVideoSurfacePointerDown}
                onPointerMove={handleVideoSurfacePointerMove}
                onPointerUp={(e) => finishVideoSurfacePointer(e, false)}
                onPointerCancel={(e) => finishVideoSurfacePointer(e, true)}
              />
            </>
          ) : (
          <video
            ref={(el) => {
              htmlVideoRef.current = el;
              if (!useNativeVideoRef.current) {
                videoRef.current = el;
              }
            }}
            key={item.id}
            className="player-video"
            src={item.streamUrl || item.mediaUrl}
            preload="auto"
            autoPlay
            loop={loopMode === 'single'}
            playsInline
            onPlay={() => setIsPlaying(true)}
            onPause={() => {
              if (
                !(fallbackActiveRef.current && !fallbackPausedRef.current) &&
                !holdSeekActiveRef.current &&
                !timelineDraggingRef.current &&
                !videoGestureRef.current.scrubbing
              ) {
                setIsPlaying(false);
              }
            }}
            onSeeked={(e) => {
              const v = e.currentTarget;
              if (holdSeekActiveRef.current) return;
              if (timelineDraggingRef.current || videoGestureRef.current.scrubbing) {
                flushPendingSeek(v, false);
              } else {
                const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationRef.current;
                applyProgressVisual(v.currentTime, dur);
              }
            }}
            onEnded={handleVideoEnded}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              const dur = Number.isFinite(v.duration) ? v.duration : 0;
              durationRef.current = dur;
              v.volume = volume;
              v.muted = muted;
              v.playbackRate = playbackRate;
              setDuration(dur);
              applyProgressVisual(v.currentTime, dur, true);
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (durationRef.current === 0 && Number.isFinite(v.duration) && v.duration > 0) {
                durationRef.current = v.duration;
                setDuration(v.duration);
              }
              if (
                !v.seeking &&
                !videoGestureRef.current.scrubbing &&
                !timelineDraggingRef.current &&
                !holdSeekActiveRef.current
              ) {
                const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durationRef.current;
                applyProgressVisual(v.currentTime, dur);
              }
            }}
            onPointerDown={handleVideoSurfacePointerDown}
            onPointerMove={handleVideoSurfacePointerMove}
            onPointerUp={(e) => finishVideoSurfacePointer(e, false)}
            onPointerCancel={(e) => finishVideoSurfacePointer(e, true)}
          />
          )
        ) : (
          <div
            className="player-image-viewport"
            onDoubleClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              showTopHud('100%', 800);
            }}
            onPointerDown={handleImagePointerDown}
            onPointerMove={handleImagePointerMove}
            onPointerUp={handleImagePointerUp}
            onPointerCancel={handleImagePointerUp}
          >
            <img
              key={item.id}
              className="player-image"
              src={item.mediaUrl}
              alt={item.title}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: panDragRef.current.active ? 'none' : 'transform 160ms var(--ease-apple)',
              }}
            />
          </div>
        )}

        {/* Top Floating Status Pill (Speed-Up Animated HUD / Rate / Loop / Image Zoom) */}
        <div
          className={`player-status-pill${
            miniMode && speedBoostHudVisible ? ' is-mini-boost' : ' glass-floating'
          }${topStatusVisible ? ' is-visible' : ''}`}
        >
          {speedBoostHudVisible ? (
            <>
              <span className="speed-arrows" aria-hidden="true">
                <svg
                  className="speed-arrow speed-arrow--1"
                  viewBox="0 0 12 12"
                  width="10"
                  height="10"
                  fill="currentColor"
                >
                  <path d="M2.6 2.15 C2.6 1.25 3.6 0.72 4.35 1.22 L10.05 5.07 C10.7 5.51 10.7 6.49 10.05 6.93 L4.35 10.78 C3.6 11.28 2.6 10.75 2.6 9.85 Z" />
                </svg>
                <svg
                  className="speed-arrow speed-arrow--2"
                  viewBox="0 0 12 12"
                  width="10"
                  height="10"
                  fill="currentColor"
                >
                  <path d="M2.6 2.15 C2.6 1.25 3.6 0.72 4.35 1.22 L10.05 5.07 C10.7 5.51 10.7 6.49 10.05 6.93 L4.35 10.78 C3.6 11.28 2.6 10.75 2.6 9.85 Z" />
                </svg>
              </span>
              <span>{messages.speedingUp}</span>
            </>
          ) : (
            <span>{topHudText ?? ''}</span>
          )}
        </div>

        {/* Centered Volume Percentage HUD */}
        <div
          className={`player-center-hud glass-floating${
            volumeHudPct !== null ? ' is-visible' : ''
          }`}
        >
          {volumeHudPct === 0 ? (
            <VolumeX size={18} strokeWidth={2.1} />
          ) : (volumeHudPct ?? 0) < 50 ? (
            <Volume1 size={18} strokeWidth={2.1} />
          ) : (
            <Volume2 size={18} strokeWidth={2.1} />
          )}
          <span>{volumeHudPct !== null ? `${volumeHudPct}%` : ''}</span>
        </div>

        {/* Real-Time / Preloaded Offline Subtitle Overlay + In-Place Blurred Mirror behind Overlays */}
        {item.kind === 'video' && subtitleMode !== 'off' && !(miniMode && miniAutoHidden) && (() => {
          const inner = activeSubtitleCue ? (
            <div className="player-subtitle-box">
              {subtitleMode === 'original' && (
                <div className="player-subtitle-primary">{activeSubtitleCue.text}</div>
              )}
              {subtitleMode === 'translated' && (
                <div className="player-subtitle-primary">
                  {activeSubtitleCue.translated || activeSubtitleCue.text}
                </div>
              )}
              {subtitleMode === 'bilingual' && (
                <>
                  {activeSubtitleCue.translated &&
                  activeSubtitleCue.translated !== activeSubtitleCue.text ? (
                    <>
                      <div className="player-subtitle-secondary">{activeSubtitleCue.text}</div>
                      <div className="player-subtitle-primary">
                        {activeSubtitleCue.translated}
                      </div>
                    </>
                  ) : (
                    <div className="player-subtitle-primary">{activeSubtitleCue.text}</div>
                  )}
                </>
              )}
            </div>
          ) : subtitleUiState === 'starting' || subtitleUiState === 'unavailable' ? (
            <div className="player-subtitle-status">
              {subtitleUiState === 'unavailable'
                ? messages.subtitleUnavailable
                : messages.subtitleStarting}
            </div>
          ) : null;

          const subClasses = `player-subtitle-overlay${miniMode ? ' is-mini' : ''}${
            (!miniMode && controlsVisible) || (miniMode && (miniHovered || isTimelineDragging))
              ? ' is-lifted'
              : ''
          }`;

          return (
            <>
              <svg
                width="0"
                height="0"
                aria-hidden="true"
                style={{ position: 'absolute', pointerEvents: 'none' }}
              >
                <defs>
                  <mask
                    id="wpp-sub-cutout-mask"
                    maskUnits="userSpaceOnUse"
                    maskContentUnits="userSpaceOnUse"
                    x="-200"
                    y="-200"
                    width="8000"
                    height="5000"
                  >
                    <rect x="-200" y="-200" width="8000" height="5000" fill="white" />
                    <g ref={subtitleMaskGroupRef} />
                  </mask>
                  <clipPath
                    id="wpp-sub-blur-clip"
                    ref={subtitleClipRef}
                    clipPathUnits="userSpaceOnUse"
                  />
                </defs>
              </svg>
              <div ref={subtitleSharpLayerRef} className="player-subtitle-stage-layer">
                <div className={subClasses} aria-live="polite">
                  {inner}
                </div>
              </div>
              <div
                ref={subtitleBlurLayerRef}
                className="player-subtitle-stage-layer player-subtitle-stage-layer--blurred"
                aria-hidden="true"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                <div className={`${subClasses} is-blurred-copy`}>{inner}</div>
              </div>
            </>
          );
        })()}

        {/* Left & Right Edge Navigation Arrows (hidden in Mini-Window mode) */}
        {!miniMode && hasMultiple && (
          <>
            <button
              type="button"
              className={`edge-arrow edge-arrow--left glass-floating${
                edgeSide === 'left' ? ' is-visible' : ''
              }`}
              onMouseEnter={() => {
                edgeArrowHoverRef.current = true;
                cancelStageIdleTimer();
                setCursorHidden(false);
              }}
              onMouseLeave={() => {
                edgeArrowHoverRef.current = false;
                resetStageIdleTimer();
              }}
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous"
            >
              <ChevronLeft size={20} strokeWidth={2.2} />
            </button>

            <button
              type="button"
              className={`edge-arrow edge-arrow--right glass-floating${
                edgeSide === 'right' && !playlistOpen ? ' is-visible' : ''
              }`}
              onMouseEnter={() => {
                edgeArrowHoverRef.current = true;
                cancelStageIdleTimer();
                setCursorHidden(false);
              }}
              onMouseLeave={() => {
                edgeArrowHoverRef.current = false;
                resetStageIdleTimer();
              }}
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next"
            >
              <ChevronRight size={20} strokeWidth={2.2} />
            </button>
          </>
        )}

        {/* Bottom Floating Capsule Control Bar (normal mode) */}
        {!miniMode && item.kind === 'video' && (
          <div
            ref={capsuleRef}
            className={`player-capsule glass-floating${controlsVisible ? ' is-visible' : ''}`}
            onMouseEnter={() => {
              capsuleHoverRef.current = true;
              cancelHideTimer();
              cancelStageIdleTimer();
              setCursorHidden(false);
              setControlsVisible(true);
            }}
            onMouseLeave={() => {
              capsuleHoverRef.current = false;
              scheduleHideControls();
              resetStageIdleTimer();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="player-capsule-top">
              <div className="player-capsule-left">
                <button
                  type="button"
                  className="capsule-icon-btn"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause size={17} fill="currentColor" strokeWidth={1.8} />
                  ) : (
                    <Play size={17} fill="currentColor" strokeWidth={1.8} style={{ marginLeft: 1.5 }} />
                  )}
                </button>

                <span className="player-time-pair">
                  <span>{formatTime(currentTime)}</span>
                  <span className="player-time-sep">/</span>
                  <span>{formatTime(duration)}</span>
                </span>
              </div>

              <div className="capsule-actions">
                {/* Offline Real-Time Subtitles & Translation Popover */}
                <div
                  ref={subtitleControlRef}
                  className={`player-subtitle${subtitlePopoverOpen ? ' is-open' : ''}${
                    subtitleHoverSuppressed ? ' is-suppressed' : ''
                  }`}
                  onMouseLeave={() => setSubtitleHoverSuppressed(false)}
                >
                  <div className="subtitle-popover glass-floating" role="menu">
                    <div className="subtitle-popover-head">
                      <span className="subtitle-popover-title">{messages.subtitles}</span>
                      {subtitleMode !== 'off' && subtitleUiState === 'ready' && (
                        <button
                          type="button"
                          className="subtitle-regen-btn"
                          onClick={() => void handleRegenerateSubtitles()}
                          aria-label={messages.subtitleRegenerate}
                        >
                          <RotateCw size={12} strokeWidth={2.2} />
                          <span>{messages.subtitleRegenerate}</span>
                        </button>
                      )}
                    </div>

                    {subtitleMode !== 'off' && (
                      <div className="subtitle-progress-panel">
                        {subtitleUiState === 'unavailable' ? (
                          <div className="subtitle-progress-row">
                            <span className="subtitle-progress-label">
                              {messages.subtitleUnavailable}
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="subtitle-progress-item">
                              <div className="subtitle-progress-row">
                                <span className="subtitle-progress-label">
                                  {messages.subtitleAsrLabel}
                                </span>
                                <span className="subtitle-progress-pct">
                                  {subtitleUiState === 'decoding' || subtitleUiState === 'starting'
                                    ? messages.subtitleDecoding
                                    : `${subtitleAsrPct}%`}
                                </span>
                              </div>
                              <div className="subtitle-progress-track">
                                <div
                                  className={`subtitle-progress-fill${
                                    subtitleUiState === 'decoding' || subtitleUiState === 'starting'
                                      ? ' is-indeterminate'
                                      : ''
                                  }`}
                                  style={{
                                    width: `${
                                      subtitleUiState === 'decoding' ||
                                      subtitleUiState === 'starting'
                                        ? 28
                                        : subtitleAsrPct
                                    }%`,
                                  }}
                                />
                              </div>
                            </div>

                            {subtitleNeedTranslate && (
                              <div className="subtitle-progress-item">
                                <div className="subtitle-progress-row">
                                  <span className="subtitle-progress-label">
                                    {messages.subtitleTransLabel}
                                  </span>
                                  <span className="subtitle-progress-pct subtitle-progress-pct--trans">
                                    {`${subtitleTranslatePct}%`}
                                  </span>
                                </div>
                                <div className="subtitle-progress-track">
                                  <div
                                    className="subtitle-progress-fill subtitle-progress-fill--trans"
                                    style={{ width: `${subtitleTranslatePct}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    <div className="subtitle-mode-list">
                      {(
                        [
                          { value: 'off', label: messages.subtitleOff },
                          { value: 'original', label: messages.subtitleOriginal },
                          { value: 'bilingual', label: messages.subtitleBilingual },
                          { value: 'translated', label: messages.subtitleTranslated },
                        ] as { value: SubtitleMode; label: string }[]
                      ).map((opt) => {
                        const active = subtitleMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            className={`rate-option subtitle-mode-option${
                              active ? ' is-active' : ''
                            }`}
                            onClick={() => {
                              onSubtitleModeChange(opt.value);
                              setSubtitlePopoverOpen(false);
                              setSubtitleHoverSuppressed(true);
                              revealControls();
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {subtitleMode !== 'off' && (
                      <>
                        <div className="subtitle-popover-divider" />
                        <div className="subtitle-popover-subhead">
                          {messages.subtitleSourceLang}
                        </div>
                        <div className="subtitle-lang-grid">
                          {SUBTITLE_SOURCE_OPTIONS.map((opt) => {
                            const active = subtitleSourceLang === opt.value;
                            const label =
                              opt.value === 'auto' ? messages.subtitleAutoDetect : opt.label;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                className={`subtitle-lang-chip${active ? ' is-active' : ''}${
                                  opt.value === 'auto' ? ' is-wide' : ''
                                }`}
                                onClick={() => {
                                  onSubtitleSourceLangChange(opt.value);
                                  revealControls();
                                }}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`capsule-icon-btn${
                      subtitleMode !== 'off' ? ' capsule-icon-btn--accent' : ''
                    }`}
                    onClick={() => {
                      if (subtitleMode !== 'off') {
                        lastActiveSubtitleModeRef.current = subtitleMode;
                        onSubtitleModeChange('off');
                      } else {
                        onSubtitleModeChange(lastActiveSubtitleModeRef.current || 'bilingual');
                      }
                      revealControls();
                    }}
                    aria-label={messages.subtitles}
                    aria-pressed={subtitleMode !== 'off'}
                  >
                    <CcIcon size={17} strokeWidth={2} />
                  </button>
                </div>

                {/* Playback Rate Hover/Click Popover */}
              <div
                ref={rateControlRef}
                className={`player-rate${ratePopoverOpen ? ' is-open' : ''}${
                  rateHoverSuppressed ? ' is-suppressed' : ''
                }`}
                onMouseLeave={() => setRateHoverSuppressed(false)}
              >
                <div className="rate-popover glass-floating" role="menu">
                  {PLAYBACK_RATES.map((rate) => {
                    const active = Math.abs(playbackRate - rate) < 0.01;
                    return (
                      <button
                        key={rate}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`rate-option${active ? ' is-active' : ''}`}
                        onClick={() => selectPlaybackRate(rate)}
                      >
                        {formatRate(rate)}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="capsule-text-btn"
                  onClick={() => {
                    if (ratePopoverOpen || !rateHoverSuppressed) {
                      setRatePopoverOpen(false);
                      setRateHoverSuppressed(true);
                    } else {
                      setRateHoverSuppressed(false);
                      setRatePopoverOpen(true);
                    }
                  }}
                  aria-label={messages.playbackRate}
                  aria-expanded={ratePopoverOpen}
                >
                  {messages.playbackRate}
                </button>
              </div>

              {/* Volume Button + Vertical Popover */}
              <div className={`player-volume${volumePopoverOpen ? ' is-open' : ''}`}>
                <div className="volume-popover glass-floating">
                  <span className="volume-value">{Math.round(effectiveVolume * 100)}</span>
                  <div
                    ref={volumeTrackRef}
                    className="volume-track-wrap"
                    onPointerDown={handleVolumeTrackPointerDown}
                    onPointerMove={handleVolumeTrackPointerMove}
                    onPointerUp={handleVolumeTrackPointerUp}
                    onPointerCancel={handleVolumeTrackPointerUp}
                  >
                    <div className="volume-track">
                      <div
                        className="volume-track-fill"
                        style={{ height: `${effectiveVolume * 100}%` }}
                      />
                    </div>
                    <div
                      className="volume-track-thumb"
                      style={{ bottom: `${effectiveVolume * 100}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className="capsule-icon-btn"
                  onClick={() => {
                    if (muted && volume === 0) {
                      onVolumeChange(0.5, false);
                      showVolumeHud(50, 950);
                    } else {
                      const nextMuted = !muted;
                      onVolumeChange(volume, nextMuted);
                      showVolumeHud(nextMuted ? 0 : volume * 100, 950);
                    }
                  }}
                  aria-label="Volume"
                >
                  {effectiveVolume === 0 ? (
                    <VolumeX size={17} strokeWidth={2} />
                  ) : effectiveVolume < 0.5 ? (
                    <Volume1 size={17} strokeWidth={2} />
                  ) : (
                    <Volume2 size={17} strokeWidth={2} />
                  )}
                </button>
              </div>

              {/* Single / List Loop Toggle Button */}
              <button
                type="button"
                className="capsule-icon-btn"
                onClick={toggleLoopMode}
                data-tooltip={loopMode === 'single' ? messages.loopSingle : messages.loopList}
                data-tooltip-pos="top"
                aria-label={loopMode === 'single' ? messages.loopSingle : messages.loopList}
              >
                {loopMode === 'single' ? (
                  <Repeat1 size={17} strokeWidth={2.1} />
                ) : (
                  <Repeat size={17} strokeWidth={2.1} />
                )}
              </button>

              {/* Playlist Drawer Toggle Button */}
              {hasMultiple && (
                <button
                  type="button"
                  className={`capsule-icon-btn${playlistOpen ? ' capsule-icon-btn--accent' : ''}`}
                  onClick={() => setPlaylistOpen((v) => !v)}
                  data-tooltip={playlistOpen ? undefined : messages.playlist}
                  data-tooltip-pos="top"
                  aria-label={messages.playlist}
                >
                  <ListVideo size={17} strokeWidth={2} />
                </button>
              )}

                {/* Fullscreen Toggle Button */}
                <button
                  type="button"
                  className="capsule-icon-btn"
                  onClick={toggleFullscreen}
                  data-tooltip={messages.fullscreen}
                  data-tooltip-pos="top"
                  aria-label={messages.fullscreen}
                >
                  {isFullscreen ? (
                    <Minimize size={16} strokeWidth={2} />
                  ) : (
                    <Maximize size={16} strokeWidth={2} />
                  )}
                </button>
              </div>
            </div>

            {/* Bottom High-Energy Audio Waveform + Flush Progress Bar */}
            <div
              ref={timelineTrackRef}
              className={`player-wave-timeline${isTimelineDragging ? ' is-dragging' : ''}${
                wavePath ? ' has-wave' : ''
              }`}
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerCancel={handleTimelinePointerUp}
            >
              {wavePath && (
                <div className="player-waveform-wrap" aria-hidden="true">
                  <svg
                    className="player-waveform-svg"
                    viewBox="0 0 480 22"
                    preserveAspectRatio="none"
                  >
                    <path d={wavePath} fill="var(--wave-unplayed)" stroke="none" />
                  </svg>
                  <svg
                    ref={wavePlayedRef}
                    className="player-waveform-svg player-waveform-svg--played"
                    viewBox="0 0 480 22"
                    preserveAspectRatio="none"
                    style={{ clipPath: `inset(0 ${(100 - progressPct).toFixed(4)}% 0 0)` }}
                  >
                    <path d={wavePath} fill="var(--wave-played)" stroke="none" />
                  </svg>
                </div>
              )}
              <div className="player-bottom-track">
                <div
                  ref={bottomTrackFillRef}
                  className="player-bottom-track-fill"
                  style={{ clipPath: `inset(0 ${(100 - progressPct).toFixed(4)}% 0 0)` }}
                />
              </div>
              <div
                ref={bottomThumbRef}
                className="player-bottom-thumb"
                style={{ left: `${progressPct.toFixed(4)}%` }}
              />
            </div>
          </div>
        )}

        {/* Dedicated Ultra-Minimal Mini-Window Controls (all hidden when mouse leaves) */}
        {miniMode && item.kind === 'video' && (
          <div
            className={`mini-overlay${miniHovered || isTimelineDragging ? ' is-visible' : ''}`}
          >
            <div
              className="mini-topbar"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="mini-title">{item.title}</span>
              <div className="mini-actions no-drag">
                <button
                  type="button"
                  className={`mini-icon-btn${miniAutoHideWindow ? ' is-active' : ''}`}
                  onClick={() => {
                    const next = !miniAutoHideWindow;
                    setMiniAutoHideWindow(next);
                    void window.wpp?.setMiniAutoHide(next);
                  }}
                  data-tooltip={messages.autoHideOnLeave}
                  data-tooltip-align="right"
                  aria-label={messages.autoHideOnLeave}
                  aria-pressed={miniAutoHideWindow}
                >
                  {miniAutoHideWindow ? (
                    <EyeOff size={17} strokeWidth={2} />
                  ) : (
                    <Eye size={17} strokeWidth={2} />
                  )}
                </button>
                <button
                  type="button"
                  className={`mini-icon-btn${alwaysOnTop ? ' is-active' : ''}`}
                  onClick={() => onToggleAlwaysOnTop?.()}
                  data-tooltip={alwaysOnTop ? messages.unpinWindow : messages.pinWindow}
                  data-tooltip-align="right"
                  aria-label={alwaysOnTop ? messages.unpinWindow : messages.pinWindow}
                  aria-pressed={alwaysOnTop}
                >
                  <Pin size={17} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => onExitMiniMode?.()}
                  data-tooltip={messages.exitMiniPlayer}
                  data-tooltip-align="right"
                  aria-label={messages.exitMiniPlayer}
                >
                  <PictureInPicture2 size={17.5} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn mini-icon-btn--close"
                  onClick={() => void window.wpp?.close()}
                  data-tooltip={messages.closeWindow}
                  data-tooltip-align="right"
                  aria-label={messages.closeWindow}
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>
            </div>

            {hasMultiple && (
              <>
                <button
                  type="button"
                  className="mini-icon-btn mini-edge-arrow mini-edge-arrow--left no-drag"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    goPrev();
                  }}
                  data-tooltip={messages.previousItem}
                  data-tooltip-align="left"
                  aria-label={messages.previousItem}
                >
                  <ChevronLeft size={24} strokeWidth={2.3} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn mini-edge-arrow mini-edge-arrow--right no-drag"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  data-tooltip={messages.nextItem}
                  data-tooltip-align="right"
                  aria-label={messages.nextItem}
                >
                  <ChevronRight size={24} strokeWidth={2.3} />
                </button>
              </>
            )}

            <div className="mini-bottombar no-drag">
              <div className="mini-bottom-row">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  data-tooltip={isPlaying ? messages.pause : messages.play}
                  data-tooltip-pos="top"
                  data-tooltip-align="left"
                  aria-label={isPlaying ? messages.pause : messages.play}
                >
                  {isPlaying ? (
                    <Pause size={19} fill="currentColor" strokeWidth={1.8} />
                  ) : (
                    <Play size={19} fill="currentColor" strokeWidth={1.8} />
                  )}
                </button>
                <span className="mini-time">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
                <button
                  type="button"
                  className={`mini-icon-btn${subtitleMode !== 'off' ? ' is-active' : ''}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (subtitleMode !== 'off') {
                      lastActiveSubtitleModeRef.current = subtitleMode;
                      onSubtitleModeChange('off');
                    } else {
                      onSubtitleModeChange(lastActiveSubtitleModeRef.current || 'bilingual');
                    }
                  }}
                  data-tooltip={messages.subtitles}
                  data-tooltip-pos="top"
                  data-tooltip-align="right"
                  aria-label={messages.subtitles}
                  aria-pressed={subtitleMode !== 'off'}
                >
                  <CcIcon size={17.5} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (muted && volume === 0) {
                      onVolumeChange(0.5, false);
                    } else {
                      onVolumeChange(volume, !muted);
                    }
                  }}
                  data-tooltip={effectiveVolume === 0 ? messages.unmute : messages.mute}
                  data-tooltip-pos="top"
                  data-tooltip-align="right"
                  aria-label={effectiveVolume === 0 ? messages.unmute : messages.mute}
                >
                  {effectiveVolume === 0 ? (
                    <VolumeX size={18} strokeWidth={2} />
                  ) : effectiveVolume < 0.5 ? (
                    <Volume1 size={18} strokeWidth={2} />
                  ) : (
                    <Volume2 size={18} strokeWidth={2} />
                  )}
                </button>
              </div>

              <div
                ref={timelineTrackRef}
                className={`mini-timeline${isTimelineDragging ? ' is-dragging' : ''}`}
                onPointerDown={handleTimelinePointerDown}
                onPointerMove={handleTimelinePointerMove}
                onPointerUp={handleTimelinePointerUp}
                onPointerCancel={handleTimelinePointerUp}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mini-track">
                  <div
                    ref={miniTrackFillRef}
                    className="mini-track-fill"
                    style={{ width: `${progressPct.toFixed(4)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Right-Side Slide-Out Liquid-Glass Playlist Drawer */}
        {!miniMode && item.kind === 'video' && hasMultiple && (
          <aside
            className={`player-playlist-drawer glass-floating${playlistOpen ? ' is-open' : ''}`}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="player-playlist-head">
              <div className="player-playlist-title-wrap">
                <ListVideo size={15} strokeWidth={2.1} />
                <span className="player-playlist-title">{messages.playlist}</span>
                <span className="player-playlist-count">
                  {currentIndex + 1} / {items.length}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setPlaylistOpen(false);
                  resetStageIdleTimer();
                  scheduleHideControls();
                }}
                aria-label={messages.cancel}
              >
                <X size={15} strokeWidth={2} />
              </button>
            </div>
            <div className="player-playlist-list">
              {items.map((it, idx) => {
                const active = idx === currentIndex;
                const thumbSrc = it.kind === 'video' ? it.previewUrl : it.mediaUrl;
                return (
                  <button
                    key={it.id}
                    ref={active ? activePlaylistItemRef : undefined}
                    type="button"
                    className={`player-playlist-item${active ? ' is-active' : ''}`}
                    onClick={() => onIndexChange(idx)}
                  >
                    <div className="player-playlist-thumb">
                      {thumbSrc ? (
                        <img src={thumbSrc} alt={it.title} loading="lazy" decoding="async" />
                      ) : (
                        <span className="player-playlist-thumb-fallback">
                          {it.kind === 'video' ? (
                            <Film size={15} strokeWidth={1.8} />
                          ) : (
                            <ImageIcon size={15} strokeWidth={1.8} />
                          )}
                        </span>
                      )}
                      {active && (
                        <span className="player-playlist-playing-badge">
                          <Play size={10} fill="currentColor" strokeWidth={2} />
                        </span>
                      )}
                    </div>
                    <span className="player-playlist-name" title={it.title}>
                      {it.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
