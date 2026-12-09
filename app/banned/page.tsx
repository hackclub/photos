"use client";
import { StatusCard } from "@/components/ui/StatusCard";
import { Button } from "@/components/ui/kit";
import { useAuth } from "@/hooks/useAuth";

export default function BannedPage() {
  const { signOut } = useAuth();
  return (
    <StatusCard
      title="Your account is banned"
      description="Contact an admin if you think this is a mistake."
      actions={
        <Button onClick={signOut} className="w-full">
          Sign out
        </Button>
      }
    />
  );
}
