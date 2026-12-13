import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronLeft,
  Eye,
  Film,
  Filter,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  PictureInPicture2,
  Pin,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { CapsuleTabs } from './CapsuleTabs';
import { Messages } from '../i18n/strings';
import { ContentFilter, MediaKind, SettingsTab, SortBy, SortOrder } from '../types';
import appIconUrl from '../assets/app-icon.png';

export type AppRoute = 'home' | 'player' | 'theme';

const SORT_HOVER_OPEN_DELAY_MS = 280;
const SORT_HOVER_CLOSE_DELAY_MS = 180;

interface TitleBarProps {
  route: AppRoute;
  isLocked: boolean;
  isOnboarding: boolean;
  activeTab: MediaKind;
  onTabChange: (tab: MediaKind) => void;
  settingsTab: SettingsTab;
  onSettingsTabChange: (tab: SettingsTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSortByChange: (by: SortBy) => void;
  onSortOrderChange: (order: SortOrder) => void;
  contentFilter: ContentFilter;
  onContentFilterChange: (filter: ContentFilter) => void;
  showHidden: boolean;
  onShowHiddenChange: (show: boolean) => void;
  selectionMode: boolean;
  allSelected: boolean;
  onToggleSelectAll: () => void;
  onOpenTheme: () => void;
  onOpenPlayerDetails?: () => void;
  onEnterMiniPlayer?: () => void;
  alwaysOnTop: boolean;
  onToggleAlwaysOnTop: () => void;
  onBack: () => void;
  onRefresh: () => void;
  isScanning: boolean;
  playerTitle?: string;
  isMaximized: boolean;
  messages: Messages;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  route,
  isLocked,
  isOnboarding,
  activeTab,
  onTabChange,
  settingsTab,
  onSettingsTabChange,
  searchQuery,
  onSearchChange,
  sortBy,
  sortOrder,
  onSortByChange,
  onSortOrderChange,
  contentFilter,
  onContentFilterChange,
  showHidden,
  onShowHiddenChange,
  selectionMode,
  allSelected,
  onToggleSelectAll,
  onOpenTheme,
  onOpenPlayerDetails,
  onEnterMiniPlayer,
  alwaysOnTop,
  onToggleAlwaysOnTop,
  onBack,
  onRefresh,
  isScanning,
  playerTitle,
  isMaximized,
  messages,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const isComposingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isComposingRef.current) {
      setSearchDraft(searchQuery);
    }
  }, [searchQuery]);

  const keepInputEndVisible = () => {
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
        el.scrollLeft = el.scrollWidth;
      }
    });
  };
  const sortWrapRef = useRef<HTMLDivElement>(null);
  const sortOpenTimerRef = useRef<number | null>(null);
  const sortCloseTimerRef = useRef<number | null>(null);
  const sortOpenedByHoverRef = useRef(false);

  useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    if (route !== 'home') {
      setSearchOpen(false);
      setSortOpen(false);
    }
  }, [route]);

  useEffect(() => {
    if (selectionMode) {
      setSortOpen(false);
    }
  }, [selectionMode]);

  useEffect(() => {
    if (!sortOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortWrapRef.current && !sortWrapRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [sortOpen]);

  useEffect(() => {
    return () => {
      if (sortOpenTimerRef.current !== null) {
        window.clearTimeout(sortOpenTimerRef.current);
      }
      if (sortCloseTimerRef.current !== null) {
        window.clearTimeout(sortCloseTimerRef.current);
      }
    };
  }, []);

  const cancelSortTimers = () => {
    if (sortOpenTimerRef.current !== null) {
      window.clearTimeout(sortOpenTimerRef.current);
      sortOpenTimerRef.current = null;
    }
    if (sortCloseTimerRef.current !== null) {
      window.clearTimeout(sortCloseTimerRef.current);
      sortCloseTimerRef.current = null;
    }
  };

  const showSearchBox = searchOpen || searchQuery.length > 0 || searchDraft.length > 0;
  const hideChromeControls = isLocked || isOnboarding;
  const showSafe = contentFilter === 'all' || contentFilter === 'safe';
  const showAdult = contentFilter === 'all' || contentFilter === 'adult';

  const handleToggleSafe = () => {
    if (contentFilter === 'all') onContentFilterChange('adult');
    else if (contentFilter === 'adult') onContentFilterChange('all');
    else onContentFilterChange('adult'); // Keep at least one filter checked
  };

  const handleToggleAdult = () => {
    if (contentFilter === 'all') onContentFilterChange('safe');
    else if (contentFilter === 'safe') onContentFilterChange('all');
    else onContentFilterChange('safe'); // Keep at least one filter checked
  };

  const scheduleOpenSortMenu = () => {
    if (sortCloseTimerRef.current !== null) {
      window.clearTimeout(sortCloseTimerRef.current);
      sortCloseTimerRef.current = null;
    }
    if (sortOpen || sortOpenTimerRef.current !== null) return;
    sortOpenTimerRef.current = window.setTimeout(() => {
      sortOpenTimerRef.current = null;
      sortOpenedByHoverRef.current = true;
      setSortOpen(true);
    }, SORT_HOVER_OPEN_DELAY_MS);
  };

  const scheduleCloseSortMenu = () => {
    if (sortOpenTimerRef.current !== null) {
      window.clearTimeout(sortOpenTimerRef.current);
      sortOpenTimerRef.current = null;
    }
    if (sortCloseTimerRef.current !== null) {
      window.clearTimeout(sortCloseTimerRef.current);
    }
    sortCloseTimerRef.current = window.setTimeout(() => {
      sortOpenedByHoverRef.current = false;
      setSortOpen(false);
      sortCloseTimerRef.current = null;
    }, SORT_HOVER_CLOSE_DELAY_MS);
  };

  return (
    <header className="titlebar">
      <div className="titlebar-left">
        {hideChromeControls || route === 'home' ? (
          <div className="brand-mark">
            <img
              src={appIconUrl}
              alt="Wallpaper++"
              className="brand-icon"
              draggable={false}
            />
            <span className="brand-title">Wallpaper++</span>
          </div>
        ) : (
          <button
            type="button"
            className="pill-btn no-drag"
            onClick={onBack}
            aria-label={messages.back}
          >
            <span className="inline-label-icon">
              <ChevronLeft size={16} strokeWidth={2.2} />
            </span>
            <span>{messages.back}</span>
          </button>
        )}
      </div>

      <div className="titlebar-center">
        {!hideChromeControls && route === 'home' && (
          <div className="no-drag" data-tour="tabs">
            <CapsuleTabs
              value={activeTab}
              onChange={(val) => onTabChange(val)}
              options={[
                {
                  value: 'video',
                  label: messages.videos,
                  icon: <Film size={15} strokeWidth={2} />,
                },
                {
                  value: 'image',
                  label: messages.images,
                  icon: <ImageIcon size={15} strokeWidth={2} />,
                },
              ]}
            />
          </div>
        )}
        {!hideChromeControls && route === 'theme' && (
          <div className="no-drag">
            <CapsuleTabs<SettingsTab>
              value={settingsTab}
              onChange={(val) => onSettingsTabChange(val)}
              options={[
                {
                  value: 'general',
                  label: messages.general,
                  icon: <SlidersHorizontal size={14} strokeWidth={2} />,
                },
                {
                  value: 'desktop',
                  label: messages.desktop,
                  icon: <LayoutGrid size={14} strokeWidth={2} />,
                },
                {
                  value: 'presets',
                  label: messages.presets,
                  icon: <Palette size={14} strokeWidth={2} />,
                },
              ]}
            />
          </div>
        )}
        {!hideChromeControls && route === 'player' && playerTitle && (
          <span
            className="brand-title"
            style={{
              maxWidth: '42vw',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {playerTitle}
          </span>
        )}
      </div>

      <div className="titlebar-right">
        {!hideChromeControls && route === 'home' && (
          <>
            <div
              className={`search-pill no-drag${showSearchBox ? ' is-open' : ''}`}
              data-tooltip={showSearchBox ? undefined : messages.search}
              data-tour="search"
            >
              <button
                type="button"
                className="search-pill-trigger"
                onClick={() => {
                  if (showSearchBox) {
                    inputRef.current?.focus();
                  } else {
                    setSearchOpen(true);
                  }
                }}
                aria-label={messages.search}
              >
                <Search size={15} strokeWidth={2} />
              </button>
              {showSearchBox && (
                <>
                  <input
                    ref={inputRef}
                    type="text"
                    className="search-pill-input"
                    value={searchDraft}
                    placeholder={messages.search}
                    onCompositionStart={() => {
                      isComposingRef.current = true;
                    }}
                    onCompositionUpdate={() => {
                      keepInputEndVisible();
                    }}
                    onCompositionEnd={(e) => {
                      isComposingRef.current = false;
                      const val = e.currentTarget.value;
                      setSearchDraft(val);
                      onSearchChange(val);
                      keepInputEndVisible();
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchDraft(val);
                      if (!isComposingRef.current) {
                        onSearchChange(val);
                      }
                      keepInputEndVisible();
                    }}
                    onBlur={() => {
                      if (!searchDraft.trim() && !searchQuery.trim()) setSearchOpen(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && !isComposingRef.current) {
                        setSearchDraft('');
                        onSearchChange('');
                        setSearchOpen(false);
                      }
                    }}
                  />
                  {(searchDraft || searchQuery) && (
                    <button
                      type="button"
                      className="search-pill-clear"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        isComposingRef.current = false;
                        setSearchDraft('');
                        onSearchChange('');
                        inputRef.current?.focus();
                      }}
                      aria-label={messages.clear}
                    >
                      <X size={13} strokeWidth={2.2} />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Sort Button (morphs automatically into Select All when multi-select mode is active) */}
            {selectionMode ? (
              <button
                type="button"
                className={`pill-btn no-drag${allSelected ? ' pill-btn--accent' : ''}`}
                onClick={onToggleSelectAll}
                aria-label={allSelected ? messages.deselectAll : messages.selectAll}
              >
                <span className="inline-label-icon">
                  {allSelected ? (
                    <CheckSquare size={14} strokeWidth={2.1} />
                  ) : (
                    <Square size={14} strokeWidth={2.1} />
                  )}
                </span>
                <span>{allSelected ? messages.deselectAll : messages.selectAll}</span>
              </button>
            ) : (
              <div
                ref={sortWrapRef}
                className="sort-menu-wrap no-drag"
                onMouseEnter={scheduleOpenSortMenu}
                onMouseLeave={scheduleCloseSortMenu}
              >
                <button
                  type="button"
                  className="icon-btn"
                  data-tour="filter"
                  onClick={() => {
                    cancelSortTimers();
                    if (sortOpen && sortOpenedByHoverRef.current) {
                      sortOpenedByHoverRef.current = false;
                      return;
                    }
                    sortOpenedByHoverRef.current = false;
                    setSortOpen((v) => !v);
                  }}
                  aria-label={messages.filter}
                  aria-expanded={sortOpen}
                >
                  <Filter size={15} strokeWidth={2} />
                </button>

                <div
                  className={`sort-popover glass-floating${sortOpen ? ' is-open' : ''}`}
                  role="menu"
                >
                  <button
                    type="button"
                    className={`popover-item${sortOrder === 'asc' ? ' is-selected' : ''}`}
                    onClick={() => onSortOrderChange('asc')}
                  >
                    <ArrowUp size={14} strokeWidth={2} />
                    <span>{messages.sortAsc}</span>
                    {sortOrder === 'asc' && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>
                  <button
                    type="button"
                    className={`popover-item${sortOrder === 'desc' ? ' is-selected' : ''}`}
                    onClick={() => onSortOrderChange('desc')}
                  >
                    <ArrowDown size={14} strokeWidth={2} />
                    <span>{messages.sortDesc}</span>
                    {sortOrder === 'desc' && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>

                  <div className="popover-divider" />

                  <button
                    type="button"
                    className={`popover-item${sortBy === 'recent' ? ' is-selected' : ''}`}
                    onClick={() => onSortByChange('recent')}
                  >
                    <span>{messages.sortRecent}</span>
                    {sortBy === 'recent' && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>
                  <button
                    type="button"
                    className={`popover-item${sortBy === 'name' ? ' is-selected' : ''}`}
                    onClick={() => onSortByChange('name')}
                  >
                    <span>{messages.sortName}</span>
                    {sortBy === 'name' && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>
                  <button
                    type="button"
                    className={`popover-item${sortBy === 'date' ? ' is-selected' : ''}`}
                    onClick={() => onSortByChange('date')}
                  >
                    <span>{messages.sortDate}</span>
                    {sortBy === 'date' && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>

                  <div className="popover-divider" />

                  <button
                    type="button"
                    className={`popover-item${showSafe ? ' is-selected' : ''}`}
                    onClick={handleToggleSafe}
                  >
                    <span>{messages.filterSafe}</span>
                    {showSafe && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>
                  <button
                    type="button"
                    className={`popover-item${showAdult ? ' is-selected' : ''}`}
                    onClick={handleToggleAdult}
                  >
                    <span>{messages.filterAdult}</span>
                    {showAdult && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>

                  <div className="popover-divider" />

                  <button
                    type="button"
                    className={`popover-item${showHidden ? ' is-selected' : ''}`}
                    onClick={() => onShowHiddenChange(!showHidden)}
                  >
                    <Eye size={14} strokeWidth={2} />
                    <span>{messages.showHidden}</span>
                    {showHidden && <Check size={13} strokeWidth={2.5} className="popover-check" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              className="icon-btn no-drag"
              data-tour="refresh"
              onClick={onRefresh}
              data-tooltip={messages.refresh}
              aria-label={messages.refresh}
            >
              <RefreshCw
                size={16}
                strokeWidth={2}
                style={{
                  transform: isScanning ? 'rotate(360deg)' : 'none',
                  transition: isScanning ? 'transform 700ms linear' : 'none',
                }}
              />
            </button>
            <button
              type="button"
              className="pill-btn no-drag"
              data-tour="settings"
              onClick={onOpenTheme}
              aria-label={messages.theme}
            >
              <span className="inline-label-icon">
                <Settings size={15} strokeWidth={2} />
              </span>
              <span>{messages.theme}</span>
            </button>
            <div className="win-divider" />
          </>
        )}

        {!hideChromeControls && route === 'player' && (
          <>
            {onOpenPlayerDetails && (
              <button
                type="button"
                className="icon-btn no-drag"
                onClick={onOpenPlayerDetails}
                data-tooltip={messages.details}
                aria-label={messages.details}
              >
                <Info size={16} strokeWidth={2} />
              </button>
            )}
            {onEnterMiniPlayer && (
              <button
                type="button"
                className="icon-btn no-drag"
                onClick={onEnterMiniPlayer}
                data-tooltip={messages.miniPlayer}
                aria-label={messages.miniPlayer}
              >
                <PictureInPicture2 size={16} strokeWidth={2} />
              </button>
            )}
            <button
              type="button"
              className={`icon-btn no-drag${alwaysOnTop ? ' is-pinned' : ''}`}
              onClick={onToggleAlwaysOnTop}
              data-tooltip={alwaysOnTop ? messages.unpinWindow : messages.pinWindow}
              aria-label={alwaysOnTop ? messages.unpinWindow : messages.pinWindow}
              aria-pressed={alwaysOnTop}
            >
              <Pin size={15} strokeWidth={2} />
            </button>
            <div className="win-divider" />
          </>
        )}

        <button
          type="button"
          className="icon-btn no-drag"
          onClick={() => window.wpp?.minimize()}
          aria-label="Minimize"
        >
          <Minus size={16} strokeWidth={2} />
        </button>
        {!isLocked && (
          <button
            type="button"
            className="icon-btn no-drag"
            onClick={() => window.wpp?.toggleMaximize()}
            aria-label="Maximize"
          >
            {isMaximized ? (
              <Minimize2 size={14} strokeWidth={2} />
            ) : (
              <Maximize2 size={14} strokeWidth={2} />
            )}
          </button>
        )}
        <button
          type="button"
          className="icon-btn icon-btn--close no-drag"
          onClick={() => window.wpp?.close()}
          aria-label="Close"
        >
          <X size={16} strokeWidth={2} />
        </button>
      </div>
    </header>
  );
};
