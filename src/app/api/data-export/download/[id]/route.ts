import { and, eq } from "drizzle-orm";
import { after, type NextRequest, NextResponse } from "next/server";
import { auditLog } from "@/server/audit";
import { getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { dataExports } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { filesFor } from "@/server/zip/album";
import { workOnZip, zipLink, zipStatus } from "@/server/zip/build";

// Asking how far it is also puts another server to work.
export const maxDuration = 800;

const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** How far your export is. With `link` you also get the link once it's done. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return refuse("Export not found", 404);
  try {
    const user = await getUserContext((await getSession())?.id);
    if (!user) return refuse("Unauthorized", 401);
    if (user.isBanned) return refuse("Forbidden", 403);
    // An export and its zip have the same id.
    const record = await db.query.dataExports.findFirst({
      where: and(eq(dataExports.id, id), eq(dataExports.userId, user.id)),
    });
    const status = record ? await zipStatus(id) : null;
    if (!record || !status) return refuse("Export not found", 404);
    if (status.state === "failed") {
      return refuse("That didn't work. Try again?", 500);
    }
    if (status.state === "building") {
      if (status.needsWork) after(() => workOnZip(id));
      return NextResponse.json({ progress: status.progress });
    }
    if (!request.nextUrl.searchParams.has("link")) {
      return NextResponse.json({ progress: 100 });
    }
    const { files } = await filesFor({ uploadedBy: user.id });
    const link = await zipLink(id, files, "my-photos-data.zip");
    if (!link) {
      // It's no good anymore, so they may ask for a new one right away.
      await db.delete(dataExports).where(eq(dataExports.id, id));
      return refuse("Some photos changed since. Ask for a new one.", 409);
    }
    await auditLog(user.id, "download", "data_export", id, {
      bytes: link.bytes,
      ...(link.missing.length > 0 ? { missing: link.missing } : {}),
    });
    return NextResponse.json({ progress: 100, link: link.url });
  } catch (error) {
    logger.error({ exportId: id, error }, "data export download failed");
    return refuse("That didn't work. Try again?", 500);
  }
}
