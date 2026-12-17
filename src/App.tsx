import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { Lightbox } from './components/Lightbox';
import { MapView } from './components/MapView';
import { PanelRightOpen } from 'lucide-react';
import { Panel } from './components/Panel';
import { PlaceSearch } from './components/PlaceSearch';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { GRANULARITIES } from './config';
import { SURPRISE_PLACES } from './data/surprise';
import { useExplore } from './hooks/useExplore';
import { useTheme } from './hooks/useTheme';
import { useI18n } from './i18n';
import type { PlaceSearchResult } from './lib/placeSearch';
import { sortItems } from './lib/sort';
import type { Granularity, MapPick, PhotoItem } from './types';

export default function App() {
  const explore = useExplore();
  const { t, lang } = useI18n();
  const { theme, toggle: toggleTheme } = useTheme();
  const exploreRef = useRef(explore);
  exploreRef.current = explore;

  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => {
    try {
      return localStorage.getItem('world-faces:panel-open') !== '0';
    } catch {
      return true;
    }
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const visible = useMemo(() => {
    const types = new Set(explore.settings.contentTypes);
    const list = explore.items.filter((item) => {
      if (!types.has(item.contentType)) return false;
      if (item.contentType !== 'faces') return true;
      if (!explore.settings.faceOnly) return true;
      return (
        item.status === 'pending' ||
        item.status === 'detecting' ||
        (item.face && item.face.count > 0)
      );
    });
    return sortItems(list, explore.settings.sort);
  }, [
    explore.items,
    explore.settings.contentTypes,
    explore.settings.faceOnly,
    explore.settings.sort,
  ]);

  const selectedIndex = selectedId
    ? visible.findIndex((item) => item.id === selectedId)
    : -1;
  const selected = selectedIndex >= 0 ? visible[selectedIndex] : null;

  useEffect(() => {
    if (selectedId && !visible.some((item) => item.id === selectedId)) {
      setSelectedId(null);
    }
  }, [visible, selectedId]);

  useEffect(() => {
    const applyHash = () => {
      const raw = window.location.hash.replace(/^#/, '');
      if (!raw) return;
      const [latRaw, lngRaw, granularityRaw] = raw.split(',');
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
      const granularity = GRANULARITIES.find((item) => item.id === granularityRaw);
      const current = exploreRef.current.place;
      const samePlace =
        current &&
        Math.abs(current.lat - lat) < 1e-4 &&
        Math.abs(current.lng - lng) < 1e-4;
      const sameGranularity =
        !granularity ||
        exploreRef.current.settings.granularity === granularity.id;
      if (samePlace && sameGranularity) return;
      exploreRef.current.exploreAt(
        lat,
        lng,
        granularity?.id as Granularity | undefined,
      );
    };
    const timer = window.setTimeout(applyHash, 320);
    window.addEventListener('hashchange', applyHash);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', applyHash);
    };
  }, []);

  useEffect(() => {
    if (!explore.place) return;
    const { lat, lng } = explore.place;
    const hash = `#${lat.toFixed(4)},${lng.toFixed(4)},${explore.settings.granularity}`;
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  }, [explore.place, explore.settings.granularity]);

  useEffect(() => {
    try {
      localStorage.setItem('world-faces:panel-open', panelOpen ? '1' : '0');
    } catch {
      // Best effort.
    }
  }, [panelOpen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handlePick = useCallback(
    (lat: number, lng: number, pick?: MapPick) => {
      setSelectedId(null);
      exploreRef.current.explore(lat, lng, pick);
    },
    [],
  );

  const toggleThemeAndMap = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    const mode = exploreRef.current.settings.mapMode;
    if (mode === 'dark' || mode === 'light') {
      exploreRef.current.setMapMode(next === 'light' ? 'light' : 'dark');
    }
  }, [theme, toggleTheme]);

  const surprise = useCallback(() => {
    const place =
      SURPRISE_PLACES[Math.floor(Math.random() * SURPRISE_PLACES.length)];
    setSelectedId(null);
    setToast(
      t('toast.surprise', {
        name: place.name,
        note: lang === 'es' ? place.note : place.country,
      }),
    );
    exploreRef.current.explore(place.lat, place.lng);
  }, [t, lang]);

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setToast(t('toast.geolocationUnsupported'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setSelectedId(null);
        exploreRef.current.explore(
          position.coords.latitude,
          position.coords.longitude,
        );
      },
      (error) => {
        setLocating(false);
        const key =
          error.code === 1
            ? 'toast.locationDenied'
            : error.code === 2
              ? 'toast.locationUnavailable'
              : 'toast.locationTimeout';
        if (import.meta.env.DEV) {
          console.info('[geo] location error', error.code, error.message);
        }
        setToast(t(key));
      },
      { enableHighAccuracy: false, timeout: 30000, maximumAge: 600000 },
    );
  }, [t]);

  const handleSearchSelect = useCallback(
    (result: PlaceSearchResult, useResultLevel: boolean) => {
      setSearchOpen(false);
      setSelectedId(null);
      exploreRef.current.exploreAt(
        result.lat,
        result.lng,
        useResultLevel ? result.granularity : undefined,
        undefined,
        useResultLevel ? result.context : undefined,
      );
      setToast(t('toast.search', { name: result.name }));
    },
    [t],
  );

  const openItem = useCallback((item: PhotoItem) => {
    setSelectedId(item.id);
  }, []);

  const goPrev = useCallback(() => {
    if (selectedIndex > 0) setSelectedId(visible[selectedIndex - 1].id);
  }, [selectedIndex, visible]);

  const goNext = useCallback(() => {
    if (selectedIndex >= 0 && selectedIndex < visible.length - 1) {
      setSelectedId(visible[selectedIndex + 1].id);
    }
  }, [selectedIndex, visible]);

  return (
    <div className="app">
      <MapView
        place={explore.place}
        scope={explore.scope}
        granularity={explore.settings.granularity}
        mapMode={explore.settings.mapMode}
        showBorders={explore.settings.showBorders}
        onPick={handlePick}
      />

      <TopBar
        onSurprise={surprise}
        onLocate={locate}
        onSearch={() => setSearchOpen(true)}
        onAbout={() => setAboutOpen(true)}
        onSettings={() => setSettingsOpen((value) => !value)}
        settingsOpen={settingsOpen}
        locating={locating}
        theme={theme}
        onToggleTheme={toggleThemeAndMap}
      />

      <Panel
        explore={explore}
        visible={visible}
        settingsOpen={settingsOpen}
        open={panelOpen}
        onHide={() => setPanelOpen(false)}
        onSurprise={surprise}
        onSelect={openItem}
      />

      {!panelOpen && (
        <button
          type="button"
          className="panel-reopen"
          onClick={() => setPanelOpen(true)}
          aria-label={t('panel.show')}
          title={t('panel.show')}
        >
          <PanelRightOpen size={17} />
        </button>
      )}

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <PlaceSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={handleSearchSelect}
        granularity={explore.settings.granularity}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        explore={explore}
      />

      {selected && (
        <Lightbox
          item={selected}
          onClose={() => setSelectedId(null)}
          onPrev={goPrev}
          onNext={goNext}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex < visible.length - 1}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
