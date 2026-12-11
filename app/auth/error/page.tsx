import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/StatusCard";
export default async function ErrorPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    message?: string;
  }>;
}) {
  const params = await searchParams;
  const error = params.error;
  const message = params.message;
  const errorMessages: Record<string, string> = {
    Configuration: "There is a problem with the server configuration.",
    AccessDenied: "You do not have permission to sign in.",
    Verification: "The verification link may have expired.",
    OAuthSignin: "Error constructing an authorization URL.",
    OAuthCallback: "Error handling the callback from the OAuth provider.",
    OAuthCreateAccount: "Could not create an OAuth account.",
    EmailCreateAccount: "Could not create email account.",
    Callback: "Error in the OAuth callback handler.",
    OAuthAccountNotLinked: "Email already associated with another account.",
    EmailSignin: "Check your email address.",
    CredentialsSignin: "Sign in failed. Check your credentials.",
    SessionRequired: "Please sign in to access this page.",
    default: "An unexpected error occurred.",
    no_code: "No authorization code received from Hack Club.",
    auth_failed: "Authentication failed. Please try again.",
  };
  const errorMessage = error
    ? errorMessages[error] || errorMessages.default
    : errorMessages.default;
  let detail: string | undefined;
  if (message) {
    try {
      detail = decodeURIComponent(message);
    } catch {
      detail = message;
    }
  }
  return (
    <StatusCard
      title="Sign-in failed"
      description={errorMessage}
      actions={
        <>
          <Link
            prefetch={false}
            href="/auth/signin"
            className={buttonClass("primary", "md", "w-full")}
          >
            Try again
          </Link>
          <Link
            prefetch={false}
            href="/"
            className={buttonClass("ghost", "md", "w-full")}
          >
            Go home
          </Link>
        </>
      }
    >
      {detail ? (
        <p className="mt-3 break-words font-mono text-xs text-ink-3">
          {detail}
        </p>
      ) : null}
    </StatusCard>
  );
}
