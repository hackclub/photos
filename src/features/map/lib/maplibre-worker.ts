import { setWorkerUrl } from "maplibre-gl";

// The build copies it next to our own files, so it always fits the library.
setWorkerUrl(
  new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href,
);
