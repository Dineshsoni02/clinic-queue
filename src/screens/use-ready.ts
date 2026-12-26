import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;

/**
 * False in the page as the server sends it, true as soon as its buttons work. Until then they have
 * to be disabled, because a quick click would be lost, and Enter would make the browser send the
 * form by itself.
 */
export function useReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
