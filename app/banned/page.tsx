"use client";
import { Button } from "@/components/ui/kit";
import { StatusCard } from "@/components/ui/StatusCard";
import { useAuth } from "@/hooks/useAuth";

export default function BannedPage() {
  const { signOut } = useAuth();
  return (
    <StatusCard
      title="You're banned"
      description="Think that's a mistake? Talk to an admin."
      actions={
        <Button size="lg" onClick={signOut}>
          Sign out
        </Button>
      }
    />
  );
}
