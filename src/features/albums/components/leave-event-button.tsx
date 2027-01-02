"use client";
import { IconLogout } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { leaveEvent } from "@/features/albums/event-actions";
import { getLibraryPage } from "@/features/gallery/actions";
import { COMPACT } from "@/components/ui/button-class";
import ConfirmModal from "@/components/ui/confirm-modal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { HoldToDelete } from "@/features/users/components/delete-account-modal";
import { logger } from "@/lib/client-logger";
import { plainError } from "@/lib/plain-error";
import type { MediaItem } from "@/lib/media-types";

interface LeaveEventButtonProps {
  eventId: string;
  eventName: string;
  userId: string;
  photoCount: number;
}

/** Leaving deletes everything you added, so you see it go and have to mean it. */
export default function LeaveEventButton({
  eventId,
  eventName,
  userId,
  photoCount,
}: LeaveEventButtonProps) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<MediaItem[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!open || !photoCount) return;
    let stale = false;
    getLibraryPage({
      scope: { kind: "event", eventId },
      filters: { uploaders: [userId] },
      limit: 9,
    })
      .then((page) => !stale && setMine(page.items))
      .catch((failure) => logger.error("Couldn't load your photos", failure));
    return () => {
      stale = true;
    };
  }, [open, photoCount, eventId, userId]);

  /** Resolves to what went wrong, if anything did. */
  const leave = async () => {
    const facts = { event_id: eventId, photo_count: photoCount };
    track("event_leave_confirmed", facts);
    try {
      const result = await leaveEvent(eventId);
      if (!result.success) {
        track("event_leave_failed", {
          ...facts,
          error: result.error || "unknown",
        });
        return plainError(result.error);
      }
      track("event_left", facts);
      router.push("/events");
      router.refresh();
      return null;
    } catch (failure) {
      logger.error("Error leaving album:", failure);
      track("event_leave_failed", { ...facts, error: "client_exception" });
      return "Couldn't leave. Try again?";
    }
  };
  const close = () => {
    track("event_leave_dialog_closed", {
      event_id: eventId,
      photo_count: photoCount,
    });
    setOpen(false);
  };
  const one = photoCount === 1;
  const things = one
    ? "your photo"
    : `your ${photoCount.toLocaleString("en-US")} photos`;

  return (
    <>
      <Button
        title="Leave"
        className={COMPACT}
        onClick={() => {
          track("event_leave_dialog_opened", {
            event_id: eventId,
            photo_count: photoCount,
          });
          setError("");
          setOpen(true);
        }}
      >
        <IconLogout size={18} stroke={2.5} />
        <span className="max-sm:sr-only">Leave</span>
      </Button>

      {photoCount > 0 ? (
        <HoldToDelete
          isOpen={open}
          onClose={close}
          onConfirm={leave}
          uploads={mine}
          total={photoCount}
          title={`Leaving deletes ${things}`}
          busyTitle={`Deleting ${things}`}
          action={`Hold to leave and delete ${one ? "it" : "them"}`}
          seconds={5}
          footer={
            <Link
              href="/settings#data"
              className="mt-3 rounded-full px-4 py-2.5 text-sm font-semibold text-ink-2 hover:text-ink"
            >
              Save a copy first
            </Link>
          }
        >
          {one ? "The one" : "Everything"} you added to {eventName} is gone for
          everyone, and you can't get it back.
        </HoldToDelete>
      ) : (
        <ConfirmModal
          isOpen={open}
          onClose={() => !leaving && close()}
          onConfirm={async () => {
            setLeaving(true);
            const problem = await leave();
            if (problem) {
              setError(problem);
              setLeaving(false);
            }
          }}
          title="Leave this album?"
          message={error || "You didn't add any photos, so nothing gets lost."}
          confirmText={
            leaving ? <LoadingSpinner size="sm" label="Leaving" /> : "Leave"
          }
          danger={false}
          disabled={leaving}
          cancelText="Stay"
          timerSeconds={0}
        />
      )}
    </>
  );
}
