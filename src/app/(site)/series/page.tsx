import { AlbumsView } from "@/features/albums/components/albums-view";
import { getAlbumsAndFolders } from "@/features/albums/queries";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { getViewer } from "@/server/auth/viewer";

export const metadata = createPageOgMetadata("folders");

export default async function FoldersPage() {
  const viewer = await getViewer();
  const all = await getAlbumsAndFolders(viewer);
  return (
    <AlbumsView {...all} signedIn={viewer !== null} initialTab="folders" />
  );
}
