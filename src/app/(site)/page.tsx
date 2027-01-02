import { redirect } from "next/navigation";
import { after } from "next/server";
import { ButtonLink } from "@/components/ui/button";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { getLibraryPage } from "@/features/gallery/queries";
import { photoMetadata } from "@/features/og/metadata";
import { refreshAccount } from "@/server/auth/account";
import { getOnboardingSession } from "@/server/auth/session";
import { getViewer } from "@/server/auth/viewer";

type Props = PageProps<"/">;

export async function generateMetadata({ searchParams }: Props) {
  const { photo } = await searchParams;
  const page = {
    path: "/",
    context: "Hack Club Photos",
    description: "Photos and videos from Hack Club events",
  };
  return (await photoMetadata(photo, page)) ?? {};
}

export default async function PhotosPage({ searchParams }: Props) {
  const [{ photo }, viewer] = await Promise.all([searchParams, getViewer()]);
  if (!viewer && (await getOnboardingSession())) redirect("/onboarding");
  // Nobody should wait for Hack Club to see their photos.
  if (viewer) after(() => refreshAccount(viewer.id));

  const photos = await getLibraryPage(viewer, { scope: { kind: "all" } });
  return (
    <>
      <h1 className="sr-only">Photos</h1>
      <PhotoLibrary
        initial={photos}
        scope={{ kind: "all" }}
        faces="everywhere"
        openPhoto={photo?.toString()}
        empty={{
          title: viewer ? "No photos yet" : "Nothing public yet",
          description: viewer
            ? "Join an album and add some."
            : "Sign in to see the ones from your albums.",
          action: (
            <ButtonLink
              variant="primary"
              size="lg"
              href={viewer ? "/events" : "/auth/signin"}
            >
              {viewer ? "Browse albums" : "Sign in"}
            </ButtonLink>
          ),
        }}
      />
    </>
  );
}
