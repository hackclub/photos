"use client";
import { track } from "@vercel/analytics";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button-class";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { joinEvent } from "@/features/albums/event-actions";
import { plainError } from "@/lib/plain-error";

interface Props {
  eventId: string;
  requiresInvite: boolean;
}
export default function JoinEventButton({ eventId, requiresInvite }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showInviteInput, setShowInviteInput] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const handleJoin = useCallback(
    async (codeOverride?: string) => {
      setLoading(true);
      setError("");
      track("event_join_started", {
        event_id: eventId,
        requires_invite: requiresInvite,
        has_invite_code: Boolean(codeOverride || inviteCode),
        source: codeOverride ? "invite_url" : "button",
      });
      try {
        const codeToUse = codeOverride || inviteCode;
        const result = await joinEvent(
          eventId,
          requiresInvite ? codeToUse : undefined,
        );
        if (result.success) {
          track("event_joined", {
            event_id: eventId,
            requires_invite: requiresInvite,
            source: codeOverride ? "invite_url" : "button",
          });
          router.refresh();
        } else {
          track("event_join_failed", {
            event_id: eventId,
            requires_invite: requiresInvite,
            error: result.error || "unknown",
          });
          setError(plainError(result.error));
        }
      } catch (_error) {
        track("event_join_failed", {
          event_id: eventId,
          requires_invite: requiresInvite,
          error: "client_exception",
        });
        setError("Couldn't join. Try again?");
      } finally {
        setLoading(false);
      }
    },
    [eventId, inviteCode, requiresInvite, router],
  );
  useEffect(() => {
    const inviteFromUrl = searchParams.get("invite");
    if (inviteFromUrl) {
      setInviteCode(inviteFromUrl);
      if (requiresInvite) {
        handleJoin(inviteFromUrl);
      }
    }
  }, [searchParams, requiresInvite, handleJoin]);
  const problem = error ? (
    <p role="alert" className="mt-2 text-sm text-danger">
      {error}
    </p>
  ) : null;
  if (requiresInvite && !showInviteInput) {
    return (
      <div>
        <button
          type="button"
          onClick={() => {
            track("event_invite_prompt_opened", { event_id: eventId });
            setShowInviteInput(true);
          }}
          className={buttonClass("primary")}
        >
          Join with an invite
        </button>
        {problem}
      </div>
    );
  }
  if (requiresInvite && showInviteInput) {
    return (
      <div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Invite code"
            className="h-10 w-44 rounded-full bg-outline px-4 text-sm font-semibold text-ink placeholder:text-ink-3"
          />
          <button
            type="button"
            onClick={() => handleJoin()}
            disabled={loading || !inviteCode}
            className={buttonClass("primary")}
          >
            {loading ? <LoadingSpinner size="sm" label="Joining…" /> : "Join"}
          </button>
        </div>
        {problem}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        onClick={() => handleJoin()}
        disabled={loading}
        className={buttonClass("primary")}
      >
        {loading ? <LoadingSpinner size="sm" label="Joining…" /> : "Join album"}
      </button>
      {problem}
    </div>
  );
}
