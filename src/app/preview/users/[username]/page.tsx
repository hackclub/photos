import Link from "next/link";
import { userOgMetadata } from "@/server/og/photo-metadata";

// Served to link-preview crawlers instead of the signed-in-only profile page
// (see proxy.ts). It carries the preview tags and nothing else: no profile
// content is rendered for a visitor who is not signed in.
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ photo?: string }>;
}) {
  const { username } = await params;
  const { photo } = await searchParams;
  return {
    ...(await userOgMetadata(username, photo)),
    robots: { index: false },
  };
}

export default function ProfilePreview() {
  return (
    <main className="p-8 text-center text-sm text-ink-2">
      <Link href="/auth/signin" className="underline">
        Sign in to view this profile
      </Link>
    </main>
  );
}
