import { refreshAccount } from "@/server/auth/account";
import { toClientViewer } from "@/server/auth/viewer";
import { inBackground } from "@/server/background";
import { noStore, publicRoute } from "@/server/http";

/** Older apps ask for an update instead of doing something wrong. */
const MINIMUM_BUILD = 1;

/** What the app asks for first. `viewer` is null when it's signed out. */
export const GET = publicRoute("App start", async ({ viewer }) => {
  const allowed = viewer && !viewer.isBanned ? viewer : null;
  // Nobody should wait for Hack Club to see their photos.
  if (allowed) {
    inBackground("Refreshing an account", () => refreshAccount(allowed.id));
  }
  return Response.json(
    {
      viewer: allowed && toClientViewer(allowed),
      banned: viewer?.isBanned ?? false,
      minimumBuild: MINIMUM_BUILD,
    },
    { headers: noStore },
  );
});
