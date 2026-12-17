import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  ScanFace,
  ShieldQuestion,
  X,
} from 'lucide-react';
import { SOURCES, sourceText } from '../config';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useI18n } from '../i18n';
import type { PhotoItem } from '../types';

interface LightboxProps {
  item: PhotoItem;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
}

function hiResSource(item: PhotoItem): string {
  if (item.thumbUrl.includes('/640px-')) {
    return item.thumbUrl.replace('/640px-', '/1280px-');
  }
  return item.fullUrl || item.thumbUrl;
}

export function Lightbox({
  item,
  onClose,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
}: LightboxProps) {
  const { t, lang } = useI18n();
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(true, contentRef);
  const [src, setSrc] = useState(() => hiResSource(item));
  const meta = SOURCES[item.source];
  const source = sourceText(meta, lang);
  const title = item.personName || item.commonName || item.title;

  useEffect(() => {
    setSrc(hiResSource(item));
  }, [item]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft' && hasPrev) onPrev();
      if (event.key === 'ArrowRight' && hasNext) onNext();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  const boxWidth = item.face?.detectionWidth || item.width || 0;
  const boxHeight = item.face?.detectionHeight || item.height || 0;
  const canDrawBoxes =
    !!item.face &&
    item.face.boxes.length > 0 &&
    boxWidth > 0 &&
    boxHeight > 0;

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={item.title}>
      <button
        type="button"
        className="lightbox__backdrop"
        onClick={onClose}
        aria-label={t('lightbox.close')}
      />

      <div className="lightbox__content" ref={contentRef}>
        <button
          type="button"
          className="lightbox__close icon-button"
          onClick={onClose}
          aria-label={t('lightbox.close')}
        >
          <X size={18} />
        </button>

        <div className="lightbox__stage">
          <div className="lightbox__frame">
            <img
              src={src}
              alt={title}
              width={item.width}
              height={item.height}
              onError={() => {
                if (src !== item.thumbUrl) setSrc(item.thumbUrl);
              }}
            />
            {canDrawBoxes && (
              <div className="lightbox__boxes" aria-hidden="true">
                {item.face!.boxes.map((box, index) => (
                  <span
                    key={index}
                    style={{
                      left: `${(box.x / boxWidth) * 100}%`,
                      top: `${(box.y / boxHeight) * 100}%`,
                      width: `${(box.w / boxWidth) * 100}%`,
                      height: `${(box.h / boxHeight) * 100}%`,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {hasPrev && (
            <button
              type="button"
              className="lightbox__nav lightbox__nav--prev"
              onClick={onPrev}
              aria-label={t('lightbox.prev')}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              className="lightbox__nav lightbox__nav--next"
              onClick={onNext}
              aria-label={t('lightbox.next')}
            >
              <ArrowRight size={20} />
            </button>
          )}
        </div>

        <aside className="lightbox__info">
          <span className="lightbox__eyebrow" style={{ color: meta.accent }}>
            {t('lightbox.source', { tier: meta.tier, name: source.name })}
          </span>
          <h3 className="lightbox__title">{title}</h3>
          <p className="lightbox__scope">{item.scopeLabel}</p>

          <dl className="lightbox__facts">
            {item.scientificName && (
              <div>
                <dt>{t('lightbox.scientific')}</dt>
                <dd>{item.scientificName}</dd>
              </div>
            )}
            {item.observedAt && (
              <div>
                <dt>{t('lightbox.observed')}</dt>
                <dd>{item.observedAt}</dd>
              </div>
            )}
            {item.subtitle && (
              <div>
                <dt>{t('lightbox.place')}</dt>
                <dd>{item.subtitle}</dd>
              </div>
            )}
            {item.contentType === 'faces' && (
              <div>
                <dt>{t('lightbox.faces')}</dt>
                <dd>
                  {item.face && item.face.count > 0 ? (
                    <span className="inline-icon">
                      <ScanFace size={14} /> {item.face.count}
                    </span>
                  ) : item.status === 'unverified' ? (
                    <span className="inline-icon">
                      <ShieldQuestion size={14} /> {t('lightbox.unverified')}
                    </span>
                  ) : (
                    t('lightbox.none')
                  )}
                </dd>
              </div>
            )}
            {item.license && (
              <div>
                <dt>{t('lightbox.license')}</dt>
                <dd>
                  {item.licenseUrl ? (
                    <a
                      href={item.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.license}
                    </a>
                  ) : (
                    item.license
                  )}
                </dd>
              </div>
            )}
            {item.credit && (
              <div>
                <dt>{t('lightbox.credit')}</dt>
                <dd>{item.credit}</dd>
              </div>
            )}
          </dl>

          {item.pageUrl && (
            <a
              className="btn btn--ghost btn--wide"
              href={item.pageUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={15} /> {t('lightbox.openOriginal')}
            </a>
          )}

          <p className="lightbox__note">{t('lightbox.note')}</p>
        </aside>
      </div>
    </div>
  );
}
