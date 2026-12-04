import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Delete } from 'lucide-react';

interface PinPadProps {
  onComplete: (pin: string) => void;
  onInputStart?: () => void;
  errorSeq: number;
  clearLabel: string;
}

const PIN_LENGTH = 6;

export const PinPad: React.FC<PinPadProps> = ({
  onComplete,
  onInputStart,
  errorSeq,
  clearLabel,
}) => {
  const [digits, setDigits] = useState('');
  const [shaking, setShaking] = useState(false);
  // Track last handled errorSeq from mount so remounting a fresh pad never replays a stale error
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
      setDigits('');
    }, 380);
    return () => window.clearTimeout(t);
  }, [errorSeq]);

  const appendDigit = useCallback(
    (d: string) => {
      if (shaking) return;
      onInputStart?.();
      setDigits((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + d;
        if (next.length === PIN_LENGTH) {
          window.setTimeout(() => onComplete(next), 90);
        }
        return next;
      });
    },
    [onComplete, onInputStart, shaking]
  );

  const removeDigit = useCallback(() => {
    if (shaking) return;
    setDigits((prev) => prev.slice(0, -1));
  }, [shaking]);

  const clearAll = useCallback(() => {
    if (shaking) return;
    setDigits('');
  }, [shaking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        removeDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, removeDigit]);

  return (
    <div className="pin-pad">
      <div className={`pin-dots${shaking ? ' is-shaking' : ''}`}>
        {Array.from({ length: PIN_LENGTH }).map((_, idx) => (
          <span
            key={idx}
            className={`pin-dot${idx < digits.length ? ' is-filled' : ''}${
              shaking ? ' is-error' : ''
            }`}
          />
        ))}
      </div>

      <div className="pin-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button
            key={n}
            type="button"
            className="pin-key"
            onClick={() => appendDigit(n)}
          >
            {n}
          </button>
        ))}

        <button
          type="button"
          className="pin-key pin-key--muted"
          onClick={clearAll}
        >
          {clearLabel}
        </button>

        <button
          type="button"
          className="pin-key"
          onClick={() => appendDigit('0')}
        >
          0
        </button>

        <button
          type="button"
          className="pin-key pin-key--muted"
          onClick={removeDigit}
          aria-label="Backspace"
        >
          <Delete size={18} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};
