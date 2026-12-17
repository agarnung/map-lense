import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTENT_TYPES,
  DEFAULT_SETTINGS,
  GRANULARITIES,
  MAP_MODES,
  MAX_RESULTS_OPTIONS,
  SORT_MODES,
} from '../config';
import {
  applyMapPick,
  buildScope,
  offlineContext,
  reverseGeocode,
} from '../lib/geo';
import { isAbort } from '../lib/http';
import { t } from '../i18n';
import { runPipeline, type StageId } from '../lib/pipeline';
import type {
  ContentType,
  Granularity,
  MapPick,
  PhotoItem,
  PlaceContext,
  Scope,
  Settings,
  SourceId,
  StageState,
} from '../types';

const STAGE_DEFS: { id: StageId; label: string }[] = [
  { id: 'place', label: 'Lugar' },
  { id: 'resolve', label: 'Entidades' },
  { id: 'sources', label: 'Fuentes' },
  { id: 'images', label: 'Fotos' },
  { id: 'faces', label: 'Contenido' },
];

const SETTINGS_KEY = 'world-faces:settings:v4';
const LEGACY_SETTINGS_KEYS = ['world-faces:settings:v3'];

const CONTENT_ALIASES: Record<string, ContentType> = {
  scenery: 'places',
  fauna: 'nature',
  flora: 'nature',
};

function normalizeContentTypes(value: unknown): ContentType[] {
  if (!Array.isArray(value)) return ['faces'];
  const valid = new Set(CONTENT_TYPES.map((item) => item.id));
  const types = value
    .map((item) => {
      if (typeof item !== 'string') return null;
      const mapped = CONTENT_ALIASES[item] ?? item;
      return valid.has(mapped as ContentType) ? (mapped as ContentType) : null;
    })
    .filter((item): item is ContentType => item !== null);
  return types.length > 0 ? [...new Set(types)] : ['faces'];
}

export type ExploreStatus = 'idle' | 'locating' | 'running' | 'done' | 'error';

function freshStages(): StageState[] {
  return STAGE_DEFS.map((stage) => ({ ...stage, status: 'idle' }));
}

function loadSettings(): Settings {
  try {
    let raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      for (const key of LEGACY_SETTINGS_KEYS) {
        raw = localStorage.getItem(key);
        if (raw) break;
      }
    }
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings> & {
      sceneryOnly?: boolean;
    };
    const migratedTypes =
      parsed.contentTypes ?? (parsed.sceneryOnly ? ['places'] : ['faces']);
    const merged = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      contentTypes: normalizeContentTypes(migratedTypes),
      sources: { ...DEFAULT_SETTINGS.sources, ...(parsed.sources ?? {}) },
    };
    if (!MAX_RESULTS_OPTIONS.includes(merged.maxResults)) {
      merged.maxResults = DEFAULT_SETTINGS.maxResults;
    }
    if (!MAP_MODES.some((mode) => mode.id === merged.mapMode)) {
      merged.mapMode = DEFAULT_SETTINGS.mapMode;
    }
    if (!SORT_MODES.some((mode) => mode.id === merged.sort)) {
      merged.sort = DEFAULT_SETTINGS.sort;
    }
    if (!GRANULARITIES.some((granularity) => granularity.id === merged.granularity)) {
      merged.granularity = DEFAULT_SETTINGS.granularity;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useExplore() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [status, setStatus] = useState<ExploreStatus>('idle');
  const [stages, setStages] = useState<StageState[]>(freshStages);
  const [place, setPlace] = useState<PlaceContext | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [items, setItems] = useState<PhotoItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  const abortRef = useRef<AbortController | null>(null);
  const lastCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastPickRef = useRef<MapPick | null>(null);
  const lastContextRef = useRef<PlaceContext | null>(null);

  const persist = useCallback((next: Settings) => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Best effort.
    }
  }, []);

  const run = useCallback(
    async (
      lat: number,
      lng: number,
      override?: Settings,
      pick?: MapPick | null,
      ctxOverride?: PlaceContext | null,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      lastCoordsRef.current = { lat, lng };
      lastPickRef.current = pick ?? null;
      lastContextRef.current = ctxOverride ?? null;

      const active = override ?? settingsRef.current;
      settingsRef.current = active;

      setStatus('locating');
      setError(null);
      setScope(null);
      setItems([]);
      setStages(freshStages());
      setPlace(ctxOverride ?? offlineContext(lat, lng));

      try {
        const geocodeStart = performance.now();
        const base = ctxOverride ?? (await reverseGeocode(lat, lng, controller.signal));
        const ctx = applyMapPick(base, pick);
        if (!ctxOverride && import.meta.env.DEV) {
          console.info(
            `[world-faces] geocode ${Math.round(performance.now() - geocodeStart)}ms`,
          );
        }
        if (controller.signal.aborted) return;
        setPlace(ctx);
        setStatus('running');

        await runPipeline({
          ctx,
          granularity: active.granularity,
          settings: active,
          signal: controller.signal,
          events: {
            onStage: (id, stageStatus, detail, count) => {
              setStages((prev) =>
                prev.map((stage) =>
                  stage.id === id
                    ? {
                        ...stage,
                        status: stageStatus,
                        detail: detail ?? stage.detail,
                        count: count ?? stage.count,
                      }
                    : stage,
                ),
              );
            },
            onScope: (nextScope) => setScope(nextScope),
            onCandidates: (nextItems) => setItems(nextItems),
            onItemUpdate: (item) => {
              setItems((prev) => {
                const index = prev.findIndex((entry) => entry.id === item.id);
                if (index === -1) return [...prev, item];
                const next = prev.slice();
                next[index] = item;
                return next;
              });
            },
            onDone: (finalItems) => {
              setItems(finalItems);
              setStatus('done');
            },
          },
        });
      } catch (err) {
        if (isAbort(err)) return;
        setPlace({ ...offlineContext(lat, lng), pending: false });
        setStatus('error');
        setError(err instanceof Error ? err.message : t('error.generic'));
      }
    },
    [],
  );

  const applySettings = useCallback(
    (patch: Partial<Settings>, rerun: boolean) => {
      const current = settingsRef.current;
      const next: Settings = {
        ...current,
        ...patch,
        sources: patch.sources
          ? { ...current.sources, ...patch.sources }
          : current.sources,
      };
      settingsRef.current = next;
      setSettings(next);
      persist(next);
      if (rerun && lastCoordsRef.current) {
        const pick = patch.granularity ? null : lastPickRef.current;
        void run(
          lastCoordsRef.current.lat,
          lastCoordsRef.current.lng,
          next,
          pick,
          lastContextRef.current,
        );
      }
    },
    [persist, run],
  );

  const explore = useCallback(
    (lat: number, lng: number, pick?: MapPick | null) => {
      void run(lat, lng, undefined, pick, null);
    },
    [run],
  );

  const exploreAt = useCallback(
    (
      lat: number,
      lng: number,
      granularity?: Granularity,
      pick?: MapPick | null,
      ctxOverride?: PlaceContext | null,
    ) => {
      const current = settingsRef.current;
      const next =
        granularity && granularity !== current.granularity
          ? { ...current, granularity }
          : current;
      if (next !== current) {
        settingsRef.current = next;
        setSettings(next);
        persist(next);
      }
      void run(lat, lng, next, pick, ctxOverride ?? null);
    },
    [persist, run],
  );

  const reload = useCallback(() => {
    if (lastCoordsRef.current) {
      void run(
        lastCoordsRef.current.lat,
        lastCoordsRef.current.lng,
        undefined,
        lastPickRef.current,
        lastContextRef.current,
      );
    }
  }, [run]);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    lastCoordsRef.current = null;
    lastPickRef.current = null;
    lastContextRef.current = null;
    setStatus('idle');
    setStages(freshStages());
    setPlace(null);
    setScope(null);
    setItems([]);
    setError(null);
    try {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search,
      );
    } catch {
      // Best effort.
    }
  }, []);

  const changeGranularity = useCallback(
    (granularity: Granularity) => applySettings({ granularity }, true),
    [applySettings],
  );

  const expandScope = useCallback(
    (granularity: Granularity) => {
      const current = settingsRef.current;
      if (
        current.granularity === granularity ||
        current.granularity === 'continent' ||
        granularity === 'continent'
      ) {
        return;
      }
      const next = { ...current, granularity };
      settingsRef.current = next;
      setSettings(next);
      persist(next);
      if (lastCoordsRef.current) {
        void run(
          lastCoordsRef.current.lat,
          lastCoordsRef.current.lng,
          next,
          null,
          lastContextRef.current,
        );
      }
    },
    [persist, run],
  );

  const expandToCountry = useCallback(
    () => expandScope('country'),
    [expandScope],
  );

  const nextScope = useMemo(() => {
    if (!place) return null;
    const order: Granularity[] = ['city', 'province', 'region', 'country'];
    const index = order.indexOf(settings.granularity);
    if (index < 0 || index >= order.length - 1) return null;
    const granularity = order[index + 1];
    return {
      granularity,
      title: buildScope(place, granularity).title,
    };
  }, [place, settings.granularity]);

  const toggleSource = useCallback(
    (source: SourceId) => {
      const current = settingsRef.current;
      applySettings(
        { sources: { ...current.sources, [source]: !current.sources[source] } },
        true,
      );
    },
    [applySettings],
  );

  const setFaceOnly = useCallback(
    (faceOnly: boolean) => applySettings({ faceOnly }, false),
    [applySettings],
  );

  const toggleContentType = useCallback(
    (contentType: ContentType) => {
      const current = settingsRef.current;
      const available = CONTENT_TYPES.find(
        (item) => item.id === contentType,
      )?.available;
      const active = current.contentTypes.includes(contentType);
      if (!active && !available) return;
      const next = active
        ? current.contentTypes.filter((item) => item !== contentType)
        : [...current.contentTypes, contentType];
      if (next.length === 0) return;
      applySettings({ contentTypes: next }, true);
    },
    [applySettings],
  );

  const setDeepScan = useCallback(
    (deepScan: boolean) => applySettings({ deepScan }, true),
    [applySettings],
  );

  const setSort = useCallback(
    (sort: Settings['sort']) => applySettings({ sort }, false),
    [applySettings],
  );

  const setMaxResults = useCallback(
    (maxResults: number) => applySettings({ maxResults }, true),
    [applySettings],
  );

  const setMapMode = useCallback(
    (mapMode: Settings['mapMode']) => applySettings({ mapMode }, false),
    [applySettings],
  );

  const setShowBorders = useCallback(
    (showBorders: boolean) => applySettings({ showBorders }, false),
    [applySettings],
  );

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  return {
    settings,
    status,
    stages,
    place,
    scope,
    items,
    error,
    explore,
    exploreAt,
    reload,
    clear,
    changeGranularity,
    expandScope,
    expandToCountry,
    nextScope,
    toggleSource,
    setFaceOnly,
    toggleContentType,
    setDeepScan,
    setSort,
    setMaxResults,
    setMapMode,
    setShowBorders,
  };
}
