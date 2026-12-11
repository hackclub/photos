import { getVersion, setWorkerUrl } from "maplibre-gl";

// public/maplibre/maplibre-gl-worker.mjs is the worker from this exact
// maplibre-gl build. The version query stops a cached worker from talking
// to a newer library.
setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${getVersion()}`);
