# Rostros del Mundo

> Un atlas humano interactivo: recorre el mapa, haz clic en cualquier lugar y
> descubre cómo son sus personas.

<a href="https://buymeacoffee.com/agarnung"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-agarnung-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black" alt="Buy me a coffee" height="28"></a>

![Vista de la aplicación](docs/preview.png)

**Rostros del Mundo** es una aplicación 100 % estática (sin backend) que, al hacer
clic en un punto del mapa, resuelve su jerarquía administrativa y busca fotografías
de personas de ese lugar en varias fuentes públicas, ordenadas por fiabilidad. Cada
foto pasa por un detector de caras que se ejecuta **en tu navegador**: se recorta el
rostro principal, se descartan las imágenes sin personas y se puntúa la calidad.

La idea nace de una duda sencilla: *¿cómo serán las personas de India según la
región?* La respuesta se construye con capas de búsqueda en cascada, no con una sola
consulta.

## Vídeo demo

<video
  src="https://github.com/agarnung/world-faces/raw/main/video-edit/rostros-del-mundo-demo.mp4"
  poster="https://github.com/agarnung/world-faces/raw/main/video-edit/thumbnail.png"
  controls
  playsinline
  width="100%"
></video>

[![Vídeo demo](video-edit/thumbnail.png)](video-edit/rostros-del-mundo-demo.mp4)

Vídeo de **2:04** que explica el proyecto y muestra uso real: India, España,
Jaipur, granularidad, ajustes (máximo de fotos y mapa base), satélite/relieve,
fuentes, detección de caras y resultados. Subtítulos en
`video-edit/rostros-del-mundo-demo.es.srt`. Ver
[`video-edit/README.md`](video-edit/README.md) para regenerarlo.

Si el reproductor no aparece en GitHub, abre el vídeo desde la miniatura o
descárgalo desde [`video-edit/`](video-edit/).

## Capturas reales

| Inicio | España |
|---|---|
| ![Inicio](docs/screenshots/01-home.png) | ![España](docs/screenshots/02-spain.png) |
| **Jaipur** | **India** |
| ![Jaipur](docs/screenshots/03-jaipur.png) | ![India](docs/screenshots/10-india.png) |
| **Continente** | **Ficha con caja de cara** |
| ![Continente](docs/screenshots/04-continent.png) | ![Ficha](docs/screenshots/05-lightbox.png) |
| **Móvil** | **Cómo funciona** |
| ![Móvil](docs/screenshots/06-mobile.png) | ![Cómo funciona](docs/screenshots/07-about.png) |
| **Ajustes** | **Satélite** |
| ![Ajustes](docs/screenshots/15-settings.png) | ![Satélite](docs/screenshots/12-satellite.png) |
| **Tema claro e inglés** | **Relieve** |
| ![Tema claro](docs/screenshots/13-light.png) | ![Relieve](docs/screenshots/14-relief.png) |
| **Provincia** | **Móvil** |
| ![Provincia](docs/screenshots/16-province.png) | ![Móvil](docs/screenshots/06-mobile.png) |

## Apoya el proyecto

Si te resulta útil o curioso, puedes invitarme un café:
**[buymeacoffee.com/agarnung](https://buymeacoffee.com/agarnung)**

Plan de difusión y mensajes por canal: [docs/DIFUSION.md](docs/DIFUSION.md).

El botón también está en la app: barra superior, «Cómo funciona» y pie del panel.

Si quieres difundirlo, en [`docs/PROMOCION.md`](docs/PROMOCION.md) están los
canales, las reglas de cada comunidad y los mensajes listos para copiar.

---

## Qué incluye

- **Mapa mundial interactivo** con MapLibre GL y OpenFreeMap (sin claves, sin
  límites de tiles).
- **Cuatro modos de mapa**: oscuro, claro, satélite y relieve (teselas de Esri y OpenFreeMap).
- **Granularidad variable**: continente, país, región, provincia o ciudad. La
  ciudad solo se usa si es capital de provincia; si no, se muestra su provincia.
- **Máximo de fotos configurable** (5–50) para no saturar la galería.
- **Tema claro y oscuro** con un botón de icono, y **cambio de idioma ES/EN**
  en toda la interfaz (español por defecto).
- **Panel redimensionable** con rejilla adaptativa: al ensanchar o estrechar el
  lateral, las tarjetas se recolocan solas.
- **Resaltado según granularidad**: con continente se ilumina el continente
  completo; con país, región, provincia o ciudad se ilumina el país del punto.
- **Seis fuentes en cascada**, ordenadas por fiabilidad y conmutables.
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
- **«Sorpréndeme»** y **«Mi ubicación»**.
- **Caché local** de resultados (7 días) para acelerar búsquedas repetidas.
- **Diseño responsive** con panel lateral en escritorio y hoja inferior en móvil.

---

## Cómo funciona

El flujo tiene cinco etapas visibles en la interfaz:

1. **Lugar** — geocodificación inversa del punto elegido (BigDataCloud; si falla,
   OpenStreetMap Nominatim). Devuelve continente, país, región, ciudad y sus QID de
   Wikidata.
2. **Entidades** — se resuelven los identificadores de Wikidata que falten y se
   obtienen los gentilicios en inglés (`Indian`, `Rajasthani`, `Jaipuri`…).
3. **Fuentes** — se lanzan en paralelo las fuentes activas para la entidad
   principal y, en ciudad/región, para sus entidades superiores como respaldo.
4. **Fotos** — se resuelven miniaturas, autoría y licencia de cada archivo de
   Wikimedia Commons.
5. **Caras** — MediaPipe detecta rostros con los modelos de corto y largo alcance,
   los valida con FaceLandmarker sobre el recorte, descarta falsos positivos y
   puntúa la calidad.

### Fuentes, de mayor a menor fiabilidad

| # | Fuente | Qué aporta | Fiabilidad |
|---|--------|------------|------------|
| 1 | **Personas notables** (Wikidata) | Personas nacidas en el lugar, con foto y nombre (`P19` + `P18`). | Máxima: la persona nació allí. |
| 2 | **Categoría de Commons** | Archivos de categorías como `People of India`, `People of Rajasthan` o `People of Jaipur`. | Muy alta: curaduría humana. |
| 3 | **Búsqueda en Commons** | Consultas con nombre del lugar, gentilicio, «portrait», «faces» y «people». | Alta cobertura; el detector filtra. |
| 4 | **Fotos cercanas** (geosearch) | Archivos geolocalizados en un radio alrededor del punto. | Media: gente del entorno. |
| 5 | **Openverse** | Buscador abierto de imágenes Creative Commons. | Último recurso. |

Las fuentes se pueden desactivar por separado. Además:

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
- Las imágenes de Wikimedia Commons permiten CORS; las de Openverse se sirven mediante
  un proxy de imagen con CORS, así que el análisis de píxeles funciona sin backend.
- El detector de rango completo solo se ejecuta si el de corto alcance no valida nada,
  para encontrar personas pequeñas en fotos de grupo sin penalizar el resto.

### Ajustes de vista

- **Máximo de fotos**: 5, 10, 20, 30 o 50 (30 por defecto). El pipeline recorta y detecta solo
  ese número de fotos, así que la búsqueda se acorta.
- **Mapa base**: oscuro o claro (OpenFreeMap), satélite o relieve (Esri). Las
  fronteras y el resaltado se mantienen en los cuatro modos.
- **Solo capitales de provincia**: si la ciudad elegida no es capital de provincia,
  se muestra su provincia y se avisa en la cabecera.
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
- **Wikimedia Commons / Wikidata / Openverse** como fuentes de imágenes
- **BigDataCloud** y **OpenStreetMap Nominatim** para geocodificación inversa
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
npm run capitals   # regenera public/data/capitals/<ISO2>.geojson desde GeoNames
```

---

## Despliegue en GitHub Pages

El proyecto incluye `.github/workflows/deploy.yml`. Pasos:

1. Genera los datos de capitales si no existen:

   ```bash
   npm run capitals
   ```

   Crea `public/data/capitals/<ISO2>.geojson` (245 archivos, ~8 MB en total).
   **Deben commitearse**; no se generan en CI para no depender de GeoNames en
   cada despliegue. No se commitean `node_modules`, `dist`, `public/mediapipe`
   ni los modelos `.tflite/.task`: el `prebuild` los descarga y Vite los copia.

2. Crea un repositorio vacío (por ejemplo `agarnung/world-faces`) y sube:

   ```bash
   git init
   git add .
   git commit -m "Rostros del Mundo"
   git branch -M main
   git remote add origin https://github.com/agarnung/world-faces.git
   git push -u origin main
   ```

3. En **Settings → Pages → Build and deployment → Source**, elige
   **GitHub Actions**.

4. Cada push a `main` ejecuta `npm ci`, `npm run build` (typecheck + Vite,
   con `prebuild` descargando MediaPipe) y publica `dist/`.

La configuración de Vite usa `base: './'`, de modo que funciona tanto en
`usuario.github.io/world-faces/` como en un dominio propio. El enrutado por hash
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
  screenshots/  capturas reales de uso y resultados
  LINKEDIN.md   post optimizado para difusión
video-edit/     vídeo demo, voz, subtítulos y montaje reproducible
```

## Licencia

MIT. Consulta [LICENSE](LICENSE).
