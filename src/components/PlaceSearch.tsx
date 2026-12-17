import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { GRANULARITIES, granularityText } from '../config';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useI18n } from '../i18n';
import { isAbort } from '../lib/http';
import {
  searchPlaces,
  type PlaceSearchResult,
} from '../lib/placeSearch';
import type { Granularity } from '../types';

interface PlaceSearchProps {
  open: boolean;
  onClose: () => void;
  onSelect: (result: PlaceSearchResult, useResultLevel: boolean) => void;
  granularity: Granularity;
}

type SearchStatus = 'idle' | 'loading' | 'done' | 'empty' | 'error';

function kindLabel(kind: string, t: (key: string) => string): string {
  switch (kind) {
    case 'continent':
      return t('search.kind.continent');
    case 'country':
      return t('search.kind.country');
    case 'state':
    case 'region':
      return t('search.kind.region');
    case 'county':
    case 'province':
      return t('search.kind.province');
    case 'city':
    case 'town':
    case 'village':
    case 'municipality':
      return t('search.kind.city');
    case 'district':
    case 'borough':
    case 'suburb':
    case 'locality':
      return t('search.kind.district');
    case 'house':
    case 'street':
      return t('search.kind.address');
    case 'coordinates':
      return t('search.kind.coordinates');
    default:
      return t('search.kind.other');
  }
}

export function PlaceSearch({
  open,
  onClose,
  onSelect,
  granularity,
}: PlaceSearchProps) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [active, setActive] = useState(0);
  const [useResultLevel, setUseResultLevel] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(open, contentRef);

  const currentLevel = useMemo(() => {
    const item = GRANULARITIES.find((entry) => entry.id === granularity);
    return item ? granularityText(item, lang).label : granularity;
  }, [granularity, lang]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setStatus('idle');
      setActive(0);
      return;
    }

    const controller = new AbortController();
    setStatus('loading');
    const timer = window.setTimeout(async () => {
      try {
        const next = await searchPlaces(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        setResults(next);
        setActive(0);
        setStatus(next.length > 0 ? 'done' : 'empty');
      } catch (err) {
        if (controller.signal.aborted || isAbort(err)) return;
        setResults([]);
        setStatus('error');
      }
    }, 380);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const choose = (result: PlaceSearchResult) => {
    onSelect(result, useResultLevel && Boolean(result.granularity));
  };

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const result = results[active];
      if (result) choose(result);
    }
  };

  if (!open) return null;

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('search.title')}
    >
      <button
        type="button"
        className="modal__backdrop"
        onClick={onClose}
        aria-label={t('lightbox.close')}
      />
      <div className="modal__content modal__content--search" ref={contentRef}>
        <button
          type="button"
          className="modal__close icon-button"
          onClick={onClose}
          aria-label={t('lightbox.close')}
        >
          <X size={18} />
        </button>

        <span className="modal__eyebrow">
          <Search size={12} /> {t('search.eyebrow')}
        </span>
        <h2 className="modal__title">{t('search.title')}</h2>

        <label className="place-search__field">
          <Search size={16} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            autoComplete="off"
            spellCheck={false}
          />
          {status === 'loading' && <Loader2 size={16} className="spin" />}
        </label>
        <p className="place-search__hint">{t('search.hint')}</p>

        <div className="place-search__levels" role="group" aria-label={t('search.levelAria')}>
          <button
            type="button"
            className={`place-search__level ${useResultLevel ? 'is-active' : ''}`}
            onClick={() => setUseResultLevel(true)}
          >
            {t('search.useResult')}
          </button>
          <button
            type="button"
            className={`place-search__level ${!useResultLevel ? 'is-active' : ''}`}
            onClick={() => setUseResultLevel(false)}
          >
            {t('search.useCurrent', { level: currentLevel })}
          </button>
        </div>

        <div className="place-search__results" role="listbox">
          {status === 'idle' && (
            <p className="place-search__status">{t('search.idle')}</p>
          )}
          {status === 'loading' && results.length === 0 && (
            <p className="place-search__status">{t('search.searching')}</p>
          )}
          {status === 'empty' && (
            <p className="place-search__status">{t('search.empty')}</p>
          )}
          {status === 'error' && (
            <p className="place-search__status place-search__status--error">
              {t('search.error')}
            </p>
          )}
          {results.map((result, index) => (
            <button
              key={result.id}
              type="button"
              role="option"
              aria-selected={index === active}
              className={`place-search__result ${index === active ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(result)}
            >
              <span className="place-search__result-icon">
                <MapPin size={15} />
              </span>
              <span className="place-search__result-main">
                <span className="place-search__result-name">{result.name}</span>
                {result.subtitle && (
                  <span className="place-search__result-sub">{result.subtitle}</span>
                )}
              </span>
              <span className="place-search__badge">
                {kindLabel(result.kind, t)}
              </span>
            </button>
          ))}
        </div>

        <p className="place-search__attribution">
          {t('search.attribution')}{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap
          </a>
        </p>
      </div>
    </div>
  );
}
