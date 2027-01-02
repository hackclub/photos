import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";
import { createPageOgMetadata } from "@/lib/page-metadata";
export const metadata = createPageOgMetadata("signin");

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    callbackUrl?: string;
  }>;
}) {
  const params = await searchParams;
  const callbackUrl = params.callbackUrl || "/";
  return (
    <StatusCard
      title="Sign in"
      description="See the photos from your events and add your own."
      actions={
        <a
          href={`/api/auth/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`}
          className={buttonClass("primary", "md", "w-full")}
        >
          Sign in with Hack Club
        </a>
      }
    />
  );
}
