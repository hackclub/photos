import { z } from "zod";
import { MapView } from "@/features/map/components/map-view";
import { getMapPoints } from "@/features/map/queries";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { getViewer } from "@/server/auth/viewer";

export const metadata = createPageOgMetadata("map");

const text = z.string().optional().catch(undefined);
const number = z.coerce.number().optional().catch(undefined);
const params = z.object({
  album: text,
  photo: text,
  lat: number,
  lng: number,
  zoom: number,
});

export default async function MapPage({ searchParams }: PageProps<"/map">) {
  const start = params.parse(await searchParams);
  const points = await getMapPoints(await getViewer());
  return (
    <>
      <h1 className="sr-only">Map</h1>
      <MapView key={JSON.stringify(start)} points={points} start={start} />
    </>
  );
}
