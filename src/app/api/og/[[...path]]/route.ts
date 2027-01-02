import { brandScene, renderOg } from "@/features/og/cards";
import { buildScene } from "@/features/og/scenes";
import { logger } from "@/server/logger";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const [type, id] = ((await params).path ?? []).map((part) =>
    decodeURIComponent(part).replace(/\.png$/, ""),
  );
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
