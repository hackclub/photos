"use client";

import { track } from "@vercel/analytics";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import { joinEvent } from "@/features/albums/actions";
import { useAction } from "@/hooks/use-action";

/** Joins an album. An invite link does it by itself. */
export function JoinButton({
  eventId,
  requiresInvite,
}: {
  eventId: string;
  requiresInvite: boolean;
}) {
  const router = useRouter();
  const invite = useSearchParams().get("invite") ?? "";
  const [code, setCode] = useState(invite);
  const [asking, setAsking] = useState(false);
  const [join, { pending, error }] = useAction(joinEvent, {
    onSuccess: () => {
      track("event_joined", { event_id: eventId });
      router.refresh();
    },
  });
  const joinWithLink = useEffectEvent(() => void join(eventId, invite));
  useEffect(() => {
    if (invite && requiresInvite) joinWithLink();
  }, [invite, requiresInvite]);

  return (
    <div>
      {requiresInvite && asking ? (
        <form
          action={() => void join(eventId, code)}
          className="flex items-center gap-2"
        >
          <input
            // biome-ignore lint/a11y/noAutofocus: you just asked for it
            autoFocus
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-label="Invite code"
            placeholder="Invite code"
            className="h-10 w-44 rounded-full bg-raised px-4 text-sm font-semibold text-ink placeholder:text-ink-3"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={!code.trim()}
            pending={pending && "Joining…"}
          >
            Join
          </Button>
        </form>
      ) : (
        <Button
          variant="primary"
          pending={pending && "Joining…"}
          onClick={() =>
            requiresInvite ? setAsking(true) : void join(eventId)
          }
        >
          {requiresInvite ? "Join with an invite" : "Join album"}
        </Button>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}
