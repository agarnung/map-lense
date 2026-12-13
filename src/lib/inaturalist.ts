import { cached } from './cache';
import { fetchJson, withQuery } from './http';
import type { Granularity } from '../types';

const API = 'https://api.inaturalist.org/v1';
const OBS_TTL = 1000 * 60 * 60 * 24;
const PLACE_TTL = 1000 * 60 * 60 * 24 * 7;

interface INatPlace {
  id: number;
  name?: string;
  display_name?: string;
  place_type?: number;
}

interface INatPhoto {
  url?: string;
  license_code?: string;
  attribution?: string;
  original_dimensions?: { width?: number; height?: number };
}

interface INatTaxon {
  name?: string;
  preferred_common_name?: string;
  iconic_taxon_name?: string;
}

interface INatObservation {
  id: number;
  observed_on?: string;
  place_guess?: string;
  taxon?: INatTaxon;
  photos?: INatPhoto[];
}

interface INatResponse {
  results?: INatObservation[];
}

export interface INatCandidate {
  id: string;
  title: string;
  subtitle?: string;
  commonName?: string;
  scientificName?: string;
  observedAt?: string;
  credit?: string;
  license?: string;
  pageUrl: string;
  thumbUrl: string;
  fullUrl: string;
  width?: number;
  height?: number;
}

const TYPE_PRIORITY: Record<Granularity, number[]> = {
  country: [12],
  region: [8, 21, 102, 12, 1006],
  province: [1006, 9, 8, 21, 102, 12],
  city: [9, 8, 21, 102, 12, 1006],
  continent: [12],
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function allowedLicense(code?: string): boolean {
  if (!code) return false;
  const value = code.toLowerCase();
  return value.startsWith('cc0') || value.startsWith('cc-by');
}

export async function resolveINatPlace(
  label: string,
  granularity: Granularity,
  country: string | undefined,
  countryCode: string | undefined,
  signal?: AbortSignal,
): Promise<number | undefined> {
  const key = `inat:place:${granularity}:${label}:${country ?? ''}`;
  return cached(key, PLACE_TTL, async () => {
    const data = await fetchJson<{ results?: INatPlace[] }>(
      withQuery(`${API}/places/autocomplete`, { q: label, per_page: 10 }),
      { signal, timeout: 15000 },
    );
    const priority = TYPE_PRIORITY[granularity] ?? [];
    const target = normalize(label);
    const countryToken = normalize(country ?? '');
    const codeToken = normalize(countryCode ?? '');
    const scored = (data.results ?? [])
      .map((place) => {
        const name = normalize(place.name ?? '');
        const display = normalize(place.display_name ?? '');
        let score = 0;
        if (name === target) score += 8;
        else if (display.includes(target)) score += 5;
        const rank = priority.indexOf(place.place_type ?? -1);
        if (rank >= 0) score += priority.length - rank;
        if (
          (countryToken && display.includes(countryToken)) ||
          (codeToken && display.split(' ').includes(codeToken))
        ) {
          score += 3;
        }
        return { place, score };
      })
      .sort((a, b) => b.score - a.score);
    const best = scored[0];
    return best && best.score >= 6 ? best.place.id : undefined;
  });
}

function radiusFor(granularity: Granularity): number {
  switch (granularity) {
    case 'city':
      return 25;
    case 'province':
      return 150;
    case 'region':
      return 300;
    default:
      return 500;
  }
}

export async function fetchINatObservations(
  scope: {
    title: string;
    lat: number;
    lng: number;
    granularity: Granularity;
  },
  country: string | undefined,
  countryCode: string | undefined,
  signal?: AbortSignal,
): Promise<INatCandidate[]> {
  const placeId = await resolveINatPlace(
    scope.title,
    scope.granularity,
    country,
    countryCode,
    signal,
  ).catch(() => undefined);
  const key = `inat:obs:${placeId ?? 'geo'}:${scope.title}:${scope.granularity}`;
  return cached(key, OBS_TTL, async () => {
    const params: Record<string, string | number | boolean> = {
      photos: 'true',
      quality_grade: 'research',
      order_by: 'votes',
      per_page: 50,
      page: 1,
      iconic_taxa: 'Animalia,Plantae',
      captive: 'false',
    };
    if (placeId) {
      params.place_id = placeId;
    } else {
      params.lat = scope.lat;
      params.lng = scope.lng;
      params.radius = radiusFor(scope.granularity);
    }
    const data = await fetchJson<INatResponse>(
      withQuery(`${API}/observations`, params),
      { signal, timeout: 25000 },
    );
    const out: INatCandidate[] = [];
    for (const observation of data.results ?? []) {
      const photo = (observation.photos ?? []).find(
        (entry) => entry.url && allowedLicense(entry.license_code),
      );
      if (!photo?.url) continue;
      const commonName = observation.taxon?.preferred_common_name;
      const scientificName = observation.taxon?.name;
      out.push({
        id: `inaturalist:${observation.id}`,
        title: commonName || scientificName || 'Observación',
        subtitle: observation.place_guess,
        commonName,
        scientificName,
        observedAt: observation.observed_on,
        credit: photo.attribution,
        license: photo.license_code?.toUpperCase(),
        pageUrl: `https://www.inaturalist.org/observations/${observation.id}`,
        thumbUrl: photo.url.replace('/square.', '/medium.'),
        fullUrl: photo.url.replace('/square.', '/large.'),
        width: photo.original_dimensions?.width,
        height: photo.original_dimensions?.height,
      });
    }
    return out;
  });
}
