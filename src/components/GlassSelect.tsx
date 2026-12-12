import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface GlassSelectOption<T extends string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface GlassSelectProps<T extends string> {
  value: T;
  options: GlassSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  minWidth?: number;
}

export function GlassSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  minWidth = 156,
}: GlassSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; right: number; width: number; flip: boolean }>({
    top: 0,
    right: 0,
    width: minWidth,
    flip: false,
  });

  const activeOption = options.find((o) => o.value === value) || options[0];

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(options.length * 36 + 12, 320);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const flip = spaceBelow < estHeight && rect.top > estHeight;
    setPos({
      top: flip ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      width: Math.max(minWidth, rect.width + 18),
      flip,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    const onSingleEsc = (e: Event) => {
      e.preventDefault();
      setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('wpp:single-escape', onSingleEsc);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('wpp:single-escape', onSingleEsc);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`pill-btn glass-select-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        style={{ minWidth }}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="glass-select-label">{activeOption?.label ?? value}</span>
        <ChevronDown
          size={14}
          strokeWidth={2.2}
          className={`glass-select-chevron${open ? ' is-open' : ''}`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className={`glass-select-menu glass-floating${pos.flip ? ' is-flip' : ''}`}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              top: pos.top,
              right: pos.right,
              minWidth: pos.width,
            }}
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`glass-select-option${selected ? ' is-selected' : ''}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span className="glass-select-option-text">
                    <span>{opt.label}</span>
                    {opt.sublabel && (
                      <span className="glass-select-option-sub">{opt.sublabel}</span>
                    )}
                  </span>
                  <span className="glass-select-option-check" aria-hidden="true">
                    {selected && <Check size={14} strokeWidth={2.6} />}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
