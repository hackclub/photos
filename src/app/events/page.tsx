import { AlbumsView } from "@/features/albums/components/albums-view";
import { getAlbumsAndFolders } from "@/features/albums/queries";
import { getSession } from "@/server/auth/session";
import { createPageOgMetadata } from "@/lib/page-metadata";

export const metadata = createPageOgMetadata("albums");

export default async function AlbumsPage() {
  const session = await getSession();
  const { albums, folders, canCreate } = await getAlbumsAndFolders();
  return (
    <AlbumsView
      albums={albums}
      folders={folders}
      canCreate={canCreate}
      signedIn={Boolean(session)}
    />
  );
}
