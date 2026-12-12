/// <reference types="vite/client" />

declare module 'geojson-antimeridian-cut' {
  const splitGeoJSON: (object: unknown) => unknown;
  export default splitGeoJSON;
}
