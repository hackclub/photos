import { brandScene, renderOg } from "@/features/og/cards";
import { buildScene } from "@/features/og/scenes";
import { logger } from "@/server/logger";

/** Link previews: `/api/og`, `/api/og/map.png`, `/api/og/event/<slug>.png`. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const [type, id] = ((await params).path ?? []).map((part) =>
    decodeURIComponent(part).replace(/\.png$/, ""),
  );
  // Share links can be taken back, and then their preview has to go too.
  const isShare = type === "share";
  try {
    const scene = await buildScene(type, id);
    const cache = scene.kind === "locked" ? "short" : "success";
    return await renderOg(scene, { cache: isShare ? "private" : cache });
  } catch (error) {
    logger.error(`The ${type ?? "default"} preview failed`, error);
    return renderOg(brandScene(), { cache: isShare ? "private" : "short" });
  }
}
