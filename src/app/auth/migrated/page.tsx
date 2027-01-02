import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";

export default async function MigratedPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const params = await searchParams;
  const message = params.message
    ? decodeURIComponent(params.message)
    : "Your photos are on your other account now. Sign in with that one.";

  return (
    <StatusCard
      title="Your account moved"
      description={message}
      actions={
        <Link
          prefetch={false}
          href="/auth/signin"
          className={buttonClass("primary", "lg")}
        >
          Sign in
        </Link>
      }
    />
  );
}
