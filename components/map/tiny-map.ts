import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

/**
 * A still picture of a small piece of map, drawn from the same tiles as the
 * big one. The big one needs its whole engine and the graphics card for that;
 * this is a few hundred lines on a canvas.
 */
export type TinyMapRequest = {
  key: string;
  lat: number;
  lng: number;
  zoom: number;
  width: number;
  height: number;
  /** Device pixels per pixel. */
  dpr: number;
};

const TILES = "https://tiles.openfreemap.org/planet";
const SIZE = 512;
const MAX_ZOOM = 14;

let template: Promise<string> | null = null;
function tileUrl() {
  template ??= fetch(TILES)
    .then((response) => response.json())
    .then((json: { tiles: string[] }) => json.tiles[0])
    .catch((error) => {
      template = null;
      throw error;
    });
  return template;
}

const tiles = new Map<string, Promise<VectorTile | null>>();
function tile(url: string) {
  let found = tiles.get(url);
  if (!found) {
    found = fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Tile ${response.status}`);
        return new VectorTile(new PbfReader(await response.arrayBuffer()));
      })
      .catch(() => {
        tiles.delete(url);
        return null;
      });
    tiles.set(url, found);
    if (tiles.size > 12) tiles.delete(tiles.keys().next().value as string);
  }
  return found;
}

const LAND = "#242424";
const GREEN = "#262b25";
const WATER = "#131a1e";
const LABEL = "#cfcabb";
/** Widths at zoom 12; everything grows with the zoom. */
const ROADS: Record<string, { width: number; color: string; order: number }> = {
  motorway: { width: 2.6, color: "#6a675f", order: 4 },
  trunk: { width: 2.2, color: "#5c5a54", order: 3 },
  primary: { width: 1.8, color: "#514f4b", order: 2 },
  secondary: { width: 1.3, color: "#454442", order: 1 },
  tertiary: { width: 1, color: "#3d3c3b", order: 0 },
  minor: { width: 0.7, color: "#353535", order: -1 },
};
const PLACES = ["city", "town", "village", "suburb", "quarter"];

type Place = { x: number; y: number; name: string; rank: number };

export async function drawTinyMap(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  { lat, lng, zoom, width, height, dpr }: TinyMapRequest,
) {
  const url = await tileUrl();
  const z = Math.min(MAX_ZOOM, Math.floor(zoom));
  const size = SIZE * 2 ** (zoom - z);
  const n = 2 ** z;
  const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  const cx = ((lng + 180) / 360) * n;
  const cy = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
  const left = cx * size - width / 2;
  const top = cy * size - height / 2;
  const wanted: Promise<{
    x: number;
    y: number;
    tile: VectorTile | null;
  }>[] = [];
  for (let x = Math.floor(left / size); x * size < left + width; x++) {
    for (let y = Math.floor(top / size); y * size < top + height; y++) {
      if (y < 0 || y >= n) continue;
      const path = url
        .replace("{z}", String(z))
        .replace("{x}", String(((x % n) + n) % n))
        .replace("{y}", String(y));
      wanted.push(tile(path).then((data) => ({ x, y, tile: data })));
    }
  }
  const parts = (await Promise.all(wanted)).filter((part) => part.tile);
  if (!parts.length) throw new Error("No map here");

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = LAND;
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const places: Place[] = [];
  const roads = new Map<string, Path2D>();
  const waterways = new Path2D();
  const grow = 2 ** ((zoom - 12) * 0.6);

  for (const part of parts) {
    const ox = part.x * size - left;
    const oy = part.y * size - top;
    const layer = (name: string) => part.tile?.layers[name];
    const trace = (
      path: Path2D,
      rings: { x: number; y: number }[][],
      scale: number,
      close: boolean,
    ) => {
      for (const ring of rings) {
        // Most of a tile is outside such a small window.
        let near = false;
        let lowX = Infinity;
        let lowY = Infinity;
        let highX = -Infinity;
        let highY = -Infinity;
        for (const { x, y } of ring) {
          if (x < lowX) lowX = x;
          if (x > highX) highX = x;
          if (y < lowY) lowY = y;
          if (y > highY) highY = y;
        }
        near =
          ox + highX * scale > -4 &&
          ox + lowX * scale < width + 4 &&
          oy + highY * scale > -4 &&
          oy + lowY * scale < height + 4;
        if (!near) continue;
        let px = 0;
        let py = 0;
        ring.forEach((point, i) => {
          const x = ox + point.x * scale;
          const y = oy + point.y * scale;
          if (i === 0) path.moveTo(x, y);
          // Bends smaller than half a pixel can't be seen.
          else if (
            i < ring.length - 1 &&
            Math.abs(x - px) + Math.abs(y - py) < 0.6
          )
            return;
          else path.lineTo(x, y);
          px = x;
          py = y;
        });
        if (close) path.closePath();
      }
    };
    const fill = (
      name: string,
      color: string,
      keep?: (properties: Record<string, unknown>) => boolean,
    ) => {
      const from = layer(name);
      if (!from) return;
      const path = new Path2D();
      for (let i = 0; i < from.length; i++) {
        const feature = from.feature(i);
        if (feature.type !== 3 || (keep && !keep(feature.properties))) continue;
        trace(path, feature.loadGeometry(), size / from.extent, true);
      }
      ctx.save();
      // Tiles overlap a little at their edges.
      ctx.beginPath();
      ctx.rect(ox, oy, size, size);
      ctx.clip();
      ctx.fillStyle = color;
      ctx.fill(path, "evenodd");
      ctx.restore();
    };
    fill("landcover", GREEN, (p) => p.class === "wood" || p.class === "grass");
    fill("park", GREEN);
    fill("water", WATER);

    const streams = layer("waterway");
    for (let i = 0; streams && i < streams.length; i++) {
      const feature = streams.feature(i);
      trace(waterways, feature.loadGeometry(), size / streams.extent, false);
    }
    const lines = layer("transportation");
    for (let i = 0; lines && i < lines.length; i++) {
      const feature = lines.feature(i);
      const kind = String(feature.properties.class);
      if (feature.type !== 2 || !ROADS[kind]) continue;
      if (feature.properties.brunnel === "tunnel") continue;
      let path = roads.get(kind);
      if (!path) {
        path = new Path2D();
        roads.set(kind, path);
      }
      trace(path, feature.loadGeometry(), size / lines.extent, false);
    }
    const names = layer("place");
    for (let i = 0; names && i < names.length; i++) {
      const { properties, ...feature } = names.feature(i);
      const kind = PLACES.indexOf(String(properties.class));
      if (kind < 0) continue;
      const point = names.feature(i).loadGeometry()[0]?.[0];
      const name = properties["name:en"] || properties["name:latin"];
      if (!point || !name || feature.type !== 1) continue;
      places.push({
        x: ox + (point.x * size) / names.extent,
        y: oy + (point.y * size) / names.extent,
        name: String(name),
        rank: kind * 100 + Number(properties.rank ?? 50),
      });
    }
  }
  ctx.strokeStyle = WATER;
  ctx.lineWidth = 1.4 * grow;
  ctx.stroke(waterways);
  for (const [kind, path] of [...roads].sort(
    ([a], [b]) => ROADS[a].order - ROADS[b].order,
  )) {
    ctx.strokeStyle = ROADS[kind].color;
    ctx.lineWidth = ROADS[kind].width * grow;
    ctx.stroke(path);
  }

  // A few names, never on top of each other or the pin.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const used = [
    { x: width / 2 - 30, y: height / 2 - 52, w: 60, h: 60 },
    // The credits
    { x: width - 190, y: height - 20, w: 190, h: 20 },
  ];
  for (const place of places.sort((a, b) => a.rank - b.rank)) {
    if (used.length > 8) break;
    const px = place.rank < 100 ? 14 : place.rank < 200 ? 12.5 : 11.5;
    ctx.font = `600 ${px}px Figtree, system-ui, sans-serif`;
    const w = ctx.measureText(place.name).width + 12;
    const box = { x: place.x - w / 2, y: place.y - 9, w, h: 18 };
    if (
      box.x < 4 ||
      box.y < 4 ||
      box.x + w > width - 4 ||
      box.y + 18 > height - 4 ||
      used.some(
        (other) =>
          box.x < other.x + other.w &&
          box.x + w > other.x &&
          box.y < other.y + other.h &&
          box.y + 18 > other.y,
      )
    )
      continue;
    used.push(box);
    ctx.lineWidth = 3;
    ctx.strokeStyle = LAND;
    ctx.strokeText(place.name, place.x, place.y);
    ctx.fillStyle = LABEL;
    ctx.fillText(place.name, place.x, place.y);
  }
}
