/**
 * The post-sign-in brand sting trigger (`2026-12-05-auth-reset-ux-design.md` §7.2, D11).
 *
 * `identity` owns the moment authentication completes; the sting *overlay* is owned by `experience`
 * and mounted once in the shell. To avoid a new `identity → experience` module edge (identity's
 * only cross-module edge is `platform`, `module-boundaries.md` §5.1), the two sides agree on a
 * plain string contract instead of an import:
 *
 *   - `SIGNIN_STING_EVENT` — a `CustomEvent` name the overlay listens for (soft navigation), and
 *   - `SIGNIN_STING_FLAG`  — a `sessionStorage` key the overlay reads on mount (hard navigation).
 *
 * The overlay declares the same two literals in `experience/ui/consumer/brand-sign-in-sting.tsx`.
 * Changing either name is a two-file change by design — it is a wire format, not an implementation
 * detail.
 */
export const SIGNIN_STING_EVENT = "okkhor:signin-sting";
export const SIGNIN_STING_FLAG = "okkhor_signin_sting";

/**
 * Signals a completed authentication so the shell may play the brand sting. Called on every success
 * path — login (not step-up), registration, and step-up confirmation. It is best-effort: a browser
 * without `CustomEvent` or with `sessionStorage` disabled still completes sign-in, because the event
 * and the flag are decorative cues, never load-bearing.
 */
export function markSignInSting(): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
  } catch {
    // A non-browser `CustomEvent` must never break sign-in; the flag below is the fallback.
  }

  try {
    window.sessionStorage.setItem(SIGNIN_STING_FLAG, "1");
  } catch {
    // Private-mode `sessionStorage` is unavailable; the live event still covers soft navigation.
  }
}
