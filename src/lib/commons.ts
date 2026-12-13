import { cached } from './cache';
import { chunk, fetchJson, isAbort, withQuery } from './http';
import { stripHtml } from './format';

const API = 'https://commons.wikimedia.org/w/api.php';
const CACHE_TTL = 1000 * 60 * 60 * 24 * 7;
const PHOTO_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

interface CategoryResponse {
  error?: { code?: string; info?: string };
  query?: { categorymembers?: { title: string }[] };
}

interface SearchResponse {
  query?: { search?: { title: string }[] };
}

interface GeoResponse {
  query?: { geosearch?: { title: string }[] };
}

interface ImageInfoPage {
  pageid: number;
  title: string;
  coordinates?: { lat: number; lon: number }[];
  imageinfo?: {
    url: string;
    thumburl?: string;
    descriptionurl?: string;
    width: number;
    height: number;
    extmetadata?: Record<string, { value?: string }>;
  }[];
}

interface ImageInfoResponse {
  query?: { pages?: Record<string, ImageInfoPage> };
}

interface WikipediaMediaResponse {
  items?: {
    title?: string;
    type?: string;
    srcset?: { src?: string }[];
  }[];
}

export interface CommonsImage {
  title: string;
  pageId: number;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
  pageUrl: string;
  credit?: string;
  license?: string;
  licenseUrl?: string;
  categories?: string;
  description?: string;
  objectName?: string;
  coordinates?: { lat: number; lon: number }[];
}

export async function categoryFiles(
  category: string,
  limit = 50,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    return await cached(`commons:cat:${category}:${limit}`, CACHE_TTL, async () => {
      const url = withQuery(API, {
        action: 'query',
        format: 'json',
        origin: '*',
        list: 'categorymembers',
        cmtitle: `Category:${category}`,
        cmtype: 'file',
        cmlimit: limit,
      });
      const data = await fetchJson<CategoryResponse>(url, { signal, timeout: 12000 });
      if (data.error) return [];
      return (data.query?.categorymembers ?? [])
        .map((member) => member.title)
        .filter(isPhotoTitle);
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

export async function searchFiles(
  query: string,
  limit = 30,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    return await cached(`commons:search:${query}:${limit}`, CACHE_TTL, async () => {
      const url = withQuery(API, {
        action: 'query',
        format: 'json',
        origin: '*',
        list: 'search',
        srsearch: query,
        srnamespace: 6,
        srlimit: limit,
      });
      const data = await fetchJson<SearchResponse>(url, { signal, timeout: 12000 });
      return (data.query?.search ?? [])
        .map((result) => result.title)
        .filter(isPhotoTitle);
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

export async function geoSearchFiles(
  lat: number,
  lng: number,
  radius: number,
  limit = 50,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const key = `commons:geo:${lat.toFixed(3)}:${lng.toFixed(3)}:${radius}:${limit}`;
    return await cached(key, CACHE_TTL, async () => {
      const url = withQuery(API, {
        action: 'query',
        format: 'json',
        origin: '*',
        list: 'geosearch',
        gscoord: `${lat}|${lng}`,
        gsradius: radius,
        gsnamespace: 6,
        gslimit: limit,
      });
      const data = await fetchJson<GeoResponse>(url, { signal, timeout: 12000 });
      return (data.query?.geosearch ?? [])
        .map((result) => result.title)
        .filter(isPhotoTitle);
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

export async function wikipediaMediaFiles(
  pageTitle: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const url = `https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(pageTitle)}`;
  try {
    const data = await fetchJson<WikipediaMediaResponse>(url, {
      signal,
      timeout: 12000,
    });
    return (data.items ?? [])
      .filter(
        (item) =>
          item.type === 'image' &&
          item.title &&
          !/logo|icon|map|flag|seal|coat|locator|symbol|diagram/i.test(item.title),
      )
      .map((item) => item.title!);
  } catch {
    return [];
  }
}

export async function imageInfo(
  titles: string[],
  thumbWidth = 640,
  signal?: AbortSignal,
): Promise<CommonsImage[]> {
  const unique = [...new Set(titles)].filter(isPhotoTitle);
  const out: CommonsImage[] = [];
  for (const batch of chunk(unique, 40)) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const url = withQuery(API, {
        action: 'query',
        format: 'json',
        origin: '*',
        titles: batch.join('|'),
        prop: 'imageinfo|coordinates',
        iiprop: 'url|size|extmetadata',
        iiurlwidth: thumbWidth,
      });
      const data = await fetchJson<ImageInfoResponse>(url, { signal, timeout: 16000 });
      for (const page of Object.values(data.query?.pages ?? {})) {
        const info = page.imageinfo?.[0];
        if (!info) continue;
        const meta = info.extmetadata ?? {};
        out.push({
          title: page.title,
          pageId: page.pageid,
          thumbUrl: info.thumburl ?? info.url,
          fullUrl: info.url,
          width: info.width,
          height: info.height,
          pageUrl: info.descriptionurl ?? '',
          credit: stripHtml(meta.Artist?.value ?? meta.Credit?.value),
          license: stripHtml(meta.LicenseShortName?.value),
          licenseUrl: meta.LicenseUrl?.value,
          categories: stripHtml(meta.Categories?.value),
          description: stripHtml(meta.ImageDescription?.value),
          objectName: stripHtml(meta.ObjectName?.value),
          coordinates: page.coordinates,
        });
      }
    } catch (err) {
      if (isAbort(err)) throw err;
    }
  }
  return out;
}

export function isPhotoTitle(title: string): boolean {
  return /^File:/i.test(title) && PHOTO_EXTENSIONS.test(title);
}
