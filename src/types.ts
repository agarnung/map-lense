export type Granularity = 'continent' | 'country' | 'region' | 'province' | 'city';

export type ContentType = 'faces' | 'places' | 'nature' | 'food';

export type SortMode = 'variety' | 'quality' | 'random';

export type MapMode = 'dark' | 'light' | 'satellite' | 'relief';

export type Lang = 'es' | 'en';

export type Theme = 'dark' | 'light';

export type SourceId =
  | 'wikidata'
  | 'commons-category'
  | 'wikipedia'
  | 'commons-search'
  | 'commons-geo'
  | 'openverse'
  | 'inaturalist'
  | 'gbif';

export interface PlaceContext {
  lat: number;
  lng: number;
  continent: string;
  continentQid?: string;
  country: string;
  countryCode: string;
  countryQid?: string;
  region?: string;
  regionQid?: string;
  regionCode?: string;
  regionShapeId?: string;
  province?: string;
  provinceQid?: string;
  provinceCode?: string;
  provinceShapeId?: string;
  city?: string;
  cityQid?: string;
  locality?: string;
  provider: 'bigdatacloud' | 'nominatim' | 'photon' | 'offline';
  pending?: boolean;
}

export interface MapPick {
  kind: 'country' | 'region' | 'province';
  name: string;
  iso?: string;
  shapeId?: string;
  countryCode?: string;
  countryName?: string;
  continent?: string;
}

export interface ScopeEntry {
  label: string;
  qid?: string;
  kind: Granularity;
  weight: number;
  context: string;
  country?: string;
  granularity?: Granularity;
  lat?: number;
  lng?: number;
}

export interface Scope {
  granularity: Granularity;
  title: string;
  subtitle: string;
  note?: string;
  lat: number;
  lng: number;
  entries: ScopeEntry[];
}

export type ItemStatus =
  | 'pending'
  | 'detecting'
  | 'detected'
  | 'no-face'
  | 'unverified'
  | 'error';

export interface FaceKeypoint {
  x: number;
  y: number;
  score: number;
}

export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  model: 'short' | 'full';
  keypoints: FaceKeypoint[];
}

export interface FaceInfo {
  count: number;
  confidence: number;
  areaRatio: number;
  cropUrl?: string;
  boxes: FaceBox[];
  engine: 'short' | 'full';
  detectionWidth: number;
  detectionHeight: number;
}

export interface PhotoItem {
  id: string;
  title: string;
  fullUrl: string;
  thumbUrl: string;
  width?: number;
  height?: number;
  pageUrl?: string;
  credit?: string;
  license?: string;
  licenseUrl?: string;
  personName?: string;
  subtitle?: string;
  commonName?: string;
  scientificName?: string;
  observedAt?: string;
  sourceUrl?: string;
  source: SourceId;
  tier: number;
  scopeLabel: string;
  scopeWeight: number;
  status: ItemStatus;
  contentType: ContentType;
  face?: FaceInfo;
  score: number;
  addedAt: number;
}

export interface StageState {
  id: string;
  label: string;
  detail?: string;
  status: 'idle' | 'active' | 'done' | 'error';
  count?: number;
}

export interface Settings {
  granularity: Granularity;
  contentTypes: ContentType[];
  faceOnly: boolean;
  deepScan: boolean;
  capitalOnly: boolean;
  showBorders: boolean;
  mapMode: MapMode;
  sources: Record<SourceId, boolean>;
  maxResults: number;
  sort: SortMode;
}

export interface SourceMeta {
  id: SourceId;
  tier: number;
  name: string;
  short: string;
  description: string;
  nameEn: string;
  shortEn: string;
  descriptionEn: string;
  accent: string;
  contentTypes: ContentType[];
}
