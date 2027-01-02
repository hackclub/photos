import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { listApiKeys } from "@/features/developer/actions";
import DeveloperDashboard from "@/features/developer/components/developer-page";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events } from "@/server/db/schema";
export const metadata = createPageOgMetadata("developer");
export default async function DeveloperPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin?callbackUrl=/developer");
  }
  const [result, user, album] = await Promise.all([
    listApiKeys(),
    getUserContext(session.id),
    db.query.events.findFirst({
      where: eq(events.visibility, "public"),
      orderBy: [desc(events.eventDate)],
      columns: { slug: true },
    }),
  ]);
  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-4 sm:px-6">
      <h1 className="lettering mb-6 text-4xl leading-tight text-ink">API</h1>
      <DeveloperDashboard
        initialKeys={result.keys || []}
        isGlobalAdmin={!!user?.isGlobalAdmin}
        album={album?.slug ?? null}
        loadError={
          result.success ? undefined : "Couldn't load your keys. Refresh?"
        }
      />
    </div>
  );
}
