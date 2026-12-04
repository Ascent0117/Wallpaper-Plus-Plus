import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { CapsuleTabs } from './CapsuleTabs';
import { Card3D } from './Card3D';
import { PinPad } from './PinPad';
import { PatternPad } from './PatternPad';
import { Messages } from '../i18n/strings';
import { LockMode } from '../types';

export type PasscodeModalPurpose = 'setup' | 'change' | 'disable';

interface PasscodeModalProps {
  purpose: PasscodeModalPurpose;
  currentMode: LockMode;
  targetMode?: LockMode;
  messages: Messages;
  onVerifyCurrent: (secret: string) => Promise<boolean>;
  onSaveNew: (mode: LockMode, secret: string) => Promise<void>;
  onDisableConfirmed: (secret: string) => Promise<boolean>;
  onClose: () => void;
}

export const PasscodeModal: React.FC<PasscodeModalProps> = ({
  purpose,
  currentMode,
  targetMode,
  messages,
  onVerifyCurrent,
  onSaveNew,
  onDisableConfirmed,
  onClose,
}) => {
  const needsVerifyFirst = purpose === 'change' || purpose === 'disable';
  const [step, setStep] = useState<'verify' | 'create' | 'confirm'>(
    needsVerifyFirst ? 'verify' : 'create'
  );
  const [chosenMode, setChosenMode] = useState<LockMode>(targetMode ?? currentMode);
  const [firstSecret, setFirstSecret] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [errorSeq, setErrorSeq] = useState(0);

  const activePadMode: LockMode = step === 'verify' ? currentMode : chosenMode;
  const showModeSelector = step === 'create';

  const triggerError = (msg: string) => {
    setErrorMsg(msg);
    setErrorSeq((n) => n + 1);
  };

  const handleComplete = async (secret: string) => {
    setErrorMsg('');

    if (step === 'verify') {
      if (purpose === 'disable') {
        const ok = await onDisableConfirmed(secret);
        if (ok) {
          onClose();
        } else {
          triggerError(messages.passcodeWrong);
        }
      } else {
        const ok = await onVerifyCurrent(secret);
        if (ok) {
          setErrorSeq(0);
          setStep('create');
        } else {
          triggerError(messages.passcodeWrong);
        }
      }
      return;
    }

    if (step === 'create') {
      setFirstSecret(secret);
      setErrorSeq(0);
      setStep('confirm');
      return;
    }

    // step === 'confirm': if mismatch, stay on confirm (or clear) & shake cleanly;
    // user can immediately retry confirming against firstSecret without a phantom 3rd error!
    if (secret !== firstSecret) {
      triggerError(messages.passcodeMismatch);
      return;
    }

    await onSaveNew(chosenMode, secret);
    onClose();
  };

  const heading =
    step === 'verify'
      ? messages.passcodeVerify
      : step === 'confirm'
      ? messages.passcodeConfirm
      : messages.passcodeNew;

  return (
    <div className="passcode-backdrop" onClick={onClose}>
      <Card3D
        maxTilt={7}
        hoverScale={1.012}
        glareOpacity={0.38}
        className="lock-card lock-card--modal glass-floating"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lock-card-head">
          <div
            className="empty-icon-box"
            style={{ width: 'var(--size-40)', height: 'var(--size-40)' }}
          >
            <Lock size={20} strokeWidth={2} />
          </div>
          <div className="lock-title">{heading}</div>

          <div className={`lock-mode-slot${showModeSelector ? ' is-visible' : ''}`}>
            <CapsuleTabs<LockMode>
              compact
              value={chosenMode}
              onChange={(m) => {
                setChosenMode(m);
                setFirstSecret('');
                setErrorMsg('');
                setErrorSeq(0);
              }}
              options={[
                { value: 'pin', label: messages.passcodePin },
                { value: 'pattern', label: messages.passcodePattern },
              ]}
            />
          </div>

          <div className="lock-feedback">{errorMsg}</div>
        </div>

        <div className="lock-card-body">
          {activePadMode === 'pin' ? (
            <PinPad
              key={`${step}-pin`}
              onComplete={handleComplete}
              onInputStart={() => errorMsg && setErrorMsg('')}
              errorSeq={errorSeq}
              clearLabel={messages.clear}
            />
          ) : (
            <PatternPad
              key={`${step}-pattern`}
              onComplete={handleComplete}
              onInputStart={() => errorMsg && setErrorMsg('')}
              onTooShort={() => setErrorMsg(messages.passcodeTooShort)}
              errorSeq={errorSeq}
            />
          )}
        </div>

        <div className="lock-footer-actions">
          <button type="button" className="pill-btn" onClick={onClose}>
            {messages.cancel}
          </button>
        </div>
      </Card3D>
    </div>
  );
};
