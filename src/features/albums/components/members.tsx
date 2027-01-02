"use client";

import Link from "next/link";
import { useState } from "react";
import { profileOf } from "@/components/layout/nav";
import { Avatar } from "@/components/ui/avatar";
import { Dialog } from "@/components/ui/dialog";
import type { PublicUser } from "@/lib/user-display";

/** A few faces and a number. Press it to see everyone. */
export function Members({
  members,
  count,
}: {
  members: PublicUser[];
  count: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 hover:underline hover:decoration-2 hover:underline-offset-4"
      >
        <span className="flex -space-x-2">
          {members.slice(0, 5).map((member) => (
            <Avatar
              key={member.id}
              user={member}
              size="sm"
              className="size-6 text-ink ring-2 ring-canvas"
            />
          ))}
        </span>
        {count} {count === 1 ? "person" : "people"}
      </button>
      {open ? (
        <Dialog
          title="Who's in it"
          onClose={() => setOpen(false)}
          className="px-2"
        >
          <ul>
            {members.map((member) => (
              <li key={member.id}>
                <Link
                  prefetch={false}
                  href={profileOf(member)}
                  className="flex items-center gap-3 rounded-ctl px-3 py-2 transition-colors hover:bg-raised"
                >
                  <Avatar user={member} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">
                      {member.name}
                    </span>
                    {member.handle ? (
                      <span className="block truncate text-[13px]">
                        @{member.handle}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Dialog>
      ) : null}
    </>
  );
}
