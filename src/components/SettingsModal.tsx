import { useEffect, useRef } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useI18n } from '../i18n';
import type { useExplore } from '../hooks/useExplore';
import { ContentPicker } from './ContentPicker';
import { SourceSettings } from './SourceSettings';

type Explore = ReturnType<typeof useExplore>;

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  explore: Explore;
}

export function SettingsModal({ open, onClose, explore }: SettingsModalProps) {
  const { t } = useI18n();
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(open, contentRef);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={t('settings.title')}>
      <button
        type="button"
        className="modal__backdrop"
        onClick={onClose}
        aria-label={t('about.close')}
      />
      <div className="modal__content modal__content--settings" ref={contentRef}>
        <button
          type="button"
          className="modal__close icon-button"
          onClick={onClose}
          aria-label={t('about.close')}
        >
          <X size={18} />
        </button>

        <span className="modal__eyebrow">
          <SlidersHorizontal size={12} /> {t('topbar.settings')}
        </span>
        <h2 className="modal__title">{t('settings.title')}</h2>

        <ContentPicker
          value={explore.settings.contentTypes}
          onChange={explore.toggleContentType}
        />

        <SourceSettings
          settings={explore.settings}
          onToggleSource={explore.toggleSource}
          onFaceOnly={explore.setFaceOnly}
          onDeepScan={explore.setDeepScan}
          onMaxResults={explore.setMaxResults}
          onMapMode={explore.setMapMode}
          onBorders={explore.setShowBorders}
          open
        />
      </div>
    </div>
  );
}
