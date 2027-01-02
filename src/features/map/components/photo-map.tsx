"use client";
import { IconX } from "@tabler/icons-react";
import type { FeatureCollection, Point } from "geojson";
import { type GeoJSONSource, Marker, type Map as MlMap } from "maplibre-gl";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import MapLibreMap, {
  Layer,
  type LayerProps,
  type MapLayerMouseEvent,
  type MapRef,
  NavigationControl,
  Source,
} from "react-map-gl/maplibre";
import { getLibraryItems } from "@/features/gallery/actions";
import type { MapAlbum, MapPoints } from "@/features/map/actions";
import { leaveFrom, settle } from "@/components/motion/flights";
import { jiggle, wobbly } from "@/components/motion/jiggle";
import { Lightbox } from "@/features/lightbox/components/lightbox";
import { useAuth } from "@/components/layout/auth-provider";
import { EmptyState, IconButton, Segmented } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { logger } from "@/lib/client-logger";
import { OPENFREEMAP_DARK_STYLE_URL } from "@/lib/constants";
import type { MediaItem } from "@/lib/media-types";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/features/map/maplibre-worker";

type ViewMode = "photos" | "events";
export type MapParams = {
  album?: string;
  photo?: string;
  lat?: number;
  lng?: number;
  zoom?: number;
};

const MAX_HTML_MARKERS = 40;
/** Photos closer than this stay one pile however far you zoom in. */
const CLUSTER_UNTIL = 17;
/** How many photos to get ready at a time once you open one. */
const BATCH = 24;
// Indices remain valid for this immutable dataset; no per-cluster leaf requests.
const CLUSTER_PROPERTIES = {
  first: ["min", ["get", "i"]],
  last: ["max", ["get", "i"]],
};
const EMPTY: MapPoints = { events: [], photos: [], albums: [] };

const thumbUrl = (id: string, sig: string) =>
  `/media/${id}/thumbnail?sig=${sig}&size=sm`;

const CLUSTER_LAYER: LayerProps = {
  id: "map-clusters",
  type: "circle",
  source: "map-points",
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
};
const CLUSTER_COUNT_LAYER: LayerProps = {
  id: "map-cluster-count",
  type: "symbol",
  source: "map-points",
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    "text-font": ["Noto Sans Regular"],
    "text-size": 12,
    "text-allow-overlap": true,
  },
  paint: { "text-color": "#1a1718" },
};
const POINT_LAYER: LayerProps = {
  id: "map-points",
  type: "circle",
  source: "map-points",
  filter: ["!", ["has", "point_count"]],
  paint: {
    "circle-color": "#f8f4e3",
    "circle-radius": 4,
  },
};

/** How long the map takes to go somewhere by itself, in ms. */
const PAN = { full: 450, some: 280, little: 0, none: 0 };

function pinButton(label: string) {
  const wrap = document.createElement("button");
  wrap.type = "button";
  wrap.className =
    "block cursor-pointer rounded-[10px] text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink";
  wrap.setAttribute("aria-label", label);
  // MapLibre owns the button's transform, so the spring lives one level in.
  const pin = document.createElement("span");
  pin.className = "map-pin relative flex flex-col items-center";
  wrap.appendChild(pin);
  return { wrap, pin };
}

function pinPrint(url: string, size: number) {
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;
  img.className = "map-print block object-cover";
  img.style.width = `${size}px`;
  img.style.height = `${size}px`;
  return img;
}

function makeThumb(url: string, video: boolean, size: number) {
  const { wrap, pin } = pinButton(video ? "Open video" : "Open photo");
  const img = pinPrint(url, size);
  pin.appendChild(img);
  if (video) {
    const badge = document.createElement("span");
    badge.className =
      "absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-ink";
    badge.innerHTML =
      '<svg width="11" height="11" fill="#1a1718" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    pin.appendChild(badge);
  }
  return wrap;
}

function makeAlbumThumb(album: MapAlbum) {
  return makeStack(
    album.photos.slice(0, 3).map((p) => thumbUrl(p[0], p[1])),
    album.photoCount,
    album.name,
    true,
  );
}

/** A little hand of prints that fans out when you point at it. */
function makeStack(
  urls: string[],
  count: number,
  label: string,
  named = false,
) {
  const { wrap, pin } = pinButton(`${label}, ${count} photos`);
  const tiles = document.createElement("span");
  tiles.className = "relative block h-14 w-18";
  const shown = urls.slice(0, 3);
  for (const [i, url] of shown.entries()) {
    const side = i - (shown.length - 1) / 2;
    const img = pinPrint(url, 48);
    img.className += " absolute top-1";
    img.style.left = `${12 + side * 12}px`;
    img.style.setProperty("--r", `${side * 6}deg`);
    img.style.setProperty("--hr", `${side * 10}deg`);
    img.style.setProperty("--hx", `${side * 30}px`);
    img.style.setProperty("--hy", `${Math.abs(side) * 5 - 10}px`);
    tiles.appendChild(img);
  }
  const badge = document.createElement("span");
  badge.className =
    "absolute -bottom-1 right-0 rounded-full bg-canvas px-1.5 text-xs font-semibold leading-[1.6] text-ink";
  badge.textContent = String(count);
  tiles.appendChild(badge);
  pin.appendChild(tiles);
  if (named) {
    const caption = document.createElement("span");
    caption.className =
      "relative mt-1.5 w-max max-w-52 truncate rounded-full bg-canvas px-2.5 text-[13px] font-semibold leading-[1.7] text-ink";
    caption.textContent = label;
    pin.appendChild(caption);
  }
  return wrap;
}

export default function PhotoMap({
  initialData,
  params,
}: {
  initialData: MapPoints | null;
  params: MapParams;
}) {
  const [rawData, setData] = useState<MapPoints>(initialData ?? EMPTY);
  const [loading, setLoading] = useState(initialData === null);
  // GPS-only albums still need a label and an album popup.
  const data = useMemo(() => {
    const albums = [...rawData.albums];
    for (const [idx, event] of rawData.events.entries()) {
      if (albums.some((a) => a.id === event.id)) continue;
      const photos = rawData.photos.filter((p) => p[3] === idx);
      if (!photos.length) continue;
      albums.push({
        ...event,
        lat: photos[0][2],
        lng: photos[0][1],
        city: null,
        country: null,
        cover: null,
        photoCount: photos.length,
        photos: photos.slice(0, 9).map((p) => [p[0], p[4], p[5], p[6]]),
      });
    }
    return { ...rawData, albums };
  }, [rawData]);
  const [viewMode, setViewMode] = useState<ViewMode>(
    params.album && !params.photo ? "events" : "photos",
  );
  /** The album whose card is up. */
  const [albumId, setAlbumId] = useState<string | null>(null);
  const { user } = useAuth();
  /** The photos you're flicking through, nearest first. */
  const [queue, setQueue] = useState<string[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const [failed, setFailed] = useState(false);
  const fetching = useRef<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const mapRef = useRef<MapRef | null>(null);
  const positionedTarget = useRef<string | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());

  const { lat: urlLat, lng: urlLng, zoom: urlZoom } = params;

  useEffect(() => {
    if (initialData !== null) {
      setData(initialData);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { getMapPoints } = await import("@/features/map/actions");
        const result = await getMapPoints();
        if (!cancelled && result.success) setData(result.data);
      } catch (error) {
        logger.error("Error fetching map data:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialData]);

  const photoById = useMemo(() => {
    const m = new Map<string, number>();
    data.photos.forEach((p, i) => {
      m.set(p[0], i);
    });
    return m;
  }, [data.photos]);
  const albumById = useMemo(() => {
    const m = new Map<string, MapAlbum>();
    for (const a of data.albums) m.set(a.id, a);
    return m;
  }, [data.albums]);
  const initialPhoto = data.photos.find((p) => p[0] === params.photo);
  const initialAlbum = data.albums.find((a) => a.slug === params.album);
  const initialCenter = initialPhoto
    ? [initialPhoto[1], initialPhoto[2]]
    : initialAlbum
      ? [initialAlbum.lng, initialAlbum.lat]
      : [0, 20];

  // GeoJSON is built once per dataset/mode, never per frame.
  const geojson = useMemo<FeatureCollection<Point>>(() => {
    if (viewMode === "photos") {
      return {
        type: "FeatureCollection",
        features: data.photos.map((p, i) => ({
          type: "Feature",
          properties: { k: "p", id: p[0], i },
          geometry: { type: "Point", coordinates: [p[1], p[2]] },
        })),
      };
    }
    return {
      type: "FeatureCollection",
      features: data.albums.map((a, i) => ({
        type: "Feature",
        properties: { k: "a", id: a.id, i },
        geometry: { type: "Point", coordinates: [a.lng, a.lat] },
      })),
    };
  }, [viewMode, data.photos, data.albums]);

  // Photos that came along from the last page land on their pins; on the way
  // out they leave from them.
  const arrived = useRef(false);
  const comeDown = useCallback(
    (map: MlMap) => {
      if (arrived.current) return;
      arrived.current = true;
      const box = map.getContainer().getBoundingClientRect();
      settle((id) => {
        const photo = data.photos[photoById.get(id) ?? -1];
        if (!photo) return null;
        const at = map.project([photo[1], photo[2]]);
        return { x: box.left + at.x, y: box.top + at.y };
      });
    },
    [data.photos, photoById],
  );
  const pinned = useRef(new Map<string, string | null>());
  useLayoutEffect(() => {
    const markers = markersRef.current;
    const photos = pinned.current;
    return () =>
      leaveFrom(
        [...markers].map(([key, marker]) => ({
          photo: photos.get(key) ?? null,
          element: marker.getElement(),
        })),
      );
  }, []);

  const latest = useRef({ data, viewMode, albumById });
  latest.current = { data, viewMode, albumById };

  // Select URL targets independently from camera coordinates, which win when supplied.
  useEffect(() => {
    if (!mapReady || loading) return;
    const targetKey = JSON.stringify(params);
    if (positionedTarget.current === targetKey) return;
    const map = mapRef.current;
    if (!map) return;
    const photo = data.photos.find((p) => p[0] === params.photo);
    const album = data.albums.find((a) => a.slug === params.album);
    setAlbumId(photo ? null : (album?.id ?? null));
    if (photo) setViewMode("photos");
    else if (album) setViewMode("events");
    positionedTarget.current = targetKey;
    if (urlLat !== undefined && urlLng !== undefined) {
      map.flyTo({
        center: [urlLng, urlLat],
        zoom: urlZoom ?? 15,
        duration: 0,
      });
      return;
    }
    if (photo) {
      map.flyTo({
        center: [photo[1], photo[2]],
        zoom: urlZoom ?? CLUSTER_UNTIL + 0.5,
        duration: 0,
      });
      return;
    }
    const albumPhotos = album
      ? data.photos.filter((p) => data.events[p[3]]?.id === album.id)
      : [];
    if (album && albumPhotos.length === 0) {
      map.flyTo({
        center: [album.lng, album.lat],
        zoom: urlZoom ?? 13,
        duration: 0,
      });
      return;
    }
    const coords = album
      ? albumPhotos.map((p) => [p[1], p[2]])
      : [
          ...data.photos.map((p) => [p[1], p[2]]),
          ...data.albums.map((a) => [a.lng, a.lat]),
        ];
    if (coords.length === 0) return;
    let w = 180;
    let s = 90;
    let e = -180;
    let n = -90;
    for (const [lng, lat] of coords) {
      if (lng < w) w = lng;
      if (lng > e) e = lng;
      if (lat < s) s = lat;
      if (lat > n) n = lat;
    }
    map.fitBounds(
      [
        [w, s],
        [e, n],
      ],
      { padding: 70, maxZoom: urlZoom ?? (album ? 13 : 12), duration: 0 },
    );
  }, [mapReady, loading, params, data, urlLat, urlLng, urlZoom]);

  const clearMarkers = useCallback(() => {
    for (const m of markersRef.current.values()) m.remove();
    markersRef.current.clear();
  }, []);

  // ---- looking at photos -------------------------------------------------
  /** Opens a photo right out of the pin you tapped. */
  const look = useCallback(async (ids: string[], pin: Element | null) => {
    const first = ids[0];
    if (!first || fetching.current) return;
    fetching.current = first;
    setAlbumId(null);
    setFailed(false);
    pin?.setAttribute("data-busy", "");
    try {
      const got = await getLibraryItems(ids.slice(0, BATCH));
      if (!got.length) {
        setFailed(true);
        return;
      }
      const print = pin?.isConnected
        ? [...pin.querySelectorAll(".map-print")].pop()
        : null;
      setOrigin(print?.getBoundingClientRect() ?? null);
      setQueue(ids);
      setItems(got);
      setOpenId(got[0].id);
    } catch (error) {
      logger.error("Couldn't open that photo:", error);
      setFailed(true);
    } finally {
      pin?.removeAttribute("data-busy");
      fetching.current = null;
    }
  }, []);
  /** "Next" is the next closest photo, so you wander across the map. */
  const lookFrom = useCallback(
    (id: string, pin: Element | null) => {
      const from = data.photos[photoById.get(id) ?? -1];
      if (!from) return;
      const squash = Math.cos((from[2] * Math.PI) / 180);
      const far = (p: MapPoints["photos"][number]) =>
        ((p[1] - from[1]) * squash) ** 2 + (p[2] - from[2]) ** 2;
      const near = data.photos
        .filter((p) => p[0] !== id)
        .map((p) => ({ id: p[0], far: far(p) }))
        .sort((a, b) => a.far - b.far)
        .map((p) => p.id);
      void look([id, ...near], pin);
    },
    [data.photos, photoById, look],
  );
  const more = useCallback(async () => {
    const next = queue.slice(
      items.length ? queue.indexOf(items[items.length - 1].id) + 1 : 0,
    );
    if (!next.length || fetching.current) return;
    fetching.current = next[0];
    try {
      const got = await getLibraryItems(next.slice(0, BATCH));
      setItems((now) => [...now, ...got]);
    } catch (error) {
      logger.error("Couldn't load more photos:", error);
    } finally {
      fetching.current = null;
    }
  }, [queue, items]);
  // The map follows along underneath, so a photo always lands where it was
  // taken.
  useEffect(() => {
    const photo = openId ? data.photos[photoById.get(openId) ?? -1] : null;
    const map = mapRef.current?.getMap();
    if (!photo || !map) return;
    const timer = setTimeout(() => {
      const at = map.project([photo[1], photo[2]]);
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      const away = at.x < 60 || at.y < 90 || at.x > w - 60 || at.y > h - 60;
      if (away) map.jumpTo({ center: [photo[1], photo[2]] });
    }, 180);
    return () => clearTimeout(timer);
  }, [openId, data.photos, photoById]);
  /** Its own pin, or the pile it's in. */
  const pinOf = useCallback(
    (id: string) => {
      const own = markersRef.current.get(`photos:${id}`);
      const map = mapRef.current;
      const photo = data.photos[photoById.get(id) ?? -1];
      let best = own ?? null;
      if (!best && map && photo) {
        const at = map.project([photo[1], photo[2]]);
        let least = 70;
        for (const marker of markersRef.current.values()) {
          const spot = map.project(marker.getLngLat());
          const gap = Math.hypot(spot.x - at.x, spot.y - at.y);
          if (gap < least) {
            least = gap;
            best = marker;
          }
        }
      }
      return (
        [
          ...(best?.getElement().querySelectorAll<HTMLElement>(".map-print") ??
            []),
        ].pop() ?? null
      );
    },
    [data.photos, photoById],
  );

  /** Zoom into a pile, or open it when its photos are in the same spot. */
  const openPile = useCallback(
    async (
      map: MlMap,
      cluster: number,
      count: number,
      center: [number, number],
      pin: Element | null,
    ) => {
      const source = map.getSource("map-points") as GeoJSONSource | undefined;
      if (!source) return;
      try {
        const zoom = await source.getClusterExpansionZoom(cluster);
        if (zoom <= CLUSTER_UNTIL || latest.current.viewMode !== "photos") {
          map.easeTo({
            center,
            zoom: Math.min(zoom + 0.5, 20),
            duration: PAN[jiggle()],
          });
          return;
        }
        const leaves = await source.getClusterLeaves(
          cluster,
          Math.min(count, 500),
          0,
        );
        const ids = leaves.map((leaf) => String(leaf.properties?.id));
        // The print on top is the one you tapped.
        const top = pin
          ?.querySelector<HTMLImageElement>(".map-print:last-of-type")
          ?.src.match(/media\/([^/]+)/)?.[1];
        await look(
          top && ids.includes(top)
            ? [top, ...ids.filter((id) => id !== top)]
            : ids,
          pin,
        );
      } catch (error) {
        logger.error("Couldn't open that pile:", error);
      }
    },
    [look],
  );
  const showAlbum = useCallback((map: MlMap, album: MapAlbum) => {
    setAlbumId(album.id);
    // Clear of the card that comes up at the bottom.
    map.easeTo({
      center: [album.lng, album.lat],
      offset: [0, -Math.min(150, map.getContainer().clientHeight / 5)],
      duration: PAN[jiggle()],
    });
  }, []);
  const act = useRef({ lookFrom, openPile, showAlbum });
  act.current = { lookFrom, openPile, showAlbum };

  const syncMarkers = useCallback((map: MlMap) => {
    if (!map.getLayer("map-points")) return;
    const { data: d, viewMode: mode, albumById: albums } = latest.current;
    const rendered = map.queryRenderedFeatures({
      layers: ["map-clusters", "map-points"],
    });
    const c = map.getCenter();
    const seen = new Map<
      string,
      {
        id: string;
        i: number;
        dist: number;
        cluster: boolean;
        last: number;
        count: number;
        coords: [number, number];
      }
    >();
    for (const f of rendered) {
      const cluster = Boolean(f.properties?.cluster);
      const id = cluster
        ? `cluster:${f.properties?.cluster_id}`
        : (f.properties?.id as string | undefined);
      const i = (cluster ? f.properties?.first : f.properties?.i) as
        | number
        | undefined;
      if (id === undefined || i === undefined || seen.has(id)) continue;
      const [lng, lat] = (f.geometry as Point).coordinates;
      seen.set(id, {
        id,
        i,
        cluster,
        last: Number(f.properties?.last ?? i),
        count: Number(f.properties?.point_count ?? 1),
        coords: [lng, lat],
        dist: (lng - c.lng) ** 2 + (lat - c.lat) ** 2,
      });
    }
    const wanted = [...seen.values()]
      .sort((a, b) => a.dist - b.dist)
      .slice(0, MAX_HTML_MARKERS);
    const wantedKeys = new Set(wanted.map((w) => `${mode}:${w.id}`));
    for (const [key, marker] of markersRef.current) {
      if (!wantedKeys.has(key)) {
        marker.remove();
        markersRef.current.delete(key);
      }
    }
    for (const w of wanted) {
      const key = `${mode}:${w.id}`;
      if (markersRef.current.has(key)) continue;
      pinned.current.set(
        key,
        (mode === "photos"
          ? d.photos[w.i]?.[0]
          : d.albums[w.i]?.photos[0]?.[0]) ?? null,
      );
      let el: HTMLElement;
      let lngLat: [number, number];
      let anchor: "bottom" | "center";
      let press: () => void;
      if (w.cluster) {
        const indices = [...new Set([w.i, w.last])];
        const urls =
          mode === "photos"
            ? indices.flatMap((i) => {
                const p = d.photos[i];
                return p ? [thumbUrl(p[0], p[4])] : [];
              })
            : indices.flatMap((i) => {
                const a = d.albums[i];
                return a
                  ? a.photos.slice(0, 2).map((p) => thumbUrl(p[0], p[1]))
                  : [];
              });
        el = makeStack(urls, w.count, "Cluster");
        el.setAttribute(
          "aria-label",
          `Zoom into ${w.count} ${mode === "photos" ? "photos" : "albums"}`,
        );
        const pile = el;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          void act.current.openPile(
            map,
            Number(w.id.slice(8)),
            w.count,
            w.coords,
            pile,
          );
        });
        markersRef.current.set(
          key,
          new Marker({ element: el, anchor: "center" })
            .setLngLat(w.coords)
            .addTo(map),
        );
        continue;
      } else if (mode === "photos") {
        const p = d.photos[w.i];
        if (!p || p[0] !== w.id) continue;
        el = makeThumb(thumbUrl(p[0], p[4]), p[5] === 1, 50);
        lngLat = [p[1], p[2]];
        anchor = "bottom";
        const pin = el;
        press = () => act.current.lookFrom(p[0], pin);
      } else {
        const a = albums.get(w.id);
        if (!a) continue;
        el = makeAlbumThumb(a);
        lngLat = [a.lng, a.lat];
        anchor = "center";
        press = () => act.current.showAlbum(map, a);
      }
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        press();
      });
      markersRef.current.set(
        key,
        new Marker({ element: el, anchor }).setLngLat(lngLat).addTo(map),
      );
    }
  }, []);

  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    const onIdle = () => {
      syncMarkers(map);
      comeDown(map);
    };
    // Pins hang from the map: drag it and they swing behind.
    let from = map.getCenter();
    let hang: ReturnType<typeof setTimeout>;
    const onMove = () => {
      if (!wobbly()) return;
      const before = map.project(from);
      const middle = map.project(map.getCenter());
      const swing = Math.max(-26, Math.min(26, (middle.x - before.x) * 0.9));
      from = map.getCenter();
      const style = map.getContainer().style;
      style.setProperty("--swing", `${swing.toFixed(1)}deg`);
      clearTimeout(hang);
      hang = setTimeout(() => style.setProperty("--swing", "0deg"), 60);
    };
    map.on("idle", onIdle);
    map.on("move", onMove);
    return () => {
      clearTimeout(hang);
      map.off("idle", onIdle);
      map.off("move", onMove);
    };
  }, [mapReady, syncMarkers, comeDown]);

  // Dataset / mode switch and unmount: drop stale markers immediately.
  // viewMode and data are the trigger. clearMarkers only reads a ref, so the
  // linter would drop them and leave the previous mode's pins up.
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear is keyed by mode and dataset, not by values the cleanup reads
  useEffect(() => {
    clearMarkers();
    return clearMarkers;
  }, [viewMode, data, clearMarkers]);

  const onMapClick = useCallback(async (e: MapLayerMouseEvent) => {
    const target = e.originalEvent.target;
    if (target instanceof Element && target.closest(".maplibregl-marker")) {
      return;
    }
    const feature = e.features?.[0];
    const map = e.target;
    setAlbumId(null);
    if (!feature) return;
    // Past the first few dozen pins there are only dots.
    if (feature.properties?.cluster) {
      void act.current.openPile(
        map,
        feature.properties.cluster_id as number,
        Number(feature.properties.point_count ?? 1),
        (feature.geometry as Point).coordinates as [number, number],
        null,
      );
      return;
    }
    const id = feature.properties?.id as string;
    if (feature.properties?.k !== "a") {
      act.current.lookFrom(id, null);
      return;
    }
    const album = latest.current.albumById.get(id);
    if (album) act.current.showAlbum(map, album);
  }, []);

  const setCursor = useCallback((e: MapLayerMouseEvent, value: string) => {
    e.target.getCanvas().style.cursor = value;
  }, []);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas text-sm text-ink-3">
        <LoadingSpinner label="Loading map…" />
      </div>
    );
  }
  if (data.photos.length === 0 && data.albums.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas">
        <EmptyState
          title="Nothing on the map yet"
          description="Photos show up here when they know where they were taken."
        />
      </div>
    );
  }

  const album = albumId ? albumById.get(albumId) : undefined;

  return (
    <div className="relative z-0 h-full w-full">
      <MapLibreMap
        ref={mapRef}
        reuseMaps
        initialViewState={{
          longitude: urlLng ?? initialCenter[0],
          latitude: urlLat ?? initialCenter[1],
          zoom:
            urlZoom ??
            (initialPhoto ? CLUSTER_UNTIL + 0.5 : initialAlbum ? 13 : 2),
        }}
        mapStyle={OPENFREEMAP_DARK_STYLE_URL}
        maxZoom={20}
        fadeDuration={0}
        renderWorldCopies={false}
        trackResize
        cooperativeGestures={false}
        pixelRatio={Math.min(
          typeof window === "undefined" ? 1 : window.devicePixelRatio,
          2,
        )}
        attributionControl={{ compact: false }}
        interactiveLayerIds={["map-clusters", "map-points"]}
        style={{
          height: "100%",
          width: "100%",
          background: "#141414",
          zIndex: 0,
        }}
        onLoad={() => setMapReady(true)}
        onClick={onMapClick}
        onMouseEnter={(e) => setCursor(e, "pointer")}
        onMouseLeave={(e) => setCursor(e, "")}
      >
        <NavigationControl position="top-right" showCompass={false} />

        <Source
          id="map-points"
          type="geojson"
          data={geojson}
          cluster
          clusterRadius={50}
          clusterMaxZoom={CLUSTER_UNTIL}
          clusterProperties={CLUSTER_PROPERTIES}
        >
          <Layer {...CLUSTER_LAYER} />
          <Layer {...CLUSTER_COUNT_LAYER} />
          <Layer {...POINT_LAYER} />
        </Source>
      </MapLibreMap>

      <div className="absolute left-3 top-3 z-10 sm:left-4">
        <Segmented
          value={viewMode}
          onChange={(mode) => {
            setAlbumId(null);
            setViewMode(mode);
          }}
          options={[
            { value: "photos", label: "Photos" },
            { value: "events", label: "Albums" },
          ]}
        />
      </div>

      {failed ? (
        <p
          role="alert"
          className="animate-pop absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-raised px-4 py-2 text-sm font-semibold"
        >
          Couldn't open that one.
        </p>
      ) : null}

      {album ? (
        <div
          key={album.id}
          className="album-card absolute inset-x-3 bottom-3 z-10 mx-auto max-w-md rounded-[24px] bg-surface p-3 shadow-2xl sm:bottom-8"
        >
          <div className="flex items-start gap-2 pb-3 pl-2">
            <div className="min-w-0 flex-1 pt-1">
              <h2 className="lettering truncate text-2xl leading-tight">
                {album.name}
              </h2>
              <p className="truncate text-sm text-ink-2">
                {[
                  `${album.photoCount} ${album.photoCount === 1 ? "photo" : "photos"}`,
                  album.city,
                  album.country,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            <IconButton label="Close" onClick={() => setAlbumId(null)}>
              <IconX size={20} stroke={2.75} />
            </IconButton>
          </div>
          <Link
            prefetch={false}
            href={`/events/${album.slug}`}
            className="group block"
          >
            <span className="grid grid-cols-4 gap-1 overflow-hidden rounded-xl">
              {album.photos.slice(0, 4).map((p) => (
                <img
                  key={p[0]}
                  src={thumbUrl(p[0], p[1])}
                  alt=""
                  className="aspect-square w-full bg-raised object-cover"
                />
              ))}
            </span>
            <span className="mt-2 flex h-11 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-outline group-hover:bg-white">
              Open album
            </span>
          </Link>
        </div>
      ) : null}

      {openId && items.length ? (
        <Lightbox
          items={items}
          currentId={openId}
          origin={origin}
          getThumb={pinOf}
          onChange={setOpenId}
          onClose={() => {
            setOpenId(null);
            setOrigin(null);
          }}
          onNearEnd={more}
          onGhost={() => {}}
          viewer={user ? { id: user.id, isAdmin: user.isGlobalAdmin } : null}
          onDeleted={(id) => {
            setItems((now) => now.filter((item) => item.id !== id));
            setQueue((now) => now.filter((one) => one !== id));
            setData((now) => ({
              ...now,
              photos: now.photos.filter((p) => p[0] !== id),
            }));
          }}
          onPatched={(id, patch) =>
            setItems((now) =>
              now.map((item) =>
                item.id === id ? { ...item, ...patch } : item,
              ),
            )
          }
        />
      ) : null}
    </div>
  );
}
