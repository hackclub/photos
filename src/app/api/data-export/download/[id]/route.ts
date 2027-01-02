import { and, eq } from "drizzle-orm";
import { removeExport } from "@/features/users/export";
import { auditLog } from "@/server/audit";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { dataExports } from "@/server/db/schema";
import { ensure, fail } from "@/server/errors";
import { userRoute } from "@/server/http";
import { filesFor } from "@/server/zip/album";
import { workOnZip, zipLink, zipStatus } from "@/server/zip/build";

// Asking how far it is also puts another server to work.
export const maxDuration = 800;

/** How far your export is. With `link` you also get the link once it's done. */
export const GET = userRoute<{ id: string }>(
  "Downloading an export",
  async ({ request, params: { id }, viewer }) => {
    // An export and its zip have the same id.
    const record = await db.query.dataExports.findFirst({
      where: and(eq(dataExports.id, id), eq(dataExports.userId, viewer.id)),
    });
    const status = record && (await zipStatus(id));
    ensure(status, "Export not found", 404);
    if (status.state === "failed") fail("That didn't work. Try again?", 500);
    if (status.state === "building") {
      if (status.needsWork) {
        inBackground("Packing an export", () => workOnZip(id));
      }
      return { progress: status.progress };
    }
    if (!request.nextUrl.searchParams.has("link")) return { progress: 100 };

    const { files } = await filesFor({ uploadedBy: viewer.id });
    const link = await zipLink(id, files, "my-photos-data.zip");
    if (!link) {
      // It's no good anymore, so they may ask for a new one right away.
      await removeExport({ id });
      fail("Some photos changed since. Ask for a new one.", 409);
    }
    await auditLog(viewer.id, "download", "data_export", id, {
      bytes: link.bytes,
      ...(link.missing.length ? { missing: link.missing } : {}),
    });
    return { progress: 100, link: link.url };
  },
);
