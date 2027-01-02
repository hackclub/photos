import { Suspense } from "react";
import { getLibraryPage } from "@/features/gallery/actions";
import { searchPeople } from "@/features/search/actions";
import SearchClient from "@/features/search/components/search-view";
import { getAlbumsAndFolders } from "@/features/albums/queries";
import { getSession } from "@/server/auth/session";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { parseQuery, queryToFilters } from "@/features/search/query";

export const metadata = createPageOgMetadata("search");

function SearchFallback() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-4 sm:px-6">
      <div className="h-11 w-full animate-pulse rounded-xl bg-surface" />
      <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => (
          <div
            key={id}
            className="aspect-[4/3] animate-pulse rounded-lg bg-surface"
          />
        ))}
      </div>
    </div>
  );
}

async function SearchResultsLoader({
  q,
  viewer,
}: {
  q: string;
  viewer: { id: string; isAdmin: boolean } | null;
}) {
  const parsed = parseQuery(q);
  const filters = queryToFilters(parsed);
  const needle = parsed.text.toLowerCase();

  const [catalog, library, people] = await Promise.all([
    getAlbumsAndFolders(),
    getLibraryPage({ scope: { kind: "all" }, filters }),
    needle.length >= 2 ? searchPeople(parsed.text) : Promise.resolve([]),
  ]);

  // Albums and folders match on the words only; operators narrow photos.
  const albums =
    needle.length >= 2
      ? catalog.albums
          .filter((album) =>
            `${album.name} ${album.location ?? ""}`
              .toLowerCase()
              .includes(needle),
          )
          .slice(0, 12)
      : [];
  const folders =
    needle.length >= 2
      ? catalog.folders
          .filter((folder) => folder.name.toLowerCase().includes(needle))
          .slice(0, 6)
      : [];

  return (
    <SearchClient
      q={q}
      viewer={viewer}
      photos={{ items: library.items, cursor: library.nextCursor }}
      albums={albums}
      folders={folders}
      people={people}
    />
  );
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 300);
  const session = await getSession();
  const viewer = session
    ? { id: session.id, isAdmin: session.isGlobalAdmin }
    : null;

  if (!q) {
    return (
      <SearchClient
        q=""
        viewer={viewer}
        photos={{ items: [], cursor: null }}
        albums={[]}
        folders={[]}
        people={[]}
      />
    );
  }

  return (
    <Suspense key={q} fallback={<SearchFallback />}>
      <SearchResultsLoader q={q} viewer={viewer} />
    </Suspense>
  );
}
