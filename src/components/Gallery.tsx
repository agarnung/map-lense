import { Compass, ImageOff, ScanFace } from 'lucide-react';
import { GRANULARITIES, granularityText } from '../config';
import type { ExploreStatus } from '../hooks/useExplore';
import { useI18n } from '../i18n';
import type { ContentType, Granularity, PhotoItem } from '../types';
import { PhotoCard } from './PhotoCard';

interface GalleryProps {
  items: PhotoItem[];
  total: number;
  faceOnly: boolean;
  contentTypes: ContentType[];
  status: ExploreStatus;
  granularity: Granularity;
  country?: string;
  placeTitle?: string;
  nextScope: { granularity: Granularity; title: string } | null;
  onExpandScope: (granularity: Granularity) => void;
  onExpandCountry: () => void;
  onSelect: (item: PhotoItem) => void;
}

export function Gallery({
  items,
  total,
  faceOnly,
  contentTypes,
  status,
  granularity,
  country,
  placeTitle,
  nextScope,
  onExpandScope,
  onExpandCountry,
  onSelect,
}: GalleryProps) {
  const { t, lang } = useI18n();
  const hasFaces = contentTypes.includes('faces');
  const hasPlaces = contentTypes.includes('places');

  if (status === 'locating' || (status === 'running' && items.length === 0)) {
    const place = placeTitle || t('place.selected');
    const key =
      contentTypes.length > 1
        ? 'loading.mixed'
        : contentTypes[0] === 'food'
          ? 'loading.food'
          : contentTypes[0] === 'nature'
            ? 'loading.nature'
            : contentTypes[0] === 'places'
              ? 'loading.places'
              : 'loading.faces';
    return (
      <div className="gallery-loading" aria-busy="true">
        <p className="gallery-loading__question">{t(key, { place })}</p>
        <p className="gallery-loading__hint">{t('loading.hint')}</p>
        <div className="gallery">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="skeleton-card">
              <span className="skeleton-card__media" />
              <span className="skeleton-card__line" />
              <span className="skeleton-card__line skeleton-card__line--short" />
            </div>
          ))}
        </div>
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
      const canExpand =
        Boolean(country) &&
        granularity !== 'country' &&
        granularity !== 'continent';
      const nextLabel = nextScope
        ? granularityText(
            GRANULARITIES.find((item) => item.id === nextScope.granularity) ??
              GRANULARITIES[0],
            lang,
          ).label
        : '';
      return (
        <div className="empty">
          <ImageOff size={26} />
          <p className="empty__title">
            {canExpand
              ? t('gallery.localEmptyTitle')
              : t('gallery.emptyTitle')}
          </p>
          <p className="empty__text">
            {canExpand
              ? t('gallery.localEmptyText', { country: country ?? '' })
              : t('gallery.emptyText')}
          </p>
          {canExpand && nextScope && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => onExpandScope(nextScope.granularity)}
            >
              {t('gallery.expandScope', {
                level: nextLabel,
                title: nextScope.title,
              })}
            </button>
          )}
          {canExpand && nextScope?.granularity !== 'country' && (
            <button
              type="button"
              className="btn"
              onClick={onExpandCountry}
            >
              {t('gallery.expandCountry', { country: country ?? '' })}
            </button>
          )}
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
