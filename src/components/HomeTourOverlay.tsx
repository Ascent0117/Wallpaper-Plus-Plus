import React, { useEffect, useLayoutEffect, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, X } from 'lucide-react';
import { Messages } from '../i18n/strings';

interface TourStep {
  target: string;
  title: string;
  desc: string;
}

interface HomeTourOverlayProps {
  messages: Messages;
  onFinish: () => void;
}

interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const HomeTourOverlay: React.FC<HomeTourOverlayProps> = ({ messages, onFinish }) => {
  const steps: TourStep[] = [
    { target: 'tabs', title: messages.tourTabsTitle, desc: messages.tourTabsDesc },
    { target: 'search', title: messages.tourSearchTitle, desc: messages.tourSearchDesc },
    { target: 'filter', title: messages.tourFilterTitle, desc: messages.tourFilterDesc },
    { target: 'refresh', title: messages.tourRefreshTitle, desc: messages.tourRefreshDesc },
    { target: 'settings', title: messages.tourSettingsTitle, desc: messages.tourSettingsDesc },
    { target: 'card', title: messages.tourCardTitle, desc: messages.tourCardDesc },
  ];

  const [idx, setIdx] = useState(0);
  const [rect, setRect] = useState<RectBox | null>(null);

  const current = steps[idx];
  const isLast = idx === steps.length - 1;

  useLayoutEffect(() => {
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${current.target}"]`);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 6;
      setRect({
        left: r.left - pad,
        top: r.top - pad,
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [current.target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (isLast) onFinish();
        else setIdx((n) => n + 1);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        setIdx((n) => n - 1);
      }
    };
    const onEsc = (e: Event) => {
      e.preventDefault();
      onFinish();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wpp:single-escape', onEsc);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wpp:single-escape', onEsc);
    };
  }, [idx, isLast, onFinish]);

  const cardWidth = 300;
  const cardLeft = rect
    ? Math.max(16, Math.min(window.innerWidth - cardWidth - 16, rect.left + rect.width / 2 - cardWidth / 2))
    : Math.max(16, window.innerWidth / 2 - cardWidth / 2);
  const preferBelow = rect ? rect.top + rect.height + 14 : 90;
  const cardTop =
    rect && preferBelow + 175 > window.innerHeight
      ? Math.max(16, rect.top - 175)
      : preferBelow;

  return (
    <div className="home-tour-layer" role="dialog" aria-modal="true">
      {rect ? (
        <div
          className="home-tour-spotlight"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }}
        />
      ) : (
        <div className="home-tour-scrim" />
      )}

      <div
        className="home-tour-card glass-floating"
        style={{ left: cardLeft, top: cardTop, width: cardWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="home-tour-head">
          <span className="home-tour-step-pill">
            {idx + 1} / {steps.length}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onFinish}
            aria-label={messages.onboardingSkip}
          >
            <X size={14} strokeWidth={2.2} />
          </button>
        </div>

        <h4 className="home-tour-title">{current.title}</h4>
        <p className="home-tour-desc">{current.desc}</p>

        <div className="home-tour-footer">
          {idx > 0 ? (
            <button
              type="button"
              className="pill-btn"
              onClick={() => setIdx((n) => Math.max(0, n - 1))}
            >
              <ChevronLeft size={14} strokeWidth={2.2} />
              <span>{messages.onboardingPrev}</span>
            </button>
          ) : (
            <button type="button" className="pill-btn" onClick={onFinish}>
              <span>{messages.onboardingSkip}</span>
            </button>
          )}

          <button
            type="button"
            className="pill-btn pill-btn--accent"
            onClick={() => {
              if (isLast) onFinish();
              else setIdx((n) => n + 1);
            }}
          >
            <span>{isLast ? messages.tourDone : messages.onboardingNext}</span>
            {isLast ? <Check size={14} strokeWidth={2.4} /> : <ArrowRight size={14} strokeWidth={2.2} />}
          </button>
        </div>
      </div>
    </div>
  );
};
