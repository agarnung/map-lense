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
  type CapitalCollection,
  type CapitalFeature,
} from '../lib/capitals';
import { fetchJson } from '../lib/http';
import { idbGet, idbSet } from '../lib/idb';
import {
  EMPTY_REGIONS,
  loadContinents,
  loadWorldProvinces,
  loadWorldRegions,
  selectRegions,
  type RegionCollection,
} from '../lib/regions';
import type {
  Granularity,
  MapMode,
  MapPick,
  PlaceContext,
  Scope,
} from '../types';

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
  bbox?: [number, number, number, number];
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
const MAX_REGION_FEATURES = 60;
const MAX_PROVINCE_FEATURES = 240;
const LABEL_MIN_ZOOM = { region: 5.8, province: 7.2 } as const;

type BBox = [number, number, number, number];
const bboxCache = new WeakMap<object, BBox>();

function rasterStyle(tiles: string, attribution: string): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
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

function crossesAntimeridian(entry: { geometry?: unknown }): boolean {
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
  walk((entry.geometry as { coordinates?: unknown } | undefined)?.coordinates);
  return Number.isFinite(min) && max - min > 180;
}

function featureBBox(feature: RegionFeature): BBox | null {
  if (feature.bbox) return feature.bbox;
  const cached = bboxCache.get(feature);
  if (cached) return cached;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const lng = coords[0];
      const lat = coords[1];
      if (lng < minX) minX = lng;
      if (lng > maxX) maxX = lng;
      if (lat < minY) minY = lat;
      if (lat > maxY) maxY = lat;
      return;
    }
    for (const child of coords) walk(child);
  };
  walk((feature.geometry as { coordinates?: unknown } | undefined)?.coordinates);
  if (!Number.isFinite(minX)) return null;
  const box: BBox = [minX, minY, maxX, maxY];
  bboxCache.set(feature, box);
  return box;
}

function withBBoxes(data: FeatureCollection): FeatureCollection {
  return {
    ...data,
    features: data.features.map((feature) => {
      if (feature.bbox) return feature;
      const box = featureBBox(feature);
      return box ? { ...feature, bbox: box } : feature;
    }),
  };
}

function limitVisible<T extends RegionFeature>(
  features: T[],
  map: maplibregl.Map,
  limit: number,
  margin = 0.35,
): T[] {
  const bounds = map.getBounds();
  const center = map.getCenter();
  const lngPad = (bounds.getEast() - bounds.getWest()) * margin;
  const latPad = (bounds.getNorth() - bounds.getSouth()) * margin;
  const west = bounds.getWest() - lngPad;
  const south = bounds.getSouth() - latPad;
  const east = bounds.getEast() + lngPad;
  const north = bounds.getNorth() + latPad;
  return features
    .map((feature) => ({ feature, box: featureBBox(feature) }))
    .filter(({ box }) => {
      if (!box) return true;
      return !(box[2] < west || box[0] > east || box[3] < south || box[1] > north);
    })
    .sort((a, b) => {
      if (!a.box) return 1;
      if (!b.box) return -1;
      const ax = (a.box[0] + a.box[2]) / 2 - center.lng;
      const ay = (a.box[1] + a.box[3]) / 2 - center.lat;
      const bx = (b.box[0] + b.box[2]) / 2 - center.lng;
      const by = (b.box[1] + b.box[3]) / 2 - center.lat;
      return ax * ax + ay * ay - (bx * bx + by * by);
    })
    .slice(0, limit)
    .map(({ feature }) => feature);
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
  const stored = await idbGet<FeatureCollection>(key);
  if (stored && stored.features?.length > 0) {
    const data = withBBoxes(stored);
    regionCache.set(key, data);
    return data;
  }
  if (iso3 === 'ESP') {
    try {
      const local = await fetchJson<FeatureCollection>(
        `${import.meta.env.BASE_URL}data/geo/${iso3}-ADM${level}.geojson`,
        { signal, timeout: 20000 },
      );
      if (local.features.length > 0) {
        const data = withBBoxes(local);
        regionCache.set(key, data);
        void idbSet(key, data);
        return data;
      }
    } catch {
      // Fall through to the API.
    }
  }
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
    const prepared = withBBoxes(data);
    regionCache.set(key, prepared);
    void idbSet(key, prepared);
    return prepared;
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
  onPick: (lat: number, lng: number, pick?: MapPick) => void;
}

interface Hover {
  label: string;
  x: number;
  y: number;
}

const HOVER_LAYERS = [
  'continent-hover',
  'country-hover',
  'region-hover',
  'province-hover',
] as const;

const BASE_COUNTRY_BOUNDARY_LAYERS = [
  'boundary_country_z0-4',
  'boundary_country_z5-',
  'boundary_disputed',
  'boundary_2',
];

const BASE_COUNTRY_LABEL_LAYERS = [
  'place_country_other',
  'place_country_minor',
  'place_country_major',
  'label_country_1',
  'label_country_2',
  'label_country_3',
];

const BASE_STATE_BOUNDARY_LAYERS = ['boundary_state', 'boundary_3'];
const BASE_STATE_LABEL_LAYERS = ['place_state', 'label_state'];

const BASE_PLACE_LAYERS = [
  'place_other',
  'place_suburb',
  'place_village',
  'place_town',
  'place_city',
  'place_city_large',
];

export function MapView({
  place,
  scope,
  granularity,
  mapMode,
  showBorders,
  onPick,
}: MapViewProps) {
  const { t, lang } = useI18n();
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
  const worldRegionsRef = useRef<RegionCollection | null>(null);
  const worldProvincesRef = useRef<RegionCollection | null>(null);
  const continentsRef = useRef<RegionCollection | null>(null);
  const syncContinentsRef = useRef<(() => void) | null>(null);
  const syncRegionsRef = useRef<(() => void) | null>(null);
  const syncLabelsRef = useRef<(() => void) | null>(null);
  const labelMarkersRef = useRef(new Map<string, maplibregl.Marker>());
  const refreshProvincesRef = useRef<(() => void) | null>(null);
  const provincesDataRef = useRef<RegionCollection | null>(null);
  const regionSignatureRef = useRef('');
  const provinceSignatureRef = useRef('');
  const capitalMarkersRef = useRef(new Map<string, maplibregl.Marker>());
  const visibleCapitalsRef = useRef<CapitalFeature[]>([]);
  const capitalsCountryRef = useRef('');
  const syncCapitalsRef = useRef<(() => void) | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [capitalsLoading, setCapitalsLoading] = useState(false);
  const [hover, setHover] = useState<Hover | null>(null);
  useEffect(() => {
    setHover(null);
  }, [lang]);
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
      maxZoom: 18,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;
    if (import.meta.env.DEV) {
      (window as unknown as { __map?: maplibregl.Map }).__map = map;
    }
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'bottom-left',
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }),
      'bottom-left',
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
      if (granularityRef.current === 'continent' || !capitalsRef.current) {
        return;
      }
      const features = filterCapitals(
        capitalsRef.current,
        placeRef.current,
        scopeRef.current,
        granularityRef.current,
      );
      visibleCapitalsRef.current = features;
      if (
        granularityRef.current === 'city' &&
        features.some((feature) => feature.properties.selected)
      ) {
        markerRef.current?.remove();
        markerRef.current = null;
      }
      const many = features.length > 12;
      const currentPlace = placeRef.current;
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
      const data = regionsRef.current ?? worldRegionsRef.current;
      if (!data) {
        source.setData(EMPTY_REGIONS as never);
        return;
      }
      const features = limitVisible(
        selectRegions(data, placeRef.current, scopeRef.current),
        map,
        MAX_REGION_FEATURES,
        0.5,
      );
      const signature = features
        .map((feature) => {
          const props = feature.properties ?? {};
          const name = String(props.shapeName ?? props.name ?? props.continent ?? '');
          const box = featureBBox(feature)?.join(',') ?? '';
          return `${name}:${box}:${props.selected ? 1 : 0}`;
        })
        .join('|');
      if (signature === regionSignatureRef.current) return;
      regionSignatureRef.current = signature;
      source.setData({ type: 'FeatureCollection', features } as never);
      syncLabelsRef.current?.();
    };

    const syncContinents = () => {
      const source = map.getSource('continents') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!source) return;
      if (granularityRef.current !== 'continent' || !continentsRef.current) {
        source.setData(EMPTY_REGIONS as never);
        return;
      }
      const features = continentsRef.current.features.flatMap((feature) => {
        const props = feature.properties ?? {};
        const copy = {
          ...feature,
          properties: {
            ...props,
            selected: samePlaceName(
              String(props.continent ?? ''),
              scopeRef.current?.title ?? '',
            ),
          },
        };
        if (!crossesAntimeridian(copy)) return [copy];
        try {
          const split = splitGeoJSON(copy) as RegionFeature | FeatureCollection;
          return split.type === 'FeatureCollection' ? split.features : [split];
        } catch {
          return [copy];
        }
      });
      source.setData({ type: 'FeatureCollection', features } as never);
      syncLabelsRef.current?.();
    };

    const refreshProvinces = () => {
      const source = map.getSource('provinces') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!source) return;
      const data =
        provincesDataRef.current ??
        (!placeRef.current ? worldProvincesRef.current : null);
      if (!data) {
        source.setData(EMPTY as never);
        return;
      }
      const title = scopeRef.current?.title ?? '';
      const shapeId = placeRef.current?.provinceShapeId ?? '';
      const country = countryIso3(placeRef.current?.countryCode ?? '');
      const features = limitVisible(
        data.features
          .filter(
            (entry) =>
              !country ||
              !entry.properties?.shapeGroup ||
              String(entry.properties.shapeGroup) === country,
          )
          .map((entry) => ({
            ...entry,
            properties: {
              ...entry.properties,
              selected:
                (shapeId.length > 0 &&
                  String(entry.properties?.shapeID ?? '') === shapeId) ||
                samePlaceName(
                  String(entry.properties?.shapeName ?? entry.properties?.name ?? ''),
                  title,
                ),
            },
          })),
        map,
        MAX_PROVINCE_FEATURES,
        0.5,
      );
      const signature = features
        .map((feature) => {
          const props = (feature.properties ?? {}) as Record<string, unknown>;
          const name = String(props.shapeName ?? props.name ?? props.continent ?? '');
          const box = featureBBox(feature)?.join(',') ?? '';
          return `${name}:${box}:${props.selected ? 1 : 0}`;
        })
        .join('|');
      if (signature === provinceSignatureRef.current) return;
      provinceSignatureRef.current = signature;
      source.setData({ type: 'FeatureCollection', features } as never);
      syncLabelsRef.current?.();
    };

    const labelKey = (
      feature: RegionFeature,
      kind: 'continent' | 'region' | 'province',
    ): string | null => {
      const box = featureBBox(feature);
      const props = feature.properties ?? {};
      const name = String(props.shapeName ?? props.name ?? props.continent ?? '');
      if (!box || !name) return null;
      return `${kind}:${name}:${box.join(',')}:${props.selected ? 1 : 0}`;
    };

    const addLabel = (
      feature: RegionFeature,
      kind: 'continent' | 'region' | 'province',
    ) => {
      const key = labelKey(feature, kind);
      if (!key || labelMarkersRef.current.has(key)) return;
      const box = featureBBox(feature);
      if (!box) return;
      const props = feature.properties ?? {};
      const name = String(props.shapeName ?? props.name ?? props.continent ?? '');
      const selected = Boolean(props.selected);
      const element = document.createElement('div');
      element.className = [
        'map-label',
        `map-label--${kind}`,
        selected ? 'map-label--selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      element.textContent = name;
      const marker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2])
        .addTo(map);
      labelMarkersRef.current.set(key, marker);
    };

    const syncLabels = () => {
      const current = granularityRef.current;
      const zoom = map.getZoom();
      if (current === 'region' && zoom < LABEL_MIN_ZOOM.region) {
        for (const marker of labelMarkersRef.current.values()) marker.remove();
        labelMarkersRef.current.clear();
        return;
      }
      if (current === 'province' && zoom < LABEL_MIN_ZOOM.province) {
        for (const marker of labelMarkersRef.current.values()) marker.remove();
        labelMarkersRef.current.clear();
        return;
      }
      const desired = new Set<string>();
      const collect = (
        features: RegionFeature[],
        kind: 'continent' | 'region' | 'province',
      ) => {
        for (const feature of features) {
          const key = labelKey(feature, kind);
          if (!key) continue;
          desired.add(key);
          if (!labelMarkersRef.current.has(key)) addLabel(feature, kind);
        }
      };
      if (current === 'region') {
        const data = regionsRef.current ?? worldRegionsRef.current;
        if (data) {
          collect(
            limitVisible(
              selectRegions(data, placeRef.current, scopeRef.current),
              map,
              MAX_REGION_FEATURES,
            ),
            'region',
          );
        }
      } else if (current === 'province') {
        const data = provincesDataRef.current;
        if (data) {
          const title = scopeRef.current?.title ?? '';
          const shapeId = placeRef.current?.provinceShapeId ?? '';
          const country = countryIso3(placeRef.current?.countryCode ?? '');
          collect(
            limitVisible(
              data.features
                .filter(
                  (entry) =>
                    !country ||
                    !entry.properties?.shapeGroup ||
                    String(entry.properties.shapeGroup) === country,
                )
                .map((entry) => ({
                  ...entry,
                  properties: {
                    ...entry.properties,
                    selected:
                      (shapeId.length > 0 &&
                        String(entry.properties?.shapeID ?? '') === shapeId) ||
                      samePlaceName(
                        String(
                          entry.properties?.shapeName ??
                            entry.properties?.name ??
                            '',
                        ),
                        title,
                      ),
                  },
                })),
              map,
              MAX_PROVINCE_FEATURES,
            ),
            'province',
          );
        }
      }
      for (const [key, marker] of labelMarkersRef.current) {
        if (desired.has(key)) continue;
        marker.remove();
        labelMarkersRef.current.delete(key);
      }
    };

    syncCapitalsRef.current = syncCapitals;
    syncRegionsRef.current = syncRegions;
    syncLabelsRef.current = syncLabels;
    syncContinentsRef.current = syncContinents;
    refreshProvincesRef.current = refreshProvinces;

    const addLayer = (layer: maplibregl.LayerSpecification) => {
      if (map.getLayer(layer.id)) return;
      map.addLayer(layer);
    };

    const setVisible = (id: string, visible: boolean) => {
      if (!map.getLayer(id)) return;
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    };

    const applyBaseVisibility = () => {
      const current = granularityRef.current;
      const showCountry = current === 'country' || current === 'continent';
      const showStateBoundary = current === 'province' || current === 'city';
      const showPlace = current !== 'continent';
      const borders = showBordersRef.current;
      const showCountryBoundary = current === 'country' || current === 'continent';
      const showCountryLabel = current === 'country' || current === 'continent';
      for (const id of BASE_COUNTRY_BOUNDARY_LAYERS) {
        setVisible(id, showCountryBoundary);
      }
      for (const id of BASE_COUNTRY_LABEL_LAYERS) {
        setVisible(id, showCountryLabel);
      }
      for (const id of BASE_STATE_BOUNDARY_LAYERS) {
        setVisible(id, showStateBoundary);
      }
      for (const id of BASE_STATE_LABEL_LAYERS) setVisible(id, false);
      for (const id of BASE_PLACE_LAYERS) setVisible(id, showPlace);
      for (const id of BASE_COUNTRY_BOUNDARY_LAYERS) {
        setVisible(id, showCountryBoundary && borders);
      }
      if (map.getLayer('country-line')) {
        setVisible('country-line', showCountryBoundary && borders);
      }
    };

    const applyGranularity = () => {
      const current = granularityRef.current;
      const showContinent = false;
      const showCountry = current === 'country' || current === 'continent';
      const showCountryLines = current === 'country' || current === 'continent';
      const showCountryHover = current === 'country' || current === 'continent';
      const showRegion = current === 'region';
      const showProvince = current === 'province' || current === 'city';
      const showCapitals = current !== 'continent';
      for (const id of [
        'continent-fill',
        'continent-selected',
        'continent-hover',
        'continent-line',
      ]) {
        setVisible(id, showContinent);
      }
      for (const id of ['country-fill', 'country-selected']) {
        setVisible(id, showCountry);
      }
      setVisible('country-hover', showCountryHover);
      setVisible('country-line', showCountryLines);
      if (map.getLayer('country-fill')) {
        map.setPaintProperty(
          'country-fill',
          'fill-color',
          current === 'continent'
            ? [
                'match',
                ['get', 'continent'],
                ['North America', 'South America', 'America'],
                '#60a5fa',
                'Europe',
                '#38bdf8',
                'Asia',
                '#22d3ee',
                'Africa',
                '#0ea5e9',
                'Oceania',
                '#06b6d4',
                'Antarctica',
                '#7dd3fc',
                '#38bdf8',
              ]
            : '#38bdf8',
        );
        map.setPaintProperty(
          'country-fill',
          'fill-opacity',
          current === 'continent' ? 0.24 : 0.18,
        );
        map.setPaintProperty(
          'country-fill',
          'fill-antialias',
          current !== 'continent',
        );
        if (map.getLayer('country-selected')) {
          map.setPaintProperty(
            'country-selected',
            'fill-antialias',
            current !== 'continent',
          );
        }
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
      if (map.getLayer('province-fill')) {
        map.setPaintProperty(
          'province-fill',
          'fill-opacity',
          current === 'city' ? 0.07 : 0.18,
        );
      }
      if (map.getLayer('province-selected')) {
        map.setPaintProperty(
          'province-selected',
          'fill-opacity',
          current === 'city' ? 0.14 : 0.4,
        );
      }
      if (map.getLayer('province-line')) {
        map.setPaintProperty(
          'province-line',
          'line-opacity',
          current === 'city' ? 0.8 : 1,
        );
        map.setPaintProperty(
          'province-line',
          'line-width',
          current === 'city' ? 1.6 : 2.2,
        );
      }
      applyBaseVisibility();
      syncLabelsRef.current?.();
      if (map.getLayer('country-selected')) {
        map.setFilter(
          'country-selected',
          showCountry
            ? scopeFilter(scopeRef.current, current)
            : ['==', ['get', 'name'], ''],
        );
      }
      if (map.getLayer('continent-selected')) {
      map.setFilter(
        'continent-selected',
        showContinent
          ? ['==', ['get', 'selected'], true]
          : ['==', ['get', 'continent'], ''],
      );
    }
    if (map.getLayer('region-selected')) {
        map.setFilter(
          'region-selected',
          showRegion
          ? ['==', ['get', 'selected'], true]
          : ['==', ['get', 'shapeName'], ''],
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
      if (showCapitals) syncCapitals();
    };

    const addOverlayLayers = () => {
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

      if (!map.getSource('countries')) {
        map.addSource('countries', {
          type: 'geojson',
          attribution: 'Natural Earth',
          data: { type: 'FeatureCollection', features } as never,
        });
      }
      if (!map.getSource('regions')) {
        map.addSource('regions', {
          type: 'geojson',
          attribution: 'geoBoundaries',
          data: EMPTY_REGIONS as never,
        });
      }
      if (!map.getSource('provinces')) {
        map.addSource('provinces', {
          type: 'geojson',
          attribution: 'geoBoundaries',
          data: EMPTY as never,
        });
      }

      addLayer({
        id: 'country-fill',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.18 },
      });
      addLayer({
        id: 'country-selected',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.4 },
        filter: ['==', ['get', 'name'], ''],
      });
      addLayer({
        id: 'country-hover',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.2 },
        filter: ['==', ['get', 'name'], ''],
      });
      addLayer({
        id: 'country-line',
        type: 'line',
        source: 'countries',
        paint: {
          'line-color': '#38bdf8',
          'line-opacity': 1,
          'line-width': 2.4,
        },
      });

      if (!map.getSource('continents')) {
        map.addSource('continents', {
          type: 'geojson',
          attribution: 'Natural Earth',
          data: EMPTY_REGIONS as never,
        });
      }
      addLayer({
        id: 'continent-fill',
        type: 'fill',
        source: 'continents',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.18 },
      });
      addLayer({
        id: 'continent-selected',
        type: 'fill',
        source: 'continents',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.4 },
        filter: ['==', ['get', 'continent'], ''],
      });
      addLayer({
        id: 'continent-hover',
        type: 'fill',
        source: 'continents',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.2 },
        filter: ['==', ['get', 'continent'], ''],
      });
      addLayer({
        id: 'continent-line',
        type: 'line',
        source: 'continents',
        paint: {
          'line-color': '#38bdf8',
          'line-opacity': 1,
          'line-width': 2.4,
        },
      });

      addLayer({
        id: 'region-fill',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.2 },
      });
      addLayer({
        id: 'region-selected',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.32 },
        filter: ['==', ['get', 'selected'], true],
      });
      addLayer({
        id: 'region-hover',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.2 },
        filter: ['==', ['get', 'shapeName'], ''],
      });
      addLayer({
        id: 'region-line',
        type: 'line',
        source: 'regions',
        paint: {
          'line-color': '#38bdf8',
          'line-opacity': 1,
          'line-width': 2.4,
        },
      });

      addLayer({
        id: 'province-fill',
        type: 'fill',
        source: 'provinces',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.18 },
      });
      addLayer({
        id: 'province-selected',
        type: 'fill',
        source: 'provinces',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.32 },
        filter: ['==', ['get', 'selected'], true],
      });
      addLayer({
        id: 'province-hover',
        type: 'fill',
        source: 'provinces',
        paint: { 'fill-color': '#f5a524', 'fill-opacity': 0.32 },
        filter: ['==', ['get', 'shapeName'], ''],
      });
      addLayer({
        id: 'province-line',
        type: 'line',
        source: 'provinces',
        paint: {
          'line-color': '#38bdf8',
          'line-opacity': 1,
          'line-width': 2.2,
        },
      });

      regionSignatureRef.current = '';
      provinceSignatureRef.current = '';
      applyGranularity();
      setReady(true);
    };

    const ensureOverlays = () => {
      if (!map.getStyle()?.layers?.length) return;
      if (map.getLayer('country-fill')) {
        setReady(true);
        return;
      }
      try {
        addOverlayLayers();
        setStyleVersion((version) => version + 1);
      } catch (err) {
        console.error('[map] overlay failed', String(err));
      }
    };

    map.on('style.load', ensureOverlays);
    map.on('styledata', ensureOverlays);
    map.on('idle', ensureOverlays);
    let lastMoveSync = 0;
    map.on('move', () => {
      const now = performance.now();
      if (now - lastMoveSync < 120) return;
      lastMoveSync = now;
      syncRegionsRef.current?.();
      refreshProvincesRef.current?.();
      syncLabelsRef.current?.();
    });
    map.on('moveend', () => {
      syncRegionsRef.current?.();
      refreshProvincesRef.current?.();
      syncLabelsRef.current?.();
    });
    map.on('zoomend', () => {
      syncLabelsRef.current?.();
    });

    const clearHover = () => {
      for (const id of HOVER_LAYERS) {
        if (!map.getLayer(id)) continue;
        if (id === 'continent-hover') {
          map.setFilter(id, ['==', ['get', 'continent'], '']);
        } else if (id === 'country-hover') {
          map.setFilter(id, ['==', ['get', 'name'], '']);
        } else if (id === 'region-hover') {
          map.setFilter(id, ['==', ['get', 'shapeName'], '']);
        } else if (id === 'province-hover') {
          map.setFilter(id, ['==', ['get', 'shapeName'], '']);
        }
      }
    };

    map.on('mousemove', (event) => {
      const current = granularityRef.current;
      clearHover();
      if (current === 'continent') {
        const features = map.queryRenderedFeatures(event.point, {
          layers: ['country-fill'],
        });
        const entry = features[0];
        if (entry) {
          const continent = String(entry.properties?.continent ?? '');
          if (continent && map.getLayer('country-hover')) {
            map.setFilter('country-hover', ['==', ['get', 'continent'], continent]);
          }
          setHover({
            label: tContinent(continent) || continent,
            x: event.point.x,
            y: event.point.y,
          });
          map.getCanvas().style.cursor = 'pointer';
          return;
        }
        setHover(null);
        map.getCanvas().style.cursor = '';
        return;
      }
      if (current === 'region' || current === 'province') {
        const layer = current === 'region' ? 'region-fill' : 'province-fill';
        const hover = current === 'region' ? 'region-hover' : 'province-hover';
        const prop = 'shapeName';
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
        if (map.getLayer('country-hover')) {
          map.setFilter('country-hover', ['==', ['get', 'name'], country]);
        }
        setHover({ label: country, x: event.point.x, y: event.point.y });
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
      const pickFrom = (
        layer: string,
        kind: MapPick['kind'],
      ): MapPick | null => {
        if (!map.getLayer(layer)) return null;
        const entries = map.queryRenderedFeatures(event.point, {
          layers: [layer],
        });
        if (entries.length === 0) return null;
        const entry = [...entries].sort((a, b) => {
          const boxA = featureBBox(a as unknown as RegionFeature);
          const boxB = featureBBox(b as unknown as RegionFeature);
          const areaA = boxA
            ? (boxA[2] - boxA[0]) * (boxA[3] - boxA[1])
            : Infinity;
          const areaB = boxB
            ? (boxB[2] - boxB[0]) * (boxB[3] - boxB[1])
            : Infinity;
          return areaA - areaB;
        })[0];
        const props = entry.properties ?? {};
        const name = String(props.shapeName ?? props.name ?? '').trim();
        if (!name) return null;
        const iso = String(props.shapeISO ?? '').trim();
        const shapeId = String(props.shapeID ?? '').trim();
        const countryCode = String(props.shapeGroup ?? '').trim();
        if (kind === 'country') {
          const continent = String(props.continent ?? '').trim();
          return {
            kind,
            name,
            iso: iso || undefined,
            continent: continent || undefined,
          };
        }
        return {
          kind,
          name,
          iso: iso || undefined,
          shapeId: shapeId || undefined,
          countryCode: countryCode || undefined,
        };
      };
      if (current === 'province') {
        const pick = pickFrom('province-fill', 'province');
        if (pick) {
          onPickRef.current(event.lngLat.lat, event.lngLat.lng, pick);
          return;
        }
      }
      if (current === 'region') {
        const pick = pickFrom('region-fill', 'region');
        if (pick) {
          onPickRef.current(event.lngLat.lat, event.lngLat.lng, pick);
          return;
        }
      }
      if (current === 'country' || current === 'continent') {
        const pick = pickFrom('country-fill', 'country');
        if (pick) {
          onPickRef.current(event.lngLat.lat, event.lngLat.lng, pick);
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
      syncRegionsRef.current = null;
      syncLabelsRef.current = null;
      syncContinentsRef.current = null;
      refreshProvincesRef.current = null;
      provincesDataRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const current = granularity;
    const showContinent = false;
    const showCountry = current === 'country' || current === 'continent';
    const showCountryLines = current === 'country' || current === 'continent';
    const showCountryHover = current === 'country' || current === 'continent';
    const showRegion = current === 'region';
    const showProvince = current === 'province' || current === 'city';
    const showCity = current === 'city';
    const addLayer = (layer: maplibregl.LayerSpecification) => {
      if (map.getLayer(layer.id)) return;
      map.addLayer(layer);
    };

    const setVisible = (id: string, visible: boolean) => {
      if (!map.getLayer(id)) return;
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    };
    for (const id of [
      'continent-fill',
      'continent-selected',
      'continent-hover',
      'continent-line',
    ]) {
      setVisible(id, showContinent);
    }
    for (const id of ['country-fill', 'country-selected']) {
      setVisible(id, showCountry);
    }
    setVisible('country-hover', showCountryHover);
    setVisible('country-line', showCountryLines);
    if (map.getLayer('country-fill')) {
      map.setPaintProperty(
        'country-fill',
        'fill-color',
        current === 'continent'
          ? [
              'match',
              ['get', 'continent'],
              ['North America', 'South America', 'America'],
              '#60a5fa',
              'Europe',
              '#38bdf8',
              'Asia',
              '#22d3ee',
              'Africa',
              '#0ea5e9',
              'Oceania',
              '#06b6d4',
              'Antarctica',
              '#7dd3fc',
              '#38bdf8',
            ]
          : '#38bdf8',
      );
      map.setPaintProperty(
        'country-fill',
        'fill-opacity',
        current === 'continent' ? 0.24 : 0.18,
      );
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

    const showCountryBoundary = current === 'country' || current === 'continent';
    const showCountryLabel = current === 'country' || current === 'continent';
    const showStateBoundary = current === 'province' || current === 'city';
    const showPlaceBase = current !== 'continent';
    for (const id of BASE_COUNTRY_BOUNDARY_LAYERS) {
      setVisible(id, showCountryBoundary);
    }
    for (const id of BASE_COUNTRY_LABEL_LAYERS) {
      setVisible(id, showCountryLabel);
    }
    for (const id of BASE_STATE_BOUNDARY_LAYERS) {
      setVisible(id, showStateBoundary);
    }
    for (const id of BASE_STATE_LABEL_LAYERS) setVisible(id, false);
    for (const id of BASE_PLACE_LAYERS) setVisible(id, showPlaceBase);
    for (const id of BASE_COUNTRY_BOUNDARY_LAYERS) {
      setVisible(id, showCountryBoundary && showBorders);
    }
    if (map.getLayer('country-line')) {
      setVisible('country-line', showCountryBoundary && showBorders);
    }

    if (map.getLayer('country-selected')) {
      map.setFilter(
        'country-selected',
        showCountry ? scopeFilter(scope, current) : ['==', ['get', 'name'], ''],
      );
    }
    if (map.getLayer('continent-selected')) {
      map.setFilter(
        'continent-selected',
        showContinent
          ? ['==', ['get', 'selected'], true]
          : ['==', ['get', 'continent'], ''],
      );
    }
    if (map.getLayer('region-selected')) {
      map.setFilter(
        'region-selected',
        showRegion
          ? ['==', ['get', 'selected'], true]
          : ['==', ['get', 'shapeName'], ''],
      );
    }
    if (map.getLayer('province-selected')) {
      map.setFilter(
        'province-selected',
        showProvince
          ? ['==', ['get', 'selected'], true]
          : ['==', ['get', 'shapeName'], ''],
      );
    }

    syncRegionsRef.current?.();
    syncContinentsRef.current?.();
    if (current !== 'continent') syncCapitalsRef.current?.();

    const controller = new AbortController();
    const currentPlace = placeRef.current;
    if (showProvince && currentPlace?.countryCode) {
      const iso3 = countryIso3(currentPlace.countryCode);
      const level = 2;
      provincesDataRef.current = worldRegionsRef.current;
      refreshProvincesRef.current?.();
      loadRegions(iso3, level, controller.signal).then(async (data) => {
        let resolved = data;
        if (level === 2 && data.features.length === 0) {
          resolved = await loadRegions(iso3, 1, controller.signal);
        }
        if (level === 2 && resolved.features.length === 0 && worldRegionsRef.current) {
          resolved = worldRegionsRef.current;
        }
        if (controller.signal.aborted) return;
        provincesDataRef.current = resolved;
        refreshProvincesRef.current?.();
      });
    } else {
      provincesDataRef.current = currentPlace ? null : worldProvincesRef.current;
      refreshProvincesRef.current?.();
    }

    syncCapitalsRef.current?.();

    return () => controller.abort();
  }, [place, scope, granularity, ready, styleVersion, showBorders]);

  useEffect(() => {
    if (!ready || granularity !== 'region') return;
    let cancelled = false;
    loadWorldRegions().then((data) => {
      if (cancelled) return;
      worldRegionsRef.current = withBBoxes(data);
      syncRegionsRef.current?.();
      refreshProvincesRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [ready, granularity]);

  useEffect(() => {
    if (!ready) return;
    if (granularity !== 'province' && granularity !== 'city') return;
    let cancelled = false;
    loadWorldProvinces().then((data) => {
      if (cancelled) return;
      worldProvincesRef.current = withBBoxes(data);
      refreshProvincesRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [ready, granularity]);

  useEffect(() => {
    if (!ready || granularity !== 'continent') return;
    let cancelled = false;
    loadContinents().then((data) => {
      if (cancelled) return;
      continentsRef.current = withBBoxes(data);
      syncContinentsRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [ready, granularity]);

  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('regions') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!source) return;
    const currentPlace = placeRef.current;
    if (granularityRef.current !== 'region' || !currentPlace?.countryCode) {
      regionsRef.current = null;
      syncRegionsRef.current?.();
      return;
    }
    const iso3 = countryIso3(currentPlace.countryCode);
    if (!iso3) {
      regionsRef.current = null;
      syncRegionsRef.current?.();
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    loadRegions(iso3, 1, controller.signal).then((data) => {
      if (cancelled) return;
      if (data.features.length > 0) {
        regionsRef.current = data;
        syncRegionsRef.current?.();
        void loadRegions(iso3, 2);
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [ready, place, granularity, styleVersion, showBorders]);

  useEffect(() => {
    if (!ready) return;
    if (!place || granularity === 'continent') {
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
    if (!map) return;

    const pressed = new Set<string>();
    let frame = 0;

    const isTyping = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      if (!element) return false;
      const tag = element.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        element.isContentEditable
      );
    };

    const overlayOpen = () =>
      Boolean(document.querySelector('.modal, .lightbox'));

    const tick = () => {
      frame = 0;
      if (!pressed.size) return;
      const speed = pressed.has('shift') ? 24 : 12;
      let dx = 0;
      let dy = 0;
      if (pressed.has('a')) dx -= speed;
      if (pressed.has('d')) dx += speed;
      if (pressed.has('w')) dy -= speed;
      if (pressed.has('s')) dy += speed;
      let zoomDelta = 0;
      if (pressed.has('zoom-in')) zoomDelta += 0.05;
      if (pressed.has('zoom-out')) zoomDelta -= 0.05;
      if (!dx && !dy && !zoomDelta) return;

      const tr = map.transform;
      const centerPoint = map.project(tr.center);
      const target = map.unproject(
        centerPoint.add(new maplibregl.Point(-dx, -dy)),
      );
      tr.setCenter(target);
      if (zoomDelta) tr.setZoom(tr.zoom + zoomDelta);
      map.triggerRepaint();
      map.fire(new maplibregl.Event('move'));
      if (zoomDelta) map.fire(new maplibregl.Event('zoom'));
      frame = requestAnimationFrame(tick);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || overlayOpen()) return;
      const key = event.key.toLowerCase();
      if (key === 'shift') {
        pressed.add('shift');
        return;
      }
      if (
        ['+', '=', '-', '_'].includes(key) ||
        ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'].includes(event.code)
      ) {
        event.preventDefault();
        const zoomIn =
          key === '+' ||
          key === '=' ||
          event.code === 'Equal' ||
          event.code === 'NumpadAdd';
        pressed.add(zoomIn ? 'zoom-in' : 'zoom-out');
        if (!frame) frame = requestAnimationFrame(tick);
        return;
      }
      if (!['w', 'a', 's', 'd'].includes(key)) return;
      event.preventDefault();
      pressed.add(key);
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'shift') {
        pressed.delete('shift');
        return;
      }
      if (
        ['+', '=', '-', '_'].includes(key) ||
        ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'].includes(event.code)
      ) {
        const zoomIn =
          key === '+' ||
          key === '=' ||
          event.code === 'Equal' ||
          event.code === 'NumpadAdd';
        pressed.delete(zoomIn ? 'zoom-in' : 'zoom-out');
        return;
      }
      pressed.delete(key);
    };

    const clear = () => {
      pressed.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clear);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
    };
  }, [ready]);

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
      markerRef.current = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([place.lng, place.lat])
        .addTo(map);
    } else {
      markerRef.current.setLngLat([place.lng, place.lat]);
    }

    const element = markerRef.current.getElement();
    const label = place.city || place.locality || scope?.title || '';
    element.replaceChildren();
    const pulse = document.createElement('span');
    pulse.className = 'map-marker__pulse';
    const dot = document.createElement('span');
    dot.className = 'map-marker__dot';
    element.append(pulse, dot);
    if (label) {
      const text = document.createElement('span');
      text.className = 'map-marker__label';
      text.textContent = label;
      element.append(text);
    }

    if (
      granularity === 'city' &&
      visibleCapitalsRef.current.some((entry) => entry.properties.selected)
    ) {
      markerRef.current?.remove();
      markerRef.current = null;
    }
  }, [place, granularity, scope, ready]);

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
