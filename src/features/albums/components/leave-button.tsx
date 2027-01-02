"use client";

import { IconLogout } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink, COMPACT } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { leaveEvent } from "@/features/albums/actions";
import { HoldToDelete } from "@/features/users/components/hold-to-delete";
import { useQuery } from "@/hooks/use-query";

/** Leaving deletes everything you added, so you see it go and have to mean it. */
export function LeaveButton({
  event,
  userId,
  photoCount,
}: {
  event: { id: string; name: string };
  userId: string;
  photoCount: number;
}) {
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  const { data } = useQuery(
    "library",
    asking && photoCount > 0
      ? {
          scope: { kind: "event", eventId: event.id },
          filters: { uploaders: [userId] },
          limit: 9,
        }
      : null,
  );
  const close = () => setAsking(false);
  const leave = async () => {
    const result = await leaveEvent(event.id);
    if (!result.success) return result;
    track("event_left", { event_id: event.id, photo_count: photoCount });
    router.push("/events");
  };
  const one = photoCount === 1;
  const things = one
    ? "your photo"
    : `your ${photoCount.toLocaleString("en-US")} photos`;

  return (
    <>
      <Button title="Leave" className={COMPACT} onClick={() => setAsking(true)}>
        <IconLogout size={18} stroke={2.5} />
        <span className="max-sm:sr-only">Leave</span>
      </Button>
      {asking && photoCount > 0 ? (
        <HoldToDelete
          onClose={close}
          onConfirm={leave}
          photos={data?.items ?? []}
          total={photoCount}
          title={`Leaving deletes ${things}`}
          busyTitle={`Deleting ${things}`}
          action={`Hold to leave and delete ${one ? "it" : "them"}`}
          seconds={5}
          footer={
            <ButtonLink variant="ghost" href="/settings#data" className="mt-3">
              Save a copy first
            </ButtonLink>
          }
        >
          {one ? "The one" : "Everything"} you added to {event.name} is gone for
          everyone, and you can't get it back.
        </HoldToDelete>
      ) : null}
      {asking && photoCount === 0 ? (
        <ConfirmDialog
          title="Leave this album?"
          confirm="Leave"
          cancel="Stay"
          pending="Leaving"
          danger={false}
          wait={0}
          onClose={close}
          onConfirm={leave}
        >
          You didn't add any photos, so nothing gets lost.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
