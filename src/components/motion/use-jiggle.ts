"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_JIGGLE,
  deviceCalm,
  type Jiggle,
  onJiggle,
  pickedJiggle,
  plain,
  still,
} from "./jiggle";

export const usePickedJiggle = (): Jiggle =>
  useSyncExternalStore(onJiggle, pickedJiggle, () => DEFAULT_JIGGLE);
export const useDeviceCalm = () =>
  useSyncExternalStore(onJiggle, deviceCalm, () => false);
export const useStill = () =>
  useSyncExternalStore(onJiggle, still, () => false);
export const usePlain = () =>
  useSyncExternalStore(onJiggle, plain, () => false);
