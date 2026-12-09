import Link from "next/link";
import { StatusCard } from "@/components/ui/StatusCard";
import { buttonClass } from "@/components/ui/button-class";

export default async function MigratedPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const params = await searchParams;
  const message = params.message
    ? decodeURIComponent(params.message)
    : "Your account has been migrated. Please sign in with the new account.";

  return (
    <StatusCard
      title="Account migrated"
      description={message}
      actions={
        <Link
          prefetch={false}
          href="/auth/signin"
          className={buttonClass("primary", "md", "w-full")}
        >
          Sign in
        </Link>
      }
    />
  );
}
