import { eq } from "drizzle-orm";
import { JigglePicker } from "@/components/ui/jiggle-picker";
import { PrivacyPanel } from "@/features/faces/components/privacy-panel";
import { getPrivacyOverview } from "@/features/faces/queries";
import { getLibraryPage } from "@/features/gallery/queries";
import { DataBox } from "@/features/users/components/data-box";
import { DeleteAccount } from "@/features/users/components/delete-account";
import { MyRequests } from "@/features/users/components/my-requests";
import { getLatestExport } from "@/features/users/export";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { requireViewer } from "@/server/auth/guards";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";

export const maxDuration = 800;
export const metadata = createPageOgMetadata("settings");

export default async function SettingsPage() {
  const viewer = await requireViewer("/settings");
  const [privacy, latest, uploads, count] = await Promise.all([
    getPrivacyOverview(viewer),
    getLatestExport(viewer.id),
    getLibraryPage(viewer, {
      scope: { kind: "uploads", userId: viewer.id },
      limit: 9,
    }),
    db.$count(media, eq(media.uploadedById, viewer.id)),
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
          <PrivacyPanel overview={privacy} />
        </section>
        <MyRequests />
      </div>
      <section id="data" className="mt-10 scroll-mt-16">
        <DataBox
          latest={latest}
          count={count}
          photos={uploads.items.flatMap((item) =>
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
      <DeleteAccount photos={uploads.items} />
    </div>
  );
}
