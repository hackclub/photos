import { notFound, redirect } from "next/navigation";
import { profileOf } from "@/components/layout/nav";
import { getLibraryPage } from "@/features/gallery/queries";
import { userMetadata } from "@/features/og/metadata";
import { ProfileView } from "@/features/users/components/profile-view";
import { findProfile, type Profile } from "@/features/users/queries";
import { getViewer } from "@/server/auth/viewer";

type Props = PageProps<"/users/[username]">;

export async function generateMetadata({ params, searchParams }: Props) {
  const [{ username }, { photo }] = await Promise.all([params, searchParams]);
  return userMetadata(username, photo);
}

const Banned = ({ handle, banReason }: Profile) => (
  <div className="mx-auto max-w-sm px-6 py-12 text-center">
    <p className="font-medium text-ink">Banned</p>
    {handle ? <p className="mt-1 text-sm text-ink-3">@{handle}</p> : null}
    <p className="mt-3 text-sm text-ink-2">
      They can't use Hack Club Photos anymore.
    </p>
    {banReason ? (
      <p className="mt-5 rounded-ctl bg-surface p-3 text-left text-sm text-ink-2">
        {banReason}
      </p>
    ) : null}
  </div>
);

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ username }, { tab }, viewer] = await Promise.all([
    params,
    searchParams,
    getViewer(),
  ]);
  const found = await findProfile(viewer, username);
  if (found?.movedTo) redirect(profileOf(found.movedTo));
  if (!found?.profile) notFound();
  const { profile } = found;
  if (profile.isBanned) return <Banned {...profile} />;
  const uploads = await getLibraryPage(viewer, {
    scope: { kind: "uploads", userId: profile.id },
  });
  return (
    <ProfileView
      key={profile.id}
      profile={profile}
      uploads={uploads}
      initialTab={tab?.toString()}
    />
  );
}
