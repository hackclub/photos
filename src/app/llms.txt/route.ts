import { desc, eq } from "drizzle-orm";
import { APP_URL } from "@/lib/constants";
import { db } from "@/server/db";
import { events, series } from "@/server/db/schema";

export const revalidate = 3600;

export async function GET() {
  const [publicSeries, publicEvents] = await Promise.all([
    db.query.series.findMany({
      where: eq(series.visibility, "public"),
      columns: { name: true, slug: true, description: true },
      orderBy: [desc(series.updatedAt)],
    }),
    db.query.events.findMany({
      where: eq(events.visibility, "public"),
      columns: {
        name: true,
        slug: true,
        description: true,
        eventDate: true,
        locationCity: true,
        locationCountry: true,
      },
      orderBy: [desc(events.eventDate), desc(events.createdAt)],
    }),
  ]);

  const lines: string[] = [
    "# Hack Club Photos",
    "",
    "> Public photo and video archive for Hack Club hackathons, workshops, and community events around the world.",
    "",
    "Only publicly shared albums and folders are listed below. Private, auth-required, and unlisted albums are intentionally excluded.",
    "",
    "## Key Pages",
    `- [Home / Gallery](${APP_URL}/)`,
    `- [Albums](${APP_URL}/albums)`,
    `- [Map](${APP_URL}/map)`,
    `- [Search](${APP_URL}/search)`,
    `- [Sitemap](${APP_URL}/sitemap.xml)`,
  ];

  if (publicSeries.length > 0) {
    lines.push("", "## Public Folders (Series)");
    for (const folder of publicSeries) {
      const descText = folder.description ? `: ${folder.description}` : "";
      lines.push(
        `- [${folder.name}](${APP_URL}/series/${encodeURIComponent(folder.slug)})${descText}`,
      );
    }
  }

  if (publicEvents.length > 0) {
    lines.push("", "## Public Events & Albums");
    for (const event of publicEvents) {
      const meta: string[] = [];
      if (event.eventDate) {
        meta.push(event.eventDate.toISOString().slice(0, 10));
      }
      const loc = [event.locationCity, event.locationCountry]
        .filter(Boolean)
        .join(", ");
      if (loc) meta.push(loc);
      const suffix = meta.length > 0 ? ` (${meta.join(" · ")})` : "";
      const descText = event.description ? ` — ${event.description}` : "";
      lines.push(
        `- [${event.name}](${APP_URL}/events/${encodeURIComponent(event.slug)})${suffix}${descText}`,
      );
    }
  }

  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}
