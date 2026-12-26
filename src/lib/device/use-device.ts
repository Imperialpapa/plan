"use client";

import { use, useSyncExternalStore } from "react";
import { browser } from "react-dom";
import type { Plan } from "../plan";
import { planOf } from "./goals";
import type { DeviceState } from "./state";
import { getState, load, subscribe } from "./store";

/**
 * What is kept on this device. Components that use this only render in the
 * browser: the server has no plans to show, and sends the nearest Suspense
 * fallback instead.
 */
export function useDevice(): DeviceState {
  use(browser("The plans are on the device."));
  // Every time, even when it is done: React must see the same calls when it picks up a render it had to stop.
  use(load());
  return useSyncExternalStore(subscribe, getState, getState)!;
}

export const usePlan = (): Plan => planOf(useDevice().goals);

/** Tells which goals the person's other devices don't have. Without an account nobody needs to be told. */
export function useHereOnly(): (goalId: string) => boolean {
  const { goals, share } = useDevice();
  return (goalId) => share !== null && goals.get(goalId)?.isShared !== true;
}
