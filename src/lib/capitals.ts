import { continentGroup } from '../config';
import type { Granularity, PlaceContext, Scope } from '../types';
import { containsPlaceName, exactPlaceName, samePlaceName } from './geo';
import { fetchJson } from './http';

export interface CapitalProperties {
  name: string;
  nameAscii?: string;
  country: string;
  countryCode: string;
  continent: string;
  adm1: string;
  adm2: string;
  tier: number;
  level: number;
  population: number;
  lat: number;
  lng: number;
  selected?: boolean;
}

export interface CapitalFeature {
  type: 'Feature';
  properties: CapitalProperties;
  geometry: { type: 'Point'; coordinates: [number, number] };
}

export interface CapitalCollection {
  type: 'FeatureCollection';
  features: CapitalFeature[];
}

export const EMPTY_CAPITALS: CapitalCollection = {
  type: 'FeatureCollection',
  features: [],
};

const COUNTRY_MAX = 60;
const REGION_MAX = 10;
const CONTINENT_MAX = 1000;

const capitalsCache = new Map<string, Promise<CapitalCollection>>();

export function loadCapitals(countryCode: string): Promise<CapitalCollection> {
  const code = (countryCode || '').toUpperCase();
  if (!code) return Promise.resolve(EMPTY_CAPITALS);
  const cached = capitalsCache.get(code);
  if (cached) return cached;
  const promise = fetchJson<CapitalCollection>(
    `${import.meta.env.BASE_URL}data/capitals/${code}.geojson`,
    { timeout: 20000 },
  ).catch(() => EMPTY_CAPITALS);
  capitalsCache.set(code, promise);
  return promise;
}

function deepestTier(features: CapitalFeature[], max: number): number {
  for (const tier of [2, 1, 0]) {
    const subset = features.filter((entry) => entry.properties.tier === tier);
    if (subset.length > 0 && subset.length <= max) return tier;
  }
  return -1;
}

function withSelected(
  features: CapitalFeature[],
  selectedName: string,
): CapitalFeature[] {
  return features.map((entry) => ({
    ...entry,
    properties: {
      ...entry.properties,
      selected: exactPlaceName(entry.properties.name, selectedName),
    },
  }));
}

function byCountry(data: CapitalCollection, place: PlaceContext): CapitalFeature[] {
  return data.features.filter(
    (entry) => entry.properties.countryCode === place.countryCode,
  );
}

function countryResult(
  countryCaps: CapitalFeature[],
  place: PlaceContext,
): CapitalFeature[] {
  const tier = deepestTier(countryCaps, COUNTRY_MAX);
  return withSelected(
    countryCaps.filter((entry) => entry.properties.tier === tier),
    place.city ?? '',
  );
}

function regionResult(
  countryCaps: CapitalFeature[],
  place: PlaceContext,
  scope: Scope | null,
): CapitalFeature[] {
  const region = place.region || scope?.title || '';
  const caps = countryCaps.filter((entry) =>
    samePlaceName(entry.properties.adm1, region),
  );
  if (caps.length === 0) return countryResult(countryCaps, place);
  const tier = deepestTier(caps, REGION_MAX);
  return withSelected(
    caps.filter((entry) => entry.properties.tier === tier),
    place.city ?? '',
  );
}

function provinceResult(
  countryCaps: CapitalFeature[],
  place: PlaceContext,
  scope: Scope | null,
): CapitalFeature[] {
  const province = place.province || scope?.title || '';
  const caps = countryCaps.filter((entry) =>
    containsPlaceName(province, entry.properties.adm2),
  );
  if (caps.length === 0) return regionResult(countryCaps, place, scope);
  const tier = deepestTier(caps, REGION_MAX);
  return withSelected(
    caps.filter((entry) => entry.properties.tier === tier),
    place.city ?? '',
  );
}

export function filterCapitals(
  data: CapitalCollection,
  place: PlaceContext | null,
  scope: Scope | null,
  granularity: Granularity,
): CapitalFeature[] {
  if (!place || !place.countryCode) return [];
  const countryCaps = byCountry(data, place);
  if (countryCaps.length === 0) return [];

  if (granularity === 'continent') {
    const continent = continentGroup(place.continent || '');
    const caps = data.features.filter(
      (entry) => continentGroup(entry.properties.continent) === continent,
    );
    const tier = deepestTier(caps, CONTINENT_MAX);
    return withSelected(
      caps.filter((entry) => entry.properties.tier === tier),
      '',
    );
  }

  if (granularity === 'country') {
    return countryResult(countryCaps, place);
  }

  if (granularity === 'region') {
    return regionResult(countryCaps, place, scope);
  }

  if (granularity === 'province') {
    return provinceResult(countryCaps, place, scope);
  }

  const city = place.city || scope?.title || '';
  const exact = countryCaps.filter((entry) =>
    exactPlaceName(city, entry.properties.name),
  );
  if (exact.length > 0) return withSelected(exact, city);
  if (place.province) {
    const caps = countryCaps.filter((entry) =>
      containsPlaceName(place.province ?? '', entry.properties.adm2),
    );
    if (caps.length > 0) {
      const tier = deepestTier(caps, REGION_MAX);
      return withSelected(
        caps.filter((entry) => entry.properties.tier === tier),
        city,
      );
    }
  }
  if (place.region) {
    const caps = countryCaps.filter((entry) =>
      samePlaceName(entry.properties.adm1, place.region ?? ''),
    );
    if (caps.length > 0) {
      const tier = deepestTier(caps, REGION_MAX);
      return withSelected(
        caps.filter((entry) => entry.properties.tier === tier),
        city,
      );
    }
  }
  return countryResult(countryCaps, place);
}

export function nearestCapital(
  lat: number,
  lng: number,
  features: CapitalFeature[],
): CapitalFeature | null {
  let best: CapitalFeature | null = null;
  let bestDistance = Infinity;
  const latRad = (lat * Math.PI) / 180;
  for (const feature of features) {
    const [flng, flat] = feature.geometry.coordinates;
    const dLat = ((flat - lat) * Math.PI) / 180;
    const dLng = ((flng - lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(latRad) * Math.cos((flat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    const distance = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = feature;
    }
  }
  return best;
}
