import { vercelAdapter } from "@flags-sdk/vercel";
import { dedupe, flag } from "flags/next";
import { getViewer } from "@/server/auth/viewer";

const identify = dedupe(async () => {
  const viewer = await getViewer();
  if (!viewer) return {};
  const { id, email, name, hackclubId, isGlobalAdmin, slackId } = viewer;
  return { user: { id, email, name, hackclubId, isGlobalAdmin, slackId } };
});

const toggle = (key: string, description: string) =>
  flag<boolean, Awaited<ReturnType<typeof identify>>>({
    key,
    description,
    identify,
    adapter: vercelAdapter,
    defaultValue: false,
    options: [
      { label: "Off", value: false },
      { label: "On", value: true },
    ],
  });

export const maintenanceMode = toggle(
  "maintenance-mode",
  "Show the maintenance page instead of the application.",
);
export const signage = toggle(
  "signage",
  "Enable the event signage display routes.",
);
export const comingSoon = toggle(
  "coming-soon",
  "Show the coming soon page instead of the application.",
);
