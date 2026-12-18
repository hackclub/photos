import Link from "next/link";
import { redirect } from "next/navigation";
import { getLibraryPage } from "@/app/actions/library";
import { PhotoLibrary } from "@/components/photos/PhotoLibrary";
import { buttonClass } from "@/components/ui/button-class";
import {
  deleteSession,
  getOnboardingSession,
  getSession,
  refreshUser,
} from "@/lib/auth";
import { photoOgMetadata } from "@/lib/og-metadata";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ photo?: string }>;
}) {
  const { photo } = await searchParams;
  if (!photo) return {};
  return (
    (await photoOgMetadata({
      photoId: photo,
      path: `/?photo=${photo}`,
      context: "Hack Club Photos",
      description: "A place for all Hack Club photos and videos from events",
    })) ?? {}
  );
}

export default async function PhotosPage({
  searchParams,
}: {
  searchParams: Promise<{ photo?: string }>;
}) {
  const { photo } = await searchParams;
  const session = await getSession();

  if (!session) {
    if (await getOnboardingSession()) redirect("/onboarding");
  } else {
    const user = await refreshUser(session.id);
    if (user?.isBanned) {
      await deleteSession();
      redirect("/banned");
    }
  }

  const page = await getLibraryPage({ scope: { kind: "all" } });

  return (
    <PhotoLibrary
      initialItems={page.items}
      initialCursor={page.nextCursor}
      scope={{ kind: "all" }}
      faceAll
      viewer={
        session ? { id: session.id, isAdmin: session.isGlobalAdmin } : null
      }
      initialPhotoId={photo}
      empty={{
        title: session ? "No photos yet" : "Nothing public yet",
        description: session
          ? "Join an album and add photos — they'll all show up here, newest first."
          : "Sign in to see photos from the albums you're part of.",
        action: (
          <Link
            href={session ? "/events" : "/auth/signin"}
            className={buttonClass("primary")}
          >
            {session ? "Browse albums" : "Sign in"}
          </Link>
        ),
      }}
    />
  );
}
