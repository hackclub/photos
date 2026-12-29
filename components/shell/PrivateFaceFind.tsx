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
      className={buttonClass("ghost", "md", "hidden px-3 sm:inline-flex")}
      aria-label="Find a person by photo"
    >
      <IconFaceId size={19} stroke={2.5} aria-hidden="true" />
      Find
    </Link>
  );
}
