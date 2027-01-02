import { cronRoute } from "@/server/http";
import { tendZips } from "@/server/zip/build";

export const maxDuration = 800;

export const GET = cronRoute("zips", 60, tendZips);
