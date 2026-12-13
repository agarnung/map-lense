import { Compass, ImageOff, ScanFace } from 'lucide-react';
import type { ExploreStatus } from '../hooks/useExplore';
import { useI18n } from '../i18n';
import type { ContentType, PhotoItem } from '../types';
import { PhotoCard } from './PhotoCard';

interface GalleryProps {
  items: PhotoItem[];
  total: number;
  faceOnly: boolean;
  contentTypes: ContentType[];
  status: ExploreStatus;
  onSelect: (item: PhotoItem) => void;
}

export function Gallery({
  items,
  total,
  faceOnly,
  contentTypes,
  status,
  onSelect,
}: GalleryProps) {
  const { t } = useI18n();
  const hasFaces = contentTypes.includes('faces');
  const hasPlaces = contentTypes.includes('places');

  if (status === 'locating' || (status === 'running' && items.length === 0)) {
    return (
      <div className="gallery" aria-busy="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="skeleton-card">
            <span className="skeleton-card__media" />
            <span className="skeleton-card__line" />
            <span className="skeleton-card__line skeleton-card__line--short" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    if (total > 0 && hasPlaces && !hasFaces) {
      return (
        <div className="empty">
          <ImageOff size={26} />
          <p className="empty__title">{t('gallery.noSceneryTitle')}</p>
          <p className="empty__text">
            {t('gallery.noSceneryText', { total })}
          </p>
        </div>
      );
    }
    if (total > 0 && hasFaces && faceOnly) {
      return (
        <div className="empty">
          <ScanFace size={26} />
          <p className="empty__title">{t('gallery.noFacesTitle')}</p>
          <p className="empty__text">
            {t('gallery.noFacesText', { total })}
          </p>
        </div>
      );
    }
    if (total > 0 && !hasFaces && !hasPlaces) {
      return (
        <div className="empty">
          <ImageOff size={26} />
          <p className="empty__title">{t('gallery.noContentTitle')}</p>
          <p className="empty__text">
            {t('gallery.noContentText', { total })}
          </p>
        </div>
      );
    }
    if (total === 0 && status === 'done') {
      return (
        <div className="empty">
          <ImageOff size={26} />
          <p className="empty__title">{t('gallery.emptyTitle')}</p>
          <p className="empty__text">{t('gallery.emptyText')}</p>
        </div>
      );
    }
    if (status === 'error') {
      return (
        <div className="empty">
          <Compass size={26} />
          <p className="empty__title">{t('gallery.errorTitle')}</p>
          <p className="empty__text">{t('gallery.errorText')}</p>
        </div>
      );
    }
    return null;
  }

  return (
    <div className="gallery">
      {items.map((item) => (
        <PhotoCard key={item.id} item={item} onSelect={() => onSelect(item)} />
      ))}
    </div>
  );
}
