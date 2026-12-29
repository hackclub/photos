"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_JIGGLE,
  deviceCalm,
  type Jiggle,
  jiggle,
  onJiggle,
  pickedJiggle,
  plain,
  still,
} from "./jiggle";

/** All of these also change while the page is open. */
export const useJiggle = (): Jiggle =>
  useSyncExternalStore(onJiggle, jiggle, () => DEFAULT_JIGGLE);
export const usePickedJiggle = (): Jiggle =>
  useSyncExternalStore(onJiggle, pickedJiggle, () => DEFAULT_JIGGLE);
export const useDeviceCalm = () =>
  useSyncExternalStore(onJiggle, deviceCalm, () => false);
export const useStill = () =>
  useSyncExternalStore(onJiggle, still, () => false);
export const usePlain = () =>
  useSyncExternalStore(onJiggle, plain, () => false);
