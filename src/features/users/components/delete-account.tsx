"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { deleteAccount } from "@/features/users/actions";
import type { MediaItem } from "@/lib/media-types";
import { HoldToDelete } from "./hold-to-delete";

export function DeleteAccount({ photos }: { photos: MediaItem[] }) {
  const [asking, setAsking] = useState(false);
  return (
    <section className="mx-auto mt-16 flex max-w-xl flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-ink">
          Delete your account
        </h2>
        <p className="text-sm text-ink-2">With everything you ever added.</p>
      </div>
      <Button variant="danger" onClick={() => setAsking(true)}>
        Delete
      </Button>
      {asking ? (
        <HoldToDelete
          title="Delete your account?"
          busyTitle="Deleting everything"
          action="Hold to delete it all"
          seconds={8}
          photos={photos}
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            const result = await deleteAccount();
            if (!result.success) return result;
            window.location.assign("/account-deleted");
            // Stay as you are until the next page is here.
            return new Promise<never>(() => {});
          }}
        >
          Your photos, comments, likes and profile all go. Nobody can get them
          back, not even us.
        </HoldToDelete>
      ) : null}
    </section>
  );
}
