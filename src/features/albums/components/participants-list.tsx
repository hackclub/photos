"use client";

import { IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import UserAvatar from "@/components/ui/user-avatar";

interface Participant {
  user: {
    id: string;
    name: string;
    handle: string | null;
    slackId: string | null;
    avatarUrl?: string | null;
  };
  joinedAt?: string | Date;
}

interface ParticipantsListProps {
  participants: Participant[];
  count: number;
}

export default function ParticipantsList({
  participants,
  count,
}: ParticipantsListProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-1.5 hover:underline hover:decoration-2 hover:underline-offset-4"
      >
        {participants.length > 0 ? (
          <span className="flex -space-x-2">
            {participants.slice(0, 5).map(({ user }) => (
              <UserAvatar
                key={user.id}
                user={user}
                size="sm"
                className="!size-6 text-ink ring-2 ring-canvas"
              />
            ))}
          </span>
        ) : null}
        <span>
          {count} {count === 1 ? "person" : "people"}
        </span>
      </button>

      {isOpen &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
            <button
              type="button"
              aria-label="Close"
              className="scrim absolute inset-0 bg-black/75"
              onClick={() => setIsOpen(false)}
            />
            <div className="sheet relative flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-[28px] bg-surface shadow-2xl">
              <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
                <h3 className="lettering text-2xl text-ink">Who's in it</h3>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
                >
                  <IconX size={20} stroke={2.5} />
                </button>
              </div>

              <div className="overflow-y-auto p-2">
                {participants.length === 0 ? (
                  <p className="p-8 text-center text-sm text-ink-3">
                    No participants yet.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {participants.map(({ user }) => (
                      <Link
                        prefetch={false}
                        key={user.id}
                        href={`/users/${user.handle || user.id}`}
                        className="flex items-center gap-3 rounded-ctl px-3 py-2 transition-colors hover:bg-raised"
                      >
                        <UserAvatar user={user} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold text-ink">
                            {user.name}
                          </p>
                          {user.handle && (
                            <p className="truncate text-[13px] text-ink-2">
                              @{user.handle}
                            </p>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
