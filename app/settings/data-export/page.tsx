import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getLatestExport } from "@/app/actions/data-export";
import { getLibraryPage } from "@/app/actions/library";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { media } from "@/lib/db/schema";
import { createPageOgMetadata } from "@/lib/metadata";
import DataExportClient from "./DataExportClient";
export const metadata = createPageOgMetadata("data-export");
export default async function DataExportPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin");
  }
  const [result, uploads, count] = await Promise.all([
    getLatestExport(),
    getLibraryPage({
      scope: { kind: "uploads", userId: session.id },
      limit: 9,
    }).catch(() => null),
    db.$count(media, eq(media.uploadedById, session.id)),
  ]);
  const latestExport = result.success && result.export ? result.export : null;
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
