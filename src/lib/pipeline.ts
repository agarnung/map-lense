import { SOURCES } from '../config';
import type {
  ContentType,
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
import {
  buildScope,
  distanceKm,
  geoRadius,
  normalizePlaceName,
  samePlaceName,
} from './geo';
import { abortError, chunk, isAbort, mapLimit, sleep } from './http';
import { fetchINatObservations } from './inaturalist';
import { fetchGBIFOccurrences } from './gbif';
import { searchOpenverse } from './openverse';
import {
  fetchDemonyms,
  fetchDishesByCountry,
  fetchPeopleBornIn,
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
  kind: 'commons' | 'openverse' | 'direct';
  title: string;
  subtitle?: string;
  commonName?: string;
  scientificName?: string;
  observedAt?: string;
  sourceUrl?: string;
  source: SourceId;
  tier: number;
  scopeLabel: string;
  scopeWeight: number;
  scopeCountry?: string;
  scopeLat?: number;
  scopeLng?: number;
  scopeGranularity?: Granularity;
  contentType: ContentType;
  demonym?: string;
  dishTags?: string;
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

  const contentTypes: ContentType[] =
    settings.contentTypes.length > 0 ? settings.contentTypes : ['faces'];
  let scope = buildScope(ctx, granularity);
  let dishes: string[] = [];
  if (contentTypes.includes('food')) {
    if (!ctx.countryQid && ctx.country) {
      ctx.countryQid = await resolvePlaceQid(
        ctx.country,
        'country',
        undefined,
        signal,
      );
    }
    dishes = (await fetchDishesByCountry(ctx.countryQid, signal)).slice(0, 8);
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
  if (quick && quick.kind !== 'continent' && settings.sources['commons-category']) {
    events.onStage('sources', 'active', t('stage.quick'));
    for (const contentType of contentTypes) {
      const names = quickCategoryNames(contentType, quick, dishes);
      if (names.length === 0) continue;
      for (const name of names) {
        if (signal?.aborted) throw abortError();
        const titles = await categoryFiles(name, 40, signal).catch(() => []);
        if (titles.length === 0) continue;
        const info = await imageInfo(titles, 640, signal);
        for (const image of info) {
          const candidate = {
            kind: 'commons' as const,
            title: image.title,
            source: 'commons-category' as const,
            tier: SOURCES['commons-category'].tier,
            scopeLabel: quick.label,
            scopeWeight: quick.weight,
            scopeCountry: quick.country,
            scopeLat: quick.lat,
            scopeLng: quick.lng,
            scopeGranularity: scope.granularity,
            contentType,
          };
          if (!isRelevantImage(image, candidate)) continue;
          itemsByKey.set(`commons:${image.pageId}`, toItem(image, candidate));
        }
        emit();
        mark(`quick ${contentType}`);
        break;
      }
    }
  }

  const raw = (
    await Promise.all(
      contentTypes.map((contentType) =>
        collectCandidates(scope, ctx, settings, demonyms, contentType, dishes, signal),
      ),
    )
  ).flat();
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
      (candidate.kind === 'openverse' || candidate.kind === 'direct') &&
      candidate.fullUrl &&
      isRelevantText(candidate.title, candidate)
    ) {
      const key = candidateKeys(candidate)[0];
      if (!itemsByKey.has(key)) {
        itemsByKey.set(key, directItem(candidate));
      }
    }
  }
  emit();

  for (const batch of chunk([...commonsByTitle.keys()], 40)) {
    if (signal?.aborted) throw abortError();
    const titles = batch.map((key) => commonsByTitle.get(key)!.title);
    const info = await imageInfo(titles, 640, signal);
    for (const image of info) {
      const candidate = commonsByTitle.get(normalizeTitle(image.title));
      if (!candidate || !isRelevantImage(image, candidate)) continue;
      const key = candidateKeys(candidate)[0];
      if (!itemsByKey.has(key)) {
        itemsByKey.set(key, toItem(image, candidate));
      }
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

  const faceItems = ranked.filter((item) => item.contentType === 'faces');
  const otherItems = ranked.filter((item) => item.contentType !== 'faces');
  const otherFinal = otherItems.map((item) => ({
    ...item,
    status: 'no-face' as const,
    score: scorePhoto(
      undefined,
      item.tier,
      item.scopeWeight,
      item.width,
      item.height,
    ),
  }));

  if (faceItems.length === 0) {
    events.onStage('faces', 'done', t('stage.sceneryDetail', { n: otherFinal.length }));
    for (const item of otherFinal) events.onItemUpdate(item);
    mark('non-face content done');
    events.onDone([...otherFinal].sort((a, b) => b.score - a.score));
    return;
  }

  events.onStage('faces', 'active', t('stage.loadingDetector'));
  mark('images done');
  let engine;
  try {
    engine = await getFaceEngine();
  } catch {
    events.onStage('faces', 'error', t('stage.detectorUnavailable'));
    const final = [...ranked].map((item) => ({
      ...item,
      status: 'unverified' as const,
    }));
    for (const item of final) events.onItemUpdate(item);
    events.onDone(final);
    return;
  }

  let done = 0;
  const processed = await mapLimit(faceItems, 3, async (item) => {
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
    events.onStage('faces', 'active', `${done} / ${faceItems.length}`, done);
    events.onItemUpdate(updated);
    await sleep(8, signal);
    return updated;
  });

  const detected = processed.filter((item) => item.face && item.face.count > 0).length;
  events.onStage('faces', 'done', t('stage.facesDetail', { n: detected }));
  mark('detection done');
  const final = [...otherFinal, ...processed].sort((a, b) => b.score - a.score);
  events.onDone(final);
}

async function collectCandidates(
  scope: Scope,
  ctx: PlaceContext,
  settings: Settings,
  demonyms: Record<string, string>,
  contentType: ContentType,
  dishes: string[],
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  if (!['faces', 'places', 'nature', 'food'].includes(contentType)) return [];
  const perEntry = await mapLimit(scope.entries, 2, async (entry) => {
    if (entry.kind === 'continent') return [];
    const primary = entry.weight >= 0.9;
    const sampledContinent = scope.granularity === 'continent';
    if (!primary && !sampledContinent) return [];
    const tasks: Promise<RawCandidate[]>[] = [];
    const faces = contentType === 'faces';
    if (faces && settings.sources.wikidata && entry.qid) {
      tasks.push(wikidataCandidates(entry, signal));
    }
    if (contentType === 'nature') {
      if (settings.sources.inaturalist) {
        tasks.push(inaturalistCandidates(scope, ctx, signal));
      }
      if (settings.sources.gbif) {
        tasks.push(gbifCandidates(scope, ctx, signal));
      }
    }
    if (settings.sources['commons-category']) {
      tasks.push(
        commonsCategoryCandidates(entry, contentType, dishes, signal),
      );
    }
    if (
      settings.sources.wikipedia &&
      SOURCES.wikipedia.contentTypes.includes(contentType)
    ) {
      tasks.push(wikipediaCandidates(entry, contentType, signal));
    }
    if (settings.sources['commons-search']) {
      tasks.push(
        commonsSearchCandidates(entry, demonyms, contentType, dishes, signal),
      );
    }
    if (
      settings.sources['commons-geo'] &&
      SOURCES['commons-geo'].contentTypes.includes(contentType) &&
      (primary || sampledContinent) &&
      scope.granularity !== 'continent'
    ) {
      tasks.push(commonsGeoCandidates(scope, contentType, dishes, signal));
    }
    if (settings.sources.openverse) {
      tasks.push(
        openverseCandidates(entry, demonyms, contentType, dishes, signal),
      );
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
    const people = await fetchPeopleBornIn(entry.qid, entry.kind, 40, signal);
    return people.map((person) => ({
      kind: 'commons' as const,
      title: `File:${person.fileName}`,
      source: 'wikidata' as SourceId,
      tier: SOURCES.wikidata.tier,
      scopeLabel: entry.label,
      scopeWeight: entry.weight,
      scopeCountry: entry.country,
      scopeLat: entry.lat,
      scopeLng: entry.lng,
      scopeGranularity: entry.granularity,
      contentType: 'faces',
      personName:
        person.name && !/^Q\d+$/i.test(person.name) ? person.name : undefined,
    }));
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

async function inaturalistCandidates(
  scope: Scope,
  ctx: PlaceContext,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  try {
    const observations = await fetchINatObservations(
      {
        title: scope.title,
        lat: scope.lat,
        lng: scope.lng,
        granularity: scope.granularity,
      },
      ctx.country,
      ctx.countryCode,
      signal,
    );
    return observations.map((item) => ({
      kind: 'direct' as const,
      title: item.title,
      subtitle: item.subtitle,
      commonName: item.commonName,
      scientificName: item.scientificName,
      observedAt: item.observedAt,
      source: 'inaturalist' as SourceId,
      tier: SOURCES.inaturalist.tier,
      scopeLabel: scope.title,
      scopeWeight: 1,
      scopeCountry: ctx.country,
      scopeLat: scope.lat,
      scopeLng: scope.lng,
      scopeGranularity: scope.granularity,
      contentType: 'nature' as ContentType,
      sourceUrl: item.pageUrl,
      thumbUrl: item.thumbUrl,
      fullUrl: item.fullUrl,
      pageUrl: item.pageUrl,
      credit: item.credit,
      license: item.license,
      width: item.width,
      height: item.height,
    }));
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

async function gbifCandidates(
  scope: Scope,
  ctx: PlaceContext,
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  if (!ctx.countryCode) return [];
  try {
    const occurrences = await fetchGBIFOccurrences(
      {
        title: scope.title,
        lat: scope.lat,
        lng: scope.lng,
        granularity: scope.granularity,
      },
      {
        countryCode: ctx.countryCode,
        region: ctx.region,
        province: ctx.province,
      },
      signal,
    );
    return occurrences.map((item) => ({
      kind: 'direct' as const,
      title: item.title,
      subtitle: item.subtitle,
      scientificName: item.scientificName,
      observedAt: item.observedAt,
      source: 'gbif' as SourceId,
      tier: SOURCES.gbif.tier,
      scopeLabel: scope.title,
      scopeWeight: 1,
      scopeCountry: ctx.country,
      scopeLat: scope.lat,
      scopeLng: scope.lng,
      scopeGranularity: scope.granularity,
      contentType: 'nature' as ContentType,
      sourceUrl: item.pageUrl,
      thumbUrl: item.thumbUrl,
      fullUrl: item.fullUrl,
      pageUrl: item.pageUrl,
      credit: item.credit,
      license: item.license,
    }));
  } catch (err) {
    if (isAbort(err)) throw err;
    return [];
  }
}

async function wikipediaCandidates(
  entry: ScopeEntry,
  contentType: ContentType,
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
    .map((title) => commonsCandidate(title, entry, 'wikipedia', contentType));
}

async function commonsCategoryCandidates(
  entry: ScopeEntry,
  contentType: ContentType,
  dishes: string[],
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const names =
    contentType === 'places'
      ? placeCategoryNames(entry)
      : contentType === 'nature'
        ? natureCategoryNames(entry)
        : contentType === 'food'
          ? foodCategoryNames(entry, dishes)
          : categoryNames(entry);
  const results = await mapLimit(names, 2, async (category) => {
    try {
      return await categoryFiles(category, 40, signal);
    } catch (err) {
      if (isAbort(err)) throw err;
      return [];
    }
  });
  return results
    .flat()
    .map((title) =>
      commonsCandidate(
        title,
        entry,
        'commons-category',
        contentType,
        undefined,
        contentType === 'food' ? dishes.join(' ') : undefined,
      ),
    );
}

async function commonsSearchCandidates(
  entry: ScopeEntry,
  demonyms: Record<string, string>,
  contentType: ContentType,
  dishes: string[],
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const demonym =
    contentType === 'faces' && entry.kind === 'country' && entry.qid
      ? demonyms[entry.qid]
      : undefined;
  const queries =
    contentType === 'places'
      ? placeQueries(entry)
      : contentType === 'nature'
        ? natureQueries(entry)
        : contentType === 'food'
          ? foodQueries(entry, dishes)
          : personQueries(entry);
  if (contentType === 'faces' && demonym) {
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
    .map((title) =>
      commonsCandidate(
        title,
        entry,
        'commons-search',
        contentType,
        demonym,
        contentType === 'food' ? dishes.join(' ') : undefined,
      ),
    );
}

function personQueries(entry: ScopeEntry): string[] {
  return [
    `people of ${entry.label}`,
    `${entry.label} people`,
    `${entry.label} portrait`,
    `portrait ${entry.label}`,
    `${entry.label} faces`,
  ];
}

function placeQueries(entry: ScopeEntry): string[] {
  const label = entry.label;
  return [
    `${label} landscape`,
    `${label} scenery`,
    `${label} view`,
    `${label} nature`,
    `${label} panorama`,
    `${label} city`,
    `${label} village`,
    `${label} mountains`,
    `${label} river`,
    `${label} desert`,
    `${label} coast`,
    `${label} architecture`,
    `${label} monument`,
    `${label} attractions`,
    `${label} historic`,
    `${label} museum`,
    `${label} castle`,
    `${label} church`,
    `${label} ruins`,
    `${label} square`,
    `${label} park`,
    `${label} garden`,
    `${label} bridge`,
    `${label} tower`,
  ];
}

async function commonsGeoCandidates(
  scope: Scope,
  contentType: ContentType,
  dishes: string[],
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
      scopeLat: scope.lat,
      scopeLng: scope.lng,
      scopeGranularity: scope.granularity,
      contentType,
      dishTags: contentType === 'food' ? dishes.join(' ') : undefined,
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
  contentType: ContentType,
  dishes: string[],
  signal?: AbortSignal,
): Promise<RawCandidate[]> {
  const demonym =
    contentType === 'faces' && entry.kind === 'country' && entry.qid
      ? demonyms[entry.qid]
      : undefined;
  const queries =
    contentType === 'places'
      ? [
          `${entry.label} landscape`,
          `${entry.label} scenery`,
          `${entry.label} monument`,
          `${entry.label} architecture`,
          `${entry.label} view`,
        ]
      : contentType === 'nature'
        ? [
            `${entry.label} wildlife`,
            `${entry.label} animals`,
            `${entry.label} plants`,
            `${entry.label} flowers`,
            `${entry.label} nature`,
          ]
        : contentType === 'food'
          ? [
              `${entry.label} food`,
              `${entry.label} cuisine`,
              `${entry.label} dish`,
              `${entry.label} street food`,
              `${entry.label} restaurant`,
              ...dishes.flatMap((dish) => [
                `${dish} ${entry.label}`,
                `${dish} food`,
              ]),
            ]
          : [`people ${entry.label}`, `${entry.label} people`];
  if (contentType === 'faces' && demonym) {
    queries.push(`${demonym} people`, `${demonym} portrait`);
  }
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
    scopeCountry: entry.country,
    scopeLat: entry.lat,
    scopeLng: entry.lng,
    scopeGranularity: entry.granularity,
    contentType,
    demonym,
    dishTags: contentType === 'food' ? dishes.join(' ') : undefined,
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

function placeCategoryNames(entry: ScopeEntry): string[] {
  const label = entry.label;
  const base = label.split(',')[0].split('[')[0].trim();
  const names = [
    `Landscapes of ${label}`,
    `Landscapes of ${base}`,
    `Views of ${label}`,
    `Views of ${base}`,
    `Nature of ${label}`,
    `Nature of ${base}`,
    `Geography of ${label}`,
    `Geography of ${base}`,
    `Tourism in ${label}`,
    `Tourism in ${base}`,
    `Buildings and structures in ${label}`,
    `Buildings and structures in ${base}`,
    `Cityscapes of ${label}`,
    `Cityscapes of ${base}`,
    `Monuments and memorials in ${label}`,
    `Monuments and memorials in ${base}`,
    `Visitor attractions in ${label}`,
    `Visitor attractions in ${base}`,
    `Historic sites in ${label}`,
    `Historic sites in ${base}`,
    `Museums in ${label}`,
    `Museums in ${base}`,
    `Churches in ${label}`,
    `Churches in ${base}`,
    `Castles in ${label}`,
    `Castles in ${base}`,
    `Ruins in ${label}`,
    `Ruins in ${base}`,
    `Parks in ${label}`,
    `Parks in ${base}`,
    `Gardens in ${label}`,
    `Gardens in ${base}`,
    `Squares in ${label}`,
    `Squares in ${base}`,
  ];
  return [...new Set(names)];
}

function natureCategoryNames(entry: ScopeEntry): string[] {
  const label = entry.label;
  const base = label.split(',')[0].split('[')[0].trim();
  const names = [
    `Fauna of ${label}`,
    `Fauna of ${base}`,
    `Animals of ${label}`,
    `Animals of ${base}`,
    `Wildlife of ${label}`,
    `Wildlife of ${base}`,
    `Birds of ${label}`,
    `Birds of ${base}`,
    `Insects of ${label}`,
    `Insects of ${base}`,
    `Flora of ${label}`,
    `Flora of ${base}`,
    `Plants of ${label}`,
    `Plants of ${base}`,
    `Trees of ${label}`,
    `Trees of ${base}`,
    `Flowers of ${label}`,
    `Flowers of ${base}`,
    `Nature of ${label}`,
    `Nature of ${base}`,
    `Biodiversity of ${label}`,
    `Biodiversity of ${base}`,
  ];
  return [...new Set(names)];
}

function foodCategoryNames(entry: ScopeEntry, dishes: string[]): string[] {
  const label = entry.label;
  const base = label.split(',')[0].split('[')[0].trim();
  const names = [
    `Cuisine of ${label}`,
    `Cuisine of ${base}`,
    `Food of ${label}`,
    `Food of ${base}`,
    `Dishes of ${label}`,
    `Dishes of ${base}`,
    `Food and drink in ${label}`,
    `Food and drink in ${base}`,
    `Street food in ${label}`,
    `Street food in ${base}`,
    `Restaurants in ${label}`,
    `Restaurants in ${base}`,
    `Bread of ${label}`,
    `Bread of ${base}`,
    `Cheese of ${label}`,
    `Cheese of ${base}`,
    `Desserts of ${label}`,
    `Desserts of ${base}`,
    `Drinks of ${label}`,
    `Drinks of ${base}`,
    ...dishes.flatMap((dish) => [
      `${dish} of ${label}`,
      `${dish} of ${base}`,
    ]),
  ];
  return [...new Set(names)];
}

function natureQueries(entry: ScopeEntry): string[] {
  const label = entry.label;
  return [
    `${label} wildlife`,
    `${label} animals`,
    `${label} birds`,
    `${label} insects`,
    `${label} plants`,
    `${label} flowers`,
    `${label} trees`,
    `${label} fauna`,
    `${label} flora`,
    `${label} nature`,
  ];
}

function foodQueries(entry: ScopeEntry, dishes: string[]): string[] {
  const label = entry.label;
  const base = label.split(',')[0].split('[')[0].trim();
  return [
    `${label} food`,
    `${label} cuisine`,
    `${label} dish`,
    `${label} street food`,
    `${label} market`,
    `${label} restaurant`,
    `${label} bread`,
    `${label} cheese`,
    `${label} dessert`,
    `${label} traditional food`,
    ...dishes.flatMap((dish) => [
      `${dish} ${label}`,
      `${dish} ${base}`,
      `${dish} food`,
    ]),
  ];
}

function commonsCandidate(
  title: string,
  entry: ScopeEntry,
  source: SourceId,
  contentType: ContentType,
  demonym?: string,
  dishTags?: string,
): RawCandidate {
  return {
    kind: 'commons',
    title,
    source,
    tier: SOURCES[source].tier,
    scopeLabel: entry.label,
    scopeWeight: entry.weight,
    scopeCountry: entry.country,
    scopeLat: entry.lat,
    scopeLng: entry.lng,
    scopeGranularity: entry.granularity,
    contentType,
    demonym,
    dishTags,
  };
}

function quickCategoryNames(
  contentType: ContentType,
  entry: ScopeEntry,
  dishes: string[],
): string[] {
  if (contentType === 'faces') return categoryNames(entry);
  if (contentType === 'places') return placeCategoryNames(entry);
  if (contentType === 'nature') return natureCategoryNames(entry);
  if (contentType === 'food') return foodCategoryNames(entry, dishes);
  return [];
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
    contentType: candidate.contentType,
    score: 0,
    addedAt: Date.now(),
  };
}

function directItem(candidate: RawCandidate): PhotoItem {
  return {
    id: `${candidate.source}:${candidate.fullUrl}`,
    title: candidate.title,
    subtitle: candidate.subtitle,
    commonName: candidate.commonName,
    scientificName: candidate.scientificName,
    observedAt: candidate.observedAt,
    sourceUrl: candidate.sourceUrl,
    fullUrl: candidate.fullUrl ?? '',
    thumbUrl: candidate.thumbUrl ?? '',
    width: candidate.width,
    height: candidate.height,
    pageUrl: candidate.pageUrl,
    credit: candidate.credit,
    license: candidate.license,
    licenseUrl: candidate.licenseUrl,
    source: candidate.source,
    tier: candidate.tier,
    scopeLabel: candidate.scopeLabel,
    scopeWeight: candidate.scopeWeight,
    status: 'pending',
    contentType: candidate.contentType,
    score: 0,
    addedAt: Date.now(),
  };
}

function imageName(url: string): string {
  try {
    const base = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
    return base
      .replace(/^\d+px-/i, '')
      .replace(/\.(jpe?g|png|gif|webp|avif)$/i, '')
      .toLowerCase();
  } catch {
    const base = url.split('/').pop() ?? '';
    return base.replace(/\.(jpe?g|png|gif|webp|avif)$/i, '').toLowerCase();
  }
}

function candidateKeys(candidate: RawCandidate): string[] {
  const keys: string[] = [];
  const title = normalizeTitle(candidate.title).replace(
    /\.(jpe?g|png|gif|webp|avif)$/i,
    '',
  );
  if (title && (candidate.kind === 'commons' || /\.(jpe?g|png|gif|webp|avif)$/i.test(candidate.title))) {
    keys.push(`name:${title}`);
  }
  if (candidate.fullUrl) {
    const name = imageName(candidate.fullUrl);
    if (name) keys.push(`name:${name}`);
  }
  if (keys.length === 0) {
    keys.push(`${candidate.source}:${candidate.title.toLowerCase()}`);
  }
  return [...new Set(keys)];
}

function dedupe(candidates: RawCandidate[]): RawCandidate[] {
  const seen = new Set<string>();
  const taxa = new Map<string, number>();
  const out: RawCandidate[] = [];
  for (const candidate of candidates) {
    const keys = candidateKeys(candidate);
    if (keys.some((key) => seen.has(key))) continue;
    const taxon = candidate.scientificName?.toLowerCase();
    if (taxon && (taxa.get(taxon) ?? 0) >= 2) continue;
    for (const key of keys) seen.add(key);
    if (taxon) taxa.set(taxon, (taxa.get(taxon) ?? 0) + 1);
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
  /\bmuseums?\b/,
  /\bsquares?\b/,
  /\bhistoric\b/,
  /\battractions?\b/,
  /\bbridges?\b/,
  /\bstatues?\b/,
  /\bfountains?\b/,
];

const PERSON_PATTERNS: RegExp[] = [
  /\bpeople\b/,
  /\bpersons?\b/,
  /\bportraits?\b/,
  /\bheadshots?\b/,
  /\bselfies?\b/,
  /\bface\b/,
  /\bfaces\b/,
  /\bhuman\b/,
  /\bcrowd\b/,
  /\bman\b/,
  /\bmen\b/,
  /\bwoman\b/,
  /\bwomen\b/,
  /\bboy\b/,
  /\bgirl\b/,
  /\bchild\b/,
  /\bchildren\b/,
  /\bfamily\b/,
  /\bpresident\b/,
  /\bpolitician\b/,
  /\bactor\b/,
  /\bactress\b/,
  /\bsinger\b/,
  /\bmusician\b/,
  /\bfootballer\b/,
  /\bplayer\b/,
  /\bking\b/,
  /\bqueen\b/,
  /\bprince\b/,
  /\bprincess\b/,
  /\bpriest\b/,
  /\bmonk\b/,
  /\bnun\b/,
  /\bsoldier\b/,
  /\bofficer\b/,
  /\bwriter\b/,
  /\bpoet\b/,
  /\bjournalist\b/,
  /\bscientist\b/,
];

const PLACE_PATTERNS: RegExp[] = [
  /\blandscapes?\b/,
  /\bscenery\b/,
  /\bviews?\b/,
  /\bpanoramas?\b/,
  /\bnature\b/,
  /\bmountains?\b/,
  /\brivers?\b/,
  /\blakes?\b/,
  /\bdeserts?\b/,
  /\bforests?\b/,
  /\bbeachs?\b/,
  /\bcoasts?\b/,
  /\bvalleys?\b/,
  /\bhills?\b/,
  /\bplains?\b/,
  /\bsavannas?\b/,
  /\bislands?\b/,
  /\bcliffs?\b/,
  /\boasis\b/,
  /\bcanyons?\b/,
  /\bwaterfalls?\b/,
  /\bglaciers?\b/,
  /\bfields?\b/,
  /\bfarms?\b/,
  /\bvillages?\b/,
  /\btowns?\b/,
  /\bcityscapes?\b/,
  /\bskylines?\b/,
  /\bstreets?\b/,
  /\bmarkets?\b/,
  /\bparks?\b/,
  /\bgardens?\b/,
  /\barchitecture\b/,
  /\bbuildings?\b/,
  /\bmonuments?\b/,
  /\bruins?\b/,
  /\btemples?\b/,
  /\bmosques?\b/,
  /\bchurches?\b/,
  /\bcastles?\b/,
  /\bpalaces?\b/,
];

const NON_PHOTO_PATTERNS: RegExp[] = [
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
  /\bmontages?\b/,
  /\bcollages?\b/,
  /\bcomics?\b/,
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
];

const NATURE_BAD_PATTERNS: RegExp[] = [
  /\bminerals?\b/,
  /\brocks?\b/,
  /\bgeology\b/,
  /\bfossils?\b/,
  /\bcrystals?\b/,
  /\bmining\b/,
  /\bpanoramas?\b/,
  /\bpano\b/,
  /\bskylines?\b/,
  /\bstreets?\b/,
  /\bbuildings?\b/,
  /\barchitecture\b/,
  /\bmonuments?\b/,
  /\bmuseums?\b/,
  /\bpeople\b/,
  /\bpersons?\b/,
  /\bportraits?\b/,
  /\bcrowd\b/,
  /\bman\b/,
  /\bwoman\b/,
  /\bchild\b/,
  /\bstatues?\b/,
  /\bsculptures?\b/,
  /\bbusts?\b/,
  /\breliefs?\b/,
];

const FOOD_BAD_PATTERNS: RegExp[] = [
  /\bminerals?\b/,
  /\brocks?\b/,
  /\bgeology\b/,
  /\bfossils?\b/,
  /\bcrystals?\b/,
  /\bphosphates?\b/,
  /\bmining\b/,
  /\bfamines?\b/,
  /\bcdc\b/,
  /\bcharts?\b/,
  /\bmaps?\b/,
  /\bdiagrams?\b/,
  /\bbooks?\b/,
  /\bposters?\b/,
  /\bcovers?\b/,
  /\bpeople\b/,
  /\bpersons?\b/,
  /\bportraits?\b/,
  /\bcrowd\b/,
  /\bman\b/,
  /\bwoman\b/,
  /\bchild\b/,
  /\bstatues?\b/,
  /\bsculptures?\b/,
  /\bbusts?\b/,
  /\breliefs?\b/,
  /\bsellers?\b/,
  /\bvendors?\b/,
  /\bdivination\b/,
  /\bcattle\b/,
  /\blivestock\b/,
  /\bzebu\b/,
  /\bshells?\b/,
  /\bclams?\b/,
  /\bmolluscs?\b/,
  /\bveneridae\b/,
  /\bstorage\b/,
  /\bedible\b/,
  /\bspecies\b/,
  /\bbivalves?\b/,
  /\bgastropods?\b/,
  /\butensils?\b/,
  /\bcookware\b/,
];

const PLACE_BAD_PATTERNS: RegExp[] = [
  /\bpeople\b/,
  /\bpersons?\b/,
  /\bportraits?\b/,
  /\bcrowd\b/,
  /\bman\b/,
  /\bwoman\b/,
  /\bchild\b/,
];

const NATURE_PATTERNS: RegExp[] = [
  /\bfauna\b/,
  /\bflora\b/,
  /\banimals?\b/,
  /\bwildlife\b/,
  /\bbirds?\b/,
  /\binsects?\b/,
  /\bplants?\b/,
  /\btrees?\b/,
  /\bflowers?\b/,
  /\bplants?\b/,
  /\bbiodiversity\b/,
  /\bspecies\b/,
  /\btaxon\b/,
  /\breptiles?\b/,
  /\bmammals?\b/,
  /\bamphibians?\b/,
  /\bfish\b/,
  /\bbutterfl(?:y|ies)\b/,
  /\bobservations?\b/,
  /\bspecimens?\b/,
  /\bpenguins?\b/,
  /\bamphipods?\b/,
  /\bisopods?\b/,
  /\bcrustaceans?\b/,
  /\bmolluscs?\b/,
  /\bnudibranchs?\b/,
  /\bsea slugs?\b/,
  /\bcorals?\b/,
  /\bseals?\b/,
  /\bwhales?\b/,
  /\bdolphins?\b/,
  /\bsharks?\b/,
  /\bzebras?\b/,
  /\bgiraffes?\b/,
  /\belephants?\b/,
  /\blions?\b/,
  /\bleopards?\b/,
  /\brhinos?\b/,
  /\bantelopes?\b/,
  /\bbaboons?\b/,
  /\bmonkeys?\b/,
  /\blizards?\b/,
  /\bsnakes?\b/,
  /\bfrogs?\b/,
  /\btortoises?\b/,
  /\bturtles?\b/,
  /\bbees?\b/,
  /\bbeetles?\b/,
  /\bspiders?\b/,
  /\bmushrooms?\b/,
  /\bfungi?\b/,
  /\blichen\b/,
  /\bmosses?\b/,
  /\bferns?\b/,
  /\bgrasses?\b/,
  /\bpalms?\b/,
  /\bcacti?\b/,
  /\bshrubs?\b/,
  /\bproteas?\b/,
  /\bfynbos\b/,
  /\baloes?\b/,
  /\bkelp\b/,
  /\bseaweeds?\b/,
];

const FOOD_PATTERNS: RegExp[] = [
  /\bfood\b/,
  /\bcuisine\b/,
  /\bdishes?\b/,
  /\bmeal\b/,
  /\bpreparations?\b/,
  /\bculinary\b/,
  /\bspecialt(?:y|ies)\b/,
  /\bjuices?\b/,
  /\bjus\b/,
  /\bseasonings?\b/,
  /\bassaisonnement\b/,
  /\bporridge\b/,
  /\bbouillie\b/,
  /\bavocados?\b/,
  /\bavocat\b/,
  /\bshrimps?\b/,
  /\bcrevettes?\b/,
  /\bnourriture\b/,
  /\bplat\b/,
  /\brepas\b/,
  /\brecettes?\b/,
  /\bcuisson\b/,
  /\bmarmite\b/,
  /\bingr[ée]dients?\b/,
  /\bfood market\b/,
  /\bfarmers? market\b/,
  /\bmarket (?:food|produce|stall)\b/,
  /\brestaurants?\b/,
  /\bstreet food\b/,
  /\bbread\b/,
  /\bcheese\b/,
  /\bdesserts?\b/,
  /\bdrinks?\b/,
  /\bcoffee\b/,
  /\btea\b/,
  /\bspices?\b/,
  /\bfruit\b/,
  /\bvegetables?\b/,
  /\bcooking\b/,
  /\brecipes?\b/,
  /\bkitchen\b/,
  /\bgrill\b/,
  /\bstew\b/,
  /\bwine\b/,
  /\bbeer\b/,
];

function matchesAny(patterns: RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function matchesFood(text: string, candidate: RawCandidate): boolean {
  if (matchesAny(FOOD_PATTERNS, text)) return true;
  const terms = (candidate.dishTags ?? '').toLowerCase();
  return terms
    .split(/\s+/)
    .filter((term) => term.length >= 4)
    .some((term) => text.includes(term));
}

function textMatchesPlace(text: string, candidate: RawCandidate): boolean {
  const place = normalizePlaceName(candidate.scopeLabel);
  if (!place) return false;
  const normalized = normalizePlaceName(text);
  if (normalized.includes(place)) return true;
  if (samePlaceName(text, candidate.scopeLabel)) return true;
  if (
    candidate.demonym &&
    normalized.includes(normalizePlaceName(candidate.demonym))
  ) {
    return true;
  }
  if (
    candidate.scopeCountry &&
    candidate.scopeGranularity === 'country' &&
    normalized.includes(normalizePlaceName(candidate.scopeCountry))
  ) {
    return true;
  }
  return false;
}

function maxDistanceKm(granularity?: Granularity): number {
  switch (granularity) {
    case 'city':
      return 30;
    case 'province':
      return 150;
    case 'region':
      return 300;
    case 'country':
      return 2000;
    default:
      return 5000;
  }
}

function coordinatesMatch(
  image: CommonsImage,
  candidate: RawCandidate,
): boolean | null {
  const coords = image.coordinates?.[0];
  if (
    !coords ||
    candidate.scopeLat == null ||
    candidate.scopeLng == null
  ) {
    return null;
  }
  return (
    distanceKm(
      coords.lat,
      coords.lon,
      candidate.scopeLat,
      candidate.scopeLng,
    ) <= maxDistanceKm(candidate.scopeGranularity)
  );
}

function isRelevantText(text: string, candidate: RawCandidate): boolean {
  const haystack = text.toLowerCase();
  if (candidate.source === 'inaturalist' || candidate.source === 'gbif') {
    return true;
  }
  if (candidate.contentType === 'nature') {
    if (
      matchesAny(NON_PHOTO_PATTERNS, haystack) ||
      matchesAny(NATURE_BAD_PATTERNS, haystack)
    ) {
      return false;
    }
    if (
      candidate.source === 'commons-search' ||
      candidate.source === 'openverse'
    ) {
      return (
        matchesAny(NATURE_PATTERNS, haystack) &&
        textMatchesPlace(text, candidate)
      );
    }
    return true;
  }
  if (candidate.contentType === 'food') {
    if (
      matchesAny(NON_PHOTO_PATTERNS, haystack) ||
      matchesAny(FOOD_BAD_PATTERNS, haystack)
    ) {
      return false;
    }
    if (
      candidate.source === 'commons-search' ||
      candidate.source === 'openverse'
    ) {
      return (
        matchesFood(haystack, candidate) &&
        textMatchesPlace(text, candidate)
      );
    }
    return true;
  }
  if (candidate.contentType === 'places') {
    if (
      matchesAny(NON_PHOTO_PATTERNS, haystack) ||
      matchesAny(PLACE_BAD_PATTERNS, haystack)
    ) {
      return false;
    }
    if (
      candidate.source === 'commons-search' ||
      candidate.source === 'openverse'
    ) {
      return (
        matchesAny(PLACE_PATTERNS, haystack) &&
        textMatchesPlace(text, candidate)
      );
    }
    return true;
  }
  if (candidate.source === 'openverse') {
    return (
      !matchesAny(NEGATIVE_PATTERNS, haystack) &&
      textMatchesPlace(text, candidate)
    );
  }
  return !matchesAny(NEGATIVE_PATTERNS, haystack);
}

function isRelevantImage(
  image: CommonsImage,
  candidate: RawCandidate,
): boolean {
  const haystack =
    `${image.title} ${image.categories ?? ''} ${image.description ?? ''} ${image.objectName ?? ''}`.toLowerCase();
  const near = coordinatesMatch(image, candidate);
  const strictCoords =
    candidate.source === 'commons-search' ||
    candidate.source === 'openverse';
  if (strictCoords && near === false) return false;
  if (candidate.contentType === 'nature') {
    const natureText =
      `${image.title} ${image.description ?? ''} ${image.objectName ?? ''}`.toLowerCase();
    if (
      matchesAny(NON_PHOTO_PATTERNS, haystack) ||
      matchesAny(NATURE_BAD_PATTERNS, haystack)
    ) {
      return false;
    }
    if (candidate.source === 'commons-category') {
      return matchesAny(NATURE_PATTERNS, natureText);
    }
    if (
      candidate.source === 'commons-search' ||
      candidate.source === 'openverse' ||
      candidate.source === 'wikipedia' ||
      candidate.source === 'commons-geo'
    ) {
      return (
        matchesAny(NATURE_PATTERNS, natureText) &&
        (textMatchesPlace(natureText, candidate) || near === true)
      );
    }
    return true;
  }
  if (candidate.contentType === 'food') {
    const foodText =
      `${image.title} ${image.description ?? ''} ${image.objectName ?? ''}`.toLowerCase();
    if (
      matchesAny(NON_PHOTO_PATTERNS, haystack) ||
      matchesAny(FOOD_BAD_PATTERNS, haystack)
    ) {
      return false;
    }
    if (candidate.source === 'commons-category') {
      return matchesFood(foodText, candidate);
    }
    if (
      candidate.source === 'commons-search' ||
      candidate.source === 'openverse' ||
      candidate.source === 'wikipedia' ||
      candidate.source === 'commons-geo'
    ) {
      return (
        matchesFood(foodText, candidate) &&
        (textMatchesPlace(foodText, candidate) || near === true)
      );
    }
    return matchesFood(foodText, candidate);
  }
  if (candidate.contentType === 'places') {
    if (
      matchesAny(NON_PHOTO_PATTERNS, haystack) ||
      matchesAny(PLACE_BAD_PATTERNS, haystack)
    ) {
      return false;
    }
    if (
      candidate.source === 'commons-search' ||
      candidate.source === 'openverse'
    ) {
      return (
        matchesAny(PLACE_PATTERNS, haystack) &&
        textMatchesPlace(haystack, candidate)
      );
    }
    if (candidate.source === 'wikipedia') {
      return (
        matchesAny(PLACE_PATTERNS, haystack) ||
        textMatchesPlace(haystack, candidate)
      );
    }
    return true;
  }
  if (matchesAny(NEGATIVE_PATTERNS, haystack)) return false;
  if (
    candidate.source === 'commons-search' ||
    candidate.source === 'openverse'
  ) {
    return textMatchesPlace(haystack, candidate) || near === true;
  }
  if (
    candidate.source === 'wikipedia' &&
    candidate.scopeGranularity !== 'country' &&
    candidate.scopeGranularity !== 'continent'
  ) {
    return textMatchesPlace(haystack, candidate) || near === true;
  }
  return true;
}

export function normalizeTitle(title: string): string {
  return title
    .replace(/^File:/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
