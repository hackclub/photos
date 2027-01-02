import { eq } from "drizzle-orm";
import {
  canViewEvent,
  canViewSeries,
  eventAccess,
} from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { events, series } from "@/server/db/schema";
import { ensure, fail } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { MAX_BUFFERED_BYTES, openImage } from "@/server/media/images";
import { proxyFromStorage } from "@/server/media/respond";
import { getObject, readBody } from "@/server/media/storage";

async function findBanner(viewer: Viewer | null, type: string, id: string) {
  if (type === "event-banner") {
    const event = await db.query.events.findFirst({
      where: eq(events.id, id),
      columns: { ...eventAccess, bannerS3Key: true },
    });
    const allowed = event && (await canViewEvent(viewer, event));
    return { entity: event, allowed };
  }
  if (type === "series-banner") {
    const folder = await db.query.series.findFirst({
      where: eq(series.id, id),
      columns: { id: true, visibility: true, bannerS3Key: true },
    });
    return { entity: folder, allowed: folder && canViewSeries(viewer, folder) };
  }
  fail("Invalid asset type");
}

export const GET = publicRoute<{ type: string; id: string }>(
  "Serving a banner",
  async ({ request, params, viewer }) => {
    const { entity, allowed } = await findBanner(
      viewer,
      params.type,
      params.id,
    );
    ensure(entity?.bannerS3Key, "Not found", 404);
    ensure(allowed, "Unauthorized", 401);
    const headers = {
      "Cache-Control":
        entity.visibility === "public"
          ? "public, max-age=3600, stale-while-revalidate=86400"
          : "private, no-store",
    };
    if (request.nextUrl.searchParams.get("size") !== "sm") {
      return proxyFromStorage(request, entity.bannerS3Key, {
        ...headers,
        "Content-Type": "image/jpeg",
      });
    }
    const { Body } = await getObject(entity.bannerS3Key);
    const image = await openImage(await readBody(Body, MAX_BUFFERED_BYTES))
      .resize(640, 640, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return new Response(new Uint8Array(image), {
      headers: { ...headers, "Content-Type": "image/webp" },
    });
  },
);
