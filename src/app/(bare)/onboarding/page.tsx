import { redirect } from "next/navigation";
import { getLibraryPage } from "@/features/gallery/queries";
import { Onboarding } from "@/features/onboarding/components/onboarding";
import { clamp } from "@/lib/clamp";
import { getOnboardingSession } from "@/server/auth/session";
import { getViewer } from "@/server/auth/viewer";

export default async function OnboardingPage() {
  const viewer = await getViewer();
  // Done already, or never signed in.
  if (viewer?.handle || !(viewer || (await getOnboardingSession()))) {
    redirect("/");
  }
  const { items } = await getLibraryPage(viewer, {
    scope: { kind: "all" },
    filters: { type: "photo" },
    limit: 8,
  });
  return (
    <Onboarding
      photos={items.flatMap((item) =>
        item.thumbnailUrl
          ? {
              id: item.id,
              src: item.thumbnailUrl,
              ratio: clamp((item.width || 3) / (item.height || 2), 0.7, 1.6),
            }
          : [],
      )}
    />
  );
}
