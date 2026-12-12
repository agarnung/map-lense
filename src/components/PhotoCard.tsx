import { useEffect, useState, type CSSProperties } from 'react';
import { ScanFace, ShieldQuestion } from 'lucide-react';
import { SOURCES, sourceText } from '../config';
import { useI18n } from '../i18n';
import type { PhotoItem } from '../types';

interface PhotoCardProps {
  item: PhotoItem;
  onSelect: () => void;
}

export function PhotoCard({ item, onSelect }: PhotoCardProps) {
  const { t, lang } = useI18n();
  const meta = SOURCES[item.source];
  const source = sourceText(meta, lang);
  const pending = item.status === 'pending' || item.status === 'detecting';
  const faces = item.face?.count ?? 0;
  const [src, setSrc] = useState(item.face?.cropUrl ?? item.thumbUrl);

  useEffect(() => {
    setSrc(item.face?.cropUrl ?? item.thumbUrl);
  }, [item.face?.cropUrl, item.thumbUrl]);

  return (
    <button
      type="button"
      className={`photo-card ${pending ? 'is-pending' : ''}`}
      onClick={onSelect}
      title={item.personName || item.title}
    >
      <div className="photo-card__media">
        <img
          src={src}
          alt={item.personName || item.title}
          loading="lazy"
          onError={() => {
            if (src !== item.thumbUrl) setSrc(item.thumbUrl);
          }}
        />
        {pending && <span className="photo-card__shimmer" />}
        <span
          className="photo-card__tier"
          style={{ '--accent': meta.accent } as CSSProperties}
          title={t('card.tierHint')}
        >
          {meta.tier}
        </span>
        {faces > 0 && (
          <span className="photo-card__faces">
            <ScanFace size={12} /> {faces}
          </span>
        )}
        {item.status === 'unverified' && (
          <span className="photo-card__unverified" title={t('card.unverified')}>
            <ShieldQuestion size={12} />
          </span>
        )}
      </div>
      <div className="photo-card__body">
        <span className="photo-card__name">{item.personName || item.title}</span>
        <span className="photo-card__meta">
          {item.scopeLabel} · {source.short}
        </span>
        {item.license && <span className="photo-card__license">{item.license}</span>}
      </div>
    </button>
  );
}
