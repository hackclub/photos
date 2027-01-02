"use client";

import { useEffect, useState } from "react";
import { savePoster } from "@/features/gallery/actions";
import { putFile } from "@/features/uploads/lib/transfer";
import { videoStill } from "@/features/uploads/lib/video";
import { createLimiter } from "@/lib/concurrency";

const limit = createLimiter("video-stills", 2);
const tried = new Set<string>();

/**
 * For a video that has no still yet. Whoever sees it first makes one, and it's
 * saved for everyone after them.
 */
export function VideoThumb({ id }: { id: string }) {
  const [still, setStill] = useState<string | null>(null);
  useEffect(() => {
    if (tried.has(id)) return;
    tried.add(id);
    const stop = new AbortController();
    const { signal } = stop;
    void limit(async () => {
      const response = await fetch(`/media/${id}/thumbnail`, {
        method: "POST",
        signal,
      });
      const { uploadUrl } = await response.json();
      const made = uploadUrl && (await videoStill(`/media/${id}`, signal));
      if (!made) return;
      setStill(URL.createObjectURL(made.blob));
      await putFile(uploadUrl, made.blob, "image/jpeg", signal);
      await savePoster(id);
    }).catch(() => {});
    return () => stop.abort();
  }, [id]);
  useEffect(() => {
    if (still) return () => URL.revokeObjectURL(still);
  }, [still]);
  return still ? (
    <img
      src={still}
      alt=""
      draggable={false}
      className="size-full object-cover"
    />
  ) : null;
}
