import { AlbumsView } from "@/components/photos/AlbumsView";
import { getAlbumsAndFolders } from "@/lib/albums";
import { getSession } from "@/lib/auth";
import { createPageOgMetadata } from "@/lib/metadata";

export const metadata = createPageOgMetadata("folders");

export default async function FoldersPage() {
  const session = await getSession();
  const { albums, folders, canCreate } = await getAlbumsAndFolders();
  return (
    <AlbumsView
      albums={albums}
      folders={folders}
      canCreate={canCreate}
      signedIn={Boolean(session)}
      initialTab="folders"
    />
  );
}
