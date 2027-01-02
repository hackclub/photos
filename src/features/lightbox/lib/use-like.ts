"use client";

import { useEffect, useState } from "react";
import { notify } from "@/components/ui/notify";
import { setMediaLike } from "@/features/lightbox/actions";
import type { MediaItem } from "@/lib/media-types";
import { query } from "@/lib/query";

type Like = { liked: boolean; likeCount: number };

/** Whether you like a photo, and how many others do. */
export function useLike(item: MediaItem, signedIn: boolean) {
  const [likes, setLikes] = useState<Record<string, Like>>({});
  const { id, likeCount } = item;
  const known = id in likes;
  const like = likes[id] ?? { liked: false, likeCount };

  useEffect(() => {
    if (known) return;
    const stop = new AbortController();
    // Racing past photos shouldn't ask about every one of them.
    const timer = setTimeout(async () => {
      const found = await query("likes", id, stop.signal).catch(() => null);
      // You may have been faster.
      if (found) setLikes((now) => ({ [id]: found, ...now }));
    }, 120);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [id, known]);

  const toggle = async () => {
    if (!signedIn) return notify("Sign in to like photos");
    const liked = !like.liked;
    const count = Math.max(0, like.likeCount + (liked ? 1 : -1));
    setLikes((now) => ({ ...now, [id]: { liked, likeCount: count } }));
    const result = await setMediaLike(id, liked).catch(() => null);
    if (!result?.success) setLikes((now) => ({ ...now, [id]: like }));
  };
  return { ...like, toggle };
}
