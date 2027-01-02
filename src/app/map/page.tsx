import { getMapPoints } from "@/features/map/actions";
import MapClient from "@/features/map/components/map-view";
import { createPageOgMetadata } from "@/lib/page-metadata";
export const metadata = createPageOgMetadata("map");

type SP = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;
const num = (v: string | string[] | undefined) => {
  const raw = first(v);
  if (!raw) return undefined;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : undefined;
};

export default async function MapPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  // Data is loaded on the server so the map can paint at its final position.
  const result = await getMapPoints();
  return (
    <MapClient
      initialData={result.success ? result.data : null}
      params={{
        album: first(sp.album),
        photo: first(sp.photo),
        lat: num(sp.lat),
        lng: num(sp.lng),
        zoom: num(sp.zoom),
      }}
    />
  );
}
