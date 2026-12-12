import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  GRANULARITIES,
  MAP_MODES,
  MAX_RESULTS_OPTIONS,
  SORT_MODES,
} from '../config';
import { offlineContext, reverseGeocode } from '../lib/geo';
import { isAbort } from '../lib/http';
import { t } from '../i18n';
import { runPipeline, type StageId } from '../lib/pipeline';
import type {
  Granularity,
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
  { id: 'faces', label: 'Caras' },
];

const SETTINGS_KEY = 'world-faces:settings:v3';

export type ExploreStatus = 'idle' | 'locating' | 'running' | 'done' | 'error';

function freshStages(): StageState[] {
  return STAGE_DEFS.map((stage) => ({ ...stage, status: 'idle' }));
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const merged = {
      ...DEFAULT_SETTINGS,
      ...parsed,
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

  const persist = useCallback((next: Settings) => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Best effort.
    }
  }, []);

  const run = useCallback(
    async (lat: number, lng: number, override?: Settings) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      lastCoordsRef.current = { lat, lng };

      const active = override ?? settingsRef.current;
      settingsRef.current = active;

      setStatus('locating');
      setError(null);
      setScope(null);
      setItems([]);
      setStages(freshStages());
      setPlace(offlineContext(lat, lng));

      try {
        const geocodeStart = performance.now();
        const ctx = await reverseGeocode(lat, lng, controller.signal);
        if (import.meta.env.DEV) {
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
        void run(lastCoordsRef.current.lat, lastCoordsRef.current.lng, next);
      }
    },
    [persist, run],
  );

  const explore = useCallback(
    (lat: number, lng: number) => {
      void run(lat, lng);
    },
    [run],
  );

  const exploreAt = useCallback(
    (lat: number, lng: number, granularity?: Granularity) => {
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
      void run(lat, lng, next);
    },
    [persist, run],
  );

  const reload = useCallback(() => {
    if (lastCoordsRef.current) {
      void run(lastCoordsRef.current.lat, lastCoordsRef.current.lng);
    }
  }, [run]);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    lastCoordsRef.current = null;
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

  const setCapitalOnly = useCallback(
    (capitalOnly: boolean) => applySettings({ capitalOnly }, true),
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
    toggleSource,
    setFaceOnly,
    setDeepScan,
    setSort,
    setMaxResults,
    setMapMode,
    setCapitalOnly,
    setShowBorders,
  };
}
