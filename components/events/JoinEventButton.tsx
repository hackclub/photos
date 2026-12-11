"use client";
import { track } from "@vercel/analytics";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { joinEvent } from "@/app/actions/events";
import { buttonClass } from "@/components/ui/button-class";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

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
  const handleJoin = useCallback(
    async (codeOverride?: string) => {
      setLoading(true);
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
          alert(result.error || "Failed to join album");
        }
      } catch (_error) {
        track("event_join_failed", {
          event_id: eventId,
          requires_invite: requiresInvite,
          error: "client_exception",
        });
        alert("Failed to join album");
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
  if (requiresInvite && !showInviteInput) {
    return (
      <button
        type="button"
        onClick={() => {
          track("event_invite_prompt_opened", { event_id: eventId });
          setShowInviteInput(true);
        }}
        className={buttonClass("primary")}
      >
        Join album (invite required)
      </button>
    );
  }
  if (requiresInvite && showInviteInput) {
    return (
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
          placeholder="Enter invite code"
          className="h-9 rounded-ctl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 transition-colors focus:border-line-strong"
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
    );
  }
  return (
    <button
      type="button"
      onClick={() => handleJoin()}
      disabled={loading}
      className={buttonClass("primary")}
    >
      {loading ? <LoadingSpinner size="sm" label="Joining…" /> : "Join album"}
    </button>
  );
}
