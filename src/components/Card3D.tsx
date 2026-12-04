import React, { useEffect, useRef } from 'react';

interface Card3DProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number;
  hoverScale?: number;
  glareOpacity?: number;
  disabled?: boolean;
  children: React.ReactNode;
}

interface SpringAxis {
  value: number;
  velocity: number;
  target: number;
}

const STIFFNESS = 230;
const DAMPING = 20;

export const Card3D: React.FC<Card3DProps> = ({
  maxTilt = 8.5,
  hoverScale = 1.018,
  glareOpacity = 0.42,
  disabled = false,
  className = '',
  style,
  children,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  onPointerUp,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  const springs = useRef<{
    rx: SpringAxis;
    ry: SpringAxis;
    sc: SpringAxis;
    gx: SpringAxis;
    gy: SpringAxis;
    go: SpringAxis;
  }>({
    rx: { value: 0, velocity: 0, target: 0 },
    ry: { value: 0, velocity: 0, target: 0 },
    sc: { value: 1, velocity: 0, target: 1 },
    gx: { value: 50, velocity: 0, target: 50 },
    gy: { value: 50, velocity: 0, target: 50 },
    go: { value: 0, velocity: 0, target: 0 },
  });

  const stepSpring = (axis: SpringAxis, dt: number): boolean => {
    const force = (axis.target - axis.value) * STIFFNESS;
    const damp = -axis.velocity * DAMPING;
    const accel = force + damp;
    axis.velocity += accel * dt;
    axis.value += axis.velocity * dt;

    if (Math.abs(axis.target - axis.value) < 0.002 && Math.abs(axis.velocity) < 0.002) {
      axis.value = axis.target;
      axis.velocity = 0;
      return true;
    }
    return false;
  };

  const applyFrame = () => {
    const s = springs.current;
    const el = cardRef.current;
    const glare = glareRef.current;
    const sheen = sheenRef.current;

    if (el) {
      const flat =
        s.rx.value === 0 && s.ry.value === 0 && Math.abs(s.sc.value - 1) < 0.0005;
      if (flat) {
        el.style.transform = 'none';
        el.style.willChange = 'auto';
      } else {
        el.style.willChange = 'transform';
        el.style.transform = `perspective(920px) rotateX(${s.rx.value.toFixed(
          2
        )}deg) rotateY(${s.ry.value.toFixed(2)}deg) scale3d(${s.sc.value.toFixed(
          4
        )}, ${s.sc.value.toFixed(4)}, 1)`;
      }
    }

    const showLight = s.go.value >= 0.002;
    if (glare) {
      if (!showLight) {
        glare.style.opacity = '0';
      } else {
        glare.style.opacity = s.go.value.toFixed(3);
        glare.style.background = `radial-gradient(circle at ${s.gx.value.toFixed(
          1
        )}% ${s.gy.value.toFixed(
          1
        )}%, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.18) 34%, transparent 70%)`;
      }
    }

    if (sheen) {
      if (!showLight) {
        sheen.style.opacity = '0';
      } else {
        sheen.style.opacity = (s.go.value * 0.75).toFixed(3);
        sheen.style.background = `radial-gradient(circle at ${s.gx.value.toFixed(
          1
        )}% ${s.gy.value.toFixed(
          1
        )}%, rgba(255, 255, 255, 0.24) 0%, transparent 56%)`;
      }
    }
  };

  const startLoop = () => {
    if (rafRef.current !== null) return;
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      const s = springs.current;
      const doneRx = stepSpring(s.rx, dt);
      const doneRy = stepSpring(s.ry, dt);
      const doneSc = stepSpring(s.sc, dt);
      const doneGx = stepSpring(s.gx, dt);
      const doneGy = stepSpring(s.gy, dt);
      const doneGo = stepSpring(s.go, dt);

      applyFrame();

      if (doneRx && doneRy && doneSc && doneGx && doneGy && doneGo) {
        rafRef.current = null;
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const updatePointerTarget = (clientX: number, clientY: number, refreshRect = false) => {
    if (disabled) return;
    const el = cardRef.current;
    if (!el) return;
    if (refreshRect || !rectRef.current) {
      rectRef.current = el.getBoundingClientRect();
    }
    const rect = rectRef.current;
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const nx = (px - 0.5) * 2;
    const ny = (py - 0.5) * 2;

    const s = springs.current;
    s.ry.target = nx * maxTilt;
    s.rx.target = -ny * maxTilt;
    s.sc.target = hoverScale;
    s.gx.target = px * 100;
    s.gy.target = py * 100;
    s.go.target = glareOpacity;

    startLoop();
  };

  const resetSpring = () => {
    rectRef.current = null;
    const s = springs.current;
    s.rx.target = 0;
    s.ry.target = 0;
    s.sc.target = 1;
    s.go.target = 0;
    startLoop();
  };

  return (
    <div
      ref={cardRef}
      className={`card-3d-wrap ${className}`.trim()}
      style={style}
      onPointerEnter={(e) => {
        updatePointerTarget(e.clientX, e.clientY, true);
        onPointerEnter?.(e);
      }}
      onPointerMove={(e) => {
        updatePointerTarget(e.clientX, e.clientY, false);
        onPointerMove?.(e);
      }}
      onPointerLeave={(e) => {
        resetSpring();
        onPointerLeave?.(e);
      }}
      onPointerUp={(e) => {
        if (e.pointerType !== 'mouse') {
          resetSpring();
        }
        onPointerUp?.(e);
      }}
      {...rest}
    >
      {children}
      <div ref={glareRef} className="card-3d-glare" />
      <div ref={sheenRef} className="card-3d-sheen" />
    </div>
  );
};
