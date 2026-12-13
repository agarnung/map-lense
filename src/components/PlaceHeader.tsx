import { MapPin, PanelRightClose, RefreshCw, X } from 'lucide-react';
import { tContinent, tSubregion, useI18n } from '../i18n';
import { formatCoord } from '../lib/format';
import type { PlaceContext, Scope } from '../types';

interface PlaceHeaderProps {
  place: PlaceContext;
  scope: Scope | null;
  onClose: () => void;
  onReload: () => void;
  onHide: () => void;
}

export function PlaceHeader({
  place,
  scope,
  onClose,
  onReload,
  onHide,
}: PlaceHeaderProps) {
  const { t } = useI18n();
  const pending = !!place.pending && !scope;
  const subtitle = pending
    ? t('place.obtaining')
    : scope?.subtitle || [place.region, place.country].filter(Boolean).join(' · ');
  const provider =
    place.provider === 'bigdatacloud'
      ? 'BigDataCloud'
      : place.provider === 'nominatim'
        ? 'OpenStreetMap'
        : place.provider === 'photon'
          ? 'Photon'
          : pending
          ? '…'
          : t('place.offline');

  return (
    <header className="place-header">
      <div className="place-header__top">
        <span className="place-header__eyebrow">
          {pending
            ? t('place.searching')
            : tSubregion(place.continent) || tContinent(place.continent)}
        </span>
        <div className="place-header__actions">
          <button
            type="button"
            className="icon-button"
            onClick={onHide}
            aria-label={t('panel.hide')}
            title={t('panel.hide')}
          >
            <PanelRightClose size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onReload}
            aria-label={t('place.reload')}
            title={t('place.reload')}
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t('place.close')}
            title={t('place.close')}
          >
            <X size={16} />
          </button>
        </div>
      </div>
      <h2 className="place-header__title">
        {pending
          ? t('place.locating')
          : scope?.title ||
            place.city ||
            place.province ||
            place.region ||
            place.country ||
            t('place.selected')}
      </h2>
      <p className="place-header__subtitle">{subtitle}</p>
      {scope?.note && <p className="place-header__note">{scope.note}</p>}
      <div className="place-header__coords">
        <MapPin size={13} />
        <span>{formatCoord(place.lat, place.lng)}</span>
        <span className="dot" />
        <span>{provider}</span>
      </div>
    </header>
  );
}
