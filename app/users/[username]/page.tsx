import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { APP_URL } from "@/lib/constants";
import { db } from "@/lib/db";
import { facePrivacyPreferences, media, users } from "@/lib/db/schema";
import { userOgMetadata } from "@/lib/og-metadata";
import { getUserContext } from "@/lib/policy";
import { getUserDisplayName } from "@/lib/user-display";
import UserProfileClient from "./UserProfileClient";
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
        <p className="text-base font-medium text-ink">User banned</p>
        {user.handle ? (
          <p className="mt-1 text-sm text-ink-3">@{user.handle}</p>
        ) : null}
        <p className="mt-3 text-sm text-ink-2">
          This user has been banned from Hack Club Photos.
        </p>
        {isAdmin && user.banReason ? (
          <p className="mt-5 rounded-ctl border border-line bg-surface p-3 text-left text-sm text-ink-2">
            <span className="mb-1 block text-xs text-ink-3">Reason</span>
            {user.banReason}
          </p>
        ) : null}
      </div>
    );
  }
  const isOwnProfile = session?.id === user.id;
  const privacy = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, user.id),
    columns: { hideProfile: true },
  });
  if (privacy?.hideProfile && !isOwnProfile && !isAdmin) notFound();
  return (
    <UserProfileClient
      user={user}
      currentUserId={session?.id}
      isOwnProfile={isOwnProfile}
      initialTab={tab || "uploads"}
      isAdmin={isAdmin}
    />
  );
}
