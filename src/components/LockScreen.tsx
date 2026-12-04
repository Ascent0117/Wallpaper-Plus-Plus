import React, { useState } from 'react';
import { Card3D } from './Card3D';
import { PinPad } from './PinPad';
import { PatternPad } from './PatternPad';
import { Messages } from '../i18n/strings';
import { LockMode } from '../types';
import appIconUrl from '../assets/app-icon.png';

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
        maxTilt={7.5}
        hoverScale={1.014}
        glareOpacity={0.4}
        className="lock-card glass-surface"
      >
        <div className="lock-card-head">
          <img
            src={appIconUrl}
            alt="Wallpaper++"
            className="lock-app-icon"
            draggable={false}
          />
          <div className="lock-title">{messages.passcodeEnter}</div>
          <div className="lock-feedback">{errorMsg}</div>
        </div>

        <div className="lock-card-body">
          {mode === 'pin' ? (
            <PinPad
              onComplete={handleComplete}
              errorSeq={errorSeq}
              clearLabel={messages.clear}
            />
          ) : (
            <PatternPad
              onComplete={handleComplete}
              onTooShort={() => setErrorMsg(messages.passcodeTooShort)}
              errorSeq={errorSeq}
            />
          )}
        </div>
      </Card3D>
    </div>
  );
};
