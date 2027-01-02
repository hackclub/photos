import {
  type GeoJSONSource,
  type LayerSpecification,
  LngLatBounds,
  type MapGeoJSONFeature,
  Map as MapLibre,
  type MapMouseEvent,
  Marker,
  NavigationControl,
} from "maplibre-gl";
import { leaveFrom, settle } from "@/components/motion/flights";
import { jiggle, wobbly } from "@/components/motion/jiggle";
import type { MapAlbum, MapPhoto, MapPoints } from "@/features/map/queries";
import { clamp } from "@/lib/clamp";
import { OPENFREEMAP_DARK_STYLE_URL } from "@/lib/constants";
import { albumPin, photoPin, pilePin, topPrint } from "./pins";
import "./maplibre-worker";

export type Mode = "photos" | "albums";
type Spot = { lng: number; lat: number };

/** Past this many there are only dots. */
const MOST_PINS = 40;
/** Photos closer than this stay one pile however far you zoom in. */
const PILES_UNTIL = 17;
const MOST_IN_PILE = 500;
const MAX_ZOOM = 20;
const SOURCE = "points";
const DOTS = ["piles", "dots"];
/** How long the map takes to go somewhere by itself, in ms. */
const PAN = { full: 450, some: 280, little: 0, none: 0 };

const LAYERS: LayerSpecification[] = [
  {
    id: "piles",
    type: "circle",
    source: SOURCE,
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#f8f4e3",
      "circle-stroke-color": "#1a1718",
      "circle-stroke-width": 3,
      "circle-radius": [
        "step",
        ["get", "point_count"],
        16,
        10,
        20,
        100,
        26,
        1000,
        32,
      ],
    },
  },
  {
    id: "pile-counts",
    type: "symbol",
    source: SOURCE,
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["get", "point_count_abbreviated"],
      "text-font": ["Noto Sans Regular"],
      "text-size": 12,
      "text-allow-overlap": true,
    },
    paint: { "text-color": "#1a1718" },
  },
  {
    id: "dots",
    type: "circle",
    source: SOURCE,
    filter: ["!", ["has", "point_count"]],
    paint: { "circle-color": "#f8f4e3", "circle-radius": 4 },
  },
];

const pointsOf = (spots: readonly (Spot & { id: string })[]) => ({
  type: "FeatureCollection" as const,
  features: spots.map(({ id, lng, lat }, index) => ({
    type: "Feature" as const,
    properties: { id, index },
    geometry: { type: "Point" as const, coordinates: [lng, lat] },
  })),
});
const spotOf = ({ geometry }: MapGeoJSONFeature): Spot => {
  const [lng, lat] = geometry.type === "Point" ? geometry.coordinates : [0, 0];
  return { lng, lat };
};

/** Everyone else on the map, the closest first. */
export function nearestFirst(photos: readonly MapPhoto[], from: MapPhoto) {
  // Away from the equator a degree of longitude is shorter.
  const squash = Math.cos((from.lat * Math.PI) / 180);
  const far = (photo: MapPhoto) =>
    ((photo.lng - from.lng) * squash) ** 2 + (photo.lat - from.lat) ** 2;
  return photos.toSorted((a, b) => far(a) - far(b)).map(({ id }) => id);
}

export type Start = {
  photo?: string;
  album?: string;
  lat?: number;
  lng?: number;
  zoom?: number;
};

/**
 * The big map. Photos are prints that fall onto it, and lie in piles where
 * there are many. It knows nothing about React; it tells you what was pressed.
 */
export function createPhotoMap(
  container: HTMLElement,
  points: MapPoints,
  start: Start,
  on: {
    /** One photo, or a pile that can't be taken apart any further. */
    photos: (ids: string[], pin: HTMLElement | null) => void;
    album: (album: MapAlbum) => void;
    nothing: () => void;
  },
) {
  const { albums } = points;
  let { photos } = points;
  let photoById = new Map(photos.map((photo) => [photo.id, photo]));
  const startPhoto = photoById.get(start.photo ?? "");
  const startAlbum = albums.find((album) => album.slug === start.album);
  let mode: Mode = startAlbum && !startPhoto ? "albums" : "photos";

  const shown = () => (mode === "photos" ? photos : albums);
  const pins = new Map<string, { marker: Marker; photo: string | null }>();

  // ---- where it starts -----------------------------------------------------
  const view = () => {
    if (start.lat !== undefined && start.lng !== undefined) {
      const center: [number, number] = [start.lng, start.lat];
      return { center, zoom: start.zoom ?? 15 };
    }
    if (startPhoto) {
      const center: [number, number] = [startPhoto.lng, startPhoto.lat];
      return { center, zoom: start.zoom ?? PILES_UNTIL + 0.5 };
    }
    const bounds = new LngLatBounds();
    const inside = startAlbum
      ? photos.filter((photo) => photo.albumId === startAlbum.id)
      : [...photos, ...albums];
    for (const { lng, lat } of inside.length
      ? inside
      : albums.filter((one) => one === startAlbum)) {
      bounds.extend([lng, lat]);
    }
    const maxZoom = start.zoom ?? (startAlbum ? 13 : 12);
    return { bounds, fitBoundsOptions: { padding: 70, maxZoom } };
  };

  const map = new MapLibre({
    container,
    style: OPENFREEMAP_DARK_STYLE_URL,
    maxZoom: MAX_ZOOM,
    fadeDuration: 0,
    renderWorldCopies: false,
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    attributionControl: { compact: false },
    ...view(),
  });
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");

  // ---- pressing things -----------------------------------------------------
  const source = () => map.getSource(SOURCE) as GeoJSONSource;
  const openPhoto = (id: string, pin: HTMLElement | null) => {
    const photo = photoById.get(id);
    if (photo) on.photos(nearestFirst(photos, photo), pin);
  };
  const openAlbum = (album: MapAlbum) => {
    on.album(album);
    // Clear of the card that comes up at the bottom.
    map.easeTo({
      center: album,
      offset: [0, -Math.min(150, container.clientHeight / 5)],
      duration: PAN[jiggle()],
    });
  };
  /** Zooms in, or opens it when its photos are all in the same spot. */
  const openPile = async (
    pile: MapGeoJSONFeature,
    pin: HTMLElement | null,
    top?: string,
  ) => {
    const id = Number(pile.properties.cluster_id);
    const zoom = await source().getClusterExpansionZoom(id);
    if (zoom <= PILES_UNTIL || mode !== "photos") {
      const center = spotOf(pile);
      const to = Math.min(zoom + 0.5, MAX_ZOOM);
      map.easeTo({ center, zoom: to, duration: PAN[jiggle()] });
      return;
    }
    const inside = await source().getClusterLeaves(id, MOST_IN_PILE, 0);
    const ids = inside.map((leaf) => String(leaf.properties?.id));
    // The print on top is the one you pressed.
    const first = top && ids.includes(top) ? [top] : [];
    on.photos([...new Set([...first, ...ids])], pin);
  };
  const open = (feature: MapGeoJSONFeature) => {
    const { id, cluster } = feature.properties;
    if (cluster) void openPile(feature, null);
    else if (mode === "photos") openPhoto(id, null);
    else openAlbum(albums[feature.properties.index]);
  };

  // ---- pins ----------------------------------------------------------------
  function makePin(feature: MapGeoJSONFeature) {
    const {
      cluster,
      index,
      first,
      last,
      point_count: count,
    } = feature.properties;
    if (!cluster && mode === "photos") {
      const photo = photos[index];
      const pin = photoPin(photo);
      pin.onclick = () => openPhoto(photo.id, pin);
      return { pin, photo: photo.id, anchor: "bottom" as const };
    }
    if (!cluster) {
      const album = albums[index];
      const pin = albumPin(album);
      pin.onclick = () => openAlbum(album);
      return { pin, photo: album.photos[0]?.id, anchor: "center" as const };
    }
    const ends = [...new Set<number>([first, last])];
    const prints =
      mode === "photos"
        ? ends.map((at) => photos[at])
        : ends.flatMap((at) => albums[at].photos.slice(0, 2));
    const pin = pilePin(
      prints.map((print) => print.src),
      count,
      mode,
    );
    const top = prints.slice(0, 3).at(-1)?.id;
    pin.onclick = () => void openPile(feature, pin, top);
    return { pin, photo: top, anchor: "center" as const };
  }

  /** Puts up pins for what's closest to the middle, and takes down the rest. */
  function syncPins() {
    const middle = map.getCenter();
    const far = ({ lng, lat }: Spot) =>
      (lng - middle.lng) ** 2 + (lat - middle.lat) ** 2;
    const seen = new Map(
      map
        .queryRenderedFeatures({ layers: DOTS })
        .map((feature) => [
          String(feature.properties.cluster_id ?? feature.properties.id),
          feature,
        ]),
    );
    const wanted = new Map(
      [...seen]
        .sort(([, a], [, b]) => far(spotOf(a)) - far(spotOf(b)))
        .slice(0, MOST_PINS),
    );
    for (const [key, { marker }] of pins) {
      if (wanted.has(key)) continue;
      marker.remove();
      pins.delete(key);
    }
    for (const [key, feature] of wanted) {
      if (pins.has(key)) continue;
      const { pin, photo = null, anchor } = makePin(feature);
      const marker = new Marker({ element: pin, anchor })
        .setLngLat(spotOf(feature))
        .addTo(map);
      pins.set(key, { marker, photo });
    }
  }
  const clearPins = () => {
    for (const { marker } of pins.values()) marker.remove();
    pins.clear();
  };
  const redraw = () => {
    clearPins();
    source()?.setData(pointsOf(shown()));
  };

  // ---- the map itself ------------------------------------------------------
  const onScreen = (spot: Spot) => {
    const box = container.getBoundingClientRect();
    const { x, y } = map.project(spot);
    return { x: box.left + x, y: box.top + y };
  };
  map.on("load", () => {
    map.addSource(SOURCE, {
      type: "geojson",
      data: pointsOf(shown()),
      cluster: true,
      clusterRadius: 50,
      clusterMaxZoom: PILES_UNTIL,
      clusterProperties: {
        first: ["min", ["get", "index"]],
        last: ["max", ["get", "index"]],
      },
    });
    for (const layer of LAYERS) map.addLayer(layer);
    map.on("idle", syncPins);
    map.on("click", (event: MapMouseEvent) => {
      const target = event.originalEvent.target as Element;
      if (target.closest(".maplibregl-marker")) return;
      on.nothing();
      const [dot] = map.queryRenderedFeatures(event.point, { layers: DOTS });
      if (dot) open(dot);
    });
    for (const layer of DOTS) {
      map.on("mouseenter", layer, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
      });
    }
    // Photos that came along from the last page land on their pins.
    map.once("idle", () =>
      settle((id) => {
        const photo = photoById.get(id);
        return photo ? onScreen(photo) : null;
      }),
    );
    if (startAlbum && mode === "albums") on.album(startAlbum);
  });

  // Pins hang from the map: drag it and they swing behind.
  let from = map.getCenter();
  let hang: ReturnType<typeof setTimeout>;
  map.on("move", () => {
    if (!wobbly()) return;
    const moved = map.project(map.getCenter()).x - map.project(from).x;
    from = map.getCenter();
    const swing = (degrees: number) =>
      container.style.setProperty("--swing", `${degrees.toFixed(1)}deg`);
    swing(clamp(moved * 0.9, -26, 26));
    clearTimeout(hang);
    hang = setTimeout(() => swing(0), 60);
  });

  return {
    get mode() {
      return mode;
    },
    show(next: Mode) {
      mode = next;
      redraw();
    },
    /** Its own print, or the pile it's in. */
    printOf(id: string) {
      const photo = photoById.get(id);
      const own = pins.get(id);
      if (own || !photo) return topPrint(own?.marker.getElement());
      const at = map.project(photo);
      const closest = [...pins.values()]
        .map(({ marker }) => ({
          marker,
          gap: map.project(marker.getLngLat()).dist(at),
        }))
        .filter(({ gap }) => gap < 70)
        .sort((a, b) => a.gap - b.gap)[0];
      return topPrint(closest?.marker.getElement());
    },
    /** Goes there if it isn't on screen, so a photo lands where it was taken. */
    follow(id: string) {
      const photo = photoById.get(id);
      if (!photo) return;
      const { x, y } = map.project(photo);
      const { clientWidth: w, clientHeight: h } = container;
      if (x < 60 || y < 90 || x > w - 60 || y > h - 60) {
        map.jumpTo({ center: photo });
      }
    },
    forget(id: string) {
      photos = photos.filter((photo) => photo.id !== id);
      photoById = new Map(photos.map((photo) => [photo.id, photo]));
      redraw();
    },
    /** On the way out, photos leave from their pins. */
    leave() {
      leaveFrom(
        [...pins.values()].map(({ marker, photo }) => ({
          photo,
          element: marker.getElement(),
        })),
      );
    },
    remove() {
      clearTimeout(hang);
      clearPins();
      map.remove();
    },
  };
}
