"use client";

import { useSyncExternalStore } from "react";

type Hints = Navigator & {
  deviceMemory?: number;
  connection?: EventTarget & { saveData?: boolean };
};

/** Small phones and data savers get the small thumbnails only. */
function constrained() {
  const { connection, deviceMemory, hardwareConcurrency } = navigator as Hints;
  if (connection?.saveData) return true;
  return deviceMemory === undefined
    ? (hardwareConcurrency || 2) <= 4
    : deviceMemory <= 4;
}

const subscribe = (tell: () => void) => {
  const { connection } = navigator as Hints;
  connection?.addEventListener("change", tell);
  return () => connection?.removeEventListener("change", tell);
};

export const useConstrainedImages = () =>
  useSyncExternalStore(subscribe, constrained, () => true);
