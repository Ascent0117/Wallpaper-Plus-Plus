import React, { useLayoutEffect, useRef, useState } from 'react';

export interface CapsuleOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

interface CapsuleTabsProps<T extends string> {
  options: CapsuleOption<T>[];
  value: T;
  onChange: (value: T, origin?: { x: number; y: number }) => void;
  compact?: boolean;
  className?: string;
}

export function CapsuleTabs<T extends string>({
  options,
  value,
  onChange,
  compact = false,
  className = '',
}: CapsuleTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [segWidth, setSegWidth] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startIdx: number;
    moved: boolean;
    liveIdx: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startIdx: activeIndex,
    moved: false,
    liveIdx: activeIndex,
  });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const innerWidth = el.clientWidth - 8; // 4px padding on each side
      setSegWidth(innerWidth / Math.max(1, options.length));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [options.length]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || segWidth <= 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not be capturable
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startIdx: activeIndex,
      moved: false,
      liveIdx: activeIndex,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st.active || e.pointerId !== st.pointerId || segWidth <= 0) return;

    const dx = e.clientX - st.startX;
    if (!st.moved && Math.abs(dx) >= 6) {
      st.moved = true;
    }

    if (!st.moved) return;

    const maxIdx = options.length - 1;
    let raw = st.startIdx + dx / segWidth;

    // Asymptotic Apple rubber-band: allows a subtle <= 5px tactile nudge past the boundary,
    // never letting the pill escape far outside the track regardless of drag distance.
    const maxOvershootIdx = Math.min(0.08, 5 / Math.max(1, segWidth));
    if (raw < 0) {
      raw = -Math.tanh(Math.abs(raw) * 1.6) * maxOvershootIdx;
    } else if (raw > maxIdx) {
      raw = maxIdx + Math.tanh((raw - maxIdx) * 1.6) * maxOvershootIdx;
    }

    st.liveIdx = raw;
    setDragIndex(raw);
  };

  const handlePointerFinish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const st = dragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    st.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Released already
    }

    const rect = containerRef.current?.getBoundingClientRect();
    const maxIdx = options.length - 1;

    if (st.moved) {
      setDragIndex(null);
      if (cancelled) return;
      const targetIdx = Math.max(0, Math.min(maxIdx, Math.round(st.liveIdx)));
      const next = options[targetIdx];
      if (next && next.value !== value) {
        const origin = rect
          ? { x: rect.left + 4 + (targetIdx + 0.5) * segWidth, y: rect.top + rect.height / 2 }
          : { x: e.clientX, y: e.clientY };
        onChange(next.value, origin);
      }
      return;
    }

    if (!cancelled && rect && segWidth > 0) {
      const localX = e.clientX - (rect.left + 4);
      const clickedIdx = Math.max(0, Math.min(maxIdx, Math.floor(localX / segWidth)));
      const next = options[clickedIdx];
      if (next && next.value !== value) {
        const origin = {
          x: rect.left + 4 + (clickedIdx + 0.5) * segWidth,
          y: rect.top + rect.height / 2,
        };
        onChange(next.value, origin);
      }
    }
  };

  const pillIdx = dragIndex !== null ? dragIndex : activeIndex;
  const visualActiveIdx = dragIndex !== null ? Math.round(Math.max(0, Math.min(options.length - 1, dragIndex))) : activeIndex;

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={`capsule-tabs${compact ? ' capsule-tabs--compact' : ''}${
        dragIndex !== null ? ' is-dragging' : ''
      } ${className}`.trim()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => handlePointerFinish(e, false)}
      onPointerCancel={(e) => handlePointerFinish(e, true)}
    >
      {segWidth > 0 && (
        <div
          className="capsule-tabs-pill"
          style={{
            width: `${segWidth}px`,
            transform: `translate3d(${pillIdx * segWidth}px, 0, 0)`,
          }}
        />
      )}
      {options.map((opt, idx) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={idx === visualActiveIdx}
          className={`capsule-tab-btn${idx === visualActiveIdx ? ' is-active' : ''}`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              onChange(opt.value, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
            }
          }}
        >
          {opt.icon && <span className="inline-label-icon">{opt.icon}</span>}
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}
