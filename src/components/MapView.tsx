import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MousePointerClick } from 'lucide-react';
import splitGeoJSON from 'geojson-antimeridian-cut';
import { feature } from 'topojson-client';
import atlas from 'world-atlas/countries-110m.json';
import { continentGroup } from '../config';
import { tContinent, useI18n } from '../i18n';
import { COUNTRIES } from '../data/countries';
import { countryIso3, samePlaceName } from '../lib/geo';
import {
  filterCapitals,
  loadCapitals,
  nearestCapital,
  type CapitalCollection,
  type CapitalFeature,
} from '../lib/capitals';
import { fetchJson } from '../lib/http';
import {
  EMPTY_REGIONS,
  loadWorldRegions,
  selectRegions,
  type RegionCollection,
} from '../lib/regions';
import type { Granularity, MapMode, PlaceContext, Scope } from '../types';

const ZOOM: Record<Granularity, number> = {
  continent: 2.3,
  country: 3.9,
  region: 6,
  province: 7.5,
  city: 9.5,
};

const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const GEOBOUNDARIES = 'https://www.geoboundaries.org/api/current/gbOpen';

type RegionFeature = {
  type: 'Feature';
  properties?: Record<string, unknown>;
  geometry?: unknown;
};

type FeatureCollection = {
  type: 'FeatureCollection';
  features: RegionFeature[];
};

type GeoBoundariesApi = {
  simplifiedGeometryGeoJSON?: string;
};

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const regionCache = new Map<string, FeatureCollection>();

function rasterStyle(tiles: string, attribution: string): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      base: {
        type: 'raster',
        tiles: [tiles],
        tileSize: 256,
        maxzoom: 19,
        attribution,
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#0a0c12' },
      },
      { id: 'base', type: 'raster', source: 'base' },
    ],
  };
}

function styleFor(mode: MapMode): string | maplibregl.StyleSpecification {
  if (mode === 'satellite') {
    return rasterStyle(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      'Esri, Maxar, Earthstar Geographics',
    );
  }
  if (mode === 'relief') {
    return rasterStyle(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
      'Esri, Natural Earth',
    );
  }
  if (mode === 'light') return LIGHT_STYLE;
  return DARK_STYLE;
}

function crossesAntimeridian(entry: {
  geometry?: { coordinates?: unknown };
}): boolean {
  let min = Infinity;
  let max = -Infinity;
  const walk = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const lng = coords[0];
      if (lng < min) min = lng;
      if (lng > max) max = lng;
      return;
    }
    for (const child of coords) walk(child);
  };
  walk(entry.geometry?.coordinates);
  return Number.isFinite(min) && max - min > 180;
}

function scopeFilter(
  scope: Scope | null,
  granularity: Granularity,
): maplibregl.FilterSpecification {
  if (!scope) return ['==', ['get', 'name'], ''];
  if (granularity !== 'country' && granularity !== 'continent') {
    return ['==', ['get', 'name'], ''];
  }
  const country = scope.entries.find((entry) => entry.kind === 'country')?.label;
  if (granularity === 'continent') {
    const continent =
      scope.entries.find((entry) => entry.kind === 'continent')?.label ??
      scope.entries[0]?.label ??
      '';
    return ['==', ['get', 'continent'], continent];
  }
  return ['==', ['get', 'name'], country ?? scope.entries[0]?.label ?? ''];
}

function featureName(entry: maplibregl.MapGeoJSONFeature): string {
  return String(
    entry.properties?.name ??
      entry.properties?.shapeName ??
      entry.properties?.NAME ??
      '',
  );
}

async function loadRegions(
  iso3: string,
  level: 1 | 2,
  signal?: AbortSignal,
): Promise<FeatureCollection> {
  if (!iso3) return EMPTY;
  const key = `gb:${iso3}:${level}`;
  const cached = regionCache.get(key);
  if (cached) return cached;
  try {
    const api = await fetchJson<GeoBoundariesApi>(
      `${GEOBOUNDARIES}/${iso3}/ADM${level}/`,
      { signal, timeout: 20000 },
    );
    if (!api.simplifiedGeometryGeoJSON) return EMPTY;
    const data = await fetchJson<FeatureCollection>(
      api.simplifiedGeometryGeoJSON,
      { signal, timeout: 30000 },
    );
    regionCache.set(key, data);
    return data;
  } catch {
    return EMPTY;
  }
}

interface MapViewProps {
  place: PlaceContext | null;
  scope: Scope | null;
  granularity: Granularity;
  mapMode: MapMode;
  showBorders: boolean;
  onPick: (lat: number, lng: number) => void;
}

interface Hover {
  label: string;
  x: number;
  y: number;
}

const HOVER_LAYERS = ['country-hover', 'region-hover', 'province-hover'] as const;

const BASE_COUNTRY_LAYERS = [
  'boundary_country_z0-4',
  'boundary_country_z5-',
  'boundary_disputed',
  'boundary_2',
  'place_country_other',
  'place_country_minor',
  'place_country_major',
  'label_country_1',
  'label_country_2',
  'label_country_3',
];

const BASE_STATE_LAYERS = ['boundary_state', 'boundary_3', 'place_state', 'label_state'];

const BASE_COUNTRY_BOUNDARY_LAYERS = [
  'boundary_country_z0-4',
  'boundary_country_z5-',
  'boundary_disputed',
  'boundary_2',
];


export function MapView({
  place,
  scope,
  granularity,
  mapMode,
  showBorders,
  onPick,
}: MapViewProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const onPickRef = useRef(onPick);
  const modeRef = useRef<MapMode>(mapMode);
  const granularityRef = useRef(granularity);
  const scopeRef = useRef(scope);
  const placeRef = useRef(place);
  const showBordersRef = useRef(showBorders);
  const capitalsRef = useRef<CapitalCollection | null>(null);
  const regionsRef = useRef<RegionCollection | null>(null);
  const regionsLoadingRef = useRef(false);
  const syncRegionsRef = useRef<(() => void) | null>(null);
  const capitalMarkersRef = useRef(new Map<string, maplibregl.Marker>());
  const visibleCapitalsRef = useRef<CapitalFeature[]>([]);
  const capitalsCountryRef = useRef('');
  const syncCapitalsRef = useRef<(() => void) | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [capitalsLoading, setCapitalsLoading] = useState(false);
  const [hover, setHover] = useState<Hover | null>(null);
  const [ready, setReady] = useState(false);

  onPickRef.current = onPick;
  granularityRef.current = granularity;
  scopeRef.current = scope;
  placeRef.current = place;
  showBordersRef.current = showBorders;

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleFor(modeRef.current),
      center: [16, 24],
      zoom: 1.55,
      minZoom: 1.1,
      maxZoom: 12,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'bottom-right',
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }),
      'bottom-right',
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      'bottom-left',
    );

    map.on('styleimagemissing', (event) => {
      if (!event.id || map.hasImage(event.id)) return;
      const size = 4;
      map.addImage(event.id, {
        width: size,
        height: size,
        data: new Uint8Array(size * size * 4),
      });
    });

    const continentByName = new Map(
      COUNTRIES.map((country) => [country.name, country.continent]),
    );

    const syncCapitals = () => {
      for (const marker of capitalMarkersRef.current.values()) marker.remove();
      capitalMarkersRef.current.clear();
      visibleCapitalsRef.current = [];
      if (granularityRef.current !== 'city' || !capitalsRef.current) {
        return;
      }
      const features = filterCapitals(
        capitalsRef.current,
        placeRef.current,
        scopeRef.current,
        granularityRef.current,
      );
      visibleCapitalsRef.current = features;
      const many = features.length > 12;
      for (const feature of features) {
        const [lng, lat] = feature.geometry.coordinates;
        const name = feature.properties.name;
        const element = document.createElement('div');
        element.className = [
          'capital-marker',
          many ? 'capital-marker--many' : '',
          feature.properties.selected ? 'is-selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        element.title = name;
        const dot = document.createElement('span');
        dot.className = 'capital-marker__dot';
        const label = document.createElement('span');
        label.className = 'capital-marker__label';
        label.textContent = name;
        element.append(dot, label);
        element.addEventListener('click', (event) => {
          event.stopPropagation();
          onPickRef.current(lat, lng);
        });
        const marker = new maplibregl.Marker({ element, anchor: 'top' })
          .setLngLat([lng, lat])
          .addTo(map);
        capitalMarkersRef.current.set(`${name}:${lng}:${lat}`, marker);
      }
    };

    const syncRegions = () => {
      const source = map.getSource('regions') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!source) return;
      if (!regionsRef.current) {
        source.setData(EMPTY_REGIONS as never);
        return;
      }
      const features = selectRegions(
        regionsRef.current,
        placeRef.current,
        scopeRef.current,
      );
      source.setData({ type: 'FeatureCollection', features } as never);
    };

    syncCapitalsRef.current = syncCapitals;
    syncRegionsRef.current = syncRegions;

    const setVisible = (id: string, visible: boolean) => {
      if (!map.getLayer(id)) return;
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    };

    const applyBaseVisibility = () => {
      const current = granularityRef.current;
      const showCountry = current === 'country' || current === 'continent';
      const showState = current === 'region' || current === 'province';
      const borders = showBordersRef.current;
      for (const id of BASE_COUNTRY_LAYERS) setVisible(id, showCountry);
      for (const id of BASE_STATE_LAYERS) setVisible(id, showState);
      for (const id of BASE_COUNTRY_BOUNDARY_LAYERS) {
        setVisible(id, showCountry && borders);
      }
      if (map.getLayer('country-line')) {
        setVisible('country-line', showCountry && borders);
      }
    };

    const applyGranularity = () => {
      const current = granularityRef.current;
      const showCountry = current === 'country' || current === 'continent';
      const showRegion = current === 'region';
      const showProvince = current === 'province';
      const showCity = current === 'city';
      for (const id of [
        'country-fill',
        'country-selected',
        'country-hover',
        'country-line',
      ]) {
        setVisible(id, showCountry);
      }
      for (const id of ['region-fill', 'region-hover', 'region-selected', 'region-line']) {
        setVisible(id, showRegion);
      }
      for (const id of [
        'province-fill',
        'province-hover',
        'province-selected',
        'province-line',
      ]) {
        setVisible(id, showProvince);
      }
      applyBaseVisibility();
      if (map.getLayer('country-selected')) {
        map.setFilter(
          'country-selected',
          showCountry
            ? scopeFilter(scopeRef.current, current)
            : ['==', ['get', 'name'], ''],
        );
      }
      if (map.getLayer('region-selected')) {
        map.setFilter(
          'region-selected',
          showRegion ? ['==', ['get', 'selected'], true] : ['==', ['get', 'name'], ''],
        );
      }
      if (map.getLayer('province-selected')) {
        map.setFilter(
          'province-selected',
          showProvince
            ? ['==', ['get', 'selected'], true]
            : ['==', ['get', 'name'], ''],
        );
      }
      if (showCity) syncCapitals();
    };

    const addOverlayLayers = () => {
      if (map.getSource('countries')) return;
      const raw = feature(
        atlas as never,
        (atlas as unknown as { objects: { countries: unknown } }).objects
          .countries as never,
      ) as unknown as {
        features: {
          properties?: Record<string, unknown>;
          id?: string;
          geometry?: { coordinates?: unknown };
        }[];
      };

      const features = raw.features.map((entry) => {
        const copy = {
          ...entry,
          properties: {
            ...entry.properties,
            continent: continentGroup(
              continentByName.get(String(entry.properties?.name ?? '')) ?? '',
            ),
          },
        };
        if (!crossesAntimeridian(entry)) return copy;
        try {
          return splitGeoJSON(copy);
        } catch {
          return copy;
        }
      });

      map.addSource('countries', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features } as never,
      });
      map.addSource('regions', {
        type: 'geojson',
        data: EMPTY_REGIONS as never,
      });
      map.addSource('provinces', {
        type: 'geojson',
        data: EMPTY as never,
      });

      map.addLayer({
        id: 'country-fill',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.08 },
      });
      map.addLayer({
        id: 'country-selected',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.3 },
        filter: ['==', ['get', 'name'], ''],
      });
      map.addLayer({
        id: 'country-hover',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.18 },
        filter: ['==', ['get', 'name'], ''],
      });
      map.addLayer({
        id: 'country-line',
        type: 'line',
        source: 'countries',
        paint: {
          'line-color': '#8a94a6',
          'line-opacity': 0.35,
          'line-width': 0.55,
        },
      });

      map.addLayer({
        id: 'region-fill',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.1 },
      });
      map.addLayer({
        id: 'region-selected',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.32 },
        filter: ['==', ['get', 'selected'], true],
      });
      map.addLayer({
        id: 'region-hover',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.2 },
        filter: ['==', ['get', 'name'], ''],
      });
      map.addLayer({
        id: 'region-line',
        type: 'line',
        source: 'regions',
        paint: {
          'line-color': '#38bdf8',
          'line-opacity': 0.9,
          'line-width': 1.4,
        },
      });

      map.addLayer({
        id: 'province-fill',
        type: 'fill',
        source: 'provinces',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.05 },
      });
      map.addLayer({
        id: 'province-selected',
        type: 'fill',
        source: 'provinces',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.32 },
        filter: ['==', ['get', 'selected'], true],
      });
      map.addLayer({
        id: 'province-hover',
        type: 'fill',
        source: 'provinces',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.32 },
        filter: ['==', ['get', 'shapeName'], ''],
      });
      map.addLayer({
        id: 'province-line',
        type: 'line',
        source: 'provinces',
        paint: {
          'line-color': '#38bdf8',
          'line-opacity': 0.9,
          'line-width': 1.2,
        },
      });

      applyGranularity();
      setReady(true);
    };

    map.on('style.load', () => {
      try {
        addOverlayLayers();
        setStyleVersion((version) => version + 1);
      } catch (err) {
        console.error('[map] overlay failed', String(err));
      }
    });

    const clearHover = () => {
      for (const id of HOVER_LAYERS) {
        if (!map.getLayer(id)) continue;
        if (id === 'country-hover') {
          map.setFilter(id, ['==', ['get', 'name'], '']);
        } else if (id === 'region-hover') {
          map.setFilter(id, ['==', ['get', 'name'], '']);
        } else if (id === 'province-hover') {
          map.setFilter(id, ['==', ['get', 'shapeName'], '']);
        }
      }
    };

    map.on('mousemove', (event) => {
      const current = granularityRef.current;
      clearHover();
      if (current === 'region' || current === 'province') {
        const layer = current === 'region' ? 'region-fill' : 'province-fill';
        const hover = current === 'region' ? 'region-hover' : 'province-hover';
        const prop = current === 'region' ? 'name' : 'shapeName';
        const features = map.queryRenderedFeatures(event.point, {
          layers: [layer],
        });
        const entry = features[0];
        if (entry) {
          const name = featureName(entry);
          if (name && map.getLayer(hover)) {
            map.setFilter(hover, ['==', ['get', prop], name]);
          }
          setHover({ label: name, x: event.point.x, y: event.point.y });
          map.getCanvas().style.cursor = 'pointer';
          return;
        }
        setHover(null);
        map.getCanvas().style.cursor = '';
        return;
      }
      const features = map.queryRenderedFeatures(event.point, {
        layers: ['country-fill'],
      });
      const entry = features[0];
      if (entry) {
        const country = String(entry.properties?.name ?? '');
        const continent = String(entry.properties?.continent ?? '');
        const label =
          current === 'continent' ? tContinent(continent) || country : country;
        if (map.getLayer('country-hover')) {
          if (current === 'continent') {
            map.setFilter('country-hover', ['==', ['get', 'continent'], continent]);
          } else {
            map.setFilter('country-hover', ['==', ['get', 'name'], country]);
          }
        }
        setHover({ label, x: event.point.x, y: event.point.y });
        map.getCanvas().style.cursor = 'pointer';
        return;
      }
      setHover(null);
      map.getCanvas().style.cursor = '';
    });

    map.on('mouseout', () => {
      clearHover();
      setHover(null);
    });

    map.on('click', (event) => {
      const current = granularityRef.current;
      if (current === 'city' && visibleCapitalsRef.current.length > 0) {
        const nearest = nearestCapital(
          event.lngLat.lat,
          event.lngLat.lng,
          visibleCapitalsRef.current,
        );
        if (nearest) {
          onPickRef.current(
            nearest.properties.lat,
            nearest.properties.lng,
          );
          return;
        }
      }
      onPickRef.current(event.lngLat.lat, event.lngLat.lng);
    });

    return () => {
      for (const marker of capitalMarkersRef.current.values()) marker.remove();
      capitalMarkersRef.current.clear();
      visibleCapitalsRef.current = [];
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      syncCapitalsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const current = granularity;
    const showCountry = current === 'country' || current === 'continent';
    const showRegion = current === 'region';
    const showProvince = current === 'province';
    const showCity = current === 'city';
    const setVisible = (id: string, visible: boolean) => {
      if (!map.getLayer(id)) return;
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    };
    for (const id of ['country-fill', 'country-selected', 'country-hover', 'country-line']) {
      setVisible(id, showCountry);
    }
    for (const id of ['region-fill', 'region-hover', 'region-selected', 'region-line']) {
      setVisible(id, showRegion);
    }
    for (const id of [
      'province-fill',
      'province-hover',
      'province-selected',
      'province-line',
    ]) {
      setVisible(id, showProvince);
    }
    for (const id of ['city-points', 'city-selected', 'city-hover']) {
      setVisible(id, showCity);
    }

    const showCountryBase = current === 'country' || current === 'continent';
    const showStateBase = current === 'region' || current === 'province';
    for (const id of BASE_COUNTRY_LAYERS) setVisible(id, showCountryBase);
    for (const id of BASE_STATE_LAYERS) setVisible(id, showStateBase);
    for (const id of BASE_COUNTRY_BOUNDARY_LAYERS) {
      setVisible(id, showCountryBase && showBorders);
    }
    if (map.getLayer('country-line')) {
      setVisible('country-line', showCountryBase && showBorders);
    }

    if (map.getLayer('country-selected')) {
      map.setFilter(
        'country-selected',
        showCountry ? scopeFilter(scope, current) : ['==', ['get', 'name'], ''],
      );
    }
    if (map.getLayer('region-selected')) {
      map.setFilter(
        'region-selected',
        showRegion ? ['==', ['get', 'selected'], true] : ['==', ['get', 'name'], ''],
      );
    }
    if (map.getLayer('province-selected')) {
      map.setFilter(
        'province-selected',
        showProvince
          ? ['==', ['get', 'selected'], true]
          : ['==', ['get', 'name'], ''],
      );
    }

    syncRegionsRef.current?.();

    const controller = new AbortController();
    const currentPlace = placeRef.current;
    if (showProvince && currentPlace?.countryCode) {
      const iso3 = countryIso3(currentPlace.countryCode);
      const level = 2;
      loadRegions(iso3, level, controller.signal).then(async (data) => {
        let resolved = data;
        if (level === 2 && data.features.length === 0) {
          resolved = await loadRegions(iso3, 1, controller.signal);
        }
        if (controller.signal.aborted) return;
        if (controller.signal.aborted) return;
        const title = scope?.title ?? '';
        const features = resolved.features.map((entry) => ({
          ...entry,
          properties: {
            ...entry.properties,
            selected: samePlaceName(
              String(entry.properties?.shapeName ?? ''),
              title,
            ),
          },
        }));
        const source = map.getSource('provinces') as
          | maplibregl.GeoJSONSource
          | undefined;
        source?.setData({ type: 'FeatureCollection', features } as never);
      });
    } else {
      const source = map.getSource('provinces') as
        | maplibregl.GeoJSONSource
        | undefined;
      source?.setData(EMPTY as never);
    }

    syncCapitalsRef.current?.();

    return () => controller.abort();
  }, [place, scope, granularity, ready, styleVersion, showBorders]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadWorldRegions().then((data) => {
      if (cancelled) return;
      regionsRef.current = data;
      syncRegionsRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    if (!place || granularity !== 'city') {
      setCapitalsLoading(false);
      return;
    }
    const code = place.countryCode;
    if (!code) return;
    if (capitalsCountryRef.current === code && capitalsRef.current) {
      setCapitalsLoading(false);
      syncCapitalsRef.current?.();
      return;
    }
    let cancelled = false;
    setCapitalsLoading(true);
    loadCapitals(code).then((data) => {
      if (cancelled) return;
      capitalsRef.current = data;
      capitalsCountryRef.current = code;
      setCapitalsLoading(false);
      syncCapitalsRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [ready, place, granularity]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || modeRef.current === mapMode) return;
    modeRef.current = mapMode;
    map.setStyle(styleFor(mapMode));
  }, [mapMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !place) return;

    map.flyTo({
      center: [place.lng, place.lat],
      zoom: ZOOM[granularity] ?? 6,
      duration: 1500,
      essential: true,
    });

    if (!markerRef.current) {
      const element = document.createElement('div');
      element.className = 'map-marker';
      element.innerHTML =
        '<span class="map-marker__pulse"></span><span class="map-marker__dot"></span>';
      markerRef.current = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([place.lng, place.lat])
        .addTo(map);
    } else {
      markerRef.current.setLngLat([place.lng, place.lat]);
    }
  }, [place, granularity]);

  return (
    <div className="map-shell">
      <div ref={containerRef} className="map-canvas" />

      {hover && (
        <div
          className="map-tooltip"
          style={{ left: hover.x, top: hover.y }}
          aria-hidden="true"
        >
          {hover.label}
        </div>
      )}

      {!ready && (
        <div className="map-loading">
          <span className="map-loading__spinner" />
          {t('map.loading')}
        </div>
      )}

      {ready && capitalsLoading && (
        <div className="map-capitals-loading" role="status">
          <span className="map-loading__spinner" />
          {t('map.capitalsLoading')}
        </div>
      )}

      {!place && ready && (
        <div className="map-hint">
          <MousePointerClick size={15} />
          {t('map.hint')}
        </div>
      )}

      <div className="map-vignette" aria-hidden="true" />
    </div>
  );
}
