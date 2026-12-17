import { cached } from './cache';
import { fetchJson, isAbort, withQuery } from './http';

const SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';
const WD_API = 'https://www.wikidata.org/w/api.php';
const CACHE_TTL = 1000 * 60 * 60 * 24 * 7;

type SparqlBinding = Record<string, { value: string } | undefined>;

interface SparqlResponse {
  results?: { bindings?: SparqlBinding[] };
}

interface WdSearchResult {
  id: string;
  label?: string;
  description?: string;
}

export interface WikidataPerson {
  qid: string;
  name: string;
  fileName: string;
  dob?: string;
}

export async function sparql<T extends SparqlBinding>(
  query: string,
  signal?: AbortSignal,
): Promise<T[]> {
  const url = withQuery(SPARQL_ENDPOINT, { query, format: 'json' });
  const data = await fetchJson<SparqlResponse>(url, {
    signal,
    timeout: 30000,
    headers: { Accept: 'application/sparql-results+json' },
  });
  return (data.results?.bindings ?? []) as T[];
}

export async function searchEntities(
  search: string,
  signal?: AbortSignal,
): Promise<WdSearchResult[]> {
  const url = withQuery(WD_API, {
    action: 'wbsearchentities',
    format: 'json',
    origin: '*',
    search,
    language: 'en',
    uselang: 'en',
    limit: 6,
    type: 'item',
  });
  const data = await fetchJson<{ search?: WdSearchResult[] }>(url, {
    signal,
    timeout: 12000,
  });
  return data.search ?? [];
}

const KIND_HINTS: Record<string, string[]> = {
  country: [
    'country',
    'sovereign state',
    'island country',
    'republic',
    'kingdom',
    'nation',
    'state in',
  ],
  region: [
    'state',
    'province',
    'region',
    'administrative',
    'department',
    'governorate',
    'county',
    'district',
    'prefecture',
    'oblast',
    'raion',
    'okrug',
    'krai',
    'republic',
    'autonomous',
  ],
  province: [
    'province',
    'region',
    'administrative',
    'department',
    'governorate',
    'county',
    'district',
    'prefecture',
    'subdistrict',
    'oblast',
    'raion',
    'okrug',
    'krai',
    'republic',
    'autonomous',
  ],
  city: [
    'city',
    'town',
    'municipality',
    'capital',
    'village',
    'settlement',
    'commune',
    'district',
  ],
  continent: ['continent'],
};

const PRIMARY_KIND_HINTS: Record<string, string[]> = {
  province: [
    'department',
    'province',
    'district',
    'county',
    'prefecture',
    'oblast',
    'raion',
    'okrug',
  ],
  region: ['region', 'state', 'province', 'department'],
  city: ['city', 'town', 'commune', 'municipality'],
};

const KIND_AVOID: Record<string, string[]> = {
  province: [
    'commune',
    'municipality',
    'city',
    'town',
    'village',
    'settlement',
    'capital',
    'country',
    'sovereign state',
  ],
  region: [
    'commune',
    'municipality',
    'city',
    'town',
    'village',
    'settlement',
    'capital',
    'country',
    'sovereign state',
  ],
  city: [
    'department',
    'province',
    'region',
    'state',
    'county',
    'prefecture',
    'oblast',
    'raion',
    'okrug',
    'station',
    'metro',
    'railway',
    'airport',
    'building',
    'street',
    'road',
    'neighborhood',
    'district',
  ],
  country: [
    'commune',
    'municipality',
    'city',
    'town',
    'village',
    'settlement',
    'province',
    'region',
    'department',
  ],
};

const PERSON_HINTS = [
  'footballer',
  'association football',
  'actor',
  'actress',
  'singer',
  'musician',
  'politician',
  'writer',
  'poet',
  'painter',
  'composer',
  'journalist',
  'soldier',
  'military',
  'noble',
  'king',
  'queen',
  'prince',
  'princess',
  'saint',
  'philosopher',
  'scientist',
  'physicist',
  'mathematician',
  'human',
  'born',
  'businessman',
];

export async function resolvePlaceQid(
  name: string,
  kind: string,
  country: string | undefined,
  signal?: AbortSignal,
): Promise<string | undefined> {
  if (!name) return undefined;
  const key = `wd:qid:v4:${kind}:${name}:${country ?? ''}`;
  return cached(key, CACHE_TTL, async () => {
    const suffixes =
      kind === 'province'
        ? ['Department', 'Province', 'District', 'Region', 'County', 'Prefecture', 'Oblast', 'Raion', 'Okrug']
        : kind === 'region'
          ? ['Region', 'Province', 'State', 'Department']
          : kind === 'city'
            ? ['City', 'Town', 'Commune', 'Municipality']
            : [];
    const attempts = [
      ...suffixes.map((suffix) =>
        country ? `${name} ${suffix} ${country}` : `${name} ${suffix}`,
      ),
      country ? `${name} ${country}` : name,
      name,
    ].filter((value, index, all) => all.indexOf(value) === index);
    const hints = KIND_HINTS[kind] ?? [];
    const primaryHints = PRIMARY_KIND_HINTS[kind] ?? [];
    const avoid = KIND_AVOID[kind] ?? [];
    for (const attempt of attempts) {
      let results: WdSearchResult[] = [];
      try {
        results = await searchEntities(attempt, signal);
      } catch (err) {
        if (isAbort(err)) throw err;
        continue;
      }
      const scored = results
        .map((result) => {
          const description = (result.description ?? '').toLowerCase();
          let score = 0;
          if (result.label?.toLowerCase() === name.toLowerCase()) score += 4;
          for (const hint of hints) if (description.includes(hint)) score += 3;
          if (primaryHints.some((hint) => description.includes(hint))) {
            score += 2;
          }
          if (country && description.includes(country.toLowerCase())) score += 2;
          if (description.includes('disambiguation')) score -= 6;
          if (description.includes('family name')) score -= 5;
          if (description.includes('given name')) score -= 5;
          if (description.includes('wikimedia')) score -= 4;
          if (PERSON_HINTS.some((hint) => description.includes(hint))) {
            score -= 8;
          }
          if (avoid.some((hint) => description.includes(hint))) {
            score -= 6;
          }
          return { result, score };
        })
        .sort((a, b) => b.score - a.score);
      const best = scored[0];
      if (kind === 'city') {
        const cityLike = scored.find((entry) => {
          const description = (entry.result.description ?? '').toLowerCase();
          return (
            /\bcity\b|\btown\b|\bmunicipality\b/.test(description) &&
            !/district|station|metro|railway|airport|building|street|road|neighborhood/.test(description)
          );
        });
        if (cityLike && cityLike.score >= 3) return cityLike.result.id;
      }
      if (best && best.score >= 4) return best.result.id;
    }
    return undefined;
  });
}

export async function fetchDishesByCountry(
  countryQid: string | undefined,
  signal?: AbortSignal,
): Promise<string[]> {
  if (!countryQid) return [];
  const key = `wd:dishes:v2:${countryQid}`;
  try {
    return await cached(key, CACHE_TTL, async () => {
      const query = `SELECT DISTINCT ?dish ?dishLabel WHERE {
      ?dish wdt:P495 wd:${countryQid}.
      ?dish wdt:P31/wdt:P279* wd:Q746549.
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr,es". }
    } LIMIT 20`;
      const rows = await sparql<{ dishLabel?: { value: string } }>(
        query,
        signal,
      );
      const labels = rows
        .map((row) => row.dishLabel?.value?.trim() ?? '')
        .filter(
          (label) =>
            label.length > 2 &&
            !/^Q\d+$/.test(label) &&
            !/^[a-z]{2,3}$/i.test(label),
        );
      return [...new Set(labels)];
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

export async function isCapitalOf(
  qid: string | undefined,
  parents: (string | undefined)[],
  signal?: AbortSignal,
): Promise<boolean> {
  const targets = [...new Set(parents.filter((p): p is string => !!p))];
  if (!qid || targets.length === 0) return false;
  const key = `wd:capital:v4:${qid}:${[...targets].sort().join(',')}`;
  try {
    return await cached(key, CACHE_TTL, async () => {
      const query = `SELECT ?parent WHERE { wd:${qid} wdt:P1376 ?parent. }`;
      const rows = await sparql<{ parent?: { value: string } }>(query, signal);
      const set = new Set(targets);
      return rows.some((row) => {
        const parent = row.parent?.value.split('/').pop();
        return !!parent && set.has(parent);
      });
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return false;
  }
}

export async function fetchDemonyms(
  qids: (string | undefined)[],
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const unique = [...new Set(qids.filter((qid): qid is string => !!qid))];
  if (unique.length === 0) return {};
  const key = `wd:demonyms:${[...unique].sort().join(',')}`;
  try {
    return await cached(key, CACHE_TTL, async () => {
      const values = unique.map((qid) => `wd:${qid}`).join(' ');
      const query = `SELECT ?place ?demonym WHERE { VALUES ?place { ${values} } ?place wdt:P1549 ?demonym. FILTER(LANG(?demonym)="en") }`;
      const rows = await sparql<{
        place?: { value: string };
        demonym?: { value: string };
      }>(query, signal);
      const out: Record<string, string> = {};
      for (const row of rows) {
        const qid = row.place?.value.split('/').pop();
        const demonym = row.demonym?.value;
        if (qid && demonym) out[qid] = demonym;
      }
      return out;
    });
  } catch (err) {
    if (isAbort(err)) throw err;
    return {};
  }
}

export async function fetchPeopleBornIn(
  qid: string,
  kind: string,
  limit = 60,
  signal?: AbortSignal,
): Promise<WikidataPerson[]> {
  const key = `wd:people:${kind}:${qid}:${limit}`;
  return cached(key, CACHE_TTL, async () => {
    const place =
      kind === 'country'
        ? `?birthplace wdt:P17 wd:${qid}.`
        : kind === 'region' || kind === 'province'
          ? `?birthplace wdt:P131* wd:${qid}.`
          : `BIND(wd:${qid} AS ?birthplace)`;
    const query = `SELECT ?person ?personLabel ?image ?dob WHERE {
      ?person wdt:P31 wd:Q5; wdt:P19 ?birthplace; wdt:P18 ?image.
      ${place}
      OPTIONAL { ?person wdt:P569 ?dob. }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT ${limit}`;
    const rows = await sparql<{
      person?: { value: string };
      personLabel?: { value: string };
      image?: { value: string };
      dob?: { value: string };
    }>(query, signal);
    const seen = new Set<string>();
    const seenPeople = new Set<string>();
    const people: WikidataPerson[] = [];
    for (const row of rows) {
      const imageUrl = row.image?.value;
      if (!imageUrl) continue;
      const fileName = fileNameFromCommonsUrl(imageUrl);
      if (!fileName) continue;
      const personQid = row.person?.value.split('/').pop() ?? '';
      const key = fileName.toLowerCase();
      if (seen.has(key)) continue;
      if (personQid && seenPeople.has(personQid)) continue;
      seen.add(key);
      if (personQid) seenPeople.add(personQid);
      people.push({
        qid: personQid,
        name: row.personLabel?.value ?? '',
        fileName,
        dob: row.dob?.value,
      });
    }
    return people;
  });
}

export function fileNameFromCommonsUrl(url: string): string | undefined {
  const marker = '/Special:FilePath/';
  const index = url.indexOf(marker);
  if (index === -1) return undefined;
  const raw = url.slice(index + marker.length).split('?')[0];
  try {
    return decodeURIComponent(raw).replace(/_/g, ' ');
  } catch {
    return raw.replace(/_/g, ' ');
  }
}
