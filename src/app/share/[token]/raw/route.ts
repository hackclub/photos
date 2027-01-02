import { getSharedMedia } from "@/features/lightbox/queries";
import { contentDispositionFilename } from "@/lib/safe-filename";
import { ensure } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { proxyFromStorage } from "@/server/media/respond";

/** The file behind a share link. Links can be taken back, so caches are brief. */
export const GET = publicRoute<{ token: string }>(
  "Serving a shared photo",
  async ({ request, params }) => {
    const link = await getSharedMedia(params.token);
    ensure(link, "Not found", 404);
    const { s3Key, mimeType, filename } = link.media;
    return proxyFromStorage(request, s3Key, {
      "Content-Type": mimeType,
      "Content-Disposition": `inline; filename="${contentDispositionFilename(filename)}"`,
      "Cache-Control": "public, max-age=60, stale-while-revalidate=60",
      "CDN-Cache-Control": "public, max-age=300, stale-while-revalidate=60",
    });
  },
);
