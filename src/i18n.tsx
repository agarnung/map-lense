import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { continentLabel, subregionLabel } from './config';
import type { Lang } from './types';

type Dict = Record<string, string>;

const es: Dict = {
  'app.title': 'MapLense — Atlas visual del mundo',
  'app.description':
    'MapLense: un atlas visual interactivo. Haz clic en cualquier lugar del mapa para descubrir sus rostros, lugares, naturaleza y comida, con detección de caras en tu navegador.',
  'topbar.surprise': 'Sorpréndeme',
  'topbar.locate': 'Mi ubicación',
  'topbar.search': 'Buscar lugar',
  'topbar.searchTitle': 'Buscar un lugar, una dirección o unas coordenadas',
  'topbar.settings': 'Ajustes',
  'topbar.about': 'Cómo funciona',
  'topbar.coffee': 'Invítame un café',
  'topbar.coffeeTitle': 'Invítame un café',
  'topbar.github': 'GitHub',
  'topbar.language': 'Idioma',
  'topbar.themeLight': 'Modo claro',
  'topbar.themeDark': 'Modo oscuro',
  'topbar.settingsTitle': 'Configuración general',
  'search.eyebrow': 'Ir a un lugar',
  'search.title': 'Buscar un lugar',
  'search.placeholder': 'Ciudad, dirección o lat, lng',
  'search.hint':
    'Escribe al menos 2 caracteres o unas coordenadas (por ejemplo, 40.4168, -3.7038).',
  'search.idle': 'Busca un lugar para saltar directamente a él.',
  'search.searching': 'Buscando…',
  'search.empty': 'Sin resultados. Prueba con otro nombre o una dirección.',
  'search.error': 'No se pudo buscar. Inténtalo de nuevo.',
  'search.levelAria': 'Nivel de detalle al ir al resultado',
  'search.useCurrent': 'Usar nivel actual: {level}',
  'search.useResult': 'Usar nivel del lugar',
  'search.attribution': 'Búsqueda con Photon · Datos de',
  'search.kind.continent': 'Continente',
  'search.kind.country': 'País',
  'search.kind.region': 'Región',
  'search.kind.province': 'Provincia',
  'search.kind.city': 'Ciudad',
  'search.kind.district': 'Distrito',
  'search.kind.address': 'Dirección',
  'search.kind.coordinates': 'Coordenadas',
  'search.kind.other': 'Lugar',
  'toast.search': 'Yendo a {name}',
  'panel.hide': 'Ocultar panel',
  'panel.show': 'Mostrar panel',
  'hero.eyebrow': 'Atlas visual interactivo',
  'hero.text':
    'Recorre el mapa y haz clic en cualquier lugar para descubrir sus rostros, lugares, naturaleza y comida. Elige el nivel de detalle y el contenido que quieres ver.',
  'hero.sources': '8 fuentes',
  'hero.faces': 'contenido verificado',
  'hero.browser': 'en tu navegador',
  'hero.hint': 'o haz clic en el mapa',
  'granularity.aria': 'Nivel de detalle',
  'map.hint': 'Haz clic en cualquier lugar del mapa',
  'map.loading': 'Cargando mapa',
  'map.capitalsLoading': 'Cargando capitales…',
  'settings.title': 'Ajustes y fuentes',
  'settings.max': 'Máximo de fotos',
  'settings.maxAria': 'Máximo de fotos',
  'settings.mapBase': 'Mapa base',
  'settings.mapAria': 'Mapa base',
  'settings.content': 'Contenido',
  'settings.contentHint': 'Elige uno o varios tipos de contenido.',
  'settings.comingSoon': 'Pronto',
  'settings.faceOnly': 'Solo con caras',
  'settings.faceOnlyHint': 'Muestra únicamente fotos con rostros detectados.',
  'settings.deepScan': 'Validación facial',
  'settings.deepScanHint':
    'Descarta edificios, estatuas, dibujos y caricaturas con FaceLandmarker',
  'settings.borders': 'Fronteras entre países',
  'settings.bordersHint':
    'Muestra u oculta las fronteras entre países en cualquier mapa base.',
  'settings.note':
    'La detección y validación de caras se ejecutan en tu navegador con MediaPipe. Las fotos no se suben a ningún servidor. Elige «Rostros», «Lugares», «Naturaleza» o «Comida».',
  'sort.aria': 'Ordenar resultados',
  'sort.label': 'Orden',
  'place.searching': 'BUSCANDO',
  'place.locating': 'Localizando…',
  'place.obtaining': 'Obteniendo la jerarquía administrativa…',
  'place.selected': 'Lugar seleccionado',
  'place.reload': 'Volver a buscar',
  'place.close': 'Cerrar lugar',
  'place.offline': 'Offline',
  'stage.place': 'Lugar',
  'stage.resolve': 'Entidades',
  'stage.sources': 'Fuentes',
  'stage.images': 'Fotos',
  'stage.faces': 'Caras',
  'stage.entities': '{n} entidades',
  'stage.candidates': '{n} candidatos',
  'stage.photos': '{n} fotos',
  'stage.facesDetail': '{n} con caras',
  'stage.sceneryDetail': '{n} lugares',
  'stage.quick': 'vista rápida',
  'stage.loadingDetector': 'cargando detector',
  'stage.detectorUnavailable': 'detector no disponible',
  'pipeline.aria': 'Progreso de la búsqueda',
  'results.photos': 'fotos',
  'results.faces': '{n} con caras',
  'results.scenery': '{n} lugares',
  'results.nature': '{n} de naturaleza',
  'results.food': '{n} de comida',
  'results.mixed': '{n} fotos',
  'results.entities': '{n} entidades',
  'loading.food': '¿Qué comen en {place}?',
  'loading.nature': '¿Qué paisajes hay en {place}?',
  'loading.places': '¿Qué lugares hay en {place}?',
  'loading.faces': '¿Cómo son los habitantes de {place}?',
  'loading.mixed': '¿Qué hay en {place}?',
  'loading.hint': 'Buscando fotos, entidades y fuentes…',
  'panel.aria': 'Panel de exploración',
  'panel.credits':
    'Imágenes de Wikimedia Commons, Wikidata, iNaturalist, GBIF y Openverse, con su licencia y autoría. Mapa de OpenFreeMap · Detección local con MediaPipe · ',
  'panel.coffee': 'Invítame un café',
  'gallery.noSceneryTitle': 'Ningún lugar encontrado',
  'gallery.noSceneryText':
    'Hemos encontrado {total} fotos, pero ninguna parece un lugar o un paisaje. Prueba con otra granularidad o activa también «Rostros».',
  'gallery.noContentTitle': 'Ningún resultado para este contenido',
  'gallery.noContentText':
    'Hemos encontrado {total} fotos, pero ninguna coincide con este tipo de contenido. Prueba con otra granularidad o activa otro tipo.',
  'gallery.noFacesTitle': 'Ninguna foto tiene una cara clara',
  'gallery.noFacesText':
    'Hemos encontrado {total} fotos, pero el detector no ha confirmado caras. Desactiva «Solo con caras» para verlas todas.',
  'gallery.localEmptyTitle': 'Sin resultados locales',
  'gallery.localEmptyText':
    'No hay fotos verificadas de {country} para este lugar con el contenido elegido. Puedes ampliar la búsqueda a un nivel superior o al país.',
  'gallery.expandScope': 'Ampliar a {level}: {title}',
  'gallery.expandCountry': 'Buscar en {country}',
  'gallery.emptyTitle': 'Sin fotos para este lugar',
  'gallery.emptyText':
    'Prueba con otra granularidad, activa más fuentes o elige un punto cercano a una ciudad.',
  'gallery.errorTitle': 'No se pudo completar la búsqueda',
  'gallery.errorText': 'Vuelve a intentarlo o elige otro lugar del mapa.',
  'card.unverified': 'No se pudo verificar la cara',
  'card.tier': 'fuente',
  'card.tierHint': 'Nivel de fiabilidad de la fuente (1 = máxima)',
  'lightbox.close': 'Cerrar',
  'lightbox.prev': 'Anterior',
  'lightbox.next': 'Siguiente',
  'lightbox.source': 'Fuente {tier} · {name}',
  'lightbox.faces': 'Caras',
  'lightbox.scientific': 'Nombre científico',
  'lightbox.observed': 'Observado',
  'lightbox.place': 'Lugar',
  'lightbox.unverified': 'sin verificar',
  'lightbox.none': 'ninguna',
  'lightbox.license': 'Licencia',
  'lightbox.credit': 'Autoría',
  'lightbox.openOriginal': 'Ver la ficha original',
  'lightbox.note':
    'Las imágenes pertenecen a sus autores y se muestran con su licencia. En Rostros, la detección de caras es aproximada y se ejecuta en tu navegador.',
  'about.aria': 'Cómo funciona',
  'about.close': 'Cerrar',
  'about.eyebrow': 'Cómo funciona',
  'about.title': 'Un mapa, ocho fuentes y tu navegador',
  'about.lead':
    'La pregunta es sencilla: ¿cómo es un lugar? MapLense la responde con rostros, lugares, naturaleza y comida, en capas ordenadas por fiabilidad y con detección de caras local.',
  'about.step1.title': 'Elige un lugar',
  'about.step1.text':
    'Haz clic en el mapa. Se obtiene la jerarquía administrativa del punto: continente, país, región, provincia y ciudad.',
  'about.step2.title': 'Ajusta la vista',
  'about.step2.text':
    'Elige máximo de fotos, modo de mapa (oscuro, claro, satélite o relieve) y redimensiona el panel: la rejilla se adapta. Muévete con WASD o las flechas y acerca con + y −.',
  'about.step3.title': 'Consulta 8 fuentes',
  'about.step3.text':
    'Wikidata, iNaturalist, GBIF, categorías y búsquedas de Wikimedia Commons, fotos geolocalizadas y Openverse, en orden de fiabilidad.',
  'about.step4.title': 'Detecta y valida caras',
  'about.step4.text':
    'En Rostros, MediaPipe detecta caras, FaceLandmarker las valida y se descartan edificios, estatuas, dibujos, caricaturas y pinturas. El recorte se genera en tu navegador.',
  'about.step5.title': 'Ordena por calidad',
  'about.step5.text':
    'Cada foto recibe una puntuación según la fuente, el tamaño y la confianza de la cara detectada.',
  'about.sources': 'Fuentes, de mayor a menor fiabilidad',
  'about.privacy': 'Privacidad',
  'about.privacyText':
    'Todo ocurre en el cliente: geocodificación, consultas a APIs públicas, detección de caras y recorte. No hay backend propio ni se suben tus datos a un servidor. Solo se cachean resultados en tu navegador para acelerar búsquedas repetidas. Las tipografías se cargan desde Google Fonts.',
  'about.granularity': 'Granularidad',
  'about.granularityText':
    'Continente mezcla varios países; país, región y provincia afinan el lugar. En Rostros, la ciudad solo se usa si es capital de provincia; si no, se muestra su provincia. Usamos solo el lugar exacto que eliges, para no mezclar personas de otras provincias.',
  'about.builtWith': 'Construido con',
  'about.credits':
    'Imágenes de Wikimedia Commons, Wikidata, iNaturalist, GBIF y Openverse, con sus licencias y autoría. Mapa de OpenFreeMap sobre datos de OpenStreetMap. Satélite y relieve de Esri. Fronteras de Natural Earth. Detección y validación de caras con MediaPipe. Geocodificación con BigDataCloud y OpenStreetMap Nominatim. Búsqueda de lugares con Photon.',
  'about.coffee': 'Invítame un café',
  'toast.surprise': '{name} · {note}',
  'toast.geolocationUnsupported': 'Tu navegador no permite geolocalización',
  'toast.locationError': 'No se pudo obtener tu ubicación',
  'toast.locationDenied':
    'Permiso de ubicación denegado. Actívalo en el navegador.',
  'toast.locationUnavailable': 'Ubicación no disponible en este momento.',
  'toast.locationTimeout':
    'Se agotó el tiempo para obtener tu ubicación. Inténtalo de nuevo.',
  'error.generic': 'Error inesperado',
  'scope.countriesSampled': '{n} países muestreados',
};

const en: Dict = {
  'app.title': 'MapLense — A visual atlas of the world',
  'app.description':
    'MapLense: an interactive visual atlas. Click anywhere on the map to discover its faces, places, nature and food, with face detection in your browser.',
  'topbar.surprise': 'Surprise me',
  'topbar.locate': 'My location',
  'topbar.search': 'Search place',
  'topbar.searchTitle': 'Search a place, address or coordinates',
  'topbar.settings': 'Settings',
  'topbar.about': 'How it works',
  'topbar.coffee': 'Buy me a coffee',
  'topbar.coffeeTitle': 'Buy me a coffee',
  'topbar.github': 'GitHub',
  'topbar.language': 'Language',
  'topbar.themeLight': 'Light mode',
  'topbar.themeDark': 'Dark mode',
  'topbar.settingsTitle': 'General settings',
  'search.eyebrow': 'Go to a place',
  'search.title': 'Search a place',
  'search.placeholder': 'City, address or lat, lng',
  'search.hint':
    'Type at least 2 characters or coordinates (for example, 40.4168, -3.7038).',
  'search.idle': 'Search a place to jump straight to it.',
  'search.searching': 'Searching…',
  'search.empty': 'No results. Try another name or an address.',
  'search.error': 'Search failed. Please try again.',
  'search.levelAria': 'Level of detail when going to the result',
  'search.useCurrent': 'Use current level: {level}',
  'search.useResult': 'Use the place level',
  'search.attribution': 'Search by Photon · Data from',
  'search.kind.continent': 'Continent',
  'search.kind.country': 'Country',
  'search.kind.region': 'Region',
  'search.kind.province': 'Province',
  'search.kind.city': 'City',
  'search.kind.district': 'District',
  'search.kind.address': 'Address',
  'search.kind.coordinates': 'Coordinates',
  'search.kind.other': 'Place',
  'toast.search': 'Going to {name}',
  'panel.hide': 'Hide panel',
  'panel.show': 'Show panel',
  'hero.eyebrow': 'Interactive visual atlas',
  'hero.text':
    'Explore the map and click anywhere to discover its faces, places, nature and food. Choose the level of detail and the content you want to see.',
  'hero.sources': '8 sources',
  'hero.faces': 'verified content',
  'hero.browser': 'in your browser',
  'hero.hint': 'or click on the map',
  'granularity.aria': 'Level of detail',
  'map.hint': 'Click anywhere on the map',
  'map.loading': 'Loading map',
  'map.capitalsLoading': 'Loading capitals…',
  'settings.title': 'Settings and sources',
  'settings.max': 'Max photos',
  'settings.maxAria': 'Max photos',
  'settings.mapBase': 'Map base',
  'settings.mapAria': 'Map base',
  'settings.content': 'Content',
  'settings.contentHint': 'Choose one or more content types.',
  'settings.comingSoon': 'Soon',
  'settings.faceOnly': 'Faces only',
  'settings.faceOnlyHint': 'Shows only photos with detected faces.',
  'settings.deepScan': 'Face validation',
  'settings.deepScanHint':
    'Filters out buildings, statues, drawings and cartoons with FaceLandmarker',
  'settings.borders': 'Country borders',
  'settings.bordersHint':
    'Show or hide country borders on any base map.',
  'settings.note':
    'Face detection and validation run in your browser with MediaPipe. Photos are not uploaded to any server. Choose "Faces", "Places", "Nature" or "Food".',
  'sort.aria': 'Sort results',
  'sort.label': 'Sort',
  'place.searching': 'SEARCHING',
  'place.locating': 'Locating…',
  'place.obtaining': 'Getting the administrative hierarchy…',
  'place.selected': 'Selected place',
  'place.reload': 'Search again',
  'place.close': 'Close place',
  'place.offline': 'Offline',
  'stage.place': 'Place',
  'stage.resolve': 'Entities',
  'stage.sources': 'Sources',
  'stage.images': 'Photos',
  'stage.faces': 'Faces',
  'stage.entities': '{n} entities',
  'stage.candidates': '{n} candidates',
  'stage.photos': '{n} photos',
  'stage.facesDetail': '{n} with faces',
  'stage.sceneryDetail': '{n} places',
  'stage.quick': 'quick view',
  'stage.loadingDetector': 'loading detector',
  'stage.detectorUnavailable': 'detector unavailable',
  'pipeline.aria': 'Search progress',
  'results.photos': 'photos',
  'results.faces': '{n} with faces',
  'results.scenery': '{n} places',
  'results.nature': '{n} nature',
  'results.food': '{n} food',
  'results.mixed': '{n} photos',
  'results.entities': '{n} entities',
  'loading.food': 'What do they eat in {place}?',
  'loading.nature': 'What landscapes are there in {place}?',
  'loading.places': 'What places are there in {place}?',
  'loading.faces': 'What are the people of {place} like?',
  'loading.mixed': 'What is there in {place}?',
  'loading.hint': 'Searching photos, entities and sources…',
  'panel.aria': 'Explorer panel',
  'panel.credits':
    'Images from Wikimedia Commons, Wikidata, iNaturalist, GBIF and Openverse, with their license and credit. Map by OpenFreeMap · On-device detection with MediaPipe · ',
  'panel.coffee': 'Buy me a coffee',
  'gallery.noSceneryTitle': 'No places found',
  'gallery.noSceneryText':
    'We found {total} photos, but none look like a place or a landscape. Try another granularity or enable "Faces" too.',
  'gallery.noContentTitle': 'No results for this content',
  'gallery.noContentText':
    'We found {total} photos, but none match this content type. Try another granularity or enable another type.',
  'gallery.noFacesTitle': 'No photo has a clear face',
  'gallery.noFacesText':
    'We found {total} photos, but the detector did not confirm any faces. Turn off "Faces only" to see them all.',
  'gallery.localEmptyTitle': 'No local results',
  'gallery.localEmptyText':
    'There are no verified photos from {country} for this place with the selected content. You can widen the search to a higher level or the country.',
  'gallery.expandScope': 'Expand to {level}: {title}',
  'gallery.expandCountry': 'Search in {country}',
  'gallery.emptyTitle': 'No photos for this place',
  'gallery.emptyText':
    'Try another granularity, enable more sources or pick a point near a city.',
  'gallery.errorTitle': 'The search could not be completed',
  'gallery.errorText': 'Try again or choose another place on the map.',
  'card.unverified': 'Could not verify the face',
  'card.tier': 'source',
  'card.tierHint': 'Source reliability tier (1 = highest)',
  'lightbox.close': 'Close',
  'lightbox.prev': 'Previous',
  'lightbox.next': 'Next',
  'lightbox.source': 'Source {tier} · {name}',
  'lightbox.faces': 'Faces',
  'lightbox.scientific': 'Scientific name',
  'lightbox.observed': 'Observed',
  'lightbox.place': 'Place',
  'lightbox.unverified': 'unverified',
  'lightbox.none': 'none',
  'lightbox.license': 'License',
  'lightbox.credit': 'Credit',
  'lightbox.openOriginal': 'View original page',
  'lightbox.note':
    'Images belong to their authors and are shown with their license. In Faces, detection is approximate and runs in your browser.',
  'about.aria': 'How it works',
  'about.close': 'Close',
  'about.eyebrow': 'How it works',
  'about.title': 'One map, eight sources and your browser',
  'about.lead':
    'The question is simple: what is a place like? MapLense answers with faces, places, nature and food, in layers ordered by reliability and with on-device face detection.',
  'about.step1.title': 'Choose a place',
  'about.step1.text':
    'Click on the map. The administrative hierarchy of the point is obtained: continent, country, region, province and city.',
  'about.step2.title': 'Adjust the view',
  'about.step2.text':
    'Choose the maximum number of photos, the map mode (dark, light, satellite or relief) and resize the panel: the grid adapts. Move with WASD or the arrow keys and zoom with + and −.',
  'about.step3.title': 'Check 8 sources',
  'about.step3.text':
    'Wikidata, iNaturalist, GBIF, Wikimedia Commons categories and searches, geotagged photos and Openverse, in order of reliability.',
  'about.step4.title': 'Detect and validate faces',
  'about.step4.text':
    'In Faces, MediaPipe detects faces, FaceLandmarker validates them and buildings, statues, drawings, cartoons and paintings are filtered out. The crop is generated in your browser.',
  'about.step5.title': 'Sort by quality',
  'about.step5.text':
    'Each photo gets a score based on the source, the size and the confidence of the detected face.',
  'about.sources': 'Sources, from most to least reliable',
  'about.privacy': 'Privacy',
  'about.privacyText':
    'Everything happens on the client: geocoding, public API calls, face detection and cropping. There is no backend of our own and your data is not uploaded to a server. Results are cached in your browser to speed up repeated searches. Fonts are loaded from Google Fonts.',
  'about.granularity': 'Granularity',
  'about.granularityText':
    'Continent mixes several countries; country, region and province narrow the place. The city is only used if it is a province capital; otherwise its province is shown. We only use the exact place you choose, so people from other provinces are not mixed in.',
  'about.builtWith': 'Built with',
  'about.credits':
    'Images from Wikimedia Commons, Wikidata, iNaturalist, GBIF and Openverse, with their licenses and credit. Map by OpenFreeMap on OpenStreetMap data. Satellite and relief by Esri. Borders by Natural Earth. Face detection and validation with MediaPipe. Geocoding with BigDataCloud and OpenStreetMap Nominatim. Place search by Photon.',
  'about.coffee': 'Buy me a coffee',
  'toast.surprise': '{name} · {note}',
  'toast.geolocationUnsupported': 'Your browser does not allow geolocation',
  'toast.locationError': 'Could not get your location',
  'toast.locationDenied':
    'Location permission denied. Enable it in your browser.',
  'toast.locationUnavailable': 'Location is not available right now.',
  'toast.locationTimeout':
    'Timed out while getting your location. Please try again.',
  'error.generic': 'Unexpected error',
  'scope.countriesSampled': '{n} countries sampled',
};

const dictionaries: Record<Lang, Dict> = { es, en };

const LANG_KEY = 'world-faces:lang';

let currentLang: Lang = 'es';

export function detectLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'en' || stored === 'es') return stored;
  } catch {
    // Best effort.
  }
  return 'es';
}

export function setLangGlobal(lang: Lang): void {
  currentLang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Best effort.
  }
  document.documentElement.lang = lang;
}

export function getLang(): Lang {
  return currentLang;
}

export function translate(
  lang: Lang,
  key: string,
  params?: Record<string, string | number>,
): string {
  let value = dictionaries[lang][key] ?? dictionaries.es[key] ?? key;
  if (params) {
    for (const [name, replacement] of Object.entries(params)) {
      value = value.replaceAll(`{${name}}`, String(replacement));
    }
  }
  return value;
}

export function t(
  key: string,
  params?: Record<string, string | number>,
): string {
  return translate(currentLang, key, params);
}

export function tContinent(name: string): string {
  return continentLabel(name, currentLang);
}

export function tSubregion(name: string): string {
  return subregionLabel(name, currentLang);
}

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const detected = detectLang();
    currentLang = detected;
    return detected;
  });

  const change = (next: Lang) => {
    setLangGlobal(next);
    setLangState(next);
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translate(lang, 'app.title');
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', translate(lang, 'app.description'));
  }, [lang]);

  const value: LanguageContextValue = {
    lang,
    setLang: change,
    t: (key, params) => translate(lang, key, params),
  };

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useI18n(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useI18n must be used within LanguageProvider');
  return context;
}
