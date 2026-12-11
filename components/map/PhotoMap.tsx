"use client";
import { IconMapPin, IconPlayerPlayFilled } from "@tabler/icons-react";
import type { FeatureCollection, Point } from "geojson";
import { type GeoJSONSource, Marker, type Map as MlMap } from "maplibre-gl";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MapLibreMap, {
  Layer,
  type LayerProps,
  type MapLayerMouseEvent,
  type MapRef,
  NavigationControl,
  Popup,
  Source,
} from "react-map-gl/maplibre";
import type { MapAlbum, MapPoints } from "@/app/actions/map";
import { Segmented } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";
import { OPENFREEMAP_DARK_STYLE_URL } from "@/lib/constants";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/lib/maplibre-worker";

type ViewMode = "photos" | "events";
type Selected = { type: "photo" | "event"; id: string } | null;
export type MapParams = {
  album?: string;
  photo?: string;
  lat?: number;
  lng?: number;
  zoom?: number;
};

const MAX_HTML_MARKERS = 40;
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
    "circle-color": "#27272a",
    "circle-stroke-color": "#ffffff",
    "circle-stroke-width": 2,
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
  paint: { "text-color": "#ffffff" },
};
const POINT_LAYER: LayerProps = {
  id: "map-points",
  type: "circle",
  source: "map-points",
  filter: ["!", ["has", "point_count"]],
  paint: {
    "circle-color": "#dc2626",
    "circle-stroke-color": "#ffffff",
    "circle-stroke-width": 1,
    "circle-radius": 5,
  },
};

function makeThumb(url: string, video: boolean, size: number) {
  const wrap = document.createElement("button");
  wrap.type = "button";
  wrap.className =
    "rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink";
  wrap.setAttribute("aria-label", video ? "Open video" : "Open photo");
  wrap.style.cursor = "pointer";
  const inner = document.createElement("div");
  inner.className = "photo-marker";
  inner.style.cssText = `width:${size}px;height:${size}px;border-radius:8px;overflow:hidden;position:relative;background:var(--color-raised);border:2px solid var(--color-ink);box-shadow:0 2px 8px rgba(0,0,0,.5)`;
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;
  img.style.cssText = "width:100%;height:100%;object-fit:cover;display:block";
  inner.appendChild(img);
  if (video) {
    const badge = document.createElement("div");
    badge.style.cssText =
      "position:absolute;right:3px;bottom:3px;width:16px;height:16px;border-radius:50%;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center";
    badge.innerHTML =
      '<svg width="8" height="8" fill="#fff" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
    inner.appendChild(badge);
  }
  wrap.appendChild(inner);
  return wrap;
}

function makeAlbumThumb(album: MapAlbum) {
  return makeStack(
    album.photos.slice(0, 3).map((p) => thumbUrl(p[0], p[1])),
    album.photoCount,
    album.name,
  );
}

function makeStack(urls: string[], count: number, label: string) {
  const wrap = document.createElement("button");
  wrap.type = "button";
  wrap.className =
    "relative flex min-h-11 cursor-pointer flex-col items-center rounded-md text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink";
  wrap.setAttribute("aria-label", `${label}, ${count} photos`);
  const tiles = document.createElement("span");
  tiles.className = "relative block h-14 w-16";
  for (const [i, url] of urls.slice(0, 3).reverse().entries()) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.draggable = false;
    img.className =
      "absolute h-12 w-12 rounded-md border-2 border-ink bg-raised object-cover shadow-md";
    img.style.left = `${i * 5}px`;
    img.style.top = `${i * 3}px`;
    img.style.rotate = `${(i - 1) * 7}deg`;
    tiles.appendChild(img);
  }
  const badge = document.createElement("span");
  badge.className =
    "absolute right-0 bottom-0 rounded border border-line bg-surface px-1.5 text-xs font-medium tabular-nums text-ink";
  badge.textContent = String(count);
  tiles.appendChild(badge);
  wrap.appendChild(tiles);
  if (label !== "Cluster") {
    const caption = document.createElement("span");
    caption.className =
      "mt-1 max-w-36 truncate rounded border border-line bg-surface px-2 py-1 text-xs font-medium text-ink";
    caption.textContent = label;
    wrap.appendChild(caption);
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
  const [selected, setSelected] = useState<Selected>(null);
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
        const { getMapPoints } = await import("@/app/actions/map");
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
    setSelected(
      photo
        ? { type: "photo", id: photo[0] }
        : album
          ? { type: "event", id: album.id }
          : null,
    );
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
        zoom: urlZoom ?? 16,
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
      let el: HTMLElement;
      let lngLat: [number, number];
      let anchor: "bottom" | "center";
      let sel: Selected;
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
        el.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          const source = map.getSource("map-points") as
            | GeoJSONSource
            | undefined;
          if (!source) return;
          try {
            const zoom = await source.getClusterExpansionZoom(
              Number(w.id.slice(8)),
            );
            map.easeTo({
              center: w.coords,
              zoom: Math.min(zoom + 0.5, 20),
              duration: 300,
            });
          } catch (error) {
            logger.error("Cluster expansion failed:", error);
          }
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
        el = makeThumb(thumbUrl(p[0], p[4]), p[5] === 1, 48);
        lngLat = [p[1], p[2]];
        anchor = "bottom";
        sel = { type: "photo", id: p[0] };
      } else {
        const a = albums.get(w.id);
        if (!a) continue;
        el = makeAlbumThumb(a);
        lngLat = [a.lng, a.lat];
        anchor = "center";
        sel = { type: "event", id: a.id };
      }
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSelected(sel);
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
    const onIdle = () => syncMarkers(map);
    map.on("idle", onIdle);
    return () => {
      map.off("idle", onIdle);
    };
  }, [mapReady, syncMarkers]);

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
    if (
      target instanceof Element &&
      target.closest(".maplibregl-marker, .maplibregl-popup")
    ) {
      return;
    }
    const feature = e.features?.[0];
    const map = e.target;
    if (!feature) {
      setSelected(null);
      return;
    }
    const coords = (feature.geometry as Point).coordinates as [number, number];
    if (feature.properties?.cluster) {
      setSelected(null);
      const source = map.getSource("map-points") as GeoJSONSource | undefined;
      if (!source) return;
      try {
        const zoom = await source.getClusterExpansionZoom(
          feature.properties.cluster_id as number,
        );
        map.easeTo({
          center: coords,
          zoom: Math.min(zoom + 0.5, 20),
          duration: 300,
        });
      } catch (error) {
        logger.error("Cluster expansion failed:", error);
      }
      return;
    }
    const id = feature.properties?.id as string;
    setSelected({
      type: feature.properties?.k === "a" ? "event" : "photo",
      id,
    });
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
        <div className="max-w-sm px-6 text-center">
          <IconMapPin
            size={28}
            stroke={1.5}
            className="mx-auto mb-3 text-ink-3"
          />
          <p className="text-base font-medium text-ink">
            No photos with a location yet
          </p>
          <p className="mt-1.5 text-sm text-ink-2">
            Photos with GPS data and albums with a location appear here.
          </p>
        </div>
      </div>
    );
  }

  const selPhotoIdx =
    selected?.type === "photo" ? photoById.get(selected.id) : undefined;
  const selPhoto =
    selPhotoIdx !== undefined ? data.photos[selPhotoIdx] : undefined;
  const selAlbum =
    selected?.type === "event" ? albumById.get(selected.id) : undefined;

  return (
    <div className="relative z-0 h-full w-full">
      <MapLibreMap
        ref={mapRef}
        reuseMaps
        initialViewState={{
          longitude: urlLng ?? initialCenter[0],
          latitude: urlLat ?? initialCenter[1],
          zoom: urlZoom ?? (initialPhoto ? 16 : initialAlbum ? 13 : 2),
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
          background: "#0c0c0d",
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
          clusterMaxZoom={14}
          clusterProperties={CLUSTER_PROPERTIES}
        >
          <Layer {...CLUSTER_LAYER} />
          <Layer {...CLUSTER_COUNT_LAYER} />
          <Layer {...POINT_LAYER} />
        </Source>

        {selPhoto && selected?.type === "photo" && (
          <Popup
            key={`photo-${selPhoto[0]}`}
            longitude={selPhoto[1]}
            latitude={selPhoto[2]}
            offset={30}
            closeOnClick={false}
            onClose={() => setSelected(null)}
            maxWidth="250px"
          >
            <div className="min-w-45 sm:min-w-50">
              <div className="relative mb-2 overflow-hidden rounded-lg">
                <Image
                  src={thumbUrl(selPhoto[0], selPhoto[4])}
                  alt={selPhoto[6]}
                  width={200}
                  height={150}
                  unoptimized
                  className="h-auto w-full"
                />
                {selPhoto[5] === 1 && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <IconPlayerPlayFilled size={28} className="text-white" />
                  </div>
                )}
              </div>
              <p className="mb-1 truncate text-xs font-medium sm:text-sm">
                {selPhoto[6]}
              </p>
              <p className="mb-2 text-[10px] text-ink-2 sm:text-xs">
                {selPhoto[5] === 1 ? "Video" : "Photo"}
              </p>
              <Link
                prefetch={false}
                href={`/events/${data.events[selPhoto[3]]?.slug}?photo=${selPhoto[0]}`}
                className="inline-block text-[10px] font-medium sm:text-xs"
              >
                Open in {data.events[selPhoto[3]]?.name} →
              </Link>
            </div>
          </Popup>
        )}

        {selAlbum && (
          <Popup
            key={`event-${selAlbum.id}`}
            longitude={selAlbum.lng}
            latitude={selAlbum.lat}
            offset={30}
            closeOnClick={false}
            onClose={() => setSelected(null)}
            maxWidth="280px"
          >
            <div className="min-w-60 sm:min-w-70">
              <p className="mb-2 truncate text-sm font-semibold sm:text-base">
                {selAlbum.name}
              </p>
              {selAlbum.city && selAlbum.country && (
                <p className="mb-2 flex items-center gap-1 text-[10px] text-ink-2 sm:mb-3 sm:text-xs">
                  <IconMapPin size={12} className="shrink-0" />
                  <span className="truncate">
                    {selAlbum.city}, {selAlbum.country}
                  </span>
                </p>
              )}
              <div className="mb-2 grid max-h-37.5 grid-cols-3 gap-1 overflow-hidden sm:mb-3 sm:max-h-45">
                {selAlbum.photos.map((p) => (
                  <div
                    key={p[0]}
                    className="relative aspect-square overflow-hidden rounded-lg bg-raised"
                  >
                    <Image
                      src={thumbUrl(p[0], p[1])}
                      alt={p[3]}
                      fill
                      unoptimized
                      sizes="200px"
                      className="object-cover"
                    />
                    {p[2] === 1 && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="rounded-full bg-black/60 p-1">
                          <IconPlayerPlayFilled
                            size={10}
                            className="text-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mb-1 text-[10px] text-ink-2 sm:mb-2 sm:text-xs">
                {selAlbum.photoCount}{" "}
                {selAlbum.photoCount === 1 ? "photo" : "photos"}
              </div>
              <Link
                prefetch={false}
                href={`/events/${selAlbum.slug}`}
                className="inline-block text-[10px] font-medium sm:text-xs"
              >
                Open album →
              </Link>
            </div>
          </Popup>
        )}
      </MapLibreMap>

      <div className="absolute bottom-4 left-4 z-10">
        <Segmented
          value={viewMode}
          onChange={(mode) => {
            setSelected(null);
            setViewMode(mode);
          }}
          options={[
            { value: "photos", label: "Photos" },
            { value: "events", label: "Albums" },
          ]}
        />
      </div>
    </div>
  );
}
