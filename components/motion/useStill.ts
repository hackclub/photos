"use client";

import { useSyncExternalStore } from "react";
import { still } from "./flights";

const listen = (tell: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};

/** True for people who asked for less motion, also when they change it later. */
export const useStill = () => useSyncExternalStore(listen, still, () => false);
