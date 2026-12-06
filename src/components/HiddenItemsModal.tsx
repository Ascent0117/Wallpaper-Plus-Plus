import React, { useEffect } from 'react';
import { Eye, EyeOff, Film, Image as ImageIcon, RotateCcw, X } from 'lucide-react';
import { MediaItem } from '../types';
import { Messages } from '../i18n/strings';

interface HiddenItemsModalProps {
  items: MediaItem[];
  onRestore: (id: string) => void;
  onRestoreAll: () => void;
  onClose: () => void;
  messages: Messages;
}

export const HiddenItemsModal: React.FC<HiddenItemsModalProps> = ({
  items,
  onRestore,
  onRestoreAll,
  onClose,
  messages,
}) => {
  useEffect(() => {
    const onEsc = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    window.addEventListener('wpp:single-escape', onEsc);
    return () => window.removeEventListener('wpp:single-escape', onEsc);
  }, [onClose]);

  return (
    <div className="passcode-backdrop" onClick={onClose}>
      <div
        className="details-modal feedback-modal hidden-items-modal glass-floating"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="details-modal-head">
          <div className="feedback-modal-icon">
            <EyeOff size={18} strokeWidth={2} />
          </div>
          <div className="details-modal-heading">
            <h3 className="details-modal-title">{messages.hiddenItems}</h3>
            <span className="details-modal-path">
              {items.length > 0
                ? `${items.length}${messages.selectedSuffix ? ` ${messages.selectedSuffix}` : ''}`
                : messages.hiddenEmpty}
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

        <div className="details-modal-body hidden-items-body">
          {items.length === 0 ? (
            <div className="hidden-items-empty">
              <Eye size={24} strokeWidth={1.6} />
              <span>{messages.hiddenEmpty}</span>
            </div>
          ) : (
            <div className="hidden-items-list">
              {items.map((item) => {
                const thumbSrc = item.kind === 'video' ? item.previewUrl : item.mediaUrl;
                return (
                  <div className="hidden-item-row" key={item.id}>
                    <div className="hidden-item-thumb">
                      {thumbSrc ? (
                        <img src={thumbSrc} alt={item.title} loading="lazy" decoding="async" />
                      ) : (
                        <span className="hidden-item-thumb-icon">
                          {item.kind === 'video' ? (
                            <Film size={16} strokeWidth={1.8} />
                          ) : (
                            <ImageIcon size={16} strokeWidth={1.8} />
                          )}
                        </span>
                      )}
                    </div>
                    <div className="hidden-item-info">
                      <span className="hidden-item-title" title={item.title}>
                        {item.title}
                      </span>
                      <span className="hidden-item-kind">
                        {item.kind === 'video' ? messages.videos : messages.images}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="pill-btn"
                      onClick={() => onRestore(item.id)}
                    >
                      <span className="inline-label-icon">
                        <Eye size={13} strokeWidth={2} />
                      </span>
                      <span>{messages.restoreItem}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="details-modal-footer">
            <button type="button" className="pill-btn pill-btn--accent" onClick={onRestoreAll}>
              <span className="inline-label-icon">
                <RotateCcw size={14} strokeWidth={2} />
              </span>
              <span>{messages.restoreAll}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
