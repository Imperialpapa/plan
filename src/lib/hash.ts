import { useSyncExternalStore } from "react";

const watchHash = (check: () => void) => {
  window.addEventListener("hashchange", check);
  return () => window.removeEventListener("hashchange", check);
};

/** What follows the "#" in the address. Browsers don't send it to the server. */
export const useHash = () => useSyncExternalStore(watchHash, () => window.location.hash.slice(1), () => "");
