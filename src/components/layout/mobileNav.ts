"use client";

import { useSyncExternalStore } from "react";

/** Open/closed state of the sidebar drawer on small screens, shared by the header's menu button and the sidebar. */
let open = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const mobileNav = {
  open: () => { open = true; emit(); },
  close: () => { if (open) { open = false; emit(); } },
  toggle: () => { open = !open; emit(); },
};

export function useMobileNavOpen(): boolean {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => open,
    () => false,
  );
}
