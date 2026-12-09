import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/StatusCard";
import { createPageOgMetadata } from "@/lib/metadata";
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
      description="Sign in with your Hack Club account to see and share photos."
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
