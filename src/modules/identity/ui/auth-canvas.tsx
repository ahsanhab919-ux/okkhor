import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { AuthBackdrop } from "./auth-backdrop";

/**
 * The shared canvas for the whole sign-in funnel (`/auth`, `/auth/step-up`, `/auth/verify`,
 * `/auth/admin`, `/auth/owner`).
 *
 * Netflix keeps every step of its sign-in flow — credentials, one-time code, verification — on one
 * continuous canvas, so nothing reads as leaving the flow and re-entering the product. This is that
 * frame: the dimmed cover wall from `AuthBackdrop` under the brand alone, with a single centered
 * column for whichever panel the step renders. The marketing header, landing link, locale chip, and
 * federated footer the ported screens carried are deliberately gone — they pull the reader back out
 * of the funnel before they finish signing in.
 *
 * The palette is black-and-blue. The global night tokens resolve `primary` to a pale, washed
 * periwinkle, which over a dark collage turns the whole screen a single flat blue. So the funnel
 * repaints its own primary to a saturated blue: black is the field, blue is the one accent that
 * lights it. The override is scoped to this subtree, so every other surface keeps the global tokens.
 *
 * The column is a phone-width measure, which is every step's shape. The sign-up plan chooser is the
 * one exception — it is a three-column comparison grid — so that step widens *itself* out of the
 * column rather than the canvas widening around every step.
 *
 * The brand sits on a centered band, not against the viewport edge: Netflix pins its logo ~167px in
 * from the left by centering a ~1188px track and insetting it, rather than letting the mark hug the
 * gutter, and the funnel reads as intentional rather than left-orphaned.
 */
export function AuthCanvas({ children }: { children: ReactNode }) {
  return (
    <div
      className="okhor-shell dark relative flex min-h-screen flex-col overflow-hidden bg-black text-on-surface"
      style={
        {
          "--okkhor-primary": "#3b82f6",
          "--okkhor-primary-container": "#1d4ed8",
          "--okkhor-on-primary": "#ffffff",
        } as CSSProperties
      }
    >
      <AuthBackdrop />

      <header className="relative z-10 py-6">
        <div className="mx-auto w-full max-w-[1188px] px-6 lg:px-12">
          <Link href="/" className="text-2xl font-extrabold font-headline tracking-tight text-on-surface">
            Okkhor
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-start justify-center px-4 pt-8 pb-16">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
