import { cached } from './cache';
import { countryToContinent } from './geo';
import { fetchJson, withQuery } from './http';
import type { Granularity, PlaceContext } from '../types';

const SEARCH_TTL = 1000 * 60 * 60 * 24;
const SEARCH_LIMIT = 8;

interface PhotonProperties {
  osm_type?: string;
  osm_id?: number;
  osm_key?: string;
  osm_value?: string;
  type?: string;
  name?: string;
  housenumber?: string;
  street?: string;
  locality?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  postcode?: string;
  countrycode?: string;
}

interface PhotonFeature {
  properties?: PhotonProperties;
  geometry?: {
    coordinates?: [number, number];
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

export interface PlaceSearchResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  kind: string;
  granularity?: Granularity;
  context?: PlaceContext;
}

export function parseCoordinates(input: string): { lat: number; lng: number } | null {
  const match = input
    .trim()
    .match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1].replace(',', '.'));
  const lng = Number(match[2].replace(',', '.'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function granularityFor(kind: string): Granularity | undefined {
  switch (kind) {
    case 'continent':
      return 'continent';
    case 'country':
      return 'country';
    case 'state':
    case 'region':
      return 'region';
    case 'county':
    case 'province':
      return 'province';
    case 'city':
    case 'town':
    case 'village':
    case 'municipality':
    case 'district':
    case 'borough':
    case 'suburb':
    case 'locality':
    case 'island':
    case 'archipelago':
    case 'house':
    case 'street':
    case 'building':
      return 'city';
    default:
      return undefined;
  }
}

function resultKind(props: PhotonProperties): string {
  if (props.osm_value === 'administrative') {
    return props.type ?? 'administrative';
  }
  return props.osm_value ?? props.type ?? '';
}

function scoreResult(
  props: PhotonProperties,
  name: string,
  query: string,
): number {
  const key = props.osm_key ?? '';
  const value = props.osm_value ?? '';
  const kind = resultKind(props);
  const normalizedName = name.toLowerCase();
  const normalizedQuery = query.toLowerCase();
  let score = 0;

  if (normalizedName === normalizedQuery) score += 40;
  else if (normalizedName.startsWith(normalizedQuery)) score += 20;
  else if (normalizedName.includes(normalizedQuery)) score += 10;

  if (key === 'place') score += 25;
  if (key === 'boundary') score += 18;
  if (key === 'tourism' || key === 'historic') score += 12;
  if (
    [
      'country',
      'state',
      'region',
      'city',
      'town',
      'village',
      'municipality',
      'locality',
      'county',
      'district',
    ].includes(kind)
  ) {
    score += 12;
  }

  const addressQuery =
    /\d/.test(query) ||
    /\b(calle|street|avenida|avenue|road|carretera|via|plaza|paseo|square)\b/i.test(
      query,
    );
  if (addressQuery) {
    if (
      ['house', 'street', 'residential', 'living_street', 'footway', 'path', 'building'].includes(
        value,
      )
    ) {
      score += 35;
    }
    if (props.housenumber) score += 15;
  } else if (
    ['shop', 'amenity', 'restaurant', 'cafe', 'bar', 'bank', 'pharmacy', 'supermarket', 'fuel'].includes(
      value,
    )
  ) {
    score -= 20;
  }

  return score;
}

function contextFor(
  props: PhotonProperties,
  lat: number,
  lng: number,
  name: string,
  kind: string,
): PlaceContext {
  const country = kind === 'country' ? name : props.country ?? '';
  const region =
    kind === 'state' || kind === 'region' ? name : props.state;
  const province =
    kind === 'county' || kind === 'province' ? name : props.county;
  const cityResult = [
    'city',
    'town',
    'village',
    'municipality',
    'locality',
    'island',
    'archipelago',
  ].includes(kind);
  return {
    lat,
    lng,
    continent: countryToContinent(country) || 'World',
    country,
    countryCode: (props.countrycode ?? '').toUpperCase(),
    region,
    province,
    city: cityResult ? name : props.city || props.locality,
    locality: props.locality || props.district,
    provider: 'photon',
  };
}

function subtitleFor(props: PhotonProperties, name: string): string {
  const parts = [
    props.housenumber && props.street
      ? `${props.street} ${props.housenumber}`
      : props.street,
    props.locality,
    props.city,
    props.county,
    props.state,
    props.country,
  ].filter((part): part is string => Boolean(part));
  const unique: string[] = [];
  for (const part of parts) {
    if (part.toLowerCase() === name.toLowerCase()) continue;
    if (!unique.some((entry) => entry.toLowerCase() === part.toLowerCase())) {
      unique.push(part);
    }
  }
  return unique.join(' · ');
}

export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const coords = parseCoordinates(trimmed);
  if (coords) {
    return [
      {
        id: `coords:${coords.lat.toFixed(5)},${coords.lng.toFixed(5)}`,
        name: `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
        subtitle: '',
        lat: coords.lat,
        lng: coords.lng,
        kind: 'coordinates',
      },
    ];
  }

  const key = `search:v4:${trimmed.toLowerCase()}`;
  return cached(key, SEARCH_TTL, async () => {
    const url = withQuery('https://photon.komoot.io/api/', {
      q: trimmed,
      limit: SEARCH_LIMIT,
      lang: 'en',
    });
    const data = await fetchJson<PhotonResponse>(url, { signal, timeout: 12000 });
    const seen = new Set<string>();
    const scored: { result: PlaceSearchResult; score: number; order: number }[] =
      [];
    (data.features ?? []).forEach((feature, order) => {
      const props = feature.properties;
      const point = feature.geometry?.coordinates;
      if (!props || !point) return;
      const [lng, lat] = point;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const name =
        props.name ||
        props.city ||
        props.county ||
        props.state ||
        props.country ||
        trimmed;
      const kind = resultKind(props);
      const granularity = granularityFor(kind);
      const dedupe = `${name.toLowerCase()}|${granularity ?? kind}|${
        props.countrycode ?? ''
      }`;
      if (seen.has(dedupe)) return;
      seen.add(dedupe);
      scored.push({
        result: {
          id: `${props.osm_type ?? 'p'}${props.osm_id ?? ''}:${kind}`,
          name,
          subtitle: subtitleFor(props, name),
          lat,
          lng,
          kind,
          granularity,
          context: contextFor(props, lat, lng, name, kind),
        },
        score: scoreResult(props, name, trimmed),
        order,
      });
    });
    return scored
      .sort((a, b) => b.score - a.score || a.order - b.order)
      .map((entry) => entry.result);
  });
}
