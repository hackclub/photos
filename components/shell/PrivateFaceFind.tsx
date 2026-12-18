"use client";

import { IconFaceId } from "@tabler/icons-react";
import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { buttonClass } from "@/components/ui/button-class";
import { canUsePrivateFaceFind } from "@/lib/private-face-find";

export function PrivateFaceFind() {
  const { user } = useAuth();
  if (!canUsePrivateFaceFind(user)) return null;
  return (
    <Link
      href="/face-find"
      className={buttonClass("ghost", "sm", "rounded-full")}
      aria-label="Find a person by photo"
    >
      <IconFaceId size={16} stroke={1.75} aria-hidden="true" />
      Find
    </Link>
  );
}
