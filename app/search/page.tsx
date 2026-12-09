import { getLibraryPage } from "@/app/actions/library";
import { globalSearch } from "@/app/actions/search";
import SearchClient from "@/app/search/SearchClient";
import { getAlbumsAndFolders } from "@/lib/albums";
import { getSession } from "@/lib/auth";
import { createPageOgMetadata } from "@/lib/metadata";
import { parseQuery, queryToFilters } from "@/lib/search/query";

export const metadata = createPageOgMetadata("search");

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

  const parsed = parseQuery(q);
  const filters = queryToFilters(parsed);
  const needle = parsed.text.toLowerCase();

  const [catalog, library, entities] = await Promise.all([
    getAlbumsAndFolders(),
    getLibraryPage({ scope: { kind: "all" }, filters }),
    needle.length >= 2 ? globalSearch(parsed.text) : Promise.resolve(null),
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
  const people = entities?.results?.users.slice(0, 8) ?? [];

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
