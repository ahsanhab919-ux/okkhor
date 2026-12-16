import Link from "next/link";
import type { ReactNode } from "react";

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
 * The palette is Disney+'s. The funnel used to repaint its own primary to a saturated blue and pin
 * a black field, which put the whole sign-in flow outside `app/theme.css` — the one reason a token
 * change could not reach it. That local override is gone: the canvas now paints `bg-surface` and
 * inherits the Disney+ dark tokens, so the funnel's white-fill CTA and `#040714` field are the same
 * ones every other surface reads.
 *
 * The column is a phone-width measure, which is every step's shape. The sign-up plan chooser is a
 * three-column comparison grid, so those steps widen *themselves* out of the column rather than the
 * canvas widening around every step.
 *
 * The brand sits on a centered band, not against the viewport edge: Netflix pins its logo ~167px in
 * from the left by centering a ~1188px track and insetting it, rather than letting the mark hug the
 * gutter, and the funnel reads as intentional rather than left-orphaned.
 */
export function AuthCanvas({ children }: { children: ReactNode }) {
  return (
    <div className="okhor-shell dark relative flex min-h-screen flex-col overflow-hidden bg-surface text-on-surface">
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
