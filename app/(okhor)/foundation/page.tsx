import type { ReactNode } from "react";

const TOKENS: Array<{ name: string; className: string }> = [
  { name: "surface", className: "bg-surface" },
  { name: "surface-container-lowest", className: "bg-surface-container-lowest" },
  { name: "surface-container-low", className: "bg-surface-container-low" },
  { name: "surface-container", className: "bg-surface-container" },
  { name: "surface-container-high", className: "bg-surface-container-high" },
  { name: "surface-container-highest", className: "bg-surface-container-highest" },
  { name: "primary", className: "bg-primary" },
  { name: "primary-container", className: "bg-primary-container" },
  { name: "secondary", className: "bg-secondary" },
  { name: "secondary-container", className: "bg-secondary-container" },
  { name: "tertiary", className: "bg-tertiary" },
  { name: "tertiary-container", className: "bg-tertiary-container" },
  { name: "error", className: "bg-error" },
  { name: "error-container", className: "bg-error-container" },
  { name: "outline", className: "bg-outline" },
  { name: "outline-variant", className: "bg-outline-variant" },
];

const ICONS = [
  "dashboard",
  "video_library",
  "database",
  "payments",
  "account_balance_wallet",
  "admin_panel_settings",
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="animate-okkhor-fade-in rounded-xl border border-outline-variant/20 bg-surface-container p-6">
      <h3 className="mb-4 font-headline text-sm font-bold tracking-widest text-outline uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Foundation proof for the okhor-new design layer. This is a throwaway acceptance surface for
 * the Tailwind 4 + `--okkhor-*` foundation — the real screens replace it as they are ported.
 */
export default function FoundationPage() {
  return (
    <main className="mx-auto grid w-full max-w-[1200px] gap-6 p-6 sm:p-8">
      <header className="animate-okkhor-slide-up">
        <p className="mb-2 font-label text-xs font-bold tracking-[0.12em] text-primary uppercase">
          Okkhor design foundation
        </p>
        <h1 className="mb-2 font-headline text-4xl leading-tight font-semibold tracking-normal sm:text-5xl">
          The Illuminated Archive
        </h1>
        <p className="max-w-[62ch] leading-relaxed text-on-surface-variant">
          Tailwind 4 utilities, the <code>--okkhor-*</code> Material tokens, the Manrope / Inter /
          Hind Siliguri type scale, and Material Symbols — all loaded only inside this shell.
        </p>
      </header>

      <Section title="Material tokens">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {TOKENS.map((token) => (
            <div key={token.name} className="grid gap-2">
              <div
                className={`h-14 rounded-lg border border-outline-variant/40 ${token.className}`}
              />
              <span className="font-label text-[11px] leading-tight text-on-surface-variant">
                {token.name}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Type scale">
          <div className="grid gap-2">
            <p className="font-headline text-3xl font-extrabold">
              Manrope headline — বাঙলা কণ্ঠস্বর
            </p>
            <p className="font-body text-base text-on-surface-variant">
              Inter body — journal club research episodes and scholarly discourse.
            </p>
            <p className="font-bangla text-lg">হিন্দ সিলিগুড়ি — বাংলা পাঠের জন্য।</p>
          </div>
        </Section>

        <Section title="Material Symbols">
          <div className="flex flex-wrap gap-4">
            {ICONS.map((icon) => (
              <span
                key={icon}
                aria-hidden="true"
                className="grid size-12 place-items-center rounded-lg border border-outline-variant/20 bg-surface-container-high text-primary"
              >
                <span className="material-symbols-outlined">{icon}</span>
              </span>
            ))}
            <span className="grid size-12 place-items-center rounded-lg bg-primary text-on-primary">
              <span className="material-symbols-filled">star</span>
            </span>
          </div>
        </Section>
      </div>

      <Section title="Motion">
        <div className="flex flex-wrap gap-3">
          <span className="animate-okkhor-slide-up rounded-full bg-secondary-container px-4 py-2 font-label text-sm text-on-secondary-container">
            okkhor-slide-up
          </span>
          <span className="animate-okkhor-fade-in rounded-full bg-tertiary-container px-4 py-2 font-label text-sm text-on-tertiary-container">
            okkhor-fade-in
          </span>
        </div>
      </Section>
    </main>
  );
}
