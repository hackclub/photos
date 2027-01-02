import { IconPencil } from "@tabler/icons-react";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { ButtonLink } from "@/components/ui/button";
import { AlbumGrid } from "@/features/albums/components/albums-view";
import { getFolderPage } from "@/features/albums/queries";
import { Lead } from "@/features/gallery/components/lead";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { getLibraryPage } from "@/features/gallery/queries";
import { folderMetadata } from "@/features/og/metadata";
import { APP_URL } from "@/lib/constants";
import { getViewer } from "@/server/auth/viewer";

type Props = PageProps<"/series/[slug]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const [{ slug }, { photo }] = await Promise.all([params, searchParams]);
  return folderMetadata(slug, photo);
}

export default async function FolderPage({ params, searchParams }: Props) {
  const [{ slug }, { photo }, viewer] = await Promise.all([
    params,
    searchParams,
    getViewer(),
  ]);
  const folder = await getFolderPage(viewer, slug);
  if (!folder) notFound();
  const scope = { kind: "series", seriesId: folder.id } as const;
  const photos = await getLibraryPage(viewer, { scope });
  const { albums } = folder;
  return (
    <>
      {folder.visibility === "public" ? (
        <JsonLd
          data={{
            "@type": "CollectionPage",
            name: folder.name,
            description: folder.description || `Photo series: ${folder.name}`,
            url: `${APP_URL}/series/${folder.slug}`,
          }}
        />
      ) : null}
      <div className="px-1 sm:px-2">
        <Lead
          title={folder.name}
          self={`/series/${folder.slug}`}
          back={{ href: "/series", label: "Folders" }}
          banner={folder.bannerUrl}
          locked={folder.visibility !== "public"}
          description={folder.description}
          meta={
            <span>
              {albums.length} {albums.length === 1 ? "album" : "albums"}
            </span>
          }
          actions={
            folder.canEdit ? (
              <ButtonLink href={`/admin/series/${folder.id}/edit`}>
                <IconPencil size={18} stroke={2.5} />
                Edit
              </ButtonLink>
            ) : undefined
          }
        />
      </div>
      {albums.length > 0 ? (
        <div className="pb-4 pt-3">
          <AlbumGrid albums={albums} />
        </div>
      ) : null}
      <PhotoLibrary
        initial={photos}
        scope={scope}
        openPhoto={photo?.toString()}
        empty={{
          title: "No photos yet",
          description: "Nobody has added any to these albums.",
        }}
      />
    </>
  );
}
