import { ButtonLink } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";

export default async function MigratedPage({
  searchParams,
}: PageProps<"/auth/migrated">) {
  const { message } = await searchParams;
  return (
    <StatusCard
      title="Your account moved"
      description={
        message ??
        "Your photos are on your other account now. Sign in with that one."
      }
      actions={
        <ButtonLink variant="primary" size="lg" href="/auth/signin">
          Sign in
        </ButtonLink>
      }
    />
  );
}
