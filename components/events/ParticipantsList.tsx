"use client";

import { IconUsers, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import UserAvatar from "@/components/ui/UserAvatar";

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
        className="inline-flex items-center gap-1.5 text-ink-2 transition-colors hover:text-ink"
      >
        <IconUsers size={16} stroke={1.75} />
        <span>
          {count} {count === 1 ? "participant" : "participants"}
        </span>
      </button>

      {isOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <button
              type="button"
              aria-label="Close"
              className="absolute inset-0 bg-black/70"
              onClick={() => setIsOpen(false)}
            />
            <div className="relative flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface">
              <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-4">
                <h3 className="text-base font-semibold text-ink">
                  Participants
                </h3>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
                >
                  <IconX size={18} stroke={1.75} />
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
                          <p className="truncate text-sm text-ink">
                            {user.name}
                          </p>
                          {user.handle && (
                            <p className="truncate text-xs text-ink-3">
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
