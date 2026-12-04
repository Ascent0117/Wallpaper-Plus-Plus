import React, { useEffect, useRef, useState } from 'react';

interface PatternPadProps {
  onComplete: (pattern: string) => void;
  onInputStart?: () => void;
  onTooShort?: () => void;
  errorSeq: number;
}

const SIZE = 224;
const PADDING = 34;
const STEP = (SIZE - PADDING * 2) / 2; // 78px spacing between 3x3 centers
const HIT_RADIUS = 24;

const NODE_COORDS: Array<{ x: number; y: number }> = Array.from({ length: 9 }, (_, i) => ({
  x: PADDING + (i % 3) * STEP,
  y: PADDING + Math.floor(i / 3) * STEP,
}));

// Midpoint map for automatic collinear dot bridging on 3x3 grid
const MIDPOINT: Record<string, number> = {
  '0-2': 1,
  '2-0': 1,
  '3-5': 4,
  '5-3': 4,
  '6-8': 7,
  '8-6': 7,
  '0-6': 3,
  '6-0': 3,
  '1-7': 4,
  '7-1': 4,
  '2-8': 5,
  '8-2': 5,
  '0-8': 4,
  '8-0': 4,
  '2-6': 4,
  '6-2': 4,
};

export const PatternPad: React.FC<PatternPadProps> = ({
  onComplete,
  onInputStart,
  onTooShort,
  errorSeq,
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<number[]>([]);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [shaking, setShaking] = useState(false);

  const drawingRef = useRef(false);
  const pointerIdRef = useRef(-1);
  const nodesRef = useRef<number[]>([]);
  const lastErrorSeqRef = useRef(errorSeq);

  useEffect(() => {
    if (errorSeq <= lastErrorSeqRef.current) {
      lastErrorSeqRef.current = errorSeq;
      return;
    }
    lastErrorSeqRef.current = errorSeq;
    setShaking(true);
    const t = window.setTimeout(() => {
      setShaking(false);
      nodesRef.current = [];
      setNodes([]);
      setCursor(null);
    }, 420);
    return () => window.clearTimeout(t);
  }, [errorSeq]);

  const toLocal = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const hitTestNode = (x: number, y: number): number => {
    for (let i = 0; i < NODE_COORDS.length; i++) {
      const dx = x - NODE_COORDS[i].x;
      const dy = y - NODE_COORDS[i].y;
      if (Math.hypot(dx, dy) <= HIT_RADIUS) return i;
    }
    return -1;
  };

  const tryAddNode = (idx: number) => {
    if (idx < 0 || nodesRef.current.includes(idx)) return;
    const prev = nodesRef.current[nodesRef.current.length - 1];
    const nextList = [...nodesRef.current];
    if (prev !== undefined) {
      const mid = MIDPOINT[`${prev}-${idx}`];
      if (mid !== undefined && !nextList.includes(mid)) {
        nextList.push(mid);
      }
    }
    nextList.push(idx);
    nodesRef.current = nextList;
    setNodes(nextList);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || shaking) return;
    const pt = toLocal(e.clientX, e.clientY);
    if (!pt) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    drawingRef.current = true;
    pointerIdRef.current = e.pointerId;
    onInputStart?.();
    nodesRef.current = [];
    setNodes([]);
    setCursor(pt);
    const hit = hitTestNode(pt.x, pt.y);
    if (hit >= 0) tryAddNode(hit);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current || e.pointerId !== pointerIdRef.current) return;
    const pt = toLocal(e.clientX, e.clientY);
    if (!pt) return;
    setCursor(pt);
    const hit = hitTestNode(pt.x, pt.y);
    if (hit >= 0) tryAddNode(hit);
  };

  const finishDraw = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!drawingRef.current || e.pointerId !== pointerIdRef.current) return;
    drawingRef.current = false;
    pointerIdRef.current = -1;
    setCursor(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const seq = nodesRef.current;
    if (cancelled || seq.length === 0) {
      nodesRef.current = [];
      setNodes([]);
      return;
    }

    if (seq.length < 4) {
      onTooShort?.();
      setShaking(true);
      window.setTimeout(() => {
        setShaking(false);
        nodesRef.current = [];
        setNodes([]);
      }, 360);
      return;
    }

    const encoded = seq.join('-');
    // Reset visual shortly unless parent triggers errorSeq
    window.setTimeout(() => {
      if (!drawingRef.current) {
        nodesRef.current = [];
        setNodes([]);
      }
    }, 120);
    onComplete(encoded);
  };

  const points = nodes.map((idx) => `${NODE_COORDS[idx].x},${NODE_COORDS[idx].y}`);
  if (cursor && nodes.length > 0 && drawingRef.current) {
    points.push(`${cursor.x},${cursor.y}`);
  }

  return (
    <div
      ref={padRef}
      className={`pattern-pad${shaking ? ' is-shaking' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDraw(e, false)}
      onPointerCancel={(e) => finishDraw(e, true)}
    >
      <svg className="pattern-svg" viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {points.length >= 2 && (
          <polyline
            className={`pattern-line${shaking ? ' pattern-line--error' : ''}`}
            points={points.join(' ')}
          />
        )}

        {NODE_COORDS.map((pos, idx) => {
          const active = nodes.includes(idx);
          return (
            <g key={idx}>
              <circle
                cx={pos.x}
                cy={pos.y}
                r={active ? 20 : 16}
                className={`pattern-node-ring${active ? ' is-active' : ''}${
                  shaking && active ? ' is-error' : ''
                }`}
              />
              <circle
                cx={pos.x}
                cy={pos.y}
                r={active ? 6 : 4.5}
                className={`pattern-node-core${active ? ' is-active' : ''}${
                  shaking && active ? ' is-error' : ''
                }`}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
