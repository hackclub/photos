import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getLatestExport } from "@/app/actions/data-export";
import { getLibraryPage } from "@/app/actions/library";
import { getPrivacyOverview } from "@/app/actions/privacy";
import { JigglePicker } from "@/components/ui/JigglePicker";
import { DataBox } from "@/components/users/DataBox";
import PrivacyPanel from "@/components/users/PrivacyPanel";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { media } from "@/lib/db/schema";
import { createPageOgMetadata } from "@/lib/metadata";

// Asking for an export starts packing it from this page.
export const maxDuration = 800;
export const metadata = createPageOgMetadata("settings");

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/auth/signin");
  const [privacy, latestExport, uploads, count] = await Promise.all([
    getPrivacyOverview().catch(() => null),
    getLatestExport(),
    getLibraryPage({
      scope: { kind: "uploads", userId: session.id },
      limit: 9,
    }).catch(() => null),
    db.$count(media, eq(media.uploadedById, session.id)),
  ]);
  return (
    <div className="overflow-x-clip px-4 pb-20 pt-6 sm:px-6 md:pt-10">
      <div className="mx-auto max-w-xl">
        <h1 className="lettering text-4xl leading-none text-ink">Settings</h1>
        <section className="mt-8">
          <h2 className="lettering text-2xl text-ink">Jiggle</h2>
          <p className="mb-3 text-sm text-ink-2">
            How much everything moves, on this device.
          </p>
          <JigglePicker />
        </section>
        <section className="mt-6">
          <h2 className="lettering mb-2 text-2xl text-ink">Your privacy</h2>
          <PrivacyPanel initial={privacy} />
        </section>
      </div>
      <section id="data" className="mt-10 scroll-mt-16">
        <DataBox
          latestExport={latestExport}
          count={count}
          photos={(uploads?.items ?? []).flatMap((item) =>
            item.thumbnailUrl
              ? {
                  id: item.id,
                  src: item.thumbnailUrl,
                  ratio: (item.width || 4) / (item.height || 3),
                }
              : [],
          )}
        />
      </section>
    </div>
  );
}
