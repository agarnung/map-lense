import type {
  ContentType,
  Granularity,
  Lang,
  MapMode,
  Settings,
  SortMode,
  SourceId,
  SourceMeta,
} from './types';

export const APP = {
  name: 'MapLense',
  nameEn: 'MapLense',
  tagline: 'Un atlas visual para descubrir rostros, lugares, naturaleza y comida de cada lugar.',
  taglineEn: 'A visual atlas to discover faces, places, nature and food from every place.',
  legacyName: 'Rostros del Mundo',
  legacyNameEn: 'Faces of the World',
  repo: 'world-faces',
  github: 'https://github.com/agarnung/world-faces',
  coffee: 'https://buymeacoffee.com/agarnung',
  version: '1.1.0',
};

export const CONTENT_TYPES: {
  id: ContentType;
  label: string;
  labelEn: string;
  hint: string;
  hintEn: string;
  available: boolean;
}[] = [
  {
    id: 'faces',
    label: 'Rostros',
    labelEn: 'Faces',
    hint: 'Personas y retratos del lugar',
    hintEn: 'People and portraits from the place',
    available: true,
  },
  {
    id: 'places',
    label: 'Lugares',
    labelEn: 'Places',
    hint: 'Paisajes, monumentos y sitios para visitar',
    hintEn: 'Landscapes, monuments and places to visit',
    available: true,
  },
  {
    id: 'nature',
    label: 'Naturaleza',
    labelEn: 'Nature',
    hint: 'Fauna y flora del lugar',
    hintEn: 'Fauna and flora from the place',
    available: true,
  },
  {
    id: 'food',
    label: 'Comida',
    labelEn: 'Food',
    hint: 'Cocina y platos típicos',
    hintEn: 'Local cuisine and dishes',
    available: true,
  },
];

export const GRANULARITIES: {
  id: Granularity;
  label: string;
  labelEn: string;
  hint: string;
  hintEn: string;
  zoom: number;
}[] = [
  {
    id: 'continent',
    label: 'Continente',
    labelEn: 'Continent',
    hint: 'Una mezcla de varios países del continente',
    hintEn: 'A mix of several countries from the continent',
    zoom: 2.3,
  },
  {
    id: 'country',
    label: 'País',
    labelEn: 'Country',
    hint: 'Personas de todo el país',
    hintEn: 'People from across the country',
    zoom: 3.9,
  },
  {
    id: 'region',
    label: 'Región',
    labelEn: 'Region',
    hint: 'Estado, provincia o región concreta',
    hintEn: 'A specific state, province or region',
    zoom: 6,
  },
  {
    id: 'province',
    label: 'Provincia',
    labelEn: 'Province',
    hint: 'Distrito o provincia dentro de la región',
    hintEn: 'A district or province within the region',
    zoom: 7.5,
  },
  {
    id: 'city',
    label: 'Ciudad',
    labelEn: 'City',
    hint: 'Gente de la ciudad (capital de provincia)',
    hintEn: 'People from the city (province capital)',
    zoom: 9.5,
  },
];

export const MAP_MODES: {
  id: MapMode;
  label: string;
  labelEn: string;
  hint: string;
  hintEn: string;
}[] = [
  { id: 'dark', label: 'Oscuro', labelEn: 'Dark', hint: 'Mapa vectorial oscuro', hintEn: 'Dark vector map' },
  { id: 'light', label: 'Claro', labelEn: 'Light', hint: 'Mapa vectorial claro', hintEn: 'Light vector map' },
  { id: 'satellite', label: 'Satélite', labelEn: 'Satellite', hint: 'Imagen satelital (Esri)', hintEn: 'Satellite imagery (Esri)' },
  { id: 'relief', label: 'Relieve', labelEn: 'Relief', hint: 'Relieve sombreado (Esri)', hintEn: 'Shaded relief (Esri)' },
];

export const MAX_RESULTS_OPTIONS = [5, 10, 20, 30, 50];

export const SOURCES: Record<SourceId, SourceMeta> = {
  wikidata: {
    id: 'wikidata',
    tier: 1,
    name: 'Personas notables',
    short: 'Wikidata',
    description:
      'Personas nacidas en el lugar, con foto y nombre en Wikidata. La fuente más fiable.',
    nameEn: 'Notable people',
    shortEn: 'Wikidata',
    descriptionEn:
      'People born in the place, with a photo and name on Wikidata. The most reliable source.',
    accent: '#34d399',
    contentTypes: ['faces'],
  },
  wikipedia: {
    id: 'wikipedia',
    tier: 2.5,
    name: 'Imágenes de Wikipedia',
    short: 'Wikipedia',
    description:
      'Imágenes del artículo de Wikipedia del lugar. Cobertura amplia y contextual.',
    nameEn: 'Wikipedia images',
    shortEn: 'Wikipedia',
    descriptionEn:
      'Images from the place Wikipedia article. Broad, contextual coverage.',
    accent: '#22d3ee',
    contentTypes: ['faces', 'places'],
  },
  'commons-category': {
    id: 'commons-category',
    tier: 2,
    name: 'Categoría de Commons',
    short: 'Commons · categoría',
    description:
      'Fotografías archivadas en categorías como «People of …». Muy alta fiabilidad.',
    nameEn: 'Commons category',
    shortEn: 'Commons · category',
    descriptionEn:
      'Photos archived in categories such as "People of …". Very high reliability.',
    accent: '#38bdf8',
    contentTypes: ['faces', 'places', 'nature', 'food'],
  },
  'commons-search': {
    id: 'commons-search',
    tier: 3,
    name: 'Búsqueda en Commons',
    short: 'Commons · búsqueda',
    description:
      'Búsquedas con nombre del lugar, gentilicio, retrato y caras. Buena cobertura.',
    nameEn: 'Commons search',
    shortEn: 'Commons · search',
    descriptionEn:
      'Searches by place name, demonym, portrait and faces. Good coverage.',
    accent: '#a78bfa',
    contentTypes: ['faces', 'places', 'nature', 'food'],
  },
  'commons-geo': {
    id: 'commons-geo',
    tier: 4,
    name: 'Fotos cercanas',
    short: 'Commons · cerca',
    description:
      'Fotos geolocalizadas en un radio alrededor del punto elegido: lugares, gente, naturaleza y comida del entorno.',
    nameEn: 'Nearby photos',
    shortEn: 'Commons · nearby',
    descriptionEn:
      'Geotagged photos within a radius around the chosen point: places, people, nature and food from the area.',
    accent: '#fbbf24',
    contentTypes: ['faces', 'places', 'nature', 'food'],
  },
  openverse: {
    id: 'openverse',
    tier: 5,
    name: 'Openverse',
    short: 'Openverse',
    description:
      'Buscador abierto de imágenes con licencia Creative Commons. Último recurso.',
    nameEn: 'Openverse',
    shortEn: 'Openverse',
    descriptionEn:
      'Open image search with Creative Commons licenses. Last resort.',
    accent: '#fb7185',
    contentTypes: ['faces', 'places', 'nature', 'food'],
  },
  inaturalist: {
    id: 'inaturalist',
    tier: 1,
    name: 'iNaturalist',
    short: 'iNaturalist',
    description:
      'Observaciones de fauna y flora con foto, licencia y lugar. Fuente principal de naturaleza.',
    nameEn: 'iNaturalist',
    shortEn: 'iNaturalist',
    descriptionEn:
      'Wildlife observations with photo, license and place. Main nature source.',
    accent: '#84cc16',
    contentTypes: ['nature'],
  },
  gbif: {
    id: 'gbif',
    tier: 2,
    name: 'GBIF',
    short: 'GBIF',
    description:
      'Registros de biodiversidad con imagen y licencia. Respaldo de naturaleza.',
    nameEn: 'GBIF',
    shortEn: 'GBIF',
    descriptionEn:
      'Biodiversity records with image and license. Nature fallback.',
    accent: '#22c55e',
    contentTypes: ['nature'],
  },
};

export const SOURCE_ORDER: SourceId[] = [
  'wikidata',
  'inaturalist',
  'gbif',
  'commons-category',
  'wikipedia',
  'commons-search',
  'commons-geo',
  'openverse',
];

export const SORT_MODES: {
  id: SortMode;
  label: string;
  labelEn: string;
  hint: string;
  hintEn: string;
}[] = [
  {
    id: 'variety',
    label: 'Variedad',
    labelEn: 'Variety',
    hint: 'Mezcla fuentes para ver gente de todo tipo',
    hintEn: 'Mix sources to see all kinds of people',
  },
  {
    id: 'quality',
    label: 'Calidad',
    labelEn: 'Quality',
    hint: 'Primero las fuentes y caras más fiables',
    hintEn: 'The most reliable sources and faces first',
  },
  {
    id: 'random',
    label: 'Aleatorio',
    labelEn: 'Random',
    hint: 'Orden aleatorio',
    hintEn: 'Random order',
  },
];

export const DEFAULT_SETTINGS: Settings = {
  granularity: 'city',
  contentTypes: ['faces'],
  faceOnly: true,
  deepScan: true,
  capitalOnly: true,
  showBorders: true,
  mapMode: 'dark',
  sources: {
    wikidata: true,
    'commons-category': true,
    wikipedia: true,
    'commons-search': true,
    'commons-geo': true,
    openverse: true,
    inaturalist: true,
    gbif: true,
  },
  maxResults: 30,
  sort: 'variety',
};

export const CONTINENT_ES: Record<string, string> = {
  Africa: 'África',
  Asia: 'Asia',
  Europe: 'Europa',
  America: 'América',
  'North America': 'América',
  'South America': 'América',
  Oceania: 'Oceanía',
  Antarctica: 'Antártida',
};

export const CONTINENT_EN: Record<string, string> = {
  Africa: 'Africa',
  Asia: 'Asia',
  Europe: 'Europe',
  America: 'America',
  'North America': 'America',
  'South America': 'America',
  Oceania: 'Oceania',
  Antarctica: 'Antarctica',
};

export const SUBREGION_ES: Record<string, string> = {
  'North America': 'América del Norte',
  'South America': 'América del Sur',
};

export const SUBREGION_EN: Record<string, string> = {
  'North America': 'North America',
  'South America': 'South America',
};

export function continentGroup(name: string): string {
  if (name === 'North America' || name === 'South America') return 'America';
  return name;
}

export function continentLabel(name: string, lang: Lang = 'es'): string {
  const group = continentGroup(name);
  return lang === 'en' ? (CONTINENT_EN[group] ?? group) : (CONTINENT_ES[group] ?? group);
}

export function subregionLabel(name: string, lang: Lang = 'es'): string {
  if (name === 'North America' || name === 'South America') {
    return lang === 'en' ? (SUBREGION_EN[name] ?? name) : (SUBREGION_ES[name] ?? name);
  }
  return continentLabel(name, lang);
}

export function appText(lang: Lang): { name: string; tagline: string } {
  return lang === 'en'
    ? { name: APP.nameEn, tagline: APP.taglineEn }
    : { name: APP.name, tagline: APP.tagline };
}

export function granularityText(
  item: (typeof GRANULARITIES)[number],
  lang: Lang,
): { label: string; hint: string } {
  return lang === 'en'
    ? { label: item.labelEn, hint: item.hintEn }
    : { label: item.label, hint: item.hint };
}

export function mapModeText(
  mode: (typeof MAP_MODES)[number],
  lang: Lang,
): { label: string; hint: string } {
  return lang === 'en'
    ? { label: mode.labelEn, hint: mode.hintEn }
    : { label: mode.label, hint: mode.hint };
}

export function sortModeText(
  mode: (typeof SORT_MODES)[number],
  lang: Lang,
): { label: string; hint: string } {
  return lang === 'en'
    ? { label: mode.labelEn, hint: mode.hintEn }
    : { label: mode.label, hint: mode.hint };
}

export function sourceText(
  meta: SourceMeta,
  lang: Lang,
): { name: string; short: string; description: string } {
  return lang === 'en'
    ? { name: meta.nameEn, short: meta.shortEn, description: meta.descriptionEn }
    : { name: meta.name, short: meta.short, description: meta.description };
}

export function contentTypeText(
  item: (typeof CONTENT_TYPES)[number],
  lang: Lang,
): { label: string; hint: string } {
  return lang === 'en'
    ? { label: item.labelEn, hint: item.hintEn }
    : { label: item.label, hint: item.hint };
}
