import React, { useEffect } from 'react';
import { Download, ExternalLink, EyeOff, FolderOpen, MonitorPlay, X } from 'lucide-react';
import { Messages } from '../i18n/strings';
import { MediaDetails, MediaItem } from '../types';

interface MediaDetailsModalProps {
  item: MediaItem;
  details: MediaDetails | null;
  loading: boolean;
  messages: Messages;
  onSaveAs: () => void;
  onOpenExplorer: () => void;
  onOpenSteam: () => void;
  onApplyWallpaperEngine: () => void;
  onHide?: () => void;
  onClose: () => void;
}

export const MediaDetailsModal: React.FC<MediaDetailsModalProps> = ({
  item,
  details,
  loading,
  messages,
  onSaveAs,
  onOpenExplorer,
  onOpenSteam,
  onApplyWallpaperEngine,
  onHide,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const sections = details
    ? [
        { title: messages.detailSectionProject, fields: details.projectFields },
        { title: messages.detailSectionMedia, fields: details.mediaFields },
        { title: messages.detailSectionFile, fields: details.fileFields },
      ].filter((sec) => sec.fields.length > 0)
    : [];

  const canApplyWe = Boolean(details?.hasProjectJson);
  const workshopId = details?.workshopId || item.workshopId;

  return (
    <div className="passcode-backdrop" onClick={onClose}>
      <div
        className="details-modal glass-floating"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="details-modal-head">
          <div className="details-modal-thumb">
            {item.previewUrl ? (
              <img src={item.previewUrl} alt={item.title} />
            ) : item.kind === 'image' ? (
              <img src={item.mediaUrl} alt={item.title} />
            ) : (
              <video src={`${item.mediaUrl}#t=0.5`} preload="metadata" muted playsInline />
            )}
          </div>
          <div className="details-modal-heading">
            <h3 className="details-modal-title">{item.title}</h3>
            <span className="details-modal-path" title={item.filePath}>
              {item.filePath}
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

        <div className="details-modal-body">
          {loading ? (
            <div className="details-loading">…</div>
          ) : (
            sections.map((sec) => (
              <div className="details-section" key={sec.title}>
                <div className="details-section-title">{sec.title}</div>
                <div className="details-grid">
                  {sec.fields.map((field) => (
                    <div
                      className={`details-row${
                        field.key === 'description' ? ' details-row--block' : ''
                      }`}
                      key={field.key}
                    >
                      <span className="details-key">
                        {messages.detailLabels[field.key] || field.key}
                      </span>
                      <span className="details-val">{field.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="details-modal-footer">
          {onHide && (
            <button type="button" className="pill-btn" onClick={onHide}>
              <span className="inline-label-icon">
                <EyeOff size={14} strokeWidth={2} />
              </span>
              <span>{messages.hideItem}</span>
            </button>
          )}

          <button type="button" className="pill-btn" onClick={onSaveAs}>
            <span className="inline-label-icon">
              <Download size={14} strokeWidth={2} />
            </span>
            <span>{messages.saveAs}</span>
          </button>

          <button type="button" className="pill-btn" onClick={onOpenExplorer}>
            <span className="inline-label-icon">
              <FolderOpen size={14} strokeWidth={2} />
            </span>
            <span>{messages.openInExplorer}</span>
          </button>

          {workshopId && (
            <button type="button" className="pill-btn" onClick={onOpenSteam}>
              <span className="inline-label-icon">
                <ExternalLink size={14} strokeWidth={2} />
              </span>
              <span>Steam</span>
            </button>
          )}

          {canApplyWe && (
            <button
              type="button"
              className="pill-btn pill-btn--accent"
              onClick={onApplyWallpaperEngine}
            >
              <span className="inline-label-icon">
                <MonitorPlay size={14} strokeWidth={2} />
              </span>
              <span>Wallpaper Engine</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
