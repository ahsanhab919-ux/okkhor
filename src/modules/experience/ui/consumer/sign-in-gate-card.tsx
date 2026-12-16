import Link from "next/link";

/**
 * The single-door gate card: the one shared affordance every gated page shows a guest — a lock
 * eyebrow, a why-heading, a lead, and a sign-in link that returns the visitor to `next` after
 * authentication. Both `/scholar-verify` and `/community/new` render it, so the "sign in to
 * continue" moment is identical everywhere (the Netflix single-door pattern). The page supplies its
 * own positioning wrapper; this component is the card only.
 */
export function SignInGateCard({
  eyebrow,
  title,
  lead,
  signInLabel,
  next,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  signInLabel: string;
  /** The in-app path to return to after sign-in; encoded here so every gate links the same way. */
  next: string;
}) {
  return (
    <section
      className="max-w-lg w-full p-8 rounded-2xl bg-surface-container border border-outline-variant/25 shadow-xl space-y-4"
      role="alert"
    >
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
        <span className="material-symbols-outlined text-sm">lock</span>
        {eyebrow}
      </span>
      <h1 className="font-headline text-2xl font-extrabold text-on-surface">{title}</h1>
      <p className="text-sm text-on-surface-variant leading-relaxed">{lead}</p>
      <div className="pt-2">
        <Link
          className="inline-flex px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
          href={`/auth?next=${encodeURIComponent(next)}`}
        >
          {signInLabel}
        </Link>
      </div>
    </section>
  );
}
