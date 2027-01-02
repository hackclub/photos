import { desc, eq } from "drizzle-orm";
import { APP_URL } from "@/lib/constants";
import { db } from "@/server/db";
import { events, series } from "@/server/db/schema";

const link = (name: string, path: string, ...about: (string | null)[]) =>
  [`- [${name}](${APP_URL}${path})`, ...about.filter(Boolean)].join(": ");

export const dynamic = "force-dynamic";

/** What's public here, for language models. */
export async function GET() {
  const [folders, albums] = await Promise.all([
    db.query.series.findMany({
      where: eq(series.visibility, "public"),
      orderBy: desc(series.updatedAt),
    }),
    db.query.events.findMany({
      where: eq(events.visibility, "public"),
      orderBy: [desc(events.eventDate), desc(events.createdAt)],
    }),
  ]);
  const text = [
    "# Hack Club Photos",
    "",
    "> Public photo and video archive for Hack Club hackathons, workshops, and community events around the world.",
    "",
    "Only public albums and folders are listed.",
    "",
    "## Pages",
    link("Photos", "/"),
    link("Albums", "/events"),
    link("Map", "/map"),
    link("Search", "/search"),
    "",
    "## Folders",
    ...folders.map(({ name, slug, description }) =>
      link(name, `/series/${slug}`, description),
    ),
    "",
    "## Albums",
    ...albums.map((album) =>
      link(
        album.name,
        `/events/${album.slug}`,
        [
          album.eventDate?.toISOString().slice(0, 10),
          album.locationCity,
          album.locationCountry,
        ]
          .filter(Boolean)
          .join(", "),
        album.description,
      ),
    ),
    "",
  ].join("\n");
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
