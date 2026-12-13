import { useEffect, useRef, type CSSProperties } from 'react';
import {
  ChevronDown,
  Landmark,
  Globe2,
  ScanFace,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  MAP_MODES,
  MAX_RESULTS_OPTIONS,
  SOURCE_ORDER,
  SOURCES,
  mapModeText,
  sourceText,
} from '../config';
import { useI18n } from '../i18n';
import type { MapMode, Settings, SourceId } from '../types';

interface SourceSettingsProps {
  settings: Settings;
  onToggleSource: (source: SourceId) => void;
  onFaceOnly: (value: boolean) => void;
  onDeepScan: (value: boolean) => void;
  onMaxResults: (value: number) => void;
  onMapMode: (value: MapMode) => void;
  onCapitalOnly: (value: boolean) => void;
  onBorders: (value: boolean) => void;
  open: boolean;
  scrollOnOpen?: boolean;
}

export function SourceSettings({
  settings,
  onToggleSource,
  onFaceOnly,
  onDeepScan,
  onMaxResults,
  onMapMode,
  onCapitalOnly,
  onBorders,
  open,
  scrollOnOpen = false,
}: SourceSettingsProps) {
  const { t, lang } = useI18n();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const facesSelected = settings.contentTypes.includes('faces');
  const visibleSources = SOURCE_ORDER.filter((id) =>
    SOURCES[id].contentTypes.some((type) =>
      settings.contentTypes.includes(type),
    ),
  );

  useEffect(() => {
    if (!scrollOnOpen) return;
    const timer = window.setTimeout(() => {
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [scrollOnOpen]);

  return (
    <details ref={detailsRef} className="settings" open={open}>
      <summary className="settings__summary">
        <span className="settings__title">
          <SlidersHorizontal size={14} /> {t('settings.title')}
        </span>
        <ChevronDown size={16} className="settings__chevron" />
      </summary>
      <div className="settings__body">
        <div className="setting-group">
          <span className="setting-group__label">{t('settings.max')}</span>
          <div className="range">
            <input
              type="range"
              min={5}
              max={50}
              step={5}
              value={settings.maxResults}
              onChange={(event) => onMaxResults(Number(event.target.value))}
              aria-label={t('settings.maxAria')}
              aria-valuetext={`${settings.maxResults}`}
            />
            <span className="range__value">{settings.maxResults}</span>
          </div>
        </div>

        <div className="setting-group">
          <span className="setting-group__label">{t('settings.mapBase')}</span>
          <div className="segmented" role="group" aria-label={t('settings.mapAria')}>
            {MAP_MODES.map((mode) => {
              const text = mapModeText(mode, lang);
              return (
                <button
                  key={mode.id}
                  type="button"
                  title={text.hint}
                  aria-pressed={settings.mapMode === mode.id}
                  className={`segmented__item ${settings.mapMode === mode.id ? 'is-active' : ''}`}
                  onClick={() => onMapMode(mode.id)}
                >
                  {text.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="source-list">
          {visibleSources.map((id) => {
            const meta = SOURCES[id];
            const text = sourceText(meta, lang);
            const enabled = settings.sources[id];
            return (
              <label
                key={id}
                className={`source ${enabled ? 'is-on' : ''}`}
                style={{ '--accent': meta.accent } as CSSProperties}
              >
                <span className="source__tier">{meta.tier}</span>
                <span className="source__text">
                  <span className="source__name">{text.name}</span>
                  <span className="source__desc">{text.description}</span>
                </span>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={() => onToggleSource(id)}
                />
                <span className="switch" aria-hidden="true" />
              </label>
            );
          })}
        </div>

        <div className="toggle-row">
          <label
            className={`toggle ${facesSelected ? '' : 'is-disabled'}`}
            title={t('settings.faceOnlyHint')}
          >
            <input
              type="checkbox"
              checked={facesSelected && settings.faceOnly}
              disabled={!facesSelected}
              onChange={(event) => onFaceOnly(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
            <span className="toggle__label">
              <ScanFace size={15} /> {t('settings.faceOnly')}
            </span>
          </label>
          <label
            className={`toggle ${facesSelected ? '' : 'is-disabled'}`}
            title={t('settings.deepScanHint')}
          >
            <input
              type="checkbox"
              checked={facesSelected && settings.deepScan}
              disabled={!facesSelected}
              onChange={(event) => onDeepScan(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
            <span className="toggle__label">
              <Sparkles size={15} /> {t('settings.deepScan')}
            </span>
          </label>
          <label className="toggle" title={t('settings.capitalHint')}>
            <input
              type="checkbox"
              checked={settings.capitalOnly}
              onChange={(event) => onCapitalOnly(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
            <span className="toggle__label">
              <Landmark size={15} /> {t('settings.capitalOnly')}
            </span>
          </label>
          <label className="toggle" title={t('settings.bordersHint')}>
            <input
              type="checkbox"
              checked={settings.showBorders}
              onChange={(event) => onBorders(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
            <span className="toggle__label">
              <Globe2 size={15} /> {t('settings.borders')}
            </span>
          </label>
        </div>

        <p className="settings__note">{t('settings.note')}</p>
      </div>
    </details>
  );
}
