import React, { useLayoutEffect, useRef } from 'react';
import { Copy, MessageSquarePlus, Send, X } from 'lucide-react';
import { CapsuleTabs } from './CapsuleTabs';
import { Messages } from '../i18n/strings';

export type FeedbackKind = 'bug' | 'feature' | 'experience';

export interface FeedbackDraft {
  kind: FeedbackKind;
  title: string;
  body: string;
}

const REPO_ISSUES_URL = 'https://github.com/Ascent0117/Wallpaper-Plus-Plus/issues/new';

interface FeedbackModalProps {
  appVersion: string;
  draft: FeedbackDraft;
  messages: Messages;
  onDraftChange: (next: FeedbackDraft) => void;
  onClearDraft: () => void;
  onSubmitted: (msg: string) => void;
  onClose: () => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  appVersion,
  draft,
  messages,
  onDraftChange,
  onClearDraft,
  onSubmitted,
  onClose,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextH = Math.min(Math.max(el.scrollHeight, 108), 260);
    el.style.height = `${nextH}px`;
  }, [draft.body]);

  const buildPayload = () => {
    const prefixMap: Record<FeedbackKind, string> = {
      bug: '[Bug] ',
      feature: '[Feature] ',
      experience: '[UX] ',
    };
    const labelMap: Record<FeedbackKind, string> = {
      bug: 'bug',
      feature: 'enhancement',
      experience: 'feedback',
    };
    const fullTitle = `${prefixMap[draft.kind]}${draft.title.trim()}`;
    const markdownBody = [
      draft.body.trim(),
      '',
      '---',
      `- **App**: Wallpaper++ v${appVersion}`,
      `- **Platform**: Windows`,
    ].join('\n');
    return { fullTitle, markdownBody, label: labelMap[draft.kind] };
  };

  const canSubmit = draft.title.trim().length > 0 && draft.body.trim().length > 0;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const { fullTitle, markdownBody, label } = buildPayload();
    const url = `${REPO_ISSUES_URL}?title=${encodeURIComponent(fullTitle)}&body=${encodeURIComponent(
      markdownBody
    )}&labels=${encodeURIComponent(label)}`;
    await window.wpp?.openExternal(url);
    onClearDraft();
    onSubmitted(messages.feedbackOpened);
    onClose();
  };

  const handleCopy = async () => {
    if (!draft.title.trim() && !draft.body.trim()) return;
    const { fullTitle, markdownBody } = buildPayload();
    try {
      await navigator.clipboard.writeText(`# ${fullTitle}\n\n${markdownBody}`);
      onClearDraft();
      onSubmitted(messages.feedbackCopied);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div className="passcode-backdrop">
      <div
        className="details-modal feedback-modal glass-floating"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="details-modal-head">
          <div className="feedback-modal-icon">
            <MessageSquarePlus size={18} strokeWidth={2} />
          </div>
          <div className="details-modal-heading">
            <h3 className="details-modal-title">{messages.feedback}</h3>
            <span className="details-modal-path">
              Wallpaper++ v{appVersion} · GitHub Issues
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={messages.cancel}
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        <div className="feedback-form">
          <div className="feedback-type-row">
            <CapsuleTabs<FeedbackKind>
              compact
              value={draft.kind}
              onChange={(val) => onDraftChange({ ...draft, kind: val })}
              options={[
                { value: 'bug', label: messages.feedbackBug },
                { value: 'feature', label: messages.feedbackFeature },
                { value: 'experience', label: messages.feedbackExp },
              ]}
            />
          </div>

          <input
            type="text"
            className="feedback-input"
            value={draft.title}
            onChange={(e) => onDraftChange({ ...draft, title: e.target.value })}
            placeholder={messages.feedbackTitlePh}
            maxLength={120}
            autoFocus
          />

          <textarea
            ref={textareaRef}
            className="feedback-textarea"
            value={draft.body}
            onChange={(e) => onDraftChange({ ...draft, body: e.target.value })}
            placeholder={messages.feedbackBodyPh}
            rows={4}
            maxLength={3000}
          />
        </div>

        <div className="details-modal-footer">
          <button
            type="button"
            className="pill-btn"
            onClick={handleCopy}
            disabled={!draft.title.trim() && !draft.body.trim()}
          >
            <span className="inline-label-icon">
              <Copy size={14} strokeWidth={2} />
            </span>
            <span>{messages.feedbackCopy}</span>
          </button>

          <button
            type="button"
            className="pill-btn pill-btn--accent"
            onClick={handleSubmit}
            disabled={!canSubmit}
          >
            <span className="inline-label-icon">
              <Send size={14} strokeWidth={2} />
            </span>
            <span>{messages.feedbackSubmit}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
