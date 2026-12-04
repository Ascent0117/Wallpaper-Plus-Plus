import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Messages } from '../i18n/strings';

interface HotkeyRecorderProps {
  value: string;
  onChange: (accelerator: string) => Promise<{ ok: boolean; hotkey: string; conflict?: boolean }>;
  messages: Messages;
}

const CODE_TO_ACCEL: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
};

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

function resolveKeyToken(e: KeyboardEvent): string | null {
  if (/^Key([A-Z])$/.test(e.code)) return e.code.slice(3);
  if (/^Digit([0-9])$/.test(e.code)) return e.code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(e.code)) return e.code;
  if (CODE_TO_ACCEL[e.code]) return CODE_TO_ACCEL[e.code];
  return null;
}

export function formatAcceleratorLabel(accelerator: string): string {
  if (!accelerator) return '';
  return accelerator
    .split('+')
    .map((part) => {
      if (part === 'Control' || part === 'CommandOrControl') return 'Ctrl';
      if (part === 'Super') return 'Win';
      return part;
    })
    .join(' + ');
}

export const HotkeyRecorder: React.FC<HotkeyRecorderProps> = ({ value, onChange, messages }) => {
  const [recording, setRecording] = useState(false);
  const [conflict, setConflict] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const conflictTimerRef = useRef<number | null>(null);

  const stopRecording = () => {
    setRecording(false);
    window.wpp?.setHotkeyRecording(false);
  };

  useEffect(() => {
    return () => {
      if (conflictTimerRef.current !== null) {
        window.clearTimeout(conflictTimerRef.current);
      }
      window.wpp?.setHotkeyRecording(false);
    };
  }, []);

  useEffect(() => {
    if (!recording) return;

    const handleKeyDown = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        stopRecording();
        return;
      }

      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        stopRecording();
        await onChange('');
        return;
      }

      if (MODIFIER_KEYS.has(e.key)) {
        return;
      }

      const keyToken = resolveKeyToken(e);
      if (!keyToken) return;

      const isFnKey = /^F([1-9]|1[0-2])$/.test(keyToken);
      const mods: string[] = [];
      if (e.ctrlKey) mods.push('Control');
      if (e.altKey) mods.push('Alt');
      if (e.shiftKey) mods.push('Shift');
      if (e.metaKey) mods.push('Super');

      // Require at least one modifier for non-function keys so normal typing is never hijacked
      if (mods.length === 0 && !isFnKey) {
        return;
      }

      const accelerator = [...mods, keyToken].join('+');
      stopRecording();
      const res = await onChange(accelerator);
      if (!res.ok && res.conflict) {
        setConflict(true);
        if (conflictTimerRef.current !== null) window.clearTimeout(conflictTimerRef.current);
        conflictTimerRef.current = window.setTimeout(() => {
          setConflict(false);
          conflictTimerRef.current = null;
        }, 1400);
      }
    };

    const handlePointerDownOutside = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        stopRecording();
      }
    };

    const handleBlur = () => {
      stopRecording();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('pointerdown', handlePointerDownOutside, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('pointerdown', handlePointerDownOutside, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [onChange, recording]);

  const startRecording = () => {
    setConflict(false);
    setRecording(true);
    window.wpp?.setHotkeyRecording(true);
  };

  const hasValue = Boolean(value);

  return (
    <div
      ref={boxRef}
      className={`hotkey-box${recording ? ' is-recording' : ''}${hasValue ? ' has-value' : ''}${
        conflict ? ' is-conflict' : ''
      }`}
    >
      <button
        type="button"
        className="hotkey-btn"
        onClick={() => {
          if (recording) {
            stopRecording();
          } else {
            startRecording();
          }
        }}
      >
        {conflict
          ? messages.hotkeyConflict
          : recording
          ? messages.hotkeyPress
          : hasValue
          ? formatAcceleratorLabel(value)
          : messages.hotkeyNone}
      </button>

      {hasValue && !recording && (
        <button
          type="button"
          className="hotkey-clear"
          onClick={() => onChange('')}
          aria-label={messages.clear}
        >
          <X size={12} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
};
