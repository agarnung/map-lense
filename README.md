# MapLense

> 🇬🇧 [Read this README in English](README_EN.md)

> Un atlas visual interactivo: recorre el mapa, haz clic en cualquier lugar y
> descubre sus rostros, lugares, naturaleza y comida.

**App:** https://agarnung.github.io/map-lense/ · **Landing:** https://agarnung.github.io/map-lense/landing/

<a href="https://buymeacoffee.com/agarnung"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-agarnung-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black" alt="Buy me a coffee" height="28"></a>

![Vista de la aplicación](docs/preview.png)

**MapLense** es una aplicación 100 % estática (sin backend) que, al hacer clic en
un punto del mapa, resuelve su jerarquía administrativa y busca fotografías de ese
lugar en varias fuentes públicas, ordenadas por fiabilidad. Puedes elegir **Rostros**,
**Lugares**, **Naturaleza** o **Comida**. En modo rostros,
cada foto pasa por un detector de caras que se ejecuta **en tu navegador**: se recorta
el rostro principal, se descartan las imágenes sin personas y se puntúa la calidad.

La idea nace de una duda sencilla: *¿cómo serán las personas de India según la
región?* La respuesta se construye con capas de búsqueda en cascada, no con una sola
consulta.

## Vídeo demo

[![Vista previa de MapLense](docs/preview.gif)](docs/maplense-demo.mp4)

[Ver el vídeo completo (~2:14)](docs/maplense-demo.mp4)

Vídeo de **~2:14** que presenta MapLense y sus casos de uso: búsqueda de
lugares, rostros de Cusco, naturaleza de Ciudad del Cabo, comida de Senegal,
monumentos de Santorini, comida asiática, granularidad, mapas base, ficha de
foto, móvil y privacidad.

Si el GIF no carga en GitHub, abre el vídeo desde el enlace o descárgalo desde
[`docs/`](docs/).

## Landing SPA

La landing reutiliza las capturas reales de la app en diapositivas animadas con
preguntas y respuestas:

- Código: [`public/landing/index.html`](public/landing/index.html)
- En local: `http://localhost:5173/landing/index.html`
- En producción: `https://agarnung.github.io/map-lense/landing/`

Incluye `prefers-reduced-motion`, navegación con teclado, swipe, rueda horizontal,
pausa, switch ES/EN y enlaces a la app, GitHub y Buy Me a Coffee. Las imágenes
viven en [`public/landing/img/`](public/landing/img/). El código es reutilizable:
para otro proyecto solo hay que cambiar [`slides.js`](public/landing/slides.js) y las
capturas.

## Capturas reales

| Inicio | Buscar lugar |
|---|---|
| ![Inicio](docs/screenshots/01-home.png) | ![Buscar lugar](docs/screenshots/02-search.png) |
| **Rostros de Cusco** | **Naturaleza de Cusco** |
| ![Rostros](docs/screenshots/03-cusco-mixed.png) | ![Naturaleza](docs/screenshots/08-nature.png) |
| **Comida de Jaipur** | **Lugares de Cusco** |
| ![Comida](docs/screenshots/09-food.png) | ![Lugares](docs/screenshots/10-places.png) |
| **Ajustes y fuentes** | **Ficha con caja de cara** |
| ![Ajustes](docs/screenshots/04-settings.png) | ![Ficha](docs/screenshots/05-lightbox.png) |
| **Satélite** | **Cómo funciona** |
| ![Satélite](docs/screenshots/06-satellite.png) | ![Cómo funciona](docs/screenshots/07-about.png) |
| **Móvil** | **Mapa y contenido** |
| ![Móvil](docs/screenshots/11-mobile.png) | ![Inicio](docs/screenshots/01-home.png) |

## Apoya el proyecto

Si te resulta útil o curioso, puedes invitarme un café:
**[buymeacoffee.com/agarnung](https://buymeacoffee.com/agarnung)**

El botón también está en la app: barra superior, «Cómo funciona» y pie del panel.

---

## Qué incluye

- **Mapa mundial interactivo** con MapLibre GL y OpenFreeMap (sin claves, sin
  límites de tiles).
- **Cuatro modos de mapa**: oscuro, claro, satélite (por defecto) y relieve (teselas de Esri y OpenFreeMap).
- **Granularidad variable**: continente, país (por defecto), región, provincia o
  ciudad. La ciudad solo se usa si es capital de provincia; si no, se muestra su
  provincia.
- **Máximo de fotos configurable** (5–50) para no saturar la galería.
- **Tema claro y oscuro** con un botón de icono, y **cambio de idioma ES/EN**
  en toda la interfaz (español por defecto).
- **Panel redimensionable** con rejilla adaptativa: al ensanchar o estrechar el
  lateral, las tarjetas se recolocan solas.
- **Resaltado según granularidad**: con continente se ilumina el continente
  completo; con país, región, provincia o ciudad se ilumina el país del punto.
- **Ocho fuentes en cascada**, ordenadas por fiabilidad y conmutables.
- **Cuatro tipos de contenido**: Rostros, Lugares, Naturaleza (fauna y flora) y Comida.
- **Detección y validación de caras en el navegador** con MediaPipe (BlazeFace +
  FaceLandmarker). Sin subir imágenes a ningún servidor.
- **Filtro de falsos positivos**: se descartan edificios, estatuas, dibujos,
  caricaturas, pinturas y mapas mediante metadatos, geometría facial y malla facial.
- **Recorte automático del rostro** y descarte de imágenes sin personas.
- **Resultados progresivos**: la primera foto aparece en ~3 s y las caras se van
  añadiendo a medida que termina cada análisis.
- **Orden configurable**: variedad (mezcla fuentes), calidad o aleatorio.
- **Enlaces profundos**: cada búsqueda actualiza el hash de la URL, p. ej.
  `#26.9124,75.7873,city`, para compartir el lugar exacto.
- **«Sorpréndeme»**, **«Mi ubicación»** y **«Buscar lugar»** por ciudad,
  dirección o coordenadas (Photon/OpenStreetMap).
- **Caché local** de resultados (7 días) para acelerar búsquedas repetidas.
- **Deduplicación** de imágenes entre fuentes y tipos de contenido.
- **Diseño responsive** con panel lateral en escritorio y hoja inferior en móvil.
- **Navegación con teclado**: WASD o flechas para moverte y `+`/`−` para zoom,
  incluso a la vez.

---

## Cómo funciona

El flujo tiene cinco etapas visibles en la interfaz:

1. **Lugar** — geocodificación inversa del punto elegido (BigDataCloud; si falla,
   OpenStreetMap Nominatim). Devuelve continente, país, región, ciudad y sus QID de
   Wikidata.
2. **Entidades** — se resuelven los identificadores de Wikidata que falten y se
   obtienen los gentilicios en inglés (`Indian`, `Rajasthani`, `Jaipuri`…).
3. **Fuentes** — se lanzan en paralelo las fuentes activas para el tipo de
   contenido elegido: rostros, lugares, naturaleza o comida.
4. **Fotos** — se resuelven miniaturas, autoría y licencia de cada archivo de
   Wikimedia Commons, iNaturalist, GBIF u Openverse.
5. **Contenido** — MediaPipe detecta y valida rostros; naturaleza y comida usan
   filtros de texto, lugar y licencia; los lugares se validan por categoría y
   coordenadas.

### Fuentes, de mayor a menor fiabilidad

| # | Fuente | Qué aporta | Tipos |
|---|--------|------------|-------|
| 1 | **Personas notables** (Wikidata) | Personas nacidas en el lugar, con foto y nombre (`P19` + `P18`). | Rostros |
| 2 | **iNaturalist** | Observaciones de fauna y flora con foto, licencia y lugar. | Naturaleza |
| 3 | **GBIF** | Registros de biodiversidad con imagen y licencia. | Naturaleza |
| 4 | **Categoría de Commons** | Archivos de categorías como `People of India`, `Landscapes of Jaipur`, `Flora of Kenya` o `Cuisine of Niger`. | Todos |
| 5 | **Wikipedia** | Imágenes contextuales del artículo del lugar. | Rostros y lugares |
| 6 | **Búsqueda en Commons** | Consultas por nombre, gentilicio, retrato, paisaje, fauna o comida. | Todos |
| 7 | **Fotos cercanas** (geosearch) | Archivos geolocalizados en un radio alrededor del punto. | Todos |
| 8 | **Openverse** | Buscador abierto de imágenes Creative Commons. | Todos |

Las fuentes se pueden desactivar por separado. Además:

- **Contenido múltiple**: puedes activar Rostros, Lugares, Naturaleza o Comida
  a la vez; siempre debe quedar al menos uno.
- **Solo con caras**: oculta las imágenes sin una cara detectada.
- **Escaneo profundo**: si el modelo de corto alcance no encuentra caras, prueba
  el de rango completo (grupos, gente a distancia).

### Detección y validación de caras

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector)
  con los detectores `blaze_face_short_range` y `blaze_face_full_range`.
- **FaceLandmarker** valida cada recorte facial: solo se aceptan rostros con malla
  facial plausible. Esto descarta carteles, edificios, estatuas y patrones.
- Filtro de **metadatos y categorías** de Commons: se descartan pinturas, dibujos,
  caricaturas, mapas, portadas, monumentos y arte público (`PD-Art`,
  `Artworks`, `Montages`…).
- Se ejecuta en **CPU** para máxima compatibilidad; el análisis es progresivo y por lotes.
- Para cada foto se calcula: número de caras validadas, confianza, área del rostro y
  orientación; el recorte del rostro principal se genera en un `<canvas>` local.
- Las miniaturas de Wikimedia Commons, iNaturalist, GBIF y Openverse permiten CORS,
  así que el análisis de píxeles funciona sin backend.
- El detector de rango completo solo se ejecuta si el de corto alcance no valida nada,
  para encontrar personas pequeñas en fotos de grupo sin penalizar el resto.

### Ajustes de vista

- **Máximo de fotos**: 5, 10, 20, 30 o 50 (30 por defecto). El pipeline recorta y detecta solo
  ese número de fotos, así que la búsqueda se acorta.
- **Mapa base**: oscuro o claro (OpenFreeMap), satélite o relieve (Esri). Las
  fronteras y el resaltado se mantienen en los cuatro modos.
- **Capitales de provincia**: en modo ciudad se muestran como referencia visual
  (no son clicables); el clic resuelve la ciudad más cercana por geocodificación inversa.
- **Panel redimensionable**: arrastra el borde izquierdo del panel; la rejilla de
  fotos usa `auto-fill` y ajusta el número de columnas.

### Puntuación y orden

Cada foto recibe una puntuación que combina:

- peso de la fuente (tier),
- peso de la entidad (ciudad > región > país de respaldo),
- confianza y área del rostro,
- orientación vertical,
- número de caras (se penalizan multitudes).

El orden por defecto es **Variedad**: se intercalan las fuentes para que la galería
muestre gente notable, gente anónima de categorías, resultados de búsqueda, fotos del
entorno y Openverse, sin que una sola fuente lo domine. También puedes ordenar por
**Calidad** o **Aleatorio**.

---

## Stack

- **React + TypeScript + Vite**
- **MapLibre GL JS** con estilo y tiles de **OpenFreeMap**
- **MediaPipe Tasks Vision** para detección de caras
- **Wikimedia Commons / Wikidata / iNaturalist / GBIF / Openverse** como fuentes
  de imágenes y biodiversidad
- **BigDataCloud** y **OpenStreetMap Nominatim** para geocodificación inversa
- **Photon** sobre OpenStreetMap para buscar lugares por texto, dirección o coordenadas
- **Natural Earth** (vía `world-atlas`) para las fronteras del mapa

No hay servidor propio: todo ocurre en el cliente.

---

## Desarrollo local

Requisitos: Node.js 20+ (probado con Node 22).

```bash
npm install
npm run dev
```

`npm run dev` copia automáticamente el runtime WASM de MediaPipe y descarga los
modelos `.tflite` a `public/` (están en `.gitignore` porque son artefactos).

Scripts:

```bash
npm run dev        # servidor de desarrollo
npm run build      # typecheck + build de producción en dist/
npm run preview    # sirve dist/
npm run typecheck  # solo TypeScript
npm run assets     # copia wasm + descarga modelos
npm run data       # regenera src/data/countries.ts desde Natural Earth
npm run capitals   # regenera public/data/capitals/<ISO2>.geojson desde GeoNames (requiere `unzip`)
npm run admin      # regenera regions.geojson y provinces.geojson (requiere `mapshaper` vía npx)
```

`scripts/capture-landing.py` (capturas de la landing) requiere `requests` y
`websocket-client`. No se ejecuta en `prebuild`.

---

## Despliegue en GitHub Pages

El proyecto incluye `.github/workflows/deploy.yml`. Pasos:

1. Genera los datos de capitales si no existen:

   ```bash
   npm run capitals
   ```

   Crea `public/data/capitals/<ISO2>.geojson` (245 archivos, ~8,8 MB en total).
   **Deben commitearse**; no se generan en CI para no depender de GeoNames en
   cada despliegue. No se commitean `node_modules`, `dist`, `public/mediapipe`
   ni los modelos `.tflite/.task`: el `prebuild` los descarga y Vite los copia.

2. Crea un repositorio vacío (por ejemplo `agarnung/map-lense`) y sube:

   ```bash
   git init
   git add .
   git commit -m "MapLense"
   git branch -M main
   git remote add origin https://github.com/agarnung/map-lense.git
   git push -u origin main
   ```

3. En **Settings → Pages → Build and deployment → Source**, elige
   **GitHub Actions**.

4. Cada push a `main` ejecuta `npm ci`, `npm run build` (typecheck + Vite,
   con `prebuild` descargando MediaPipe) y publica `dist/`.

La configuración de Vite usa `base: './'`, de modo que funciona tanto en
`usuario.github.io/map-lense/` como en un dominio propio. El enrutado por hash
no necesita reglas de reescritura. En producción **no se ejecuta `npm run dev`**:
GitHub Pages solo sirve archivos estáticos, sin watchers ni backend.

Si publicas en otro repositorio, actualiza el enlace de GitHub en
`src/config.ts` (`APP.github`).

---

## Privacidad y licencias

- La geocodificación, las consultas a las APIs y la detección de caras se hacen
  desde tu navegador. No hay backend ni se suben tus datos.
- Solo se guardan en `localStorage` los resultados y ajustes, con caducidad.
- Las imágenes pertenecen a sus autores: la interfaz muestra autoría y licencia de
  cada foto y enlaza a su ficha original.
- Datos de fronteras: Natural Earth (dominio público). Regiones y provincias:
  geoBoundaries. Capitales: GeoNames (CC BY 4.0). Mapa: OpenFreeMap sobre datos
  de OpenStreetMap; satélite y relieve: Esri. Imágenes: Wikimedia Commons,
  Wikidata y Openverse.

## Atribuciones

MapLense (código) se distribuye bajo licencia MIT. Ver [LICENSE](LICENSE).

**Datos y servicios de mapas**

- **OpenFreeMap** — estilos vectoriales y teselas. Datos de **OpenMapTiles** y
  **OpenStreetMap** (© colaboradores de OpenStreetMap, ODbL 1.0).
  https://openfreemap.org/ · https://www.openstreetmap.org/copyright
- **Esri — World Imagery** (satélite) y **World Shaded Relief** (relieve).
  © Esri, Maxar, Earthstar Geographics y colaboradores.
  https://www.esri.com/
- **Natural Earth** — polígonos de países (dominio público).
  https://www.naturalearthdata.com/
- **geoBoundaries** — límites administrativos ADM1/ADM2 (CC BY 4.0).
  https://www.geoboundaries.org/
- **GeoNames** — capitales administrativas (CC BY 4.0).
  https://www.geonames.org/
- **BigDataCloud** — geocodificación inversa (API gratuita).
  https://www.bigdatacloud.com/
- **Nominatim / OpenStreetMap** — geocodificación inversa de respaldo (ODbL).
  https://nominatim.org/
- **Photon** — búsqueda de lugares por texto, dirección y coordenadas sobre
  datos de OpenStreetMap (ODbL). https://photon.komoot.io/

**Imágenes y datos asociados**

- **Wikimedia Commons** — fotografías bajo sus licencias individuales; la interfaz
  muestra autoría y licencia de cada imagen.
- **Wikidata** — datos estructurados (CC0). https://www.wikidata.org/
- **Openverse** — imágenes Creative Commons; cada imagen conserva su licencia.
  https://openverse.org/
- **iNaturalist** — fauna y flora; cada foto conserva su licencia y autoría.
  https://www.inaturalist.org/
- **GBIF** — registros de biodiversidad; cada imagen conserva su licencia.
  https://www.gbif.org/

**Software**

- **MapLibre GL JS** (BSD 3-Clause), **React** (MIT), **Vite** (MIT),
  **TypeScript** (Apache 2.0), **topojson-client** y **world-atlas** (ISC).
- **geojson-antimeridian-cut** (MIT) y **lucide-react** (ISC).
- **MediaPipe Tasks Vision** (Apache 2.0).
- **Fraunces**, **Inter** y **Atkinson Hyperlegible** (SIL Open Font License).

Las marcas y logotipos pertenecen a sus respectivos titulares.

## Limitaciones

- La disponibilidad depende de APIs públicas; pueden limitar peticiones (429) o
  devolver errores puntuales. Los resultados se cachean para reducir llamadas.
- La detección de caras es aproximada: fotos históricas, grupos o perfiles muy
  pequeños pueden quedar fuera, y algunos retratos pintados pueden colarse.
- El tooltip del mapa muestra la ciudad, provincia o país bajo el cursor según el
  nivel elegido y las etiquetas visibles del mapa; si no hay etiqueta, cae al país.
- Las fotos aparecen en cuanto llega el primer lote y las caras se añaden
  progresivamente; con muchas fotos la validación facial tarda más.
- «Personas notables» muestra gente con foto y nombre en Wikidata; para gente
  anónima, las categorías, la búsqueda, el geosearch y Openverse aportan variedad.

## Estructura

```
src/
  components/   UI (mapa, panel, galería, lightbox, ajustes…)
  data/         países por continente y lugares sorpresa
  hooks/        estado de exploración y pipeline
  lib/          geo, wikidata, commons, openverse, caras, caché, orden
scripts/        preparación de assets y generación de datos
docs/
  screenshots/        capturas reales de uso y resultados
  preview.gif         vista previa animada del vídeo
  maplense-demo.mp4    vídeo demo final
```

## Licencia

MIT. Consulta [LICENSE](LICENSE).
