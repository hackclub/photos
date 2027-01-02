import { ButtonLink } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";

const KNOWN: Record<string, string> = {
  AccessDenied: "You're not allowed in with that account.",
  Verification: "That link ran out. Get a new one.",
  OAuthAccountNotLinked: "That email already has an account here.",
  SessionRequired: "Sign in to see this.",
};

export default async function AuthErrorPage({
  searchParams,
}: PageProps<"/auth/error">) {
  const { error } = await searchParams;
  return (
    <StatusCard
      title="Couldn't sign you in"
      description={
        KNOWN[String(error)] ?? "Hack Club sign in didn't go through."
      }
      actions={
        <>
          <ButtonLink variant="primary" size="lg" href="/auth/signin">
            Try again
          </ButtonLink>
          <ButtonLink size="lg" href="/">
            Back to photos
          </ButtonLink>
        </>
      }
    />
  );
}
