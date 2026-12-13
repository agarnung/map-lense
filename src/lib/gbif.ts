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
  const radius =
    scope.granularity === 'city'
      ? 30
      : scope.granularity === 'province'
        ? 100
        : scope.granularity === 'region'
          ? 250
          : 0;
  const key = `gbif:occ:v2:${context.countryCode}:${scope.granularity}:${scope.title}`;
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
    if (radius > 0) {
      params.geoDistance = `${scope.lat},${scope.lng},${radius}`;
    }
    const data = await fetchJson<GbifResponse>(
      withQuery(`${API}/occurrence/search`, params),
      { signal, timeout: 25000 },
    );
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
