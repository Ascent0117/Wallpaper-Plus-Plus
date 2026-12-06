import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { Card3D } from './Card3D';
import { PinPad } from './PinPad';
import { PatternPad } from './PatternPad';
import { Messages } from '../i18n/strings';
import { LockMode } from '../types';

interface LockScreenProps {
  mode: LockMode;
  messages: Messages;
  onVerify: (secret: string) => Promise<boolean>;
  onUnlocked: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  mode,
  messages,
  onVerify,
  onUnlocked,
}) => {
  const [errorMsg, setErrorMsg] = useState('');
  const [errorSeq, setErrorSeq] = useState(0);

  const handleComplete = async (secret: string) => {
    setErrorMsg('');
    const ok = await onVerify(secret);
    if (ok) {
      onUnlocked();
    } else {
      setErrorMsg(messages.passcodeWrong);
      setErrorSeq((n) => n + 1);
    }
  };

  return (
    <div className="lock-screen">
      <Card3D
        maxTilt={7}
        hoverScale={1.012}
        glareOpacity={0.38}
        className="lock-card lock-card--modal glass-floating"
      >
        <div className="lock-card-head">
          <div
            className="empty-icon-box"
            style={{ width: 'var(--size-40)', height: 'var(--size-40)' }}
          >
            <Lock size={20} strokeWidth={2} />
          </div>
          <div className="lock-title">{messages.passcodeEnter}</div>
          <div className="lock-feedback">{errorMsg}</div>
        </div>

        <div className="lock-card-body">
          {mode === 'pin' ? (
            <PinPad
              onComplete={handleComplete}
              onInputStart={() => errorMsg && setErrorMsg('')}
              errorSeq={errorSeq}
              clearLabel={messages.clear}
            />
          ) : (
            <PatternPad
              onComplete={handleComplete}
              onInputStart={() => errorMsg && setErrorMsg('')}
              onTooShort={() => setErrorMsg(messages.passcodeTooShort)}
              errorSeq={errorSeq}
            />
          )}
        </div>
      </Card3D>
    </div>
  );
};
