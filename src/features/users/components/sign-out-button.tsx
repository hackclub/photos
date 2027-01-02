"use client";

import { useSignOut } from "@/components/layout/account-menu";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  return (
    <Button size="lg" onClick={useSignOut()}>
      Sign out
    </Button>
  );
}
