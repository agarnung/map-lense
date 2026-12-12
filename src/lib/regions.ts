import { fetchJson } from './http';
import { samePlaceName } from './geo';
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

let regionsPromise: Promise<RegionCollection> | null = null;

export function loadWorldRegions(): Promise<RegionCollection> {
  if (!regionsPromise) {
    regionsPromise = fetchJson<RegionCollection>(
      `${import.meta.env.BASE_URL}data/regions.geojson`,
      { timeout: 60000 },
    ).catch(() => EMPTY_REGIONS);
  }
  return regionsPromise;
}

export function selectRegions(
  data: RegionCollection,
  place: PlaceContext | null,
  scope: Scope | null,
): RegionFeature[] {
  const title = scope?.title ?? '';
  const code = place?.regionCode ?? '';
  return data.features.map((feature) => {
    const props = feature.properties ?? {};
    const iso = String(props.iso_3166_2 ?? '');
    const name = String(props.name ?? '');
    const nameEn = String(props.name_en ?? '');
    return {
      ...feature,
      properties: {
        ...props,
        selected:
          (code.length > 0 && iso === code) ||
          samePlaceName(name, title) ||
          samePlaceName(nameEn, title),
      },
    };
  });
}
