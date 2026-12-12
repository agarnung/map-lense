import { CONTINENTS, COUNTRIES, COUNTRIES_BY_CONTINENT, type CountryInfo } from '../data/countries';
import { continentGroup } from '../config';
import { t, tContinent, tSubregion } from '../i18n';
import { cached } from './cache';
import { abortError, fetchJson, isAbort, withQuery } from './http';
import type { Granularity, PlaceContext, Scope, ScopeEntry } from '../types';

const GEO_TTL = 1000 * 60 * 60 * 24 * 30;

interface BdcAdmin {
  name?: string;
  description?: string;
  isoName?: string;
  order?: number;
  adminLevel?: number;
  isoCode?: string;
  wikidataId?: string;
  geonameId?: number;
}

interface BdcResponse {
  continent?: string;
  continentCode?: string;
  countryName?: string;
  countryCode?: string;
  principalSubdivision?: string;
  principalSubdivisionCode?: string;
  city?: string;
  locality?: string;
  localityInfo?: {
    administrative?: BdcAdmin[];
    informative?: BdcAdmin[];
  };
}

interface NominatimResponse {
  address?: Record<string, string>;
  name?: string;
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<PlaceContext> {
  const key = `geo:${lat.toFixed(3)},${lng.toFixed(3)}`;
  return cached(key, GEO_TTL, async () => {
    try {
      return await bigDataCloud(lat, lng, signal);
    } catch (err) {
      if (isAbort(err)) throw err;
      return await nominatim(lat, lng, signal);
    }
  });
}

async function bigDataCloud(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<PlaceContext> {
  const url = withQuery('https://api.bigdatacloud.net/data/reverse-geocode-client', {
    latitude: lat,
    longitude: lng,
    localityLanguage: 'en',
  });
  const data = await fetchJson<BdcResponse>(url, { signal, timeout: 12000 });
  const admins = data.localityInfo?.administrative ?? [];
  const informative = data.localityInfo?.informative ?? [];

  const byName = (name?: string) =>
    name ? admins.find((a) => a.name?.toLowerCase() === name.toLowerCase()) : undefined;

  const countryAdmin =
    admins.find((a) => a.adminLevel === 2) ??
    admins.find((a) => a.isoCode?.length === 2);
  const regionAdmin =
    byName(data.principalSubdivision) ??
    admins.find((a) => a.isoCode && a.isoCode === data.principalSubdivisionCode);
  const cityAdmin =
    byName(data.city) ?? byName(data.locality) ??
    admins.find((a) => a.name && data.city && a.name.toLowerCase().startsWith(data.city.toLowerCase()));
  const provinceAdmin =
    admins.find((a) => a.adminLevel === 6) ??
    admins.find((a) => a.adminLevel === 5);
  const continentAdmin = informative.find(
    (a) => a.name?.toLowerCase() === data.continent?.toLowerCase(),
  );

  return {
    lat,
    lng,
    continent: data.continent || countryToContinent(data.countryName ?? '') || 'World',
    continentQid: continentAdmin?.wikidataId,
    country: data.countryName ?? '',
    countryCode: (data.countryCode ?? '').toUpperCase(),
    countryQid: countryAdmin?.wikidataId,
    region: data.principalSubdivision,
    regionQid: regionAdmin?.wikidataId,
    regionCode: data.principalSubdivisionCode,
    province: provinceAdmin?.name,
    provinceQid: provinceAdmin?.wikidataId,
    provinceCode: provinceAdmin?.isoCode,
    city: data.city || data.locality,
    cityQid: cityAdmin?.wikidataId,
    locality: data.locality,
    provider: 'bigdatacloud',
  };
}

async function nominatim(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<PlaceContext> {
  const url = withQuery('https://nominatim.openstreetmap.org/reverse', {
    format: 'jsonv2',
    lat,
    lon: lng,
    zoom: 10,
    addressdetails: 1,
    'accept-language': 'en',
  });
  const data = await fetchJson<NominatimResponse>(url, { signal, timeout: 12000 });
  const a = data.address ?? {};
  const country = a.country ?? '';
  const region = a.state ?? a.region ?? a.county ?? '';
  const city =
    a.city ?? a.town ?? a.village ?? a.municipality ?? a.hamlet ?? a.suburb ?? '';
  return {
    lat,
    lng,
    continent: countryToContinent(country) || 'World',
    country,
    countryCode: (a.country_code ?? '').toUpperCase(),
    region,
    regionCode: a['ISO3166-2-lvl4'],
    province: a.county ?? a.state_district ?? a.province ?? region,
    provinceCode: a['ISO3166-2-lvl6'],
    city,
    locality: city,
    provider: 'nominatim',
  };
}

export function countryIso3(code: string): string {
  if (!code) return '';
  const target = code.toLowerCase();
  const match =
    COUNTRIES.find((c) => c.iso.toLowerCase() === target) ??
    COUNTRIES.find((c) => c.iso3.toLowerCase() === target);
  return match?.iso3 ?? '';
}

const NAME_STOPWORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'los',
  'el',
  'the',
  'of',
  'and',
  'y',
  'e',
  'region',
  'región',
  'province',
  'provincia',
  'comunidad',
  'community',
  'foral',
  'autonoma',
  'autónoma',
  'autonomous',
  'state',
  'city',
  'ciudad',
]);

export function normalizePlaceName(name: string): string {
  return name
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function nameTokens(name: string): Set<string> {
  const normalized = normalizePlaceName(name);
  return new Set(
    normalized.split(' ').filter((token) => token && !NAME_STOPWORDS.has(token)),
  );
}

export function containsPlaceName(city: string, adm: string): boolean {
  const left = normalizePlaceName(city);
  const right = normalizePlaceName(adm);
  return left.length > 2 && right.includes(left);
}

export function exactPlaceName(a: string, b: string): boolean {
  const left = normalizePlaceName(a);
  const right = normalizePlaceName(b);
  return left.length > 1 && left === right;
}

export function samePlaceName(a: string, b: string): boolean {
  const left = nameTokens(a);
  const right = nameTokens(b);
  if (left.size === 0 || right.size === 0) return false;
  let overlap = 0;
  for (const token of left) {
    if (right.has(token)) overlap += 1;
  }
  return overlap >= Math.max(1, Math.ceil(Math.min(left.size, right.size) * 0.5));
}

export function countryToContinent(country: string): string {
  if (!country) return '';
  const target = country.toLowerCase();
  const match =
    COUNTRIES.find((c) => c.name.toLowerCase() === target) ??
    COUNTRIES.find((c) => c.iso.toLowerCase() === target);
  return match?.continent ?? '';
}

function sampleCountries(continent: string, count: number): CountryInfo[] {
  const source =
    continent === 'America'
      ? [
          ...(COUNTRIES_BY_CONTINENT['North America'] ?? []),
          ...(COUNTRIES_BY_CONTINENT['South America'] ?? []),
        ]
      : (COUNTRIES_BY_CONTINENT[continent] ?? []);
  const pool = source.filter((c) => c.name !== 'Antarctica');
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

export function buildScope(ctx: PlaceContext, granularity: Granularity): Scope {
  const entries: ScopeEntry[] = [];
  const continent = ctx.continent || countryToContinent(ctx.country) || 'World';
  const country = ctx.country || continent;

  if (granularity === 'continent') {
    const group = continentGroup(continent);
    const countries = sampleCountries(group, 5);
    entries.push({
      label: group,
      qid: ctx.continentQid,
      kind: 'continent',
      weight: 1,
      context: tContinent(group),
      lat: ctx.lat,
      lng: ctx.lng,
    });
    for (const c of countries) {
      if (c.name === country) continue;
      entries.push({
        label: c.name,
        kind: 'country',
        weight: 0.82,
        context: tSubregion(continent),
        lat: c.lat,
        lng: c.lng,
      });
    }
    return {
      granularity,
      title: tContinent(group),
      subtitle: t('scope.countriesSampled', { n: countries.length }),
      lat: ctx.lat,
      lng: ctx.lng,
      entries,
    };
  }

  if (granularity === 'country') {
    entries.push({
      label: country,
      qid: ctx.countryQid,
      kind: 'country',
      weight: 1,
      context: tSubregion(continent),
      lat: ctx.lat,
      lng: ctx.lng,
    });
    return {
      granularity,
      title: country,
      subtitle: tSubregion(continent),
      lat: ctx.lat,
      lng: ctx.lng,
      entries,
    };
  }

  if (granularity === 'region') {
    const region = ctx.region || country;
    entries.push({
      label: region,
      qid: ctx.regionQid,
      kind: 'region',
      weight: 1,
      context: country,
      lat: ctx.lat,
      lng: ctx.lng,
    });
    if (ctx.country && region !== ctx.country) {
      entries.push({
        label: ctx.country,
        qid: ctx.countryQid,
        kind: 'country',
        weight: 0.55,
        context: tSubregion(continent),
        lat: ctx.lat,
        lng: ctx.lng,
      });
    }
    return {
      granularity,
      title: region,
      subtitle: [ctx.region ? country : '', tSubregion(continent)]
        .filter(Boolean)
        .join(' · '),
      lat: ctx.lat,
      lng: ctx.lng,
      entries,
    };
  }

  if (granularity === 'province') {
    const province = ctx.province || ctx.region || country;
    entries.push({
      label: province,
      qid: ctx.provinceQid ?? ctx.regionQid,
      kind: 'province',
      weight: 1,
      context: [ctx.region, country].filter(Boolean).join(', '),
      lat: ctx.lat,
      lng: ctx.lng,
    });
    if (ctx.region && province !== ctx.region) {
      entries.push({
        label: ctx.region,
        qid: ctx.regionQid,
        kind: 'region',
        weight: 0.6,
        context: country,
        lat: ctx.lat,
        lng: ctx.lng,
      });
    }
    if (country) {
      entries.push({
        label: country,
        qid: ctx.countryQid,
        kind: 'country',
        weight: 0.42,
        context: tSubregion(continent),
        lat: ctx.lat,
        lng: ctx.lng,
      });
    }
    return {
      granularity,
      title: province,
      subtitle: [ctx.region, country].filter(Boolean).join(' · '),
      lat: ctx.lat,
      lng: ctx.lng,
      entries,
    };
  }

  const city = ctx.city || ctx.locality || ctx.province || ctx.region || country;
  entries.push({
    label: city,
    qid: ctx.cityQid,
    kind: 'city',
    weight: 1,
    context: [ctx.province, ctx.region, country].filter(Boolean).join(', '),
    lat: ctx.lat,
    lng: ctx.lng,
  });
  if (ctx.province && ctx.province !== city) {
    entries.push({
      label: ctx.province,
      qid: ctx.provinceQid,
      kind: 'province',
      weight: 0.58,
      context: [ctx.region, country].filter(Boolean).join(', '),
      lat: ctx.lat,
      lng: ctx.lng,
    });
  }
  if (ctx.region && ctx.region !== city) {
    entries.push({
      label: ctx.region,
      qid: ctx.regionQid,
      kind: 'region',
      weight: 0.46,
      context: country,
      lat: ctx.lat,
      lng: ctx.lng,
    });
  }
  if (country) {
    entries.push({
      label: country,
      qid: ctx.countryQid,
      kind: 'country',
      weight: 0.36,
      context: tSubregion(continent),
      lat: ctx.lat,
      lng: ctx.lng,
    });
  }
  return {
    granularity,
    title: city,
    subtitle: [ctx.province ?? ctx.region, country].filter(Boolean).join(' · '),
    lat: ctx.lat,
    lng: ctx.lng,
    entries,
  };
}

export function geoRadius(granularity: Granularity): number {
  switch (granularity) {
    case 'city':
      return 9000;
    case 'province':
      return 15000;
    case 'region':
      return 25000;
    case 'country':
      return 60000;
    default:
      return 0;
  }
}

export function allContinents(): string[] {
  return [...CONTINENTS];
}

export function placeTitle(ctx: PlaceContext, granularity: Granularity): string {
  return buildScope(ctx, granularity).title;
}

export function offlineContext(lat: number, lng: number): PlaceContext {
  return {
    lat,
    lng,
    continent: 'World',
    country: '',
    countryCode: '',
    provider: 'offline',
    pending: true,
  };
}

export { abortError };
