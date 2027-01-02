import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { buttonClass } from "@/components/ui/button-class";
import { getLibraryPage } from "@/features/gallery/actions";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import {
  getOnboardingSession,
  getSession,
  refreshUser,
} from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { photoOgMetadata } from "@/server/og/photo-metadata";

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
      description: "Photos and videos from Hack Club events",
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
    // Syncing the profile with Hack Club is a network call; nobody should wait
    // for it to see their photos.
    after(async () => {
      try {
        await refreshUser(session.id);
      } catch {}
    });
  }

  const [page, user] = await Promise.all([
    getLibraryPage({ scope: { kind: "all" } }),
    session
      ? db.query.users.findFirst({
          where: eq(users.id, session.id),
          columns: { isBanned: true },
        })
      : null,
  ]);
  if (user?.isBanned) redirect("/banned");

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
          ? "Join an album and add some."
          : "Sign in to see the ones from your albums.",
        action: (
          <Link
            href={session ? "/events" : "/auth/signin"}
            className={buttonClass("primary", "lg")}
          >
            {session ? "Browse albums" : "Sign in"}
          </Link>
        ),
      }}
    />
  );
}
