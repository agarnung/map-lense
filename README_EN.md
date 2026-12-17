# MapLense

> 🇪🇸 [Leer este README en español](README.md)

> An interactive visual atlas: roam the map, click anywhere and discover its
> faces, places, nature and food.

**App:** https://agarnung.github.io/map-lense/ · **Landing:** https://agarnung.github.io/map-lense/landing/

<a href="https://buymeacoffee.com/agarnung"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-agarnung-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black" alt="Buy me a coffee" height="28"></a>

![Application view](docs/preview.png)

**MapLense** is a 100% static application (no backend) that, when you click on a
point on the map, resolves its administrative hierarchy and searches for photos of
that place across several public sources, ordered by reliability. You can choose
**Faces**, **Places**, **Nature** or **Food**. In faces mode, every photo goes
through a face detector that runs **in your browser**: the main face is cropped,
images without people are discarded and quality is scored.

The idea comes from a simple question: *what are the people of India like by
region?* The answer is built with cascading search layers, not a single query.

## Demo video

[![MapLense preview](docs/preview.gif)](docs/maplense-demo.mp4)

[Watch the full video (~2:14)](docs/maplense-demo.mp4)

A **~2:14** video presenting MapLense and its use cases: place search, faces of
Cusco, nature of Cape Town, food of Senegal, monuments of Santorini, Asian food,
granularity, base maps, photo detail, mobile and privacy.

If the GIF does not load on GitHub, open the video from the link or download it
from [`docs/`](docs/).

## Landing SPA

The landing page reuses real app screenshots in animated slides with questions and
answers:

- Code: [`public/landing/index.html`](public/landing/index.html)
- Locally: `http://localhost:5173/landing/index.html`
- In production: `https://agarnung.github.io/map-lense/landing/`

It includes `prefers-reduced-motion`, keyboard navigation, swipe, horizontal wheel,
pause, an ES/EN switch and links to the app, GitHub and Buy Me a Coffee. Images
live in [`public/landing/img/`](public/landing/img/). The code is reusable: for
another project you only need to change [`slides.js`](public/landing/slides.js) and
the screenshots.

## Real screenshots

| Home | Search place |
|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Search place](docs/screenshots/02-search.png) |
| **Faces of Cusco** | **Nature of Cusco** |
| ![Faces](docs/screenshots/03-cusco-mixed.png) | ![Nature](docs/screenshots/08-nature.png) |
| **Food of Jaipur** | **Places of Cusco** |
| ![Food](docs/screenshots/09-food.png) | ![Places](docs/screenshots/10-places.png) |
| **Settings and sources** | **Detail with face box** |
| ![Settings](docs/screenshots/04-settings.png) | ![Detail](docs/screenshots/05-lightbox.png) |
| **Satellite** | **How it works** |
| ![Satellite](docs/screenshots/06-satellite.png) | ![How it works](docs/screenshots/07-about.png) |
| **Mobile** | **Map and content** |
| ![Mobile](docs/screenshots/11-mobile.png) | ![Home](docs/screenshots/01-home.png) |

## Support the project

If you find it useful or curious, you can buy me a coffee:
**[buymeacoffee.com/agarnung](https://buymeacoffee.com/agarnung)**

The button is also in the app: top bar, "How it works" and panel footer.

---

## What's included

- **Interactive world map** with MapLibre GL and OpenFreeMap (no keys, no tile
  limits).
- **Four map modes**: dark, light, satellite (default) and relief (Esri and
  OpenFreeMap tiles).
- **Variable granularity**: continent, country (default), region, province or city.
  The city is only used if it is a province capital; otherwise its province is
  shown.
- **Configurable photo limit** (5–50) to keep the gallery from getting crowded.
- **Light and dark theme** with an icon button, and **ES/EN language switching**
  across the whole interface (Spanish by default).
- **Resizable panel** with an adaptive grid: as you widen or narrow the sidebar,
  cards reflow on their own.
- **Highlight by granularity**: with continent, the whole continent lights up; with
  country, region, province or city, the country of the point lights up.
- **Eight cascading sources**, ordered by reliability and toggleable.
- **Four content types**: Faces, Places, Nature (fauna and flora) and Food.
- **On-device face detection and validation** with MediaPipe (BlazeFace +
  FaceLandmarker). No images uploaded to any server.
- **False-positive filter**: buildings, statues, drawings, cartoons, paintings and maps
  are discarded using metadata, face geometry and face mesh.
- **Automatic face cropping** and discarding of images without people.
- **Progressive results**: the first photo appears in ~3 s and faces are added as each
  analysis finishes.
- **Configurable order**: variety (mixes sources), quality or random.
- **Deep links**: each search updates the URL hash, e.g.
  `#26.9124,75.7873,city`, to share the exact place.
- **"Surprise me"**, **"My location"** and **"Search place"** by city, address or
  coordinates (Photon/OpenStreetMap).
- **Local cache** of results (7 days) to speed up repeated searches.
- **Deduplication** of images across sources and content types.
- **Responsive design** with a side panel on desktop and a bottom sheet on mobile.
- **Keyboard navigation**: WASD or arrows to move and `+`/`−` to zoom, even at the
  same time.

---

## How it works

The flow has five stages visible in the interface:

1. **Place** — reverse geocoding of the chosen point (BigDataCloud; if it fails,
   OpenStreetMap Nominatim). Returns continent, country, region, city and their
   Wikidata QIDs.
2. **Entities** — missing Wikidata identifiers are resolved and English demonyms are
   fetched (`Indian`, `Rajasthani`, `Jaipuri`…).
3. **Sources** — active sources for the chosen content type are launched in
   parallel: faces, places, nature or food.
4. **Photos** — thumbnails, credit and license are resolved for each Wikimedia
   Commons, iNaturalist, GBIF or Openverse file.
5. **Content** — MediaPipe detects and validates faces; nature and food use text,
   place and license filters; places are validated by category and coordinates.

### Sources, from most to least reliable

| # | Source | What it provides | Types |
|---|--------|------------------|-------|
| 1 | **Notable people** (Wikidata) | People born in the place, with photo and name (`P19` + `P18`). | Faces |
| 2 | **iNaturalist** | Fauna and flora observations with photo, license and place. | Nature |
| 3 | **GBIF** | Biodiversity records with image and license. | Nature |
| 4 | **Commons category** | Files from categories such as `People of India`, `Landscapes of Jaipur`, `Flora of Kenya` or `Cuisine of Niger`. | All |
| 5 | **Wikipedia** | Contextual images from the place article. | Faces and places |
| 6 | **Commons search** | Queries by name, demonym, portrait, landscape, fauna or food. | All |
| 7 | **Nearby photos** (geosearch) | Geolocated files within a radius around the point. | All |
| 8 | **Openverse** | Open Creative Commons image search. | All |

Sources can be disabled individually. In addition:

- **Multiple content**: you can enable Faces, Places, Nature or Food at the same
  time; at least one must always remain.
- **Faces only**: hides images without a detected face.
- **Deep scan**: if the short-range model finds no faces, it tries the full-range
  one (groups, people at a distance).

### Face detection and validation

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector)
  with the `blaze_face_short_range` and `blaze_face_full_range` detectors.
- **FaceLandmarker** validates each face crop: only faces with a plausible face
  mesh are accepted. This discards posters, buildings, statues and patterns.
- **Commons metadata and category** filter: paintings, drawings, cartoons, maps,
  covers, monuments and public art (`PD-Art`, `Artworks`, `Montages`…) are
  discarded.
- It runs on **CPU** for maximum compatibility; analysis is progressive and
  batched.
- For each photo it computes: number of validated faces, confidence, face area and
  orientation; the main face crop is generated in a local `<canvas>`.
- Wikimedia Commons, iNaturalist, GBIF and Openverse thumbnails allow CORS, so
  pixel analysis works without a backend.
- The full-range detector only runs if the short-range one validates nothing, to
  find small people in group photos without penalizing the rest.

### View settings

- **Photo limit**: 5, 10, 20, 30 or 50 (30 by default). The pipeline crops and
  detects only that number of photos, so searches are shorter.
- **Base map**: dark or light (OpenFreeMap), satellite or relief (Esri). Borders
  and highlighting are kept across all four modes.
- **Province capitals**: in city mode they are shown as a visual reference (they are
  not clickable); clicking resolves the nearest city by reverse geocoding.
- **Resizable panel**: drag the left edge of the panel; the photo grid uses
  `auto-fill` and adjusts the number of columns.

### Scoring and order

Each photo gets a score combining:

- source weight (tier),
- entity weight (city > region > fallback country),
- face confidence and area,
- vertical orientation,
- number of faces (crowds are penalized).

The default order is **Variety**: sources are interleaved so the gallery shows
notable people, anonymous people from categories, search results, nearby photos and
Openverse, without any single source dominating. You can also sort by **Quality** or
**Random**.

---

## Stack

- **React + TypeScript + Vite**
- **MapLibre GL JS** with **OpenFreeMap** style and tiles
- **MediaPipe Tasks Vision** for face detection
- **Wikimedia Commons / Wikidata / iNaturalist / GBIF / Openverse** as image
  and biodiversity sources
- **BigDataCloud** and **OpenStreetMap Nominatim** for reverse geocoding
- **Photon** on OpenStreetMap for place search by text, address or coordinates
- **Natural Earth** (via `world-atlas`) for map borders

There is no server of our own: everything happens on the client.

---

## Local development

Requirements: Node.js 20+ (tested with Node 22).

```bash
npm install
npm run dev
```

`npm run dev` automatically copies the MediaPipe WASM runtime and downloads the
`.tflite` models into `public/` (they are in `.gitignore` because they are
artifacts).

Scripts:

```bash
npm run dev        # development server
npm run build      # typecheck + production build in dist/
npm run preview    # serves dist/
npm run typecheck  # TypeScript only
npm run assets     # copies wasm + downloads models
npm run data       # regenerates src/data/countries.ts from Natural Earth
npm run capitals   # regenerates public/data/capitals/<ISO2>.geojson from GeoNames (requires `unzip`)
npm run admin      # regenerates regions.geojson and provinces.geojson (requires `mapshaper` via npx)
```

`scripts/capture-landing.py` (landing screenshots) requires `requests` and
`websocket-client`. It does not run in `prebuild`.

---

## Deploying to GitHub Pages

The project includes `.github/workflows/deploy.yml`. Steps:

1. Generate the capitals data if it does not exist:

   ```bash
   npm run capitals
   ```

   It creates `public/data/capitals/<ISO2>.geojson` (245 files, ~8.8 MB total).
   **They must be committed**; they are not generated in CI so as not to depend on
   GeoNames on every deploy. `node_modules`, `dist`, `public/mediapipe` and the
   `.tflite/.task` models are not committed: `prebuild` downloads them and Vite
   copies them.

2. Create an empty repository (for example `agarnung/map-lense`) and push:

   ```bash
   git init
   git add .
   git commit -m "MapLense"
   git branch -M main
   git remote add origin https://github.com/agarnung/map-lense.git
   git push -u origin main
   ```

3. In **Settings → Pages → Build and deployment → Source**, choose
   **GitHub Actions**.

4. Every push to `main` runs `npm ci`, `npm run build` (typecheck + Vite, with
   `prebuild` downloading MediaPipe) and publishes `dist/`.

Vite is configured with `base: './'`, so it works both at
`user.github.io/map-lense/` and on a custom domain. Hash routing needs no rewrite
rules. In production **`npm run dev` does not run**: GitHub Pages only serves static
files, without watchers or a backend.

If you publish to another repository, update the GitHub link in `src/config.ts`
(`APP.github`).

---

## Privacy and licenses

- Geocoding, API calls and face detection all happen in your browser. There is no
  backend and your data is not uploaded.
- Only results and settings are stored in `localStorage`, with an expiry.
- Images belong to their authors: the interface shows the credit and license of each
  photo and links to its original page.
- Border data: Natural Earth (public domain). Regions and provinces: geoBoundaries.
  Capitals: GeoNames (CC BY 4.0). Map: OpenFreeMap on OpenStreetMap data;
  satellite and relief: Esri. Images: Wikimedia Commons, Wikidata and Openverse.

## Attributions

MapLense (code) is distributed under the MIT license. See [LICENSE](LICENSE).

**Map data and services**

- **OpenFreeMap** — vector styles and tiles. Data from **OpenMapTiles** and
  **OpenStreetMap** (© OpenStreetMap contributors, ODbL 1.0).
  https://openfreemap.org/ · https://www.openstreetmap.org/copyright
- **Esri — World Imagery** (satellite) and **World Shaded Relief** (relief).
  © Esri, Maxar, Earthstar Geographics and contributors.
  https://www.esri.com/
- **Natural Earth** — country polygons (public domain).
  https://www.naturalearthdata.com/
- **geoBoundaries** — ADM1/ADM2 administrative boundaries (CC BY 4.0).
  https://www.geoboundaries.org/
- **GeoNames** — administrative capitals (CC BY 4.0).
  https://www.geonames.org/
- **BigDataCloud** — reverse geocoding (free API).
  https://www.bigdatacloud.com/
- **Nominatim / OpenStreetMap** — fallback reverse geocoding (ODbL).
  https://nominatim.org/
- **Photon** — place search by text, address and coordinates over
  OpenStreetMap data (ODbL). https://photon.komoot.io/

**Images and associated data**

- **Wikimedia Commons** — photos under their individual licenses; the interface
  shows the credit and license of each image.
- **Wikidata** — structured data (CC0). https://www.wikidata.org/
- **Openverse** — Creative Commons images; each image keeps its license.
  https://openverse.org/
- **iNaturalist** — fauna and flora; each photo keeps its license and credit.
  https://www.inaturalist.org/
- **GBIF** — biodiversity records; each image keeps its license.
  https://www.gbif.org/

**Software**

- **MapLibre GL JS** (BSD 3-Clause), **React** (MIT), **Vite** (MIT),
  **TypeScript** (Apache 2.0), **topojson-client** and **world-atlas** (ISC).
- **geojson-antimeridian-cut** (MIT) and **lucide-react** (ISC).
- **MediaPipe Tasks Vision** (Apache 2.0).
- **Fraunces**, **Inter** and **Atkinson Hyperlegible** (SIL Open Font License).

Trademarks and logos belong to their respective owners.

## Limitations

- Availability depends on public APIs; they may rate-limit requests (429) or return
  occasional errors. Results are cached to reduce calls.
- Face detection is approximate: historical photos, groups or very small profiles may
  be left out, and some painted portraits may slip through.
- The map tooltip shows the city, province or country under the cursor according to
  the chosen level and the visible map labels; if there is no label, it falls back to
  the country.
- Photos appear as soon as the first batch arrives and faces are added
  progressively; with many photos, face validation takes longer.
- "Notable people" shows people with a photo and name on Wikidata; for anonymous
  people, categories, search, geosearch and Openverse provide variety.

## Structure

```
src/
  components/   UI (map, panel, gallery, lightbox, settings…)
  data/         countries by continent and surprise places
  hooks/        exploration state and pipeline
  lib/          geo, wikidata, commons, openverse, faces, cache, sorting
scripts/        asset preparation and data generation
docs/
  screenshots/        real screenshots of use and results
  preview.gif         animated video preview
  maplense-demo.mp4    final demo video
```

## License

MIT. See [LICENSE](LICENSE).
