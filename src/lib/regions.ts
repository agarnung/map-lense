import { fetchJson } from './http';
import { containsPlaceName, countryIso3, samePlaceName } from './geo';
import type { PlaceContext, Scope } from '../types';

export interface RegionFeature {
  type: 'Feature';
  properties?: Record<string, unknown>;
  geometry?: unknown;
}

export interface RegionCollection {
  type: 'FeatureCollection';
  features: RegionFeature[];
}

export const EMPTY_REGIONS: RegionCollection = {
  type: 'FeatureCollection',
  features: [],
};

let worldRegionsPromise: Promise<RegionCollection> | null = null;
let worldProvincesPromise: Promise<RegionCollection> | null = null;
let continentsPromise: Promise<RegionCollection> | null = null;

export function loadWorldRegions(): Promise<RegionCollection> {
  if (!worldRegionsPromise) {
    worldRegionsPromise = fetchJson<RegionCollection>(
      `${import.meta.env.BASE_URL}data/regions.geojson`,
      { timeout: 60000 },
    ).catch(() => EMPTY_REGIONS);
  }
  return worldRegionsPromise;
}

export function loadContinents(): Promise<RegionCollection> {
  if (!continentsPromise) {
    continentsPromise = fetchJson<RegionCollection>(
      `${import.meta.env.BASE_URL}data/continents.geojson`,
      { timeout: 30000 },
    ).catch(() => EMPTY_REGIONS);
  }
  return continentsPromise;
}

export function loadWorldProvinces(): Promise<RegionCollection> {
  if (!worldProvincesPromise) {
    worldProvincesPromise = fetchJson<RegionCollection>(
      `${import.meta.env.BASE_URL}data/provinces.geojson`,
      { timeout: 90000 },
    ).catch(() => EMPTY_REGIONS);
  }
  return worldProvincesPromise;
}

export function selectRegions(
  data: RegionCollection,
  place: PlaceContext | null,
  scope: Scope | null,
): RegionFeature[] {
  const title = scope?.title ?? '';
  const code = place?.regionCode ?? '';
  const shapeId = place?.regionShapeId ?? '';
  const country = countryIso3(place?.countryCode ?? '');
  return data.features.map((feature) => {
    const props = feature.properties ?? {};
    const iso = String(props.shapeISO ?? props.iso_3166_2 ?? '');
    const name = String(props.shapeName ?? props.name ?? '');
    const nameEn = String(props.name_en ?? props.shapeName ?? '');
    const id = String(props.shapeID ?? '');
    const group = String(props.shapeGroup ?? '');
    const inCountry = !country || !group || group === country;
    return {
      ...feature,
      properties: {
        ...props,
        selected:
          inCountry &&
          ((shapeId.length > 0 && id === shapeId) ||
            (code.length > 0 && iso === code) ||
            samePlaceName(name, title) ||
            samePlaceName(nameEn, title) ||
            containsPlaceName(name, title) ||
            containsPlaceName(title, name)),
      },
    };
  });
}
