import { cached } from './cache';
import { fetchJson, isAbort, withQuery } from './http';
import type { Granularity } from '../types';

const API = 'https://api.gbif.org/v1';
const TTL = 1000 * 60 * 60 * 24;

interface GbifMedia {
  identifier?: string;
  license?: string;
  rightsHolder?: string;
  creator?: string;
  title?: string;
}

interface GbifOccurrence {
  key?: number;
  scientificName?: string;
  eventDate?: string;
  country?: string;
  stateProvince?: string;
  locality?: string;
  license?: string;
  recordedBy?: string;
  media?: GbifMedia[];
}

interface GbifResponse {
  results?: GbifOccurrence[];
}

export interface GbifCandidate {
  id: string;
  title: string;
  subtitle?: string;
  scientificName?: string;
  observedAt?: string;
  credit?: string;
  license?: string;
  pageUrl: string;
  thumbUrl: string;
  fullUrl: string;
}

function allowedLicense(license?: string): boolean {
  if (!license) return false;
  const value = license.toLowerCase();
  return (
    value.includes('cc0') ||
    value.includes('publicdomain') ||
    value.includes('cc-by') ||
    /\/by(-nc|-sa|-nd)?\//.test(value)
  );
}

function imageOf(occurrence: GbifOccurrence): GbifMedia | undefined {
  return (occurrence.media ?? []).find((media) => {
    const identifier = media.identifier ?? '';
    return (
      /\.(jpe?g|png|webp)(\?|$)/i.test(identifier) &&
      allowedLicense(media.license ?? occurrence.license)
    );
  });
}

export async function fetchGBIFOccurrences(
  scope: {
    title: string;
    lat: number;
    lng: number;
    granularity: Granularity;
  },
  context: {
    countryCode: string;
    region?: string;
    province?: string;
  },
  signal?: AbortSignal,
): Promise<GbifCandidate[]> {
  const state =
    scope.granularity === 'province'
      ? context.province || context.region
      : scope.granularity === 'region'
        ? context.region || context.province
        : undefined;
  const key = `gbif:occ:${context.countryCode}:${state ?? ''}:${scope.title}`;
  return cached(key, TTL, async () => {
    const params: Record<string, string | number | boolean> = {
      mediaType: 'StillImage',
      basisOfRecord: 'HUMAN_OBSERVATION',
      hasCoordinate: 'true',
      occurrenceStatus: 'PRESENT',
      limit: 50,
      offset: 0,
    };
    if (context.countryCode) params.country = context.countryCode;
    if (state) params.stateProvince = state;
    let data: GbifResponse;
    try {
      data = await fetchJson<GbifResponse>(
        withQuery(`${API}/occurrence/search`, params),
        { signal, timeout: 25000 },
      );
    } catch (err) {
      if (isAbort(err) || !state) throw err;
      delete params.stateProvince;
      data = await fetchJson<GbifResponse>(
        withQuery(`${API}/occurrence/search`, params),
        { signal, timeout: 25000 },
      );
    }
    if ((data.results?.length ?? 0) === 0 && state) {
      delete params.stateProvince;
      data = await fetchJson<GbifResponse>(
        withQuery(`${API}/occurrence/search`, params),
        { signal, timeout: 25000 },
      );
    }
    const out: GbifCandidate[] = [];
    for (const occurrence of data.results ?? []) {
      const media = imageOf(occurrence);
      if (!media?.identifier) continue;
      const scientificName = occurrence.scientificName;
      out.push({
        id: `gbif:${occurrence.key}`,
        title: scientificName || 'Registro de biodiversidad',
        subtitle: [occurrence.locality, occurrence.stateProvince]
          .filter(Boolean)
          .join(', '),
        scientificName,
        observedAt: occurrence.eventDate,
        credit: media.rightsHolder || media.creator || occurrence.recordedBy,
        license: media.license || occurrence.license,
        pageUrl: `https://www.gbif.org/occurrence/${occurrence.key}`,
        thumbUrl: media.identifier!,
        fullUrl: media.identifier!,
      });
    }
    return out;
  });
}
