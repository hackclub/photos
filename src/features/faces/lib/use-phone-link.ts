"use client";

import { useEffect, useEffectEvent, useState } from "react";
import {
  ApiError,
  checkPhoneLink,
  createPhoneLink,
  dropPhoneLink,
  type Mode,
  messageOf,
  type PhoneStatus,
} from "./api";

const ASK_MS = 1200;

/**
 * A code that turns your phone into the camera. It works for as long as this is
 * `wanted`, and makes a new one by itself when it runs out.
 */
export function usePhoneLink({
  wanted,
  onScanned,
  ...options
}: {
  wanted: boolean;
  eventId?: string;
  mode: Mode;
  autoSuggestions: boolean;
  onScanned: (scanId: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<PhoneStatus["status"]>("created");
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const create = useEffectEvent(() => createPhoneLink(options));
  const done = useEffectEvent(onScanned);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another round is another code
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    let token: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    setUrl(null);
    setStatus("created");
    setError(null);

    const ask = async () => {
      if (!token || gone) return;
      try {
        const now = await checkPhoneLink(token);
        if (gone) return;
        setStatus(now.status);
        if (now.status === "completed" && now.scanId) {
          token = null;
          return done(now.scanId);
        }
        if (now.status === "failed") {
          setError(now.error ?? "That didn't work. Try a new code.");
        }
      } catch (failure) {
        if (gone) return;
        if (failure instanceof ApiError && failure.status === 404) {
          token = null;
          return setRound((count) => count + 1);
        }
        // Anything else is the network. Keep asking.
      }
      timer = setTimeout(ask, ASK_MS);
    };
    create().then(
      (link) => {
        if (gone) return dropPhoneLink(link.token);
        token = link.token;
        setUrl(link.url);
        timer = setTimeout(ask, ASK_MS);
      },
      (failure) => !gone && setError(messageOf(failure)),
    );
    return () => {
      gone = true;
      clearTimeout(timer);
      if (token) dropPhoneLink(token);
    };
  }, [wanted, round]);

  return {
    url,
    error,
    status,
    /** Somebody's holding the phone. */
    connected: status === "opened" || status === "processing",
    renew: () => setRound((count) => count + 1),
  };
}
