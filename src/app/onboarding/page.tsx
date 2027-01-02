import { getLibraryPage } from "@/features/gallery/actions";
import { Onboarding } from "@/features/onboarding/components/onboarding";

export default async function OnboardingPage() {
  const latest = await getLibraryPage({
    scope: { kind: "all" },
    limit: 8,
    type: "photo",
  }).catch(() => null);
  return (
    <Onboarding
      photos={(latest?.items ?? []).flatMap((item) =>
        item.thumbnailUrl
          ? {
              id: item.id,
              src: item.thumbnailUrl,
              ratio: Math.min(
                1.6,
                Math.max(0.7, (item.width || 3) / (item.height || 2)),
              ),
            }
          : [],
      )}
    />
  );
}
