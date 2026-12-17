import { PanelRightClose } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { APP } from '../config';
import { useI18n } from '../i18n';
import type { useExplore } from '../hooks/useExplore';
import type { PhotoItem } from '../types';
import { ContentPicker } from './ContentPicker';
import { Gallery } from './Gallery';
import { GranularityPicker } from './GranularityPicker';
import { Hero } from './Hero';
import { PipelineStatus } from './PipelineStatus';
import { PlaceHeader } from './PlaceHeader';
import { SortPicker } from './SortPicker';
import { SourceSettings } from './SourceSettings';

type Explore = ReturnType<typeof useExplore>;

const WIDTH_KEY = 'world-faces:panel-width';

function loadWidth(): number {
  try {
    const stored = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(stored) && stored >= 320
      ? Math.min(stored, 760)
      : 440;
  } catch {
    return 440;
  }
}

interface PanelProps {
  explore: Explore;
  visible: PhotoItem[];
  settingsOpen: boolean;
  open: boolean;
  onHide: () => void;
  onSurprise: () => void;
  onSelect: (item: PhotoItem) => void;
}

export function Panel({
  explore,
  visible,
  settingsOpen,
  open,
  onHide,
  onSurprise,
  onSelect,
}: PanelProps) {
  const { t } = useI18n();
  const hasPlace = !!explore.place;
  const detected = explore.items.filter(
    (item) => item.face && item.face.count > 0,
  ).length;
  const hasFaces = explore.settings.contentTypes.includes('faces');
  const hasPlaces = explore.settings.contentTypes.includes('places');
  const hasNature = explore.settings.contentTypes.includes('nature');
  const hasFood = explore.settings.contentTypes.includes('food');
  const showResults =
    hasPlace &&
    (explore.items.length > 0 ||
      explore.status === 'running' ||
      explore.status === 'done' ||
      explore.status === 'error');

  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = panelRef.current;
    if (!element) return;
    if (open) element.removeAttribute('inert');
    else element.setAttribute('inert', '');
  }, [open]);

  const [width, setWidth] = useState(loadWidth);
  const widthRef = useRef(width);
  widthRef.current = width;
  const dragRef = useRef<{ x: number; width: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, width: widthRef.current };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!dragRef.current) return;
    const delta = dragRef.current.x - event.clientX;
    const next = Math.max(320, Math.min(760, dragRef.current.width + delta));
    widthRef.current = next;
    setWidth(next);
  };

  const onPointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      localStorage.setItem(WIDTH_KEY, String(widthRef.current));
    } catch {
      // Best effort.
    }
  };

  return (
    <aside
      ref={panelRef}
      className={`panel ${hasPlace ? 'panel--active' : ''} ${
        open ? '' : 'panel--hidden'
      }`}
      aria-label={t('panel.aria')}
      aria-hidden={!open}
      style={{ '--panel-width': `${width}px` } as CSSProperties}
    >
      <span
        className="panel__resizer"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        aria-hidden="true"
      />
      <span className="panel__handle" aria-hidden="true" />
      <div className="panel__scroll">
        {hasPlace && explore.place ? (
          <PlaceHeader
            place={explore.place}
            scope={explore.scope}
            onClose={explore.clear}
            onReload={explore.reload}
            onHide={onHide}
          />
        ) : (
          <>
            <Hero onSurprise={onSurprise} />
            <button
              type="button"
              className="panel__hide icon-button"
              onClick={onHide}
              aria-label={t('panel.hide')}
              title={t('panel.hide')}
            >
              <PanelRightClose size={16} />
            </button>
          </>
        )}

        <GranularityPicker
          value={explore.settings.granularity}
          onChange={explore.changeGranularity}
          compact={hasPlace}
        />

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
          open={settingsOpen || !hasPlace}
          scrollOnOpen={settingsOpen}
        />

        {showResults && (
          <>
            <div className="result-bar">
              <span className="result-bar__count">
                <strong>{visible.length}</strong>{' '}
                {t('results.photos', { n: visible.length })}
              </span>
              <span className="result-bar__meta">
                {hasPlaces && !hasFaces
                  ? t('results.scenery', { n: visible.length })
                  : hasFaces && !hasPlaces
                    ? t('results.faces', { n: detected })
                    : hasNature && !hasFaces && !hasPlaces
                      ? t('results.nature', { n: visible.length })
                      : hasFood && !hasFaces && !hasPlaces
                        ? t('results.food', { n: visible.length })
                        : t('results.mixed', { n: visible.length })}{' '}
                ·{' '}
                {t('results.entities', { n: explore.scope?.entries.length ?? 0 })}
              </span>
            </div>

            <PipelineStatus
              stages={explore.stages}
              status={explore.status}
              error={explore.error}
            />

            <SortPicker
              value={explore.settings.sort}
              onChange={explore.setSort}
            />

            <Gallery
              items={visible}
              total={explore.items.length}
              faceOnly={explore.settings.faceOnly}
              contentTypes={explore.settings.contentTypes}
              status={explore.status}
              granularity={explore.settings.granularity}
              country={explore.place?.country ?? explore.scope?.entries[0]?.country}
              placeTitle={
                explore.scope?.title ??
                explore.place?.city ??
                explore.place?.country ??
                undefined
              }
              nextScope={explore.nextScope}
              onExpandScope={explore.expandScope}
              onExpandCountry={explore.expandToCountry}
              onSelect={onSelect}
            />

            <p className="panel__credits">
              {t('panel.credits')}
              <a
                className="panel__coffee"
                href={APP.coffee}
                target="_blank"
                rel="noreferrer"
              >
                {t('panel.coffee')}
              </a>
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
