import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

interface BlurBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

interface TitlebarBlurLayerProps {
  enabled: boolean;
  pillBlurEnabled: boolean;
  shellRef: React.RefObject<HTMLDivElement | null>;
  scrollAreaRef: React.RefObject<HTMLElement | null>;
  scrollSyncRef: React.MutableRefObject<((scrollTop: number) => void) | null>;
  syncKey: string;
}

const TITLEBAR_PILL_SELECTOR =
  '.titlebar .capsule-tabs, .titlebar .pill-btn:not(.pill-btn--accent), .titlebar .search-pill.is-open';

const OVERLAY_BOX_SELECTOR =
  '.batch-bar, .context-menu, .sort-popover.is-open, .glass-select-menu, .app-toast';

function sanitizeCloneSubtree(cloneRoot: DocumentFragment, sourceRoot: HTMLElement): void {
  cloneRoot
    .querySelectorAll('.context-menu, .batch-bar, .sort-popover, .glass-select-menu, .app-toast')
    .forEach((el) => el.remove());

  // Replace <video> nodes with tiny static <canvas> snapshots (or neutral placeholders)
  // so the mirror NEVER spins up duplicate video decoders or consumes extra media RAM.
  const srcVideos = sourceRoot.querySelectorAll('video');
  const dstVideos = cloneRoot.querySelectorAll('video');
  dstVideos.forEach((dstVideo, idx) => {
    const srcVideo = srcVideos[idx];
    if (srcVideo && srcVideo.readyState >= 2 && srcVideo.videoWidth > 0 && srcVideo.videoHeight > 0) {
      const canvas = document.createElement('canvas');
      const maxW = 160;
      const scale = Math.min(1, maxW / srcVideo.videoWidth);
      canvas.width = Math.max(1, Math.round(srcVideo.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(srcVideo.videoHeight * scale));
      canvas.className = dstVideo.className;
      try {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(srcVideo, 0, 0, canvas.width, canvas.height);
        }
      } catch {
        // Fallback to blank canvas if tainted
      }
      dstVideo.replaceWith(canvas);
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = dstVideo.className;
      dstVideo.replaceWith(placeholder);
    }
  });

  const allEls = cloneRoot.querySelectorAll('*');
  allEls.forEach((el) => {
    if (el.hasAttribute('id')) el.removeAttribute('id');
    if (el.hasAttribute('for')) el.removeAttribute('for');
    if (el.hasAttribute('data-tour')) el.removeAttribute('data-tour');
    if (el.hasAttribute('aria-labelledby')) el.removeAttribute('aria-labelledby');
    if (el.hasAttribute('aria-describedby')) el.removeAttribute('aria-describedby');
    if (el.hasAttribute('tabindex')) el.removeAttribute('tabindex');
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'BUTTON') {
      el.setAttribute('tabindex', '-1');
    }
  });
}

function sameRectList(a: BlurBoxRect[], b: BlurBoxRect[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].x !== b[i].x ||
      a[i].y !== b[i].y ||
      a[i].w !== b[i].w ||
      a[i].h !== b[i].h ||
      a[i].r !== b[i].r
    ) {
      return false;
    }
  }
  return true;
}

export const TitlebarBlurLayer: React.FC<TitlebarBlurLayerProps> = ({
  enabled,
  pillBlurEnabled,
  shellRef,
  scrollAreaRef,
  scrollSyncRef,
  syncKey,
}) => {
  const progressiveWrapRef = useRef<HTMLDivElement>(null);
  const band1InnerRef = useRef<HTMLDivElement>(null);
  const band2InnerRef = useRef<HTMLDivElement>(null);
  const band3InnerRef = useRef<HTMLDivElement>(null);
  const band4InnerRef = useRef<HTMLDivElement>(null);
  const titlebarMirrorRef = useRef<HTMLDivElement>(null);
  const titlebarInnerRef = useRef<HTMLDivElement>(null);
  const overlayInnerRef = useRef<HTMLDivElement>(null);
  const topCutoutRectRef = useRef<SVGRectElement>(null);
  const scrollAlphaRef = useRef<number>(0);
  const [titlebarActive, setTitlebarActive] = useState(false);

  const [geom, setGeom] = useState<{
    w: number;
    h: number;
    scrollClientW: number;
    titlebarPills: BlurBoxRect[];
    overlayBoxes: BlurBoxRect[];
  }>({ w: 0, h: 0, scrollClientW: 0, titlebarPills: [], overlayBoxes: [] });

  const applyScrollPosition = useCallback((top: number) => {
    const transform = `translate3d(0, ${-top}px, 0)`;
    if (band1InnerRef.current) band1InnerRef.current.style.transform = transform;
    if (band2InnerRef.current) band2InnerRef.current.style.transform = transform;
    if (band3InnerRef.current) band3InnerRef.current.style.transform = transform;
    if (band4InnerRef.current) band4InnerRef.current.style.transform = transform;
    if (titlebarInnerRef.current) titlebarInnerRef.current.style.transform = transform;
    if (overlayInnerRef.current) overlayInnerRef.current.style.transform = transform;
    // Keep top progressive blur & pill blur hidden at scrollTop <= 4 so first-row cards (y=64px)
    // remain 100% razor sharp at rest and bright top-row GIFs NEVER flash halos into titlebar pills.
    // Smoothly engage full 4-stage progressive blur as scrollTop moves 4px -> 24px.
    const alpha = top <= 4 ? 0 : top >= 24 ? 1 : (top - 4) / 20;
    scrollAlphaRef.current = alpha;
    const alphaStr = alpha.toFixed(3);
    if (progressiveWrapRef.current) {
      progressiveWrapRef.current.style.opacity = alphaStr;
    }
    if (titlebarMirrorRef.current) {
      titlebarMirrorRef.current.style.opacity = alphaStr;
    }
    if (topCutoutRectRef.current) {
      topCutoutRectRef.current.setAttribute('opacity', alphaStr);
    }
    const nextActive = top > 4;
    setTitlebarActive((prev) => (prev === nextActive ? prev : nextActive));
  }, []);

  useEffect(() => {
    scrollSyncRef.current = enabled ? applyScrollPosition : null;
    return () => {
      if (scrollSyncRef.current === applyScrollPosition) {
        scrollSyncRef.current = null;
      }
    };
  }, [enabled, scrollSyncRef, applyScrollPosition]);

  const measureGeometry = useCallback(() => {
    const shell = shellRef.current;
    const scrollArea = scrollAreaRef.current;
    if (!shell || !scrollArea) return;

    const scrollRect = scrollArea.getBoundingClientRect();
    const w = Math.max(1, Math.round(scrollRect.width));
    const h = Math.max(1, Math.round(scrollRect.height));
    const scrollClientW = Math.max(1, scrollArea.clientWidth);

    const titlebarPills: BlurBoxRect[] = [];
    shell.querySelectorAll<HTMLElement>(TITLEBAR_PILL_SELECTOR).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      titlebarPills.push({
        x: Math.round((r.left - scrollRect.left) * 10) / 10,
        y: Math.round((r.top - scrollRect.top) * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        r: Math.round(Math.min(r.height / 2, r.width / 2) * 10) / 10,
      });
    });

    const overlayBoxes: BlurBoxRect[] = [];
    document.querySelectorAll<HTMLElement>(OVERLAY_BOX_SELECTOR).forEach((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') {
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return;
      const rawRad = parseFloat(cs.borderTopLeftRadius) || 14;
      const rad = Math.min(rawRad, r.width / 2, r.height / 2);
      overlayBoxes.push({
        x: Math.round((r.left - scrollRect.left) * 10) / 10,
        y: Math.round((r.top - scrollRect.top) * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        r: Math.round(rad * 10) / 10,
      });
    });

    setGeom((prev) => {
      if (
        prev.w === w &&
        prev.h === h &&
        prev.scrollClientW === scrollClientW &&
        sameRectList(prev.titlebarPills, titlebarPills) &&
        sameRectList(prev.overlayBoxes, overlayBoxes)
      ) {
        return prev;
      }
      return { w, h, scrollClientW, titlebarPills, overlayBoxes };
    });
  }, [shellRef, scrollAreaRef]);

  const syncMirrorDom = useCallback(() => {
    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) return;

    const buildCleanFragment = () => {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < scrollArea.childNodes.length; i += 1) {
        frag.appendChild(scrollArea.childNodes[i].cloneNode(true));
      }
      sanitizeCloneSubtree(frag, scrollArea);
      return frag;
    };

    if (band1InnerRef.current) {
      band1InnerRef.current.replaceChildren(buildCleanFragment());
    }
    if (band2InnerRef.current) {
      band2InnerRef.current.replaceChildren(buildCleanFragment());
    }
    if (band3InnerRef.current) {
      band3InnerRef.current.replaceChildren(buildCleanFragment());
    }
    if (band4InnerRef.current) {
      band4InnerRef.current.replaceChildren(buildCleanFragment());
    }
    if (titlebarInnerRef.current) {
      titlebarInnerRef.current.replaceChildren(buildCleanFragment());
    }
    if (overlayInnerRef.current) {
      overlayInnerRef.current.replaceChildren(buildCleanFragment());
    }
    applyScrollPosition(scrollArea.scrollTop);
  }, [scrollAreaRef, applyScrollPosition]);

  // Measure geometry & observe resize, titlebar transitions, and body portals (.batch-bar / .context-menu)
  useLayoutEffect(() => {
    if (!enabled) return;
    const shell = shellRef.current;
    const scrollArea = scrollAreaRef.current;
    if (!shell || !scrollArea) return;

    measureGeometry();
    applyScrollPosition(scrollArea.scrollTop);

    const ro = new ResizeObserver(() => {
      measureGeometry();
    });
    ro.observe(shell);
    ro.observe(scrollArea);
    const titlebar = shell.querySelector<HTMLElement>('.titlebar');
    if (titlebar) ro.observe(titlebar);

    let rafId: number | null = null;
    let stopAt = 0;
    const trackTransition = () => {
      measureGeometry();
      if (performance.now() < stopAt) {
        rafId = window.requestAnimationFrame(trackTransition);
      } else {
        rafId = null;
      }
    };
    const startTracking = (durationMs = 360) => {
      stopAt = Math.max(stopAt, performance.now() + durationMs);
      if (rafId === null) {
        rafId = window.requestAnimationFrame(trackTransition);
      }
    };

    const titlebarMo = titlebar
      ? new MutationObserver(() => {
          measureGeometry();
          startTracking(360);
        })
      : null;
    if (titlebar && titlebarMo) {
      titlebarMo.observe(titlebar, {
        attributes: true,
        attributeFilter: ['class', 'style'],
        childList: true,
        subtree: true,
      });
      titlebar.addEventListener('transitionrun', () => startTracking(360));
      titlebar.addEventListener('transitionend', measureGeometry);
    }

    // Watch document.body direct children for portaled .batch-bar, .context-menu, .glass-select-menu
    const bodyMo = new MutationObserver(() => {
      measureGeometry();
      startTracking(260);
    });
    bodyMo.observe(document.body, {
      childList: true,
      subtree: false,
    });

    // Watch .app-shell direct children for .app-toast mount/unmount
    const shellMo = new MutationObserver((records) => {
      for (const rec of records) {
        const nodes = [...Array.from(rec.addedNodes), ...Array.from(rec.removedNodes)];
        if (
          nodes.some(
            (n) =>
              n instanceof HTMLElement &&
              !n.classList.contains('overlay-blur-mirror') &&
              !n.classList.contains('titlebar-blur-mirror') &&
              !n.classList.contains('titlebar-progressive-blur')
          )
        ) {
          measureGeometry();
          startTracking(260);
          break;
        }
      }
    });
    shellMo.observe(shell, {
      childList: true,
      subtree: false,
    });

    // Track animated overlays (.app-toast, .batch-bar, .context-menu, .glass-select-menu)
    // even when syncKey re-runs useLayoutEffect simultaneously (e.g., hiding items + showing toast)
    if (document.querySelector(OVERLAY_BOX_SELECTOR)) {
      startTracking(320);
    }

    const onOverlayAnimEnd = () => {
      measureGeometry();
    };
    document.addEventListener('animationend', onOverlayAnimEnd, true);

    return () => {
      ro.disconnect();
      titlebarMo?.disconnect();
      bodyMo.disconnect();
      shellMo.disconnect();
      document.removeEventListener('animationend', onOverlayAnimEnd, true);
      if (titlebar) {
        titlebar.removeEventListener('transitionend', measureGeometry);
      }
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, shellRef, scrollAreaRef, measureGeometry, applyScrollPosition, syncKey]);

  // Sync mirror DOM when content changes (or when overlay blur layer mounts)
  const hasOverlay = pillBlurEnabled && geom.overlayBoxes.length > 0;
  useEffect(() => {
    if (!enabled) return;
    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) return;

    let timer: number | null = null;
    const scheduleSync = (delayMs: number) => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        syncMirrorDom();
        measureGeometry();
      }, delayMs);
    };

    syncMirrorDom();
    const settleTimer = window.setTimeout(() => {
      syncMirrorDom();
    }, 180);

    const mo = new MutationObserver(() => {
      scheduleSync(70);
    });
    mo.observe(scrollArea, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'src', 'data-checked', 'aria-checked'],
    });

    const onMediaLoaded = () => scheduleSync(80);
    scrollArea.addEventListener('load', onMediaLoaded, true);
    scrollArea.addEventListener('loadeddata', onMediaLoaded, true);

    return () => {
      mo.disconnect();
      scrollArea.removeEventListener('load', onMediaLoaded, true);
      scrollArea.removeEventListener('loadeddata', onMediaLoaded, true);
      if (timer !== null) window.clearTimeout(timer);
      window.clearTimeout(settleTimer);
    };
  }, [enabled, hasOverlay, scrollAreaRef, syncMirrorDom, measureGeometry, syncKey]);

  // Toggle SVG cutout mask on .scroll-area strictly when scrolling or any overlay blur is active
  const activeTitlebarCutouts = pillBlurEnabled && titlebarActive ? geom.titlebarPills : [];
  const activeOverlayBoxes = pillBlurEnabled ? geom.overlayBoxes : [];
  const hasAnyCutout =
    enabled &&
    geom.w > 0 &&
    geom.h > 0 &&
    (titlebarActive || activeOverlayBoxes.length > 0);

  useLayoutEffect(() => {
    const scrollArea = scrollAreaRef.current;
    if (scrollArea) {
      scrollArea.classList.toggle('has-pill-cutout-mask', hasAnyCutout);
    }
    document.documentElement.classList.toggle(
      'has-overlay-blur-mirror',
      enabled && activeOverlayBoxes.length > 0
    );
    const alphaStr = scrollAlphaRef.current.toFixed(3);
    if (topCutoutRectRef.current) {
      topCutoutRectRef.current.setAttribute('opacity', alphaStr);
    }
    if (progressiveWrapRef.current) {
      progressiveWrapRef.current.style.opacity = alphaStr;
    }
    if (titlebarMirrorRef.current) {
      titlebarMirrorRef.current.style.opacity = alphaStr;
    }
    if (hasOverlay && overlayInnerRef.current && overlayInnerRef.current.childNodes.length === 0) {
      syncMirrorDom();
    }
    return () => {
      scrollArea?.classList.remove('has-pill-cutout-mask');
      document.documentElement.classList.remove('has-overlay-blur-mirror');
    };
  }, [enabled, scrollAreaRef, hasAnyCutout, activeOverlayBoxes.length, hasOverlay, syncMirrorDom]);

  if (!enabled) return null;

  const allCutouts = [...activeTitlebarCutouts, ...activeOverlayBoxes];
  const maskWidth = Math.max(1, geom.w);
  const maskHeight = Math.max(1, geom.h);
  const blurStripWidth = Math.max(1, geom.scrollClientW || geom.w);
  const viewportWidthStyle =
    geom.scrollClientW > 0 ? { width: `${geom.scrollClientW}px` } : undefined;

  return (
    <>
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        style={{ position: 'fixed', pointerEvents: 'none', top: 0, left: 0 }}
      >
        <defs>
          {/* Smooth wide-tail sharp cutout (y=0..54px): pairs with the 12->7->3.5->1.2->0px
              4-stage progressive blur for zero horizontal shelf even on B&W manga art */}
          <linearGradient
            id="wpp-top-cutout-grad"
            x1="0"
            y1="0"
            x2="0"
            y2="54"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="black" stopOpacity="1" />
            <stop offset="37%" stopColor="black" stopOpacity="1" />
            <stop offset="52%" stopColor="black" stopOpacity="0.94" />
            <stop offset="67%" stopColor="black" stopOpacity="0.72" />
            <stop offset="81%" stopColor="black" stopOpacity="0.38" />
            <stop offset="93%" stopColor="black" stopOpacity="0.12" />
            <stop offset="100%" stopColor="black" stopOpacity="0" />
          </linearGradient>

          <mask
            id="wpp-scroll-cutout-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={maskWidth}
            height={maskHeight}
          >
            <rect x="0" y="0" width={maskWidth} height={maskHeight} fill="white" />
            <rect
              ref={topCutoutRectRef}
              x="0"
              y="0"
              width={blurStripWidth}
              height="54"
              fill="url(#wpp-top-cutout-grad)"
              opacity={scrollAlphaRef.current}
            />
            {allCutouts.map((p, idx) => (
              <rect
                key={idx}
                x={p.x + 0.75}
                y={p.y + 0.75}
                width={Math.max(0, p.w - 1.5)}
                height={Math.max(0, p.h - 1.5)}
                rx={Math.max(0, p.r - 0.75)}
                ry={Math.max(0, p.r - 0.75)}
                fill="black"
              />
            ))}
          </mask>

          <clipPath id="wpp-titlebar-pills-clip" clipPathUnits="userSpaceOnUse">
            {geom.titlebarPills.map((p, idx) => (
              <rect key={idx} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} ry={p.r} />
            ))}
          </clipPath>

          <clipPath id="wpp-overlay-blur-clip" clipPathUnits="userSpaceOnUse">
            {activeOverlayBoxes.map((p, idx) => (
              <rect key={idx} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} ry={p.r} />
            ))}
          </clipPath>
        </defs>
      </svg>

      {/* 4-stage ultra-fine optical progressive blur (18px -> 9.5px -> 4.5px -> 1.5px -> 0px at y=52px) */}
      <div
        ref={progressiveWrapRef}
        className="titlebar-progressive-blur"
        aria-hidden="true"
        style={{ opacity: scrollAlphaRef.current }}
      >
        <div className="titlebar-pblur-band titlebar-pblur-band--1">
          <div className="titlebar-blur-mirror-viewport" style={viewportWidthStyle}>
            <div ref={band1InnerRef} className="titlebar-blur-mirror-inner" />
          </div>
        </div>
        <div className="titlebar-pblur-band titlebar-pblur-band--2">
          <div className="titlebar-blur-mirror-viewport" style={viewportWidthStyle}>
            <div ref={band2InnerRef} className="titlebar-blur-mirror-inner" />
          </div>
        </div>
        <div className="titlebar-pblur-band titlebar-pblur-band--3">
          <div className="titlebar-blur-mirror-viewport" style={viewportWidthStyle}>
            <div ref={band3InnerRef} className="titlebar-blur-mirror-inner" />
          </div>
        </div>
        <div className="titlebar-pblur-band titlebar-pblur-band--4">
          <div className="titlebar-blur-mirror-viewport" style={viewportWidthStyle}>
            <div ref={band4InnerRef} className="titlebar-blur-mirror-inner" />
          </div>
        </div>
      </div>

      {pillBlurEnabled && (
        <div
          ref={titlebarMirrorRef}
          className="titlebar-blur-mirror"
          aria-hidden="true"
          style={{ opacity: scrollAlphaRef.current }}
        >
          <div className="titlebar-blur-mirror-viewport" style={viewportWidthStyle}>
            <div ref={titlebarInnerRef} className="titlebar-blur-mirror-inner" />
          </div>
        </div>
      )}

      {hasOverlay && (
        <div className="overlay-blur-mirror" aria-hidden="true">
          <div className="titlebar-blur-mirror-viewport" style={viewportWidthStyle}>
            <div ref={overlayInnerRef} className="titlebar-blur-mirror-inner" />
          </div>
        </div>
      )}
    </>
  );
};
