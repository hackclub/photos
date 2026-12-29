import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getLatestExport } from "@/app/actions/data-export";
import { getLibraryPage } from "@/app/actions/library";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { media } from "@/lib/db/schema";
import { createPageOgMetadata } from "@/lib/metadata";
import DataExportClient from "./DataExportClient";
// Asking for an export starts packing it from this page.
export const maxDuration = 800;
export const metadata = createPageOgMetadata("data-export");
export default async function DataExportPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin");
  }
  const [latestExport, uploads, count] = await Promise.all([
    getLatestExport(),
    getLibraryPage({
      scope: { kind: "uploads", userId: session.id },
      limit: 9,
    }).catch(() => null),
    db.$count(media, eq(media.uploadedById, session.id)),
  ]);
  return (
    <DataExportClient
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
  );
}
