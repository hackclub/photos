"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { getInitials, getSlackAvatarUrl } from "@/lib/user-display";

const SIZES = {
  xs: "size-4 text-[8px]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-12 text-base",
  xl: "size-24 text-2xl",
  "2xl": "size-32 text-4xl",
};

export function Avatar({
  user,
  size = "md",
  className,
}: {
  user: { name: string; slackId?: string | null; avatarUrl?: string | null };
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const url = user.avatarUrl ?? getSlackAvatarUrl(user.slackId);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span
      className={cn(
        "relative flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-raised font-medium text-ink-2",
        SIZES[size],
        className,
      )}
    >
      {url && url !== broken ? (
        <img
          src={url}
          alt={user.name}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(url)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        getInitials(user.name)
      )}
    </span>
  );
}
