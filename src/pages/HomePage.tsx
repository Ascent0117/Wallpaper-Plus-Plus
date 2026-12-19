import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Info,
  MonitorPlay,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Card3D } from '../components/Card3D';
import { Messages } from '../i18n/strings';
import { MediaItem, MediaKind } from '../types';

interface HomePageProps {
  activeTab: MediaKind;
  hasInitialScan: boolean;
  items: MediaItem[];
  totalInTab: number;
  searchQuery: string;
  selectionMode: boolean;
  selectedIds: Set<string>;
  hiddenIdsSet: Set<string>;
  onSelectionChange: (nextIds: Set<string>, active: boolean) => void;
  onExportSelected: () => void;
  onHideSelected: () => void;
  onUnhideSelected: () => void;
  onHideItem: (item: MediaItem) => void;
  onUnhideItem: (item: MediaItem) => void;
  onOpenWorkshopSearch: () => void;
  onShowAllFilter: () => void;
  onSelect: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onSaveAs: (item: MediaItem) => void;
  onOpenExplorer: (item: MediaItem) => void;
  onOpenSteam: (item: MediaItem) => void;
  onApplyWallpaperEngine: (item: MediaItem) => void;
  onAddFolder: () => void;
  onRefresh: () => void;
  messages: Messages;
}

const LONG_PRESS_SELECT_MS = 420;
const DRAG_MOVE_CANCEL_PX = 8;

/** Harmonious discrete column steps across min window (2 cols) -> half-screen (3) -> default (4) -> fullscreen (5-6) */
function computeGridColumns(gridWidth: number): number {
  if (gridWidth < 860) return 2;
  if (gridWidth < 1100) return 3;
  if (gridWidth < 1540) return 4;
  if (gridWidth < 2040) return 5;
  if (gridWidth < 2680) return 6;
  return 7;
}

interface CardSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Lazy-mounts <video preload="metadata"> only when card scrolls near viewport (saves RAM/CPU on low-end PCs) */
const LazyVideoThumb: React.FC<{ src: string }> = React.memo(({ src }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '220px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={hostRef} className="media-thumb-lazy">
      {inView && (
        <video
          className="media-thumb"
          src={`${src}#t=0.5`}
          preload="metadata"
          muted
          playsInline
        />
      )}
    </div>
  );
});

interface MediaCardItemProps {
  item: MediaItem;
  index: number;
  selectionMode: boolean;
  isSelected: boolean;
  isHidden: boolean;
  hiddenBadgeText: string;
  marqueeActive: boolean;
  onCardClick: (item: MediaItem, index: number, e: React.MouseEvent) => void;
  onCardLongPress: (item: MediaItem, index: number) => void;
  onCardContextMenu: (item: MediaItem, e: React.MouseEvent) => void;
}

const MediaCardItem: React.FC<MediaCardItemProps> = React.memo(
  ({
    item,
    index,
    selectionMode,
    isSelected,
    isHidden,
    hiddenBadgeText,
    marqueeActive,
    onCardClick,
    onCardLongPress,
    onCardContextMenu,
  }) => {
    const longPressTimerRef = useRef<number | null>(null);
    const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
    const suppressClickRef = useRef(false);

    const clearTimer = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      pressOriginRef.current = null;
    };

    useEffect(() => clearTimer, []);

    return (
      <Card3D
        maxTilt={7}
        hoverScale={1.016}
        glareOpacity={0.34}
        disabled={marqueeActive}
        data-card-id={item.id}
        data-tour={index === 0 ? 'card' : undefined}
        className={`media-card${isSelected ? ' is-selected' : ''}${
          selectionMode ? ' is-selecting' : ''
        }${isHidden ? ' is-hidden-card' : ''}`}
        onPointerDown={(e) => {
          if (e.button !== 0 || selectionMode) return;
          pressOriginRef.current = { x: e.clientX, y: e.clientY };
          suppressClickRef.current = false;
          clearTimer();
          pressOriginRef.current = { x: e.clientX, y: e.clientY };
          longPressTimerRef.current = window.setTimeout(() => {
            longPressTimerRef.current = null;
            suppressClickRef.current = true;
            onCardLongPress(item, index);
          }, LONG_PRESS_SELECT_MS);
        }}
        onPointerMove={(e) => {
          if (!pressOriginRef.current || longPressTimerRef.current === null) return;
          const dx = e.clientX - pressOriginRef.current.x;
          const dy = e.clientY - pressOriginRef.current.y;
          if (Math.hypot(dx, dy) > DRAG_MOVE_CANCEL_PX) {
            clearTimer();
          }
        }}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={clearTimer}
        onClick={(e) => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          onCardClick(item, index, e);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearTimer();
          onCardContextMenu(item, e);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onCardClick(item, index, e as unknown as React.MouseEvent);
          }
        }}
      >
        <div className="media-thumb-wrap">
          <div className="media-thumb-surface">
            {item.kind === 'video' ? (
              item.previewUrl ? (
                <img
                  className="media-thumb"
                  src={item.previewUrl}
                  alt={item.title}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                />
              ) : (
                <LazyVideoThumb src={item.mediaUrl} />
              )
            ) : (
              <img
                className="media-thumb"
                src={item.mediaUrl}
                alt={item.title}
                loading="lazy"
                decoding="async"
                draggable={false}
              />
            )}

            {item.kind === 'video' && !selectionMode && (
              <div className="media-play-badge" aria-hidden="true">
                <span className="media-play-icon">
                  <svg className="media-play-svg" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8.4 6.6C8.4 5.45 9.65 4.74 10.64 5.33L18.45 10.73C19.28 11.31 19.28 12.69 18.45 13.27L10.64 18.67C9.65 19.26 8.4 18.55 8.4 17.4V6.6Z" />
                  </svg>
                </span>
              </div>
            )}
          </div>

          {isHidden && (
            <div className="card-hidden-badge">
              <EyeOff size={11} strokeWidth={2.2} />
              <span>{hiddenBadgeText}</span>
            </div>
          )}

          {selectionMode && (
            <div className={`card-select-badge${isSelected ? ' is-checked' : ''}`}>
              {isSelected && <Check size={13} strokeWidth={3} />}
            </div>
          )}
        </div>

        <div className="media-card-footer">
          <span className="inline-label-icon media-card-icon">
            {item.kind === 'video' ? (
              <Film size={14} strokeWidth={2} />
            ) : (
              <ImageIcon size={14} strokeWidth={2} />
            )}
          </span>
          <span className="media-card-title">{item.title}</span>
        </div>
      </Card3D>
    );
  }
);

export const HomePage: React.FC<HomePageProps> = ({
  activeTab,
  hasInitialScan,
  items,
  totalInTab,
  searchQuery,
  selectionMode,
  selectedIds,
  hiddenIdsSet,
  onSelectionChange,
  onExportSelected,
  onHideSelected,
  onUnhideSelected,
  onHideItem,
  onUnhideItem,
  onOpenWorkshopSearch,
  onShowAllFilter,
  onSelect,
  onOpenDetails,
  onSaveAs,
  onOpenExplorer,
  onOpenSteam,
  onApplyWallpaperEngine,
  onAddFolder,
  onRefresh,
  messages,
}) => {
  const pageRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridCols, setGridCols] = useState<number>(() =>
    computeGridColumns(Math.max(760, window.innerWidth - 56))
  );
  const gridColsRef = useRef<number>(gridCols);
  gridColsRef.current = gridCols;
  const pendingFlipRef = useRef<Map<string, CardSnapshot> | null>(null);
  const activeFlipAnimsRef = useRef<Map<string, Animation>>(new Map());
  const anchorIndexRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);

  // Step-based responsive columns + curved variable-speed FLIP reflow animation
  useEffect(() => {
    const gridEl = gridRef.current;
    if (!gridEl || typeof ResizeObserver === 'undefined') return;

    const handleGridWidth = (width: number) => {
      if (width <= 0) return;
      const nextCols = computeGridColumns(width);
      if (nextCols === gridColsRef.current) return;

      // Snapshot every visible card's current visual rect BEFORE switching columns
      const snap = new Map<string, CardSnapshot>();
      const vh = window.innerHeight;
      const cards = gridEl.querySelectorAll<HTMLElement>('[data-card-id]');
      cards.forEach((el) => {
        const id = el.dataset.cardId;
        if (!id) return;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        if (r.bottom < -260 || r.top > vh + 360) return;
        snap.set(id, { left: r.left, top: r.top, width: r.width, height: r.height });
      });

      // Cancel any prior in-flight FLIP animations cleanly after capturing mid-flight rects
      activeFlipAnimsRef.current.forEach((anim) => {
        try {
          anim.cancel();
        } catch {
          // Ignore
        }
      });
      activeFlipAnimsRef.current.clear();

      pendingFlipRef.current = snap;
      gridColsRef.current = nextCols;
      setGridCols(nextCols);
    };

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        handleGridWidth(entry.contentRect.width);
      }
    });
    // Sync initial mounted width directly without playing a spurious FLIP shrink animation
    const initWidth = gridEl.clientWidth;
    if (initWidth > 0) {
      const initCols = computeGridColumns(initWidth);
      if (initCols !== gridColsRef.current) {
        gridColsRef.current = initCols;
        setGridCols(initCols);
      }
    }
    ro.observe(gridEl);

    return () => {
      ro.disconnect();
    };
  }, [activeTab, items.length > 0]);

  useLayoutEffect(() => {
    const beforeMap = pendingFlipRef.current;
    pendingFlipRef.current = null;
    const gridEl = gridRef.current;
    if (!beforeMap || beforeMap.size === 0 || !gridEl) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const cards = gridEl.querySelectorAll<HTMLElement>('[data-card-id]');
    let rowFlyIdx = 0;

    cards.forEach((el) => {
      const id = el.dataset.cardId;
      if (!id) return;
      const before = beforeMap.get(id);
      if (!before) return;

      const after = el.getBoundingClientRect();
      if (after.width < 1 || after.height < 1) return;

      const dx = before.left - after.left;
      const dy = before.top - after.top;
      const sx = before.width / after.width;
      const sy = before.height / after.height;

      if (
        Math.abs(dx) < 1 &&
        Math.abs(dy) < 1 &&
        Math.abs(sx - 1) < 0.01 &&
        Math.abs(sy - 1) < 0.01
      ) {
        return;
      }

      const crossedRow = Math.abs(dy) > 24;
      el.style.transformOrigin = 'top left';
      if (crossedRow) {
        el.style.zIndex = '6';
      }

      let keyframes: Keyframe[];
      let duration: number;
      let delay = 0;

      if (crossedRow) {
        // Smooth quadratic-Bezier curved arc so cards swoop gracefully between rows
        const dist = Math.hypot(dx, dy);
        const arcLift = Math.min(92, Math.max(28, dist * 0.22));
        const cx = dx * 0.5 + (dy > 0 ? Math.abs(dx) * 0.14 : -Math.abs(dx) * 0.14);
        const cy = dy * 0.5 - arcLift;
        const steps = 8;
        keyframes = [];
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          const x = u * u * dx + 2 * u * t * cx;
          const y = u * u * dy + 2 * u * t * cy;
          const curSx = sx + (1 - sx) * t;
          const curSy = sy + (1 - sy) * t;
          keyframes.push({
            transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${curSx.toFixed(
              4
            )}, ${curSy.toFixed(4)})`,
          });
        }
        duration = 500;
        delay = Math.min(rowFlyIdx * 18, 150);
        rowFlyIdx += 1;
      } else {
        keyframes = [
          {
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(
              4
            )}, ${sy.toFixed(4)})`,
          },
          { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
        ];
        duration = 380;
      }

      const anim = el.animate(keyframes, {
        duration,
        delay,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      });

      activeFlipAnimsRef.current.set(id, anim);
      const cleanup = () => {
        if (activeFlipAnimsRef.current.get(id) === anim) {
          activeFlipAnimsRef.current.delete(id);
        }
        el.style.transformOrigin = '';
        if (crossedRow) {
          el.style.zIndex = '';
        }
      };
      anim.onfinish = cleanup;
      anim.oncancel = cleanup;
    });
  }, [gridCols]);

  // Right-click context menu state
  const [contextMenu, setContextMenu] = useState<{
    item: MediaItem;
    x: number;
    y: number;
  } | null>(null);

  // Marquee drag box state (active in selectionMode, or when dragging from empty grid area)
  const [marqueeRect, setMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const marqueeRef = useRef<{
    active: boolean;
    started: boolean;
    fromCard: boolean;
    wasInSelectionMode: boolean;
    pointerId: number | null;
    captureEl: HTMLElement | null;
    scrollEl: HTMLElement | null;
    startContentX: number;
    startContentY: number;
    currentClientX: number;
    currentClientY: number;
    additive: boolean;
    baseSelected: Set<string>;
    autoScrollRaf: number | null;
  }>({
    active: false,
    started: false,
    fromCard: false,
    wasInSelectionMode: false,
    pointerId: null,
    captureEl: null,
    scrollEl: null,
    startContentX: 0,
    startContentY: 0,
    currentClientX: 0,
    currentClientY: 0,
    additive: false,
    baseSelected: new Set(),
    autoScrollRaf: null,
  });

  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const selectionModeRef = useRef(selectionMode);
  selectionModeRef.current = selectionMode;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Close context menu on outside click, Single-Escape, or scroll
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onEsc = (e: Event) => {
      e.preventDefault();
      close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('wpp:single-escape', onEsc);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('wpp:single-escape', onEsc);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  // Global keyboard shortcuts on Home: Ctrl+A (Select All), Single-Escape (Exit Selection Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        if (itemsRef.current.length === 0) return;
        e.preventDefault();
        onSelectionChange(new Set(itemsRef.current.map((i) => i.id)), true);
      }
    };
    const onEsc = (e: Event) => {
      if (e.defaultPrevented || !selectionModeRef.current) return;
      e.preventDefault();
      onSelectionChange(new Set(), false);
      anchorIndexRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wpp:single-escape', onEsc);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wpp:single-escape', onEsc);
    };
  }, [onSelectionChange]);

  // Marquee drag box: scroll-anchored start, auto-scroll outside edges, instant touch selection (Windows Explorer feel)
  useEffect(() => {
    const TOP_EDGE_SCROLL_ZONE_PX = 68;
    const EDGE_SCROLL_ZONE_PX = 28;

    const updateMarquee = () => {
      const m = marqueeRef.current;
      if (!m.active || !m.started) return;

      const scrollEl = m.scrollEl;
      const scrollRect = scrollEl
        ? scrollEl.getBoundingClientRect()
        : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };

      const anchorClientX = scrollEl
        ? m.startContentX - scrollEl.scrollLeft + scrollRect.left
        : m.startContentX;
      const anchorClientY = scrollEl
        ? m.startContentY - scrollEl.scrollTop + scrollRect.top
        : m.startContentY;

      const left = Math.min(anchorClientX, m.currentClientX);
      const top = Math.min(anchorClientY, m.currentClientY);
      const right = Math.max(anchorClientX, m.currentClientX);
      const bottom = Math.max(anchorClientY, m.currentClientY);

      // Keep true unclamped geometry inside portaled .marquee-clip-layer (top: 0)
      // so dragging past window edges clips naturally off-screen with smooth top fade.
      setMarqueeRect({
        left,
        top,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      });

      const container = pageRef.current;
      if (!container) return;

      const next = m.additive ? new Set(m.baseSelected) : new Set<string>();
      const cards = container.querySelectorAll<HTMLElement>('[data-card-id]');
      cards.forEach((el) => {
        const r = el.getBoundingClientRect();
        const interW = Math.min(r.right, right) - Math.max(r.left, left);
        const interH = Math.min(r.bottom, bottom) - Math.max(r.top, top);
        const id = el.dataset.cardId;
        if (!id || interW <= 0 || interH <= 0) return;
        if (m.additive && m.baseSelected.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
      });

      onSelectionChange(next, true);
    };

    const stopAutoScroll = () => {
      const m = marqueeRef.current;
      if (m.autoScrollRaf !== null) {
        window.cancelAnimationFrame(m.autoScrollRaf);
        m.autoScrollRaf = null;
      }
    };

    const runAutoScroll = () => {
      const m = marqueeRef.current;
      if (!m.active || !m.started || !m.scrollEl) {
        m.autoScrollRaf = null;
        return;
      }
      const sr = m.scrollEl.getBoundingClientRect();
      let delta = 0;
      if (m.currentClientY < sr.top + TOP_EDGE_SCROLL_ZONE_PX) {
        const dist = sr.top + TOP_EDGE_SCROLL_ZONE_PX - m.currentClientY;
        delta = -Math.min(22, Math.max(3, Math.round(dist * 0.24)));
      } else if (m.currentClientY > sr.bottom - EDGE_SCROLL_ZONE_PX) {
        const dist = m.currentClientY - (sr.bottom - EDGE_SCROLL_ZONE_PX);
        delta = Math.min(22, Math.max(3, Math.round(dist * 0.24)));
      }
      if (delta !== 0) {
        const prev = m.scrollEl.scrollTop;
        m.scrollEl.scrollTop = prev + delta;
        if (m.scrollEl.scrollTop !== prev) {
          updateMarquee();
        }
        m.autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      } else {
        m.autoScrollRaf = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const m = marqueeRef.current;
      if (!m.active) return;

      m.currentClientX = e.clientX;
      m.currentClientY = e.clientY;

      if (!m.started) {
        const sr = m.scrollEl
          ? m.scrollEl.getBoundingClientRect()
          : { left: 0, top: 0 };
        const anchorX = m.scrollEl
          ? m.startContentX - m.scrollEl.scrollLeft + sr.left
          : m.startContentX;
        const anchorY = m.scrollEl
          ? m.startContentY - m.scrollEl.scrollTop + sr.top
          : m.startContentY;
        const threshold = m.fromCard && !m.wasInSelectionMode ? 12 : 7;
        if (Math.hypot(e.clientX - anchorX, e.clientY - anchorY) < threshold) return;
        m.started = true;
        suppressNextClickRef.current = true;
        // Capture pointer so dragging outside the window still tracks mouse & auto-scrolls smoothly
        if (m.scrollEl && m.pointerId !== null) {
          try {
            m.scrollEl.setPointerCapture(m.pointerId);
            m.captureEl = m.scrollEl;
          } catch {
            // Ignore capture errors on synthetic events
          }
        }
      }

      updateMarquee();
      if (m.autoScrollRaf === null && m.scrollEl) {
        const sr = m.scrollEl.getBoundingClientRect();
        if (
          m.currentClientY < sr.top + TOP_EDGE_SCROLL_ZONE_PX ||
          m.currentClientY > sr.bottom - EDGE_SCROLL_ZONE_PX
        ) {
          m.autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
        }
      }
    };

    const onScroll = () => {
      if (marqueeRef.current.active && marqueeRef.current.started) {
        updateMarquee();
      }
    };

    const onPointerUp = () => {
      const m = marqueeRef.current;
      if (!m.active) return;
      const wasDragging = m.started;
      const wasSelecting = m.wasInSelectionMode;
      stopAutoScroll();
      if (m.captureEl && m.pointerId !== null) {
        try {
          if (m.captureEl.hasPointerCapture(m.pointerId)) {
            m.captureEl.releasePointerCapture(m.pointerId);
          }
        } catch {}
      }
      m.active = false;
      m.started = false;
      m.fromCard = false;
      m.pointerId = null;
      m.captureEl = null;
      m.scrollEl = null;
      setMarqueeRect(null);
      if (wasDragging) {
        if (!wasSelecting && selectedIdsRef.current.size === 0) {
          onSelectionChange(new Set(), false);
        }
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 40);
      }
    };

    const onScrollAreaPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || itemsRef.current.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const scrollEl = pageRef.current?.closest('.scroll-area') as HTMLElement | null;
      if (!scrollEl || !scrollEl.contains(target)) return;
      if (target.closest('.batch-bar, .context-menu, button, input')) return;
      const onCard = Boolean(target.closest('[data-card-id]'));

      const sr = scrollEl.getBoundingClientRect();

      // Ignore clicks on the native vertical scrollbar track on the far right edge
      if (e.clientX >= sr.left + scrollEl.clientWidth) return;

      suppressNextClickRef.current = false;
      marqueeRef.current = {
        active: true,
        started: false,
        fromCard: onCard,
        wasInSelectionMode: selectionModeRef.current,
        pointerId: e.pointerId,
        captureEl: null,
        scrollEl,
        startContentX: e.clientX - sr.left + scrollEl.scrollLeft,
        startContentY: e.clientY - sr.top + scrollEl.scrollTop,
        currentClientX: e.clientX,
        currentClientY: e.clientY,
        additive: e.ctrlKey || e.metaKey,
        baseSelected: new Set(selectedIdsRef.current),
        autoScrollRaf: null,
      };
    };

    // Bind pointerdown on window (checking scrollEl.contains dynamically) so marquee still works
    // even if HomePage first mounted in the empty state (e.g. during initial scan or when all items were hidden).
    window.addEventListener('pointerdown', onScrollAreaPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', onPointerUp);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      stopAutoScroll();
      window.removeEventListener('pointerdown', onScrollAreaPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onPointerUp);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onSelectionChange]);

  const handleHomePointerDown = () => {
    // Handled at .scroll-area level so left/right/top/bottom empty margins all support marquee drag
  };

  const handleCardLongPress = useCallback(
    (item: MediaItem, index: number) => {
      // Cancel armed marquee so slight post-long-press hand movement never starts a drag box
      const m = marqueeRef.current;
      if (m.autoScrollRaf !== null) {
        window.cancelAnimationFrame(m.autoScrollRaf);
        m.autoScrollRaf = null;
      }
      m.active = false;
      m.started = false;
      m.fromCard = false;
      m.scrollEl = null;
      setMarqueeRect(null);

      const next = new Set(selectedIdsRef.current);
      next.add(item.id);
      anchorIndexRef.current = index;
      onSelectionChange(next, true);
    },
    [onSelectionChange]
  );

  const handleCardClick = useCallback(
    (item: MediaItem, index: number, e: React.MouseEvent) => {
      if (suppressNextClickRef.current) return;

      const isCtrl = e.ctrlKey || e.metaKey;
      const isShift = e.shiftKey;

      if (selectionModeRef.current || isCtrl || isShift) {
        const currentList = itemsRef.current;
        if (isShift && anchorIndexRef.current !== null) {
          const start = Math.min(anchorIndexRef.current, index);
          const end = Math.max(anchorIndexRef.current, index);
          const next = isCtrl ? new Set(selectedIdsRef.current) : new Set<string>();
          for (let i = start; i <= end; i++) {
            if (currentList[i]) next.add(currentList[i].id);
          }
          onSelectionChange(next, true);
        } else {
          const next = new Set(selectedIdsRef.current);
          if (next.has(item.id)) {
            next.delete(item.id);
          } else {
            next.add(item.id);
          }
          anchorIndexRef.current = index;
          onSelectionChange(next, true);
        }
        return;
      }

      onSelect(item);
    },
    [onSelect, onSelectionChange]
  );

  const handleCardContextMenu = useCallback((item: MediaItem, e: React.MouseEvent) => {
    const menuW = 228;
    const menuH = 220;
    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuW - 12));
    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - menuH - 12));
    setContextMenu({ item, x, y });
  }, []);

  if (items.length === 0) {
    if (!hasInitialScan) {
      return <div ref={pageRef} className="home-page" />;
    }
    const isSearching = searchQuery.trim().length > 0;
    const hiddenByFilter = !isSearching && totalInTab > 0;

    return (
      <div ref={pageRef} className="home-page">
        <div className="empty-state">
          <Card3D
            maxTilt={8.5}
            hoverScale={1.018}
            glareOpacity={0.42}
            className="empty-card glass-surface"
          >
            <div className="empty-icon-box">
              {isSearching ? (
                <Search size={24} strokeWidth={1.8} />
              ) : activeTab === 'video' ? (
                <Film size={24} strokeWidth={1.8} />
              ) : (
                <ImageIcon size={24} strokeWidth={1.8} />
              )}
            </div>
            <div className="empty-title">
              {isSearching
                ? messages.noResults
                : activeTab === 'video'
                ? messages.emptyVideos
                : messages.emptyImages}
            </div>
            <div className="empty-actions">
              {isSearching ? (
                <button
                  type="button"
                  className="pill-btn pill-btn--accent"
                  onClick={onOpenWorkshopSearch}
                >
                  <span className="inline-label-icon">
                    <ExternalLink size={15} strokeWidth={2} />
                  </span>
                  <span>{messages.searchInWorkshop}</span>
                </button>
              ) : hiddenByFilter ? (
                <button
                  type="button"
                  className="pill-btn pill-btn--accent"
                  onClick={onShowAllFilter}
                >
                  <span>{messages.filterAll}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="pill-btn pill-btn--accent"
                  onClick={onAddFolder}
                >
                  <span className="inline-label-icon">
                    <FolderPlus size={15} strokeWidth={2} />
                  </span>
                  <span>{messages.addFolder}</span>
                </button>
              )}
              {!isSearching && (
                <button type="button" className="pill-btn" onClick={onRefresh}>
                  <span className="inline-label-icon">
                    <RefreshCw size={15} strokeWidth={2} />
                  </span>
                  <span>{messages.refresh}</span>
                </button>
              )}
            </div>
          </Card3D>
          {!isSearching && !hiddenByFilter && (
            <div className="empty-workshop-hint">
              <span>{messages.emptyWorkshopPrefix}</span>
              <button
                type="button"
                className="home-footer-link"
                onClick={onOpenWorkshopSearch}
              >
                {messages.gridFooterWorkshop}
              </button>
              {messages.emptyWorkshopSuffix && <span>{messages.emptyWorkshopSuffix}</span>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={pageRef}
      className={`home-page${selectionMode ? ' is-selection-mode' : ''}`}
      onPointerDown={handleHomePointerDown}
    >
      <div
        ref={gridRef}
        className="media-grid"
        key={activeTab}
        style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
      >
        {items.map((item, idx) => (
          <MediaCardItem
            key={item.id}
            item={item}
            index={idx}
            selectionMode={selectionMode}
            isSelected={selectedIds.has(item.id)}
            isHidden={hiddenIdsSet.has(item.id)}
            hiddenBadgeText={messages.hiddenBadge}
            marqueeActive={Boolean(marqueeRect)}
            onCardClick={handleCardClick}
            onCardLongPress={handleCardLongPress}
            onCardContextMenu={handleCardContextMenu}
          />
        ))}
      </div>

      <div className="home-grid-footer">
        <span>{messages.gridFooterPrefix}</span>
        <button
          type="button"
          className="home-footer-link"
          onClick={onOpenWorkshopSearch}
        >
          {messages.gridFooterWorkshop}
        </button>
        {messages.gridFooterSuffix && <span>{messages.gridFooterSuffix}</span>}
      </div>

      {/* Portaled overlays (kept outside .scroll-area so top fade mask never clips context menus or marquee) */}
      {createPortal(
        <>
          {marqueeRect && (
            <div className="marquee-clip-layer" aria-hidden="true">
              <div
                className="marquee-selection-box"
                style={{
                  left: marqueeRect.left,
                  top: marqueeRect.top,
                  width: marqueeRect.width,
                  height: marqueeRect.height,
                }}
              />
            </div>
          )}

          {/* Multi-Select Floating Batch Bar */}
          {selectionMode && (() => {
            const selArr = Array.from(selectedIds);
            const hasHiddenSelected = selArr.some((id) => hiddenIdsSet.has(id));
            const hasVisibleSelected = selArr.some((id) => !hiddenIdsSet.has(id));
            return (
            <div className="batch-bar glass-floating" onPointerDown={(e) => e.stopPropagation()}>
              <span className="batch-bar-count">
                {messages.selectedPrefix} <strong>{selectedIds.size}</strong>
                {messages.selectedSuffix ? ` ${messages.selectedSuffix}` : ''}
              </span>
              {hasHiddenSelected && (
                <button
                  type="button"
                  className="pill-btn"
                  disabled={selectedIds.size === 0}
                  onClick={onUnhideSelected}
                >
                  <span className="inline-label-icon">
                    <Eye size={14} strokeWidth={2} />
                  </span>
                  <span>{messages.unhideSelected}</span>
                </button>
              )}
              {(hasVisibleSelected || selectedIds.size === 0) && (
                <button
                  type="button"
                  className="pill-btn"
                  disabled={selectedIds.size === 0}
                  onClick={onHideSelected}
                >
                  <span className="inline-label-icon">
                    <EyeOff size={14} strokeWidth={2} />
                  </span>
                  <span>{messages.hideSelected}</span>
                </button>
              )}
              <button
                type="button"
                className="pill-btn pill-btn--accent"
                disabled={selectedIds.size === 0}
                onClick={onExportSelected}
              >
                <span className="inline-label-icon">
                  <Download size={14} strokeWidth={2} />
                </span>
                <span>{messages.exportSelected}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  onSelectionChange(new Set(), false);
                  anchorIndexRef.current = null;
                }}
                aria-label={messages.cancel}
              >
                <X size={15} strokeWidth={2} />
              </button>
            </div>
            );
          })()}

          {/* Right-Click Context Menu */}
          {contextMenu && (
            <div
              className="context-menu glass-floating"
              style={{ left: contextMenu.x, top: contextMenu.y }}
              role="menu"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="popover-item"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  onOpenDetails(target);
                }}
              >
                <Info size={14} strokeWidth={2} />
                <span>{messages.details}</span>
              </button>

              <button
                type="button"
                className="popover-item"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  onSaveAs(target);
                }}
              >
                <Download size={14} strokeWidth={2} />
                <span>{messages.saveAs}</span>
              </button>

              <div className="popover-divider" />

              {contextMenu.item.source === 'workshop' && (
                <button
                  type="button"
                  className="popover-item"
                  onClick={() => {
                    const target = contextMenu.item;
                    setContextMenu(null);
                    onApplyWallpaperEngine(target);
                  }}
                >
                  <MonitorPlay size={14} strokeWidth={2} />
                  <span>{messages.applyInWe}</span>
                </button>
              )}

              {contextMenu.item.workshopId && (
                <button
                  type="button"
                  className="popover-item"
                  onClick={() => {
                    const target = contextMenu.item;
                    setContextMenu(null);
                    onOpenSteam(target);
                  }}
                >
                  <ExternalLink size={14} strokeWidth={2} />
                  <span>{messages.openInSteam}</span>
                </button>
              )}

              <button
                type="button"
                className="popover-item"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  onOpenExplorer(target);
                }}
              >
                <FolderOpen size={14} strokeWidth={2} />
                <span>{messages.openInExplorer}</span>
              </button>

              <div className="popover-divider" />

              <button
                type="button"
                className="popover-item"
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  if (hiddenIdsSet.has(target.id)) {
                    onUnhideItem(target);
                  } else {
                    onHideItem(target);
                  }
                }}
              >
                {hiddenIdsSet.has(contextMenu.item.id) ? (
                  <>
                    <Eye size={14} strokeWidth={2} />
                    <span>{messages.unhideItem}</span>
                  </>
                ) : (
                  <>
                    <EyeOff size={14} strokeWidth={2} />
                    <span>{messages.hideItem}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </>,
        document.body
      )}
    </div>
  );
};
