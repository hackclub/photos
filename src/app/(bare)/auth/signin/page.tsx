import { ButtonAnchor } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";
import { createPageOgMetadata } from "@/lib/page-metadata";

export const metadata = createPageOgMetadata("signin");

export default async function SignInPage({
  searchParams,
}: PageProps<"/auth/signin">) {
  const { callbackUrl = "/" } = await searchParams;
  const query = new URLSearchParams({ callbackUrl: String(callbackUrl) });
  return (
    <StatusCard
      title="Sign in"
      description="See the photos from your events and add your own."
      actions={
        <ButtonAnchor
          variant="primary"
          href={`/api/auth/signin?${query}`}
          className="w-full"
        >
          Sign in with Hack Club
        </ButtonAnchor>
      }
    />
  );
}
