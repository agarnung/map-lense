import { SOURCES } from '../config';
import type {
  Granularity,
  PhotoItem,
  PlaceContext,
  Scope,
  ScopeEntry,
  Settings,
  SourceId,
} from '../types';
import {
  categoryFiles,
  geoSearchFiles,
  imageInfo,
  searchFiles,
  wikipediaMediaFiles,
  type CommonsImage,
} from './commons';
import { analyzeFaces, getFaceEngine, loadImage, scorePhoto } from './faces';
import { cleanFileName } from './format';
import { t } from '../i18n';
import { buildScope, geoRadius } from './geo';
import { abortError, chunk, isAbort, mapLimit, sleep } from './http';
import { searchOpenverse } from './openverse';
import {
  fetchDemonyms,
  fetchPeopleBornIn,
  isCapitalOf,
  resolvePlaceQid,
} from './wikidata';

export type StageId = 'place' | 'resolve' | 'sources' | 'images' | 'faces';

export interface PipelineEvents {
  onStage: (
    id: StageId,
    status: 'active' | 'done' | 'error',
    detail?: string,
    count?: number,
  ) => void;
  onScope: (scope: Scope) => void;
  onCandidates: (items: PhotoItem[]) => void;
  onItemUpdate: (item: PhotoItem) => void;
  onDone: (items: PhotoItem[]) => void;
}

export interface PipelineOptions {
  ctx: PlaceContext;
  granularity: Granularity;
  settings: Settings;
  signal?: AbortSignal;
  events: PipelineEvents;
}

interface RawCandidate {
  kind: 'commons' | 'openverse';
  title: string;
  source: SourceId;
  tier: number;
  scopeLabel: string;
  scopeWeight: number;
  personName?: string;
  thumbUrl?: string;
  fullUrl?: string;
  pageUrl?: string;
  credit?: string;
  license?: string;
  licenseUrl?: string;
  width?: number;
  height?: number;
}

export async function runPipeline({
  ctx,
  granularity,
  settings,
  signal,
  events,
}: PipelineOptions): Promise<void> {
  if (signal?.aborted) throw abortError();

  const started = performance.now();
  const mark = (label: string) => {
    if (import.meta.env.DEV) {
      console.info(`[world-faces] ${label} ${Math.round(performance.now() - started)}ms`);
    }
  };

  let scope = buildScope(ctx, granularity);
  if (granularity === 'city' && settings.capitalOnly) {
    const capital = await isCapitalOf(
      ctx.cityQid,
      [ctx.provinceQid, ctx.regionQid],
      signal,
    );
    if (!capital) {
      scope = buildScope(ctx, 'province');
      scope.note = t('scope.notCapital', {
        city: ctx.city ?? ctx.locality ?? t('place.selected'),
        province: scope.title,
      });
    }
  }
  events.onScope(scope);
  events.onStage('place', 'done', scope.title);
  mark('scope');

  events.onStage('resolve', 'active');
  await Promise.all(
    scope.entries.map(async (entry) => {
      if (entry.qid) return;
      try {
        entry.qid = await resolvePlaceQid(entry.label, entry.kind, entry.context, signal);
      } catch (err) {
        if (isAbort(err)) throw err;
      }
    }),
  );
  const demonyms = await fetchDemonyms(
    scope.entries.map((entry) => entry.qid),
    signal,
  ).catch(() => ({}));
  events.onStage(
    'resolve',
    'done',
    t('stage.entities', {
      n: scope.entries.filter((entry) => entry.qid).length,
    }),
  );
  mark('resolve');

  const itemsByKey = new Map<string, PhotoItem>();
  const emit = (): PhotoItem[] => {
    const list = interleaveByTier([...itemsByKey.values()]).slice(
      0,
      settings.maxResults,
    );
    events.onCandidates(list);
    return list;
  };

  events.onStage('sources', 'active');
  const quick = scope.entries[0];
  if (quick && settings.sources['commons-category']) {
    events.onStage('sources', 'active', t('stage.quick'));
    for (const name of categoryNames(quick)) {
      if (signal?.aborted) throw abortError();
      const titles = await categoryFiles(name, 40, signal).catch(() => []);
      if (titles.length === 0) continue;
      const info = await imageInfo(titles, 640, signal);
      for (const image of info) {
        if (!isLikelyPersonImage(image)) continue;
        itemsByKey.set(
          `commons:${image.pageId}`,
          toItem(image, {
            kind: 'commons',
            title: image.title,
            source: 'commons-category',
            tier: SOURCES['commons-category'].tier,
            scopeLabel: quick.label,
            scopeWeight: quick.weight,
          }),
        );
      }
      emit();
      mark('quick');
      break;
    }
  }

  const raw = await collectCandidates(scope, settings, demonyms, signal);
  mark('sources');
  const counts = new Map<SourceId, number>();
  for (const candidate of raw) {
    counts.set(candidate.source, (counts.get(candidate.source) ?? 0) + 1);
  }
  if (import.meta.env.DEV) {
    console.info('[world-faces] candidates by source', Object.fromEntries(counts));
  }
  events.onStage('sources', 'done', t('stage.candidates', { n: raw.length }));

  if (signal?.aborted) throw abortError();

  events.onStage('images', 'active');
  const prioritized = interleaveByTier(dedupe(raw)).slice(
    0,
    Math.round(settings.maxResults * 1.6),
  );

  const commonsByTitle = new Map<string, RawCandidate>();
  for (const candidate of prioritized) {
    if (candidate.kind === 'commons') {
      commonsByTitle.set(normalizeTitle(candidate.title), candidate);
    }
  }

  for (const candidate of prioritized) {
    if (
      candidate.kind === 'openverse' &&
      candidate.fullUrl &&
      isLikelyPersonText(candidate.title)
    ) {
      itemsByKey.set(`openverse:${candidate.fullUrl}`, openverseItem(candidate));
    }
  }
  emit();

  for (const batch of chunk([...commonsByTitle.keys()], 40)) {
    if (signal?.aborted) throw abortError();
    const titles = batch.map((key) => commonsByTitle.get(key)!.title);
    const info = await imageInfo(titles, 640, signal);
    for (const image of info) {
      const candidate = commonsByTitle.get(normalizeTitle(image.title));
      if (!candidate || !isLikelyPersonImage(image)) continue;
      itemsByKey.set(`commons:${image.pageId}`, toItem(image, candidate));
    }
    events.onStage('images', 'active', t('stage.photos', { n: itemsByKey.size }));
    emit();
    mark(`imageinfo batch ${itemsByKey.size}`);
  }

  const ranked = interleaveByTier([...itemsByKey.values()]).slice(
    0,
    settings.maxResults,
  );
  events.onStage('images', 'done', t('stage.photos', { n: ranked.length }));
  events.onCandidates(ranked);

  if (signal?.aborted) throw abortError();

  events.onStage('faces', 'active', t('stage.loadingDetector'));
  mark('images done');
  let engine;
  try {
    engine = await getFaceEngine();
  } catch {
    events.onStage('faces', 'error', t('stage.detectorUnavailable'));
    for (const item of ranked) {
      events.onItemUpdate({ ...item, status: 'unverified' });
    }
    events.onDone(ranked);
    return;
  }

  let done = 0;
  const processed = await mapLimit(ranked, 3, async (item) => {
    if (signal?.aborted) throw abortError();
    events.onItemUpdate({ ...item, status: 'detecting' });
    let updated: PhotoItem = item;
    try {
      const image = await loadImage(item.thumbUrl, true, signal);
      const result = analyzeFaces(image, engine, settings.deepScan);
      updated = {
        ...item,
        face: result.face,
        status: result.status,
        score: scorePhoto(
          result.face,
          item.tier,
          item.scopeWeight,
          image.naturalWidth,
          image.naturalHeight,
        ),
      };
    } catch (err) {
      if (isAbort(err)) throw err;
      updated = {
        ...item,
        status: 'unverified',
        score: scorePhoto(undefined, item.tier, item.scopeWeight, item.width, item.height),
      };
    }
    done += 1;
    events.onStage('faces', 'active', `${done} / ${ranked.length}`, done);
    events.onItemUpdate(updated);
    await sleep(8, signal);
    return updated;
  });

  const detected = processed.filter((item) => item.face && item.face.count > 0).length;
  events.onStage('faces', 'done', t('stage.facesDetail', { n: detected }));
  mark('detection done');
  const final = [...processed].sort((a, b) => b.score - a.score);
  events.onDone(final);
}

async function collectCandidates(
  scope: Scope,
  settings: Settings,
  demonyms: Record<string, string>,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const perEntry = await mapLimit(scope.entries, 2, async (entry) => {
    const tasks: Promise<RawCandidate[]>[] = [];
    const primary = entry.weight >= 0.9;
    if (settings.sources.wikidata && entry.qid && entry.kind !== 'continent') {
      tasks.push(wikidataCandidates(entry, signal));
    }
    if (settings.sources['commons-category']) {
      tasks.push(commonsCategoryCandidates(entry, signal));
    }
    if (settings.sources.wikipedia && entry.kind !== 'continent') {
      tasks.push(wikipediaCandidates(entry, signal));
    }
    if (settings.sources['commons-search']) {
      tasks.push(commonsSearchCandidates(entry, demonyms, signal));
    }
    if (
      settings.sources['commons-geo'] &&
      primary &&
      scope.granularity !== 'continent'
    ) {
      tasks.push(commonsGeoCandidates(scope, signal));
    }
    if (settings.sources.openverse) {
      tasks.push(openverseCandidates(entry, demonyms, signal));
    }
    const results = await Promise.all(tasks);
    return results.flat();
  });
  return perEntry.flat();
}

async function wikidataCandidates(
  entry: ScopeEntry,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  if (!entry.qid) return [];
  try {
    const people = await fetchPeopleBornIn(entry.qid, 40, signal);
    return people.map((person) => ({
      kind: 'commons' as const,
      title: `File:${person.fileName}`,
      source: 'wikidata' as SourceId,
      tier: SOURCES.wikidata.tier,
      scopeLabel: entry.label,
      scopeWeight: entry.weight,
      personName:
        person.name && !/^Q\d+$/i.test(person.name) ? person.name : undefined,
    }));
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

async function wikipediaCandidates(
  entry: ScopeEntry,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const titles = [entry.label, entry.label.split(',')[0]]
    .map((title) => title.trim())
    .filter(Boolean);
  const lists = await Promise.all(
    titles.map((title) => wikipediaMediaFiles(title, signal)),
  );
  const unique = [...new Set(lists.flat())];
  return unique
    .slice(0, 40)
    .map((title) => commonsCandidate(title, entry, 'wikipedia'));
}

async function commonsCategoryCandidates(
  entry: ScopeEntry,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const results = await mapLimit(categoryNames(entry), 2, async (category) => {
    try {
      return await categoryFiles(category, 40, signal);
    } catch (err) {
      if (isAbort(err)) throw err;
      return [];
    }
  });
  return results
    .flat()
    .map((title) => commonsCandidate(title, entry, 'commons-category'));
}

async function commonsSearchCandidates(
  entry: ScopeEntry,
  demonyms: Record<string, string>,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const demonym = entry.qid ? demonyms[entry.qid] : undefined;
  const queries = [
    `people of ${entry.label}`,
    `${entry.label} people`,
    `${entry.label} portrait`,
    `portrait ${entry.label}`,
    `${entry.label} faces`,
  ];
  if (demonym) {
    queries.push(`${demonym} people`, `${demonym} portrait`, `${demonym} faces`);
  }
  const results = await mapLimit(queries, 3, async (query) => {
    try {
      return await searchFiles(query, 18, signal);
    } catch (err) {
      if (isAbort(err)) throw err;
      return [];
    }
  });
  return results
    .flat()
    .map((title) => commonsCandidate(title, entry, 'commons-search'));
}

async function commonsGeoCandidates(
  scope: Scope,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const radius = geoRadius(scope.granularity);
  if (!radius) return [];
  try {
    const titles = await geoSearchFiles(scope.lat, scope.lng, radius, 45, signal);
    if (import.meta.env.DEV) {
      console.info('[world-faces] geo', scope.title, radius, titles.length);
    }
    return titles.map((title) => ({
      kind: 'commons' as const,
      title,
      source: 'commons-geo' as SourceId,
      tier: SOURCES['commons-geo'].tier,
      scopeLabel: scope.title,
      scopeWeight: 0.9,
    }));
  } catch (err) {
    if (isAbort(err)) throw err;
    if (import.meta.env.DEV) console.warn('[world-faces] geo failed', err);
    return [];
  }
}

async function openverseCandidates(
  entry: ScopeEntry,
  demonyms: Record<string, string>,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const demonym = entry.qid ? demonyms[entry.qid] : undefined;
  const queries = [`people ${entry.label}`, `${entry.label} people`];
  if (demonym) queries.push(`${demonym} people`, `${demonym} portrait`);
  const results = await mapLimit(queries, 2, async (query) => {
    try {
      return await searchOpenverse(query, 15, signal);
    } catch (err) {
      if (isAbort(err)) throw err;
      return [];
    }
  });
  return results.flat().map((image) => ({
    kind: 'openverse' as const,
    title: image.title || image.id,
    source: 'openverse' as SourceId,
    tier: SOURCES.openverse.tier,
    scopeLabel: entry.label,
    scopeWeight: entry.weight,
    thumbUrl: image.thumbUrl,
    fullUrl: image.fullUrl,
    pageUrl: image.pageUrl,
    credit: image.credit,
    license: image.license,
    licenseUrl: image.licenseUrl,
    width: image.width,
    height: image.height,
  }));
}

function categoryNames(entry: ScopeEntry): string[] {
  const label = entry.label;
  const base = label.split(',')[0].split('[')[0].trim();
  const names = [
    `People of ${label}`,
    `People from ${label}`,
    `People of ${base}`,
    `People from ${base}`,
  ];
  if (label === 'United States of America') {
    names.unshift('People of the United States');
  }
  if (label === 'United Kingdom') {
    names.unshift('People of the United Kingdom');
  }
  if (label === 'Netherlands') {
    names.unshift('People of the Netherlands');
  }
  return [...new Set(names)];
}

function commonsCandidate(
  title: string,
  entry: ScopeEntry,
  source: SourceId,
): RawCandidate {
  return {
    kind: 'commons',
    title,
    source,
    tier: SOURCES[source].tier,
    scopeLabel: entry.label,
    scopeWeight: entry.weight,
  };
}

function toItem(image: CommonsImage, candidate: RawCandidate): PhotoItem {
  return {
    id: `commons:${image.pageId}`,
    title: cleanFileName(image.title),
    fullUrl: image.fullUrl,
    thumbUrl: image.thumbUrl,
    width: image.width,
    height: image.height,
    pageUrl: image.pageUrl,
    credit: image.credit,
    license: image.license,
    licenseUrl: image.licenseUrl,
    personName: candidate.personName,
    source: candidate.source,
    tier: candidate.tier,
    scopeLabel: candidate.scopeLabel,
    scopeWeight: candidate.scopeWeight,
    status: 'pending',
    score: 0,
    addedAt: Date.now(),
  };
}

function openverseItem(candidate: RawCandidate): PhotoItem {
  return {
    id: `openverse:${candidate.fullUrl}`,
    title: candidate.title,
    fullUrl: candidate.fullUrl ?? '',
    thumbUrl: candidate.thumbUrl ?? '',
    width: candidate.width,
    height: candidate.height,
    pageUrl: candidate.pageUrl,
    credit: candidate.credit,
    license: candidate.license,
    licenseUrl: candidate.licenseUrl,
    source: 'openverse',
    tier: candidate.tier,
    scopeLabel: candidate.scopeLabel,
    scopeWeight: candidate.scopeWeight,
    status: 'pending',
    score: 0,
    addedAt: Date.now(),
  };
}

function dedupe(candidates: RawCandidate[]): RawCandidate[] {
  const seen = new Set<string>();
  const out: RawCandidate[] = [];
  for (const candidate of candidates) {
    const key =
      candidate.kind === 'commons'
        ? `commons:${normalizeTitle(candidate.title)}`
        : `openverse:${candidate.fullUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  return out;
}

function interleaveByTier<T extends { tier: number; scopeWeight: number }>(
  items: T[],
): T[] {
  const tiers = new Map<number, T[]>();
  for (const item of items) {
    const list = tiers.get(item.tier) ?? [];
    list.push(item);
    tiers.set(item.tier, list);
  }

  const ordered = [...tiers.keys()].sort((a, b) => a - b);
  for (const tier of ordered) {
    tiers.get(tier)!.sort((a, b) => b.scopeWeight - a.scopeWeight);
  }

  const out: T[] = [];
  let remaining = items.length;
  while (remaining > 0) {
    for (const tier of ordered) {
      const next = tiers.get(tier)!.shift();
      if (next) {
        out.push(next);
        remaining -= 1;
      }
    }
  }
  return out;
}

const NEGATIVE_PATTERNS: RegExp[] = [
  /\bpaintings?\b/,
  /\bpd-art\b/,
  /\bcc-pd-mark\b/,
  /\bartworks?\b/,
  /\bdigital representation\b/,
  /\b2d work\b/,
  /\bdrawings?\b/,
  /\bengravings?\b/,
  /\betchings?\b/,
  /\blithographs?\b/,
  /\bcaricatures?\b/,
  /\bcartoons?\b/,
  /\billustrations?\b/,
  /\bsketches?\b/,
  /\bwoodcuts?\b/,
  /\bminiatures?\b/,
  /\bmurals?\b/,
  /\bfrescoes?\b/,
  /\bpublic art\b/,
  /\bmontages?\b/,
  /\bcollages?\b/,
  /\bmagazine covers?\b/,
  /\balbum covers?\b/,
  /\bcomics?\b/,
  /\bstatues?\b/,
  /\bsculptures?\b/,
  /\bbusts?\b/,
  /\breliefs?\b/,
  /\bbuildings?\b/,
  /\bchurches?\b/,
  /\bcathedrals?\b/,
  /\bchapels?\b/,
  /\bmosques?\b/,
  /\btemples?\b/,
  /\bsynagogues?\b/,
  /\bcastles?\b/,
  /\bpalaces?\b/,
  /\btowers?\b/,
  /\bruins?\b/,
  /\barchitectur/,
  /\bfacades?\b/,
  /\bmaps?\b/,
  /\bdiagrams?\b/,
  /\bcharts?\b/,
  /\blogos?\b/,
  /\bcoat of arms\b/,
  /\bemblems?\b/,
  /\bflags?\b/,
  /\bseals?\b/,
  /\bstamps?\b/,
  /\bbanknotes?\b/,
  /\bcoins?\b/,
  /\bposters?\b/,
  /\bbooks?\b/,
  /\bmanuscripts?\b/,
  /\bdocuments?\b/,
  /\bnewspapers?\b/,
  /\bmagazines?\b/,
  /\binteriors?\b/,
  /\blandscapes?\b/,
  /\bskylines?\b/,
  /\bpanoramas?\b/,
  /\bmonuments?\b/,
  /\bmemorials?\b/,
  /\bfountains?\b/,
];

function isLikelyPersonText(text: string): boolean {
  const haystack = text.toLowerCase();
  return !NEGATIVE_PATTERNS.some((pattern) => pattern.test(haystack));
}

function isLikelyPersonImage(image: CommonsImage): boolean {
  const haystack =
    `${image.title} ${image.categories ?? ''} ${image.description ?? ''} ${image.objectName ?? ''}`.toLowerCase();
  return !NEGATIVE_PATTERNS.some((pattern) => pattern.test(haystack));
}

export function normalizeTitle(title: string): string {
  return title
    .replace(/^File:/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
