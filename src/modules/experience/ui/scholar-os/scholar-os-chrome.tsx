"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { ScholarOsToastTone } from "./toast-container";

/**
 * The shell's imperative affordances, handed to the screens it wraps. The okhor-new prototype exposed
 * these through `AppContext`; here they are a small React context owned by the shell island, so a
 * screen can raise a toast in the shell's chrome without the layout having to thread callbacks
 * through the server tree (see `docs/architecture/scholar-os-analytics-slice.md` §6).
 */
type ScholarOsChrome = {
  showToast: (message: string, tone: ScholarOsToastTone) => void;
};

const ScholarOsChromeContext = createContext<ScholarOsChrome | undefined>(undefined);

/** Provides the shell's affordances to the server-rendered screen tree it wraps (an island itself). */
export function ScholarOsChromeProvider({
  showToast,
  children,
}: ScholarOsChrome & { children: ReactNode }) {
  const chrome = useMemo(() => ({ showToast }), [showToast]);

  return <ScholarOsChromeContext.Provider value={chrome}>{children}</ScholarOsChromeContext.Provider>;
}

/** Reads the shell's affordances from a screen island. Throws when used outside `ScholarOsShell`. */
export function useScholarOsChrome(): ScholarOsChrome {
  const chrome = useContext(ScholarOsChromeContext);

  if (!chrome) {
    throw new Error("useScholarOsChrome must be used inside ScholarOsShell.");
  }

  return chrome;
}
