import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getLibraryPage } from "@/features/gallery/actions";
import UserProfileClient from "@/features/users/components/user-profile";
import { getUserDisplayName } from "@/lib/user-display";
import { getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { facePrivacyPreferences, users } from "@/server/db/schema";
import { userOgMetadata } from "@/server/og/photo-metadata";
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ photo?: string }>;
}) {
  const { username } = await params;
  const { photo } = await searchParams;
  return userOgMetadata(username, photo);
}
export default async function UserProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{
    username: string;
  }>;
  searchParams: Promise<{
    tab?: string;
  }>;
}) {
  const { username } = await params;
  const { tab } = await searchParams;
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  const isAdmin = ctx?.isGlobalAdmin || false;
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      username,
    );
  const userData = await db.query.users.findFirst({
    where: isUuid ? eq(users.id, username) : eq(users.handle, username),
    columns: {
      id: true,
      preferredName: true,
      handle: true,
      createdAt: true,
      isBanned: true,
      bannedAt: true,
      banReason: true,
      deletedAt: true,
      bio: true,
      socialLinks: true,
      slackId: true,
      storageLimit: true,
      isGlobalAdmin: true,
      migratedToUserId: true,
      migrationMode: true,
    },
  });
  if (userData?.migrationMode && userData.migratedToUserId) {
    const target = await db.query.users.findFirst({
      where: eq(users.id, userData.migratedToUserId),
      columns: { id: true, handle: true, deletedAt: true },
    });
    if (target && !target.deletedAt) {
      redirect(`/users/${target.handle || target.id}`);
    }
  }
  const user = userData
    ? {
        ...userData,
        name: getUserDisplayName(userData),
        socialLinks: userData.socialLinks as Record<string, string> | null,
        storageLimit: userData.storageLimit
          ? Number(userData.storageLimit)
          : undefined,
      }
    : undefined;
  if (!user || user.deletedAt) {
    notFound();
  }
  if (user.isBanned) {
    return (
      <div className="mx-auto max-w-sm px-6 py-12 text-center">
        <p className="text-base font-medium text-ink">Banned</p>
        {user.handle ? (
          <p className="mt-1 text-sm text-ink-3">@{user.handle}</p>
        ) : null}
        <p className="mt-3 text-sm text-ink-2">
          They can't use Hack Club Photos anymore.
        </p>
        {isAdmin && user.banReason ? (
          <p className="mt-5 rounded-ctl border border-line bg-surface p-3 text-left text-sm text-ink-2">
            <span className="mb-1 block text-[13px] text-ink-2">Why</span>
            {user.banReason}
          </p>
        ) : null}
      </div>
    );
  }
  const isOwnProfile = session?.id === user.id;
  const [privacy, uploads] = await Promise.all([
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, user.id),
      columns: { hideProfile: true },
    }),
    getLibraryPage({ scope: { kind: "uploads", userId: user.id } }),
  ]);
  if (privacy?.hideProfile && !isOwnProfile && !isAdmin) notFound();
  return (
    <UserProfileClient
      user={user}
      currentUserId={session?.id}
      isOwnProfile={isOwnProfile}
      initialTab={tab || "uploads"}
      isAdmin={isAdmin}
      initialUploads={uploads}
    />
  );
}
