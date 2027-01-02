import { and, desc, eq } from "drizzle-orm";
import { KeyWall } from "@/features/developer/components/key-wall";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { requireViewer } from "@/server/auth/guards";
import { db } from "@/server/db";
import { apiKeys, events } from "@/server/db/schema";

export const metadata = createPageOgMetadata("developer");

export default async function DeveloperPage() {
  const viewer = await requireViewer("/developer");
  const [keys, album] = await Promise.all([
    db.query.apiKeys.findMany({
      where: and(eq(apiKeys.userId, viewer.id), eq(apiKeys.isRevoked, false)),
      orderBy: [desc(apiKeys.createdAt)],
      columns: {
        id: true,
        name: true,
        note: true,
        canUpload: true,
        isAdmin: true,
        createdAt: true,
        lastUsedAt: true,
      },
    }),
    db.query.events.findFirst({
      where: eq(events.visibility, "public"),
      orderBy: [desc(events.eventDate)],
      columns: { slug: true },
    }),
  ]);
  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-4 sm:px-6">
      <h1 className="lettering mb-6 text-4xl leading-tight text-ink">API</h1>
      <KeyWall
        keys={keys.map((key) => ({
          ...key,
          createdAt: key.createdAt.toISOString(),
          lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
        }))}
        isAdmin={viewer.isGlobalAdmin}
        album={album?.slug ?? null}
      />
    </div>
  );
}
