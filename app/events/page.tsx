import { AlbumsView } from "@/components/photos/AlbumsView";
import { getAlbumsAndFolders } from "@/lib/albums";
import { getSession } from "@/lib/auth";
import { createPageOgMetadata } from "@/lib/metadata";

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
