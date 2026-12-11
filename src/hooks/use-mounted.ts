"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** false during SSR and hydration, true afterwards — without an extra effect-driven render. */
export function useMounted() {
  return useSyncExternalStore(noop, () => true, () => false);
}
