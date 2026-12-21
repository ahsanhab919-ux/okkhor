"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ownerLogout } from "@/src/modules/identity/client/session-client";

export function OwnerHeaderActions({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setSigningOut(true);
    setError(null);
    try {
      await ownerLogout();
      router.replace("/auth/owner");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign out failed. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {error ? (
        <span role="alert" className="text-xs font-medium text-error">
          {error}
        </span>
      ) : null}
      <Link
        href="/admin-console"
        className="rounded-lg border border-outline-variant/35 bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface hover:border-primary/60 hover:text-primary transition-colors"
      >
        Admin Console
      </Link>
      <span className="hidden sm:inline text-xs font-semibold text-on-surface-variant">
        {displayName}
      </span>
      <button
        type="button"
        disabled={signingOut}
        onClick={() => void handleSignOut()}
        className="rounded-lg border border-error/35 bg-error/10 px-3 py-1.5 text-xs font-bold text-error hover:bg-error/15 disabled:opacity-50 transition-colors"
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
