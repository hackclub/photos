import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { AlbumView } from "@/features/albums/components/album-view";
import { type AlbumPage, getAlbumPage } from "@/features/albums/queries";
import { getLibraryPage } from "@/features/gallery/queries";
import { albumMetadata } from "@/features/og/metadata";
import { APP_URL } from "@/lib/constants";
import type { MediaItem } from "@/lib/media-types";
import { getViewer } from "@/server/auth/viewer";

type Props = PageProps<"/events/[slug]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const [{ slug }, { photo }] = await Promise.all([params, searchParams]);
  return albumMetadata(slug, photo);
}

const describe = (album: AlbumPage, photos: MediaItem[]) => ({
  "@type": "ImageGallery",
  name: album.name,
  description: album.description || `Photos and videos from ${album.name}`,
  url: `${APP_URL}/events/${album.slug}`,
  dateCreated: album.eventDate ?? undefined,
  contentLocation: album.location
    ? { "@type": "Place", name: album.location }
    : undefined,
  associatedMedia: photos
    .filter((photo) => photo.mimeType.startsWith("image/"))
    .slice(0, 20)
    .map((photo) => ({
      "@type": "ImageObject",
      name: photo.caption || photo.filename,
      contentUrl: `${APP_URL}/media/${photo.id}/thumbnail?size=md`,
      caption: photo.caption ?? undefined,
    })),
});

export default async function EventPage({ params, searchParams }: Props) {
  const [{ slug }, { photo }, viewer] = await Promise.all([
    params,
    searchParams,
    getViewer(),
  ]);
  const album = await getAlbumPage(viewer, slug);
  if (!album) notFound();
  const photos = await getLibraryPage(viewer, {
    scope: { kind: "event", eventId: album.id },
  });
  return (
    <>
      {album.visibility === "public" ? (
        <JsonLd data={describe(album, photos.items)} />
      ) : null}
      <AlbumView album={album} photos={photos} openPhoto={photo?.toString()} />
    </>
  );
}
