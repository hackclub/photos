import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";
export default async function ErrorPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
  }>;
}) {
  const params = await searchParams;
  const error = params.error;
  const known: Record<string, string> = {
    AccessDenied: "You're not allowed in with that account.",
    Verification: "That link ran out. Get a new one.",
    OAuthAccountNotLinked: "That email already has an account here.",
    SessionRequired: "Sign in to see this.",
  };
  const errorMessage =
    (error && known[error]) || "Hack Club sign in didn't go through.";
  return (
    <StatusCard
      title="Couldn't sign you in"
      description={errorMessage}
      actions={
        <>
          <Link
            prefetch={false}
            href="/auth/signin"
            className={buttonClass("primary", "lg")}
          >
            Try again
          </Link>
          <Link
            prefetch={false}
            href="/"
            className={buttonClass("secondary", "lg")}
          >
            Back to photos
          </Link>
        </>
      }
    />
  );
}
