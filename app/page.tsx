import { eq } from "drizzle-orm";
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
import { db } from "@/lib/db";
import { media } from "@/lib/db/schema";
import { createOgMetadata, createPageOgMetadata } from "@/lib/metadata";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ photo?: string }>;
}) {
  const { photo } = await searchParams;
  if (!photo) return {};
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(photo)) return createPageOgMetadata("private");
  const item = await db.query.media.findFirst({
    where: eq(media.id, photo),
    columns: { id: true, caption: true, filename: true, blurStatus: true },
    with: { event: { columns: { name: true, visibility: true } } },
  });
  if (
    !item ||
    item.event.visibility !== "public" ||
    item.blurStatus === "pending"
  ) {
    return createPageOgMetadata("private");
  }
  return createOgMetadata({
    title: `${item.caption || item.filename} | Hack Club Photos`,
    description: `Photos from ${item.event.name}`,
    path: `/?photo=${item.id}`,
    imagePath: `/api/og/photo/${item.id}.png`,
    imageAlt: item.caption || item.filename,
  });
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
