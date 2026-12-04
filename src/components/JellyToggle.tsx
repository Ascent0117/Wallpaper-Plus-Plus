import React, { useEffect, useRef, useState } from 'react';

interface JellyToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

const PAD = 4;
const THUMB_SIZE = 24;
const TRACK_WIDTH = 56;
const TRAVEL = TRACK_WIDTH - PAD * 2 - THUMB_SIZE; // 24px
const STRETCH_WIDTH = 34;

export const JellyToggle: React.FC<JellyToggleProps> = ({
  checked,
  onChange,
  ariaLabel,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);

  const [isDragging, setIsDragging] = useState(false);

  const dragState = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startProgress: number;
    moved: boolean;
    progress: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startProgress: checked ? 1 : 0,
    moved: false,
    progress: checked ? 1 : 0,
  });

  const prevCheckedRef = useRef(checked);
  const skipStretchRef = useRef(false);
  const activeAnimRef = useRef<Animation | null>(null);

  const setStaticVisual = (isOn: boolean) => {
    const thumb = thumbRef.current;
    const fill = fillRef.current;
    if (thumb) {
      thumb.style.left = `${PAD + (isOn ? TRAVEL : 0)}px`;
      thumb.style.width = `${THUMB_SIZE}px`;
      thumb.style.transform = 'scale(1)';
    }
    if (fill) {
      fill.style.opacity = isOn ? '1' : '0';
    }
  };

  useEffect(() => {
    setStaticVisual(checked);
    prevCheckedRef.current = checked;
  }, []);

  useEffect(() => {
    const prev = prevCheckedRef.current;
    prevCheckedRef.current = checked;
    if (prev === checked) return;

    const thumb = thumbRef.current;
    const fill = fillRef.current;
    if (!thumb || !fill) return;

    if (activeAnimRef.current) {
      activeAnimRef.current.cancel();
      activeAnimRef.current = null;
    }

    fill.style.opacity = checked ? '1' : '0';

    if (skipStretchRef.current) {
      // Settling from a pointer drag/swipe: smooth circular settle WITHOUT elongated capsule stretch
      skipStretchRef.current = false;
      const currentLeft = parseFloat(thumb.style.left) || (prev ? PAD + TRAVEL : PAD);
      const targetLeft = checked ? PAD + TRAVEL : PAD;

      if (Math.abs(currentLeft - targetLeft) < 0.5) {
        setStaticVisual(checked);
        return;
      }

      const anim = thumb.animate(
        [
          { left: `${currentLeft}px`, width: `${THUMB_SIZE}px`, transform: 'scale(1)' },
          { left: `${targetLeft}px`, width: `${THUMB_SIZE}px`, transform: 'scale(1)' },
        ],
        {
          duration: 180,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      );
      activeAnimRef.current = anim;
      anim.onfinish = () => {
        setStaticVisual(checked);
        anim.cancel();
        if (activeAnimRef.current === anim) activeAnimRef.current = null;
      };
      return;
    }

    // Click transition (~350ms): slides to opposite end, stretches horizontally into a capsule mid-flight,
    // then rebounds back to a circle with spring overshoot!
    const fromLeft = prev ? PAD + TRAVEL : PAD;
    const toLeft = checked ? PAD + TRAVEL : PAD;
    const midLeft = checked ? PAD + 2 : PAD + TRAVEL - (STRETCH_WIDTH - THUMB_SIZE) - 2;
    const overshootLeft = checked ? toLeft + 2.2 : toLeft - 2.2;

    const anim = thumb.animate(
      [
        {
          left: `${fromLeft}px`,
          width: `${THUMB_SIZE}px`,
          transform: 'scaleX(1) scaleY(1)',
          offset: 0,
        },
        {
          left: `${midLeft}px`,
          width: `${STRETCH_WIDTH}px`,
          transform: 'scaleX(1.04) scaleY(0.92)',
          offset: 0.34,
        },
        {
          left: `${overshootLeft}px`,
          width: `${THUMB_SIZE}px`,
          transform: 'scaleX(0.94) scaleY(1.06)',
          offset: 0.72,
        },
        {
          left: `${toLeft}px`,
          width: `${THUMB_SIZE}px`,
          transform: 'scaleX(1.02) scaleY(0.98)',
          offset: 0.88,
        },
        {
          left: `${toLeft}px`,
          width: `${THUMB_SIZE}px`,
          transform: 'scaleX(1) scaleY(1)',
          offset: 1,
        },
      ],
      {
        duration: 350,
        easing: 'cubic-bezier(0.34, 1.38, 0.64, 1)',
        fill: 'forwards',
      }
    );

    activeAnimRef.current = anim;
    anim.onfinish = () => {
      setStaticVisual(checked);
      anim.cancel();
      if (activeAnimRef.current === anim) activeAnimRef.current = null;
    };
  }, [checked]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not be capturable
    }

    if (activeAnimRef.current) {
      activeAnimRef.current.cancel();
      activeAnimRef.current = null;
      setStaticVisual(checked);
    }

    const startProgress = checked ? 1 : 0;
    dragState.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startProgress,
      moved: false,
      progress: startProgress,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragState.current;
    if (!st.active || e.pointerId !== st.pointerId) return;

    const dx = e.clientX - st.startX;
    if (!st.moved && Math.abs(dx) >= 4) {
      st.moved = true;
      setIsDragging(true);
    }

    if (!st.moved) return;

    const nextProgress = Math.max(0, Math.min(1, st.startProgress + dx / TRAVEL));
    st.progress = nextProgress;

    const thumb = thumbRef.current;
    const fill = fillRef.current;
    if (thumb) {
      // Strictly circular during drag — never stretches into a capsule when sliding to either end
      thumb.style.left = `${PAD + nextProgress * TRAVEL}px`;
      thumb.style.width = `${THUMB_SIZE}px`;
      thumb.style.transform = 'scale(1)';
    }
    if (fill) {
      fill.style.opacity = String(nextProgress);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const st = dragState.current;
    if (!st.active || e.pointerId !== st.pointerId) return;

    st.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Already released
    }

    if (st.moved) {
      setIsDragging(false);
      if (cancelled) {
        setStaticVisual(checked);
        return;
      }

      const nextChecked = st.progress >= 0.5;
      if (nextChecked !== checked) {
        // Dragged across threshold (including all the way to the end): suppress capsule stretch!
        skipStretchRef.current = true;
        onChange(nextChecked);
      } else {
        // Smooth circular return to original end
        const thumb = thumbRef.current;
        const fill = fillRef.current;
        if (fill) fill.style.opacity = checked ? '1' : '0';
        if (thumb) {
          const curLeft = parseFloat(thumb.style.left) || PAD;
          const targetLeft = checked ? PAD + TRAVEL : PAD;
          const anim = thumb.animate(
            [
              { left: `${curLeft}px`, width: `${THUMB_SIZE}px` },
              { left: `${targetLeft}px`, width: `${THUMB_SIZE}px` },
            ],
            { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
          );
          activeAnimRef.current = anim;
          anim.onfinish = () => {
            setStaticVisual(checked);
            anim.cancel();
            if (activeAnimRef.current === anim) activeAnimRef.current = null;
          };
        }
      }
      return;
    }

    if (!cancelled) {
      // Clean click: triggers 350ms jelly capsule stretch & spring rebound
      skipStretchRef.current = false;
      onChange(!checked);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      skipStretchRef.current = false;
      onChange(!checked);
    }
  };

  return (
    <div
      ref={trackRef}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      tabIndex={0}
      className={`jelly-toggle${isDragging ? ' is-dragging' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onKeyDown={handleKeyDown}
    >
      <div ref={fillRef} className="jelly-toggle-fill" />
      <div ref={thumbRef} className="jelly-toggle-thumb" />
    </div>
  );
};
