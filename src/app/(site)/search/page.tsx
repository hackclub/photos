import { Suspense } from "react";
import { getAlbumsAndFolders } from "@/features/albums/queries";
import { getLibraryPage } from "@/features/gallery/queries";
import {
  SearchIdeas,
  SearchResults,
} from "@/features/search/components/search-view";
import {
  parseQuery,
  queryToFilters,
} from "@/features/search/lib/query-language";
import { searchPeople } from "@/features/search/queries";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { getViewer } from "@/server/auth/viewer";

export const metadata = createPageOgMetadata("search");

const MAX_ALBUMS = 12;
const MAX_FOLDERS = 6;

async function Results({ q }: { q: string }) {
  const viewer = await getViewer();
  const parsed = parseQuery(q);
  // Albums, folders and people go by the words only; operators are for photos.
  const words = parsed.text.toLowerCase();
  const hasWords = words.length > 1;
  const [catalog, photos, people] = await Promise.all([
    hasWords ? getAlbumsAndFolders(viewer) : { albums: [], folders: [] },
    getLibraryPage(viewer, {
      scope: { kind: "all" },
      filters: queryToFilters(parsed),
    }),
    hasWords ? searchPeople(viewer, parsed.text) : [],
  ]);
  const matches = (...texts: (string | null)[]) =>
    texts.join(" ").toLowerCase().includes(words);
  return (
    <SearchResults
      q={q}
      photos={photos}
      people={people}
      albums={catalog.albums
        .filter((album) => matches(album.name, album.location))
        .slice(0, MAX_ALBUMS)}
      folders={catalog.folders
        .filter((folder) => matches(folder.name))
        .slice(0, MAX_FOLDERS)}
    />
  );
}

export default async function SearchPage({
  searchParams,
}: PageProps<"/search">) {
  const q = String((await searchParams).q ?? "")
    .trim()
    .slice(0, 300);
  if (!q) return <SearchIdeas />;
  return (
    <Suspense key={q} fallback={<Waiting />}>
      <Results q={q} />
    </Suspense>
  );
}

const Waiting = () => (
  <div className="grid grid-cols-2 gap-2 px-4 pt-4 sm:grid-cols-3 sm:px-6 md:grid-cols-4">
    {Array.from({ length: 8 }, (_, index) => (
      <div
        key={index}
        className="aspect-[4/3] animate-pulse rounded-lg bg-surface"
      />
    ))}
  </div>
);
