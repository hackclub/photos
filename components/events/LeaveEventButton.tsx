"use client";
import { IconLogout } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { leaveEvent } from "@/app/actions/events";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";

interface LeaveEventButtonProps {
  eventId: string;
  photoCount: number;
}
export default function LeaveEventButton({
  eventId,
  photoCount,
}: LeaveEventButtonProps) {
  const [showDialog, setShowDialog] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const router = useRouter();
  const handleLeave = async () => {
    setIsLeaving(true);
    track("event_leave_started", {
      event_id: eventId,
      photo_count: photoCount,
    });
    try {
      const result = await leaveEvent(eventId);
      if (result.success) {
        track("event_left", {
          event_id: eventId,
          photo_count: photoCount,
        });
        router.push("/events");
        router.refresh();
      } else {
        track("event_leave_failed", {
          event_id: eventId,
          photo_count: photoCount,
          error: result.error || "unknown",
        });
        alert(result.error || "Failed to leave album");
        setIsLeaving(false);
      }
    } catch (error) {
      logger.error("Error leaving album:", error);
      track("event_leave_failed", {
        event_id: eventId,
        photo_count: photoCount,
        error: "client_exception",
      });
      alert("Failed to leave album");
      setIsLeaving(false);
    }
  };
  const closeDialog = (eventName: string) => {
    track(eventName, { event_id: eventId, photo_count: photoCount });
    setShowDialog(false);
  };
  return (
    <>
      <Button
        onClick={() => {
          track("event_leave_dialog_opened", {
            event_id: eventId,
            photo_count: photoCount,
          });
          setShowDialog(true);
        }}
      >
        <IconLogout size={16} stroke={1.75} />
        Leave album
      </Button>

      <ConfirmModal
        isOpen={showDialog}
        onClose={() => !isLeaving && closeDialog("event_leave_dialog_closed")}
        onConfirm={handleLeave}
        title="Leave this album?"
        message={
          <div className="space-y-2">
            <p className="text-ink">
              All your photos in this album will be permanently deleted.
            </p>
            <p>
              {photoCount === 0
                ? "You haven't uploaded any photos to this album yet."
                : photoCount === 1
                  ? "You have 1 photo in this album that will be deleted."
                  : `You have ${photoCount} photos in this album that will be deleted.`}{" "}
              This cannot be undone.
            </p>
          </div>
        }
        confirmText={
          isLeaving ? (
            <LoadingSpinner size="sm" label="Leaving…" />
          ) : (
            "Leave album"
          )
        }
        disabled={isLeaving}
        timerSeconds={0}
      />
    </>
  );
}
