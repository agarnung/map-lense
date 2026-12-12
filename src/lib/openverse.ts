import { cached } from './cache';
import { fetchJson, isAbort, withQuery } from './http';

const API = 'https://api.openverse.org/v1/images/';
const CACHE_TTL = 1000 * 60 * 60 * 24 * 7;

function proxied(url: string, width: number): string {
  const clean = url.replace(/^https?:\/\//, '');
  return `https://images.weserv.nl/?url=${encodeURIComponent(clean)}&w=${width}&output=jpg`;
}

interface OpenverseResult {
  id: string;
  title?: string;
  url?: string;
  thumbnail?: string;
  creator?: string;
  license?: string;
  license_version?: string;
  license_url?: string;
  foreign_landing_url?: string;
  width?: number;
  height?: number;
  source?: string;
}

interface OpenverseResponse {
  results?: OpenverseResult[];
}

export interface OpenverseImage {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  pageUrl?: string;
  credit?: string;
  license?: string;
  licenseUrl?: string;
  width?: number;
  height?: number;
}

export async function searchOpenverse(
  query: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<OpenverseImage[]> {
  try {
    return await cached(`openverse:${query}:${limit}`, CACHE_TTL, async () => {
      const url = withQuery(API, {
        q: query,
        page_size: limit,
        license_type: 'all-cc',
        mature: 'false',
      });
      const data = await fetchJson<OpenverseResponse>(url, {
        signal,
        timeout: 14000,
      });
      return (data.results ?? [])
        .filter(
          (result) =>
            result.thumbnail &&
            result.url &&
            !/\.svg(?:\?|$)/i.test(result.url) &&
            !/covid|per million|biweekly|weekly|chart|diagram|graph|statistic|logo|coat of arms/i.test(
              `${result.title ?? ''} ${result.url}`,
            ),
        )
        .map((result) => ({
          id: result.id,
          title: result.title ?? '',
          thumbUrl: proxied(result.url!, 640),
          fullUrl: proxied(result.url!, 1280),
          pageUrl: result.foreign_landing_url,
          credit: result.creator,
          license: result.license
            ? `${result.license.toUpperCase()}${result.license_version ? ` ${result.license_version}` : ''}`
            : undefined,
          licenseUrl: result.license_url,
          width: result.width,
          height: result.height,
        }));
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}
