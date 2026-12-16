# Plan: Netflix-style Page Conversion — Wave 1 (Foundation + immersive head)

**Source:** docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
**Created:** 2026-12-14
**Status:** draft

## Summary

Extract the seven shared presentation primitives the approved design names (Hero, Rail, Card,
Badge, Metadata row, CTA hierarchy, Chrome) into a new `primitives/` folder inside the consumer UI
module, export them from the consumer barrel, then rebuild the two immersive head surfaces `/` and
`/home` on top of them. Presentation only: no route, data, service, gating, dependency or migration
change. Every primitive is built from `app/theme.css` tokens plus the immersive-canvas idiom already
proven in `src/modules/identity/ui/auth-canvas.tsx`.

Two contracts must survive untouched:

- `tests/unit/experience/consumer-shell-safety.test.ts` — the shell body stays a pure function of
  (locale, children); no request-time read may enter its import graph.
- `tests/integration/home-continue-watching.test.tsx` — `/home`'s Continue Watching semantics:
  an `h2` named "Continue Watching" inside a `section`, the item title + author + `/archive/<id>`
  link inside that section, a `div` with inline `width: 50%` when a runtime is known, the literal
  "Resume" label when it is not, and "Personal Research Desk" when the rail is empty.

Waves 2–5 are sequenced after this wave's green gate and browser walk; see *Wave roadmap* at the end.

## Files

**Create**
- `src/modules/experience/ui/consumer/primitives/surface-canvas.tsx`
- `src/modules/experience/ui/consumer/primitives/hero.tsx`
- `src/modules/experience/ui/consumer/primitives/rail.tsx`
- `src/modules/experience/ui/consumer/primitives/card.tsx`
- `src/modules/experience/ui/consumer/primitives/meta.tsx`
- `src/modules/experience/ui/consumer/primitives/action.tsx`
- `src/modules/experience/ui/consumer/primitives/chrome.tsx`
- `tests/unit/experience/primitive-surface-canvas.test.tsx`
- `tests/unit/experience/primitive-hero.test.tsx`
- `tests/unit/experience/primitive-rail.test.tsx`
- `tests/unit/experience/primitive-card.test.tsx`
- `tests/unit/experience/primitive-meta.test.tsx`
- `tests/unit/experience/primitive-action.test.tsx`
- `tests/unit/experience/primitive-chrome.test.tsx`
- `tests/unit/experience/primitive-barrel.test.ts`
- `tests/unit/experience/landing-immersive.test.tsx`

**Modify**
- `src/modules/experience/ui/consumer/index.ts`
- `src/modules/experience/ui/consumer/consumer-shell.tsx`
- `src/modules/experience/ui/consumer/archive-landing-screen.tsx`
- `src/modules/experience/ui/consumer/home-screen.tsx`
- `tests/unit/experience/consumer-shell-safety.test.ts`
- `tests/integration/home-continue-watching.test.tsx`

**Test** — every created/modified file above is exercised by the gate commands
`npm run typecheck`, `npm run lint`, `npm test`, `npm run docs:check`.

---

## Task 1: Immersive canvas primitive

Owner: frontend-implementer
Estimated: ~3 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/surface-canvas.tsx`
- Test: `tests/unit/experience/primitive-surface-canvas.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ImmersiveSurface } from "@/src/modules/experience/ui/consumer/primitives/surface-canvas";

describe("ImmersiveSurface", () => {
  it("paints the black canvas and repoints the primary role at the Netflix blue", () => {
    const { container } = render(
      <ImmersiveSurface backdrop={<div data-testid="backdrop" />}>
        <span>Canvas child</span>
      </ImmersiveSurface>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("dark");
    expect(root.getAttribute("style") ?? "").toContain("#3b82f6");
    expect(screen.getByTestId("backdrop")).toBeTruthy();
    expect(screen.getByText("Canvas child")).toBeTruthy();
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-surface-canvas.test.tsx
```

Expected: fails to resolve `primitives/surface-canvas` (module does not exist yet).

### Step 3 — Implement the complete code

```tsx
import type { CSSProperties, ReactNode } from "react";

/**
 * The immersive canvas — the literal black-and-blue treatment proven on `/auth`
 * (`src/modules/identity/ui/auth-canvas.tsx`), lifted into the consumer UI module so every
 * immersive surface (landing, home, title detail, player, plan, membership, welcome) shares it.
 *
 * The local overrides repoint the Okkhor primary roles at the Netflix blue for this subtree only.
 * `app/theme.css` is not touched, so the token family stays single-sourced.
 */
export const IMMERSIVE_PRIMARY_OVERRIDES = {
  "--okkhor-primary": "#3b82f6",
  "--okkhor-primary-container": "#1d4ed8",
  "--okkhor-on-primary": "#ffffff",
} as unknown as CSSProperties;

export function ImmersiveSurface({
  backdrop,
  children,
  className = "",
}: {
  /** Absolutely-positioned poster wall / bloom layer, supplied by the caller. */
  backdrop?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`okhor-shell dark relative isolate flex w-full flex-col overflow-hidden bg-black text-on-surface ${className}`.trim()}
      style={IMMERSIVE_PRIMARY_OVERRIDES}
    >
      {backdrop}
      <div className="relative z-10 flex w-full flex-1 flex-col">{children}</div>
    </div>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-surface-canvas.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/surface-canvas.tsx tests/unit/experience/primitive-surface-canvas.test.tsx
git commit -m "feat(design): add the immersive canvas primitive"
```

---

## Task 2: Hero primitive

Owner: frontend-implementer
Estimated: ~4 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/hero.tsx`
- Test: `tests/unit/experience/primitive-hero.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives/hero";

describe("HeroFrame", () => {
  it("renders the immersive hero with a single h1 and its lead", () => {
    render(
      <HeroFrame
        variant="immersive"
        eyebrow="Open Archive"
        title="Preserve the stream of knowledge"
        lead="A bilingual research archive."
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Preserve the stream of knowledge" })).toBeTruthy();
    expect(screen.getByText("Open Archive")).toBeTruthy();
    expect(screen.getByText("A bilingual research archive.")).toBeTruthy();
  });

  it("renders the compressed dense band with the same heading contract", () => {
    const { container } = render(<HeroFrame eyebrow="Browse" title="The archive" />);

    expect(screen.getByRole("heading", { level: 1, name: "The archive" })).toBeTruthy();
    expect((container.firstElementChild as HTMLElement).className).toContain("border-b");
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-hero.test.tsx
```

Expected: fails to resolve `primitives/hero`.

### Step 3 — Implement the complete code

```tsx
import type { ReactNode } from "react";

/**
 * The page hero. `immersive` is the poster-led, full-bleed treatment for the black canvas surfaces;
 * `dense` is the compressed band that replaces ad-hoc page headers on the Okkhor-token surfaces.
 * Both render exactly one `h1`, so every page keeps a single document headline.
 */
export function HeroFrame({
  variant = "dense",
  eyebrow,
  title,
  lead,
  actions,
  backdrop,
  className = "",
}: {
  variant?: "immersive" | "dense";
  eyebrow: string;
  title: string;
  lead?: string;
  actions?: ReactNode;
  backdrop?: ReactNode;
  className?: string;
}) {
  if (variant === "immersive") {
    return (
      <section className={`relative isolate w-full overflow-hidden ${className}`.trim()}>
        {backdrop}
        <div className="relative z-10 mx-auto w-full max-w-[1188px] px-6 py-20 sm:py-28 lg:px-12">
          <p className="text-xs font-bold uppercase tracking-[0.28em] text-primary">{eyebrow}</p>
          <h1 className="mt-4 font-headline text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
            {title}
          </h1>
          {lead ? (
            <p className="mt-5 max-w-2xl text-base text-on-surface-variant sm:text-lg">{lead}</p>
          ) : null}
          {actions ? <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div> : null}
        </div>
      </section>
    );
  }

  return (
    <section className={`border-b border-outline-variant/25 ${className}`.trim()}>
      <div className="flex flex-col gap-1.5 px-1 py-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        <h1 className="font-headline text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {lead ? <p className="max-w-2xl text-sm text-on-surface-variant">{lead}</p> : null}
        {actions ? <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </section>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-hero.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/hero.tsx tests/unit/experience/primitive-hero.test.tsx
git commit -m "feat(design): add the hero primitive"
```

---

## Task 3: Rail primitive

Owner: frontend-implementer
Estimated: ~3 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/rail.tsx`
- Test: `tests/unit/experience/primitive-rail.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TitleRail } from "@/src/modules/experience/ui/consumer/primitives/rail";

describe("TitleRail", () => {
  it("wraps an h2 shelf heading and its items in one section", () => {
    const { container } = render(
      <TitleRail title="Continue Watching" titleHref="/archive" titleHrefLabel="View all">
        <a href="/archive/one">First monograph</a>
      </TitleRail>,
    );

    const heading = screen.getByRole("heading", { level: 2, name: "Continue Watching" });
    expect(heading.closest("section")).not.toBeNull();

    const section = container.querySelector("section") as HTMLElement;
    expect(section.querySelector('a[href="/archive/one"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "View all" }).getAttribute("href")).toBe("/archive");
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-rail.test.tsx
```

Expected: fails to resolve `primitives/rail`.

### Step 3 — Implement the complete code

```tsx
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The title shelf — a labelled horizontal rail. It renders one `section` containing an `h2` shelf
 * heading, an optional "view all" link, and a snap-scrolling track of caller-supplied cards. The
 * heading-inside-section contract is what `/home`'s Continue Watching test pins.
 */
export function TitleRail({
  title,
  titleHref,
  titleHrefLabel,
  children,
  className = "",
}: {
  title: string;
  titleHref?: string;
  titleHrefLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`mb-8 ${className}`.trim()}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-headline text-lg font-extrabold text-on-surface sm:text-xl">{title}</h2>
        {titleHref && titleHrefLabel ? (
          <Link href={titleHref} className="text-xs font-bold text-primary hover:underline">
            {titleHrefLabel}
          </Link>
        ) : null}
      </div>
      <div className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-1">
        {children}
      </div>
    </section>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-rail.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/rail.tsx tests/unit/experience/primitive-rail.test.tsx
git commit -m "feat(design): add the rail primitive"
```

---

## Task 4: Card primitive

Owner: frontend-implementer
Estimated: ~4 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/card.tsx`
- Test: `tests/unit/experience/primitive-card.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PosterCard } from "@/src/modules/experience/ui/consumer/primitives/card";

describe("PosterCard", () => {
  it("links to the item and renders its progress as one inline-width bar", () => {
    const { container } = render(
      <PosterCard
        href="/archive/one"
        title="First monograph"
        imageSrc="/images/archive-hero.webp"
        meta="Ahsan Habib"
        progress={50}
      />,
    );

    expect(screen.getByRole("link").getAttribute("href")).toBe("/archive/one");
    expect(screen.getByText("First monograph")).toBeTruthy();
    const bar = container.querySelector('div[style*="width"]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.style.width).toBe("50%");
    expect(screen.queryByText("Resume")).toBeNull();
  });

  it("shows the fallback label instead of a bar when the runtime is unknown", () => {
    const { container } = render(
      <PosterCard
        href="/archive/two"
        title="Second monograph"
        imageSrc="/images/archive-hero.webp"
        fallbackLabel="Resume"
      />,
    );

    expect(screen.getByText("Resume")).toBeTruthy();
    expect(container.querySelector('div[style*="width"]')).toBeNull();
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-card.test.tsx
```

Expected: fails to resolve `primitives/card`.

### Step 3 — Implement the complete code

```tsx
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The poster tile — one link wrapping the cover, an optional corner badge, an optional corner
 * action, the title, one meta line, and either a resume bar (`progress`) or a fallback label.
 *
 * `progress` and `fallbackLabel` are mutually exclusive by construction: when a runtime is known the
 * card draws the bar and no label; when it is not, it draws the label and no bar. `/home`'s Continue
 * Watching test pins both halves, so keep the bar the only inline-`width` element in the card.
 */
export function PosterCard({
  href,
  title,
  imageSrc,
  imageAlt,
  eyebrow,
  meta,
  progress,
  fallbackLabel,
  action,
  className = "",
}: {
  href: string;
  title: string;
  imageSrc: string;
  imageAlt?: string;
  eyebrow?: string;
  meta?: string;
  /** Resume position, 0-100. Renders the bar when defined. */
  progress?: number;
  /** Shown when `progress` is undefined — the "Resume" affordance for items with no known runtime. */
  fallbackLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  const hasProgress = typeof progress === "number";

  return (
    <Link
      href={href}
      className={`group relative block overflow-hidden rounded-2xl border border-white/10 bg-white/5 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`.trim()}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-black/40">
        <Image
          src={imageSrc}
          alt={imageAlt ?? title}
          width={640}
          height={360}
          sizes="(max-width: 640px) 82vw, (max-width: 1280px) 46vw, 25vw"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {eyebrow ? (
          <span className="absolute left-2.5 top-2.5 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
            {eyebrow}
          </span>
        ) : null}
        {action ? <div className="absolute right-2.5 top-2.5">{action}</div> : null}
      </div>

      <div className="space-y-1.5 p-4">
        <h3 className="font-headline text-sm font-bold leading-snug text-on-surface transition-colors group-hover:text-primary">
          {title}
        </h3>
        {meta ? <p className="truncate text-[11px] font-semibold text-primary">{meta}</p> : null}
        {hasProgress ? (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
        ) : fallbackLabel ? (
          <p className="mt-1.5 text-[11px] font-bold text-primary">{fallbackLabel}</p>
        ) : null}
      </div>
    </Link>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-card.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/card.tsx tests/unit/experience/primitive-card.test.tsx
git commit -m "feat(design): add the poster card primitive"
```

---

## Task 5: Badge and Metadata row primitives

Owner: frontend-implementer
Estimated: ~3 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/meta.tsx`
- Test: `tests/unit/experience/primitive-meta.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Badge, MetadataRow } from "@/src/modules/experience/ui/consumer/primitives/meta";

describe("Badge", () => {
  it("renders its label with the neutral tone by default", () => {
    render(<Badge>New</Badge>);
    expect(screen.getByText("New").className).toContain("bg-black/75");
  });

  it("renders the primary tone when asked", () => {
    render(<Badge tone="primary">Top 10</Badge>);
    expect(screen.getByText("Top 10").className).toContain("bg-primary");
  });
});

describe("MetadataRow", () => {
  it("joins the real attributes into one line", () => {
    const { container } = render(<MetadataRow items={["Video", "42 min", "2024", "Open Access"]} />);
    expect(container.textContent).toBe("Video·42 min·2024·Open Access");
  });

  it("renders nothing when every attribute is missing", () => {
    const { container } = render(<MetadataRow items={[null, undefined, "  "]} />);
    expect(container.firstElementChild).toBeNull();
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-meta.test.tsx
```

Expected: fails to resolve `primitives/meta`.

### Step 3 — Implement the complete code

```tsx
import type { ReactNode } from "react";

const BADGE_TONES = {
  neutral: "bg-black/75 text-white backdrop-blur-sm",
  primary: "bg-primary text-on-primary",
  accent: "border border-white/20 bg-white/10 text-on-surface",
} as const;

/** A small status pill — Top 10 / New / Field note / access level. */
export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: keyof typeof BADGE_TONES;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${BADGE_TONES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

/**
 * Type · length · year · access, on one line. Blank and whitespace-only attributes are dropped, so a
 * monograph without a published episode simply shows fewer separators rather than an empty slot.
 */
export function MetadataRow({
  items,
  className = "",
}: {
  items: Array<string | null | undefined>;
  className?: string;
}) {
  const parts = items.filter((value): value is string => Boolean(value && value.trim()));
  if (parts.length === 0) return null;

  return (
    <p
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant ${className}`.trim()}
    >
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} className="flex items-center gap-2">
          {index > 0 ? (
            <span aria-hidden="true" className="text-outline">
              ·
            </span>
          ) : null}
          {part}
        </span>
      ))}
    </p>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-meta.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/meta.tsx tests/unit/experience/primitive-meta.test.tsx
git commit -m "feat(design): add the badge and metadata-row primitives"
```

---

## Task 6: CTA hierarchy primitive

Owner: frontend-implementer
Estimated: ~3 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/action.tsx`
- Test: `tests/unit/experience/primitive-action.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PrimaryAction, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives/action";

describe("CTA hierarchy", () => {
  it("renders the primary action as one blue filled link", () => {
    render(<PrimaryAction href="/archive">Browse the archive</PrimaryAction>);
    const link = screen.getByRole("link", { name: "Browse the archive" });
    expect(link.getAttribute("href")).toBe("/archive");
    expect(link.className).toContain("bg-primary");
  });

  it("renders the immersive secondary as glass and the dense secondary as outline", () => {
    render(
      <>
        <SecondaryAction href="/scholars" variant="immersive">
          Meet the scholars
        </SecondaryAction>
        <SecondaryAction href="/community">Community</SecondaryAction>
      </>,
    );

    expect(screen.getByRole("link", { name: "Meet the scholars" }).className).toContain("bg-white/10");
    expect(screen.getByRole("link", { name: "Community" }).className).toContain("border-outline-variant/40");
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-action.test.tsx
```

Expected: fails to resolve `primitives/action`.

### Step 3 — Implement the complete code

```tsx
import Link from "next/link";
import type { ReactNode } from "react";

const PRIMARY_CLASS =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const SECONDARY_CLASS = {
  immersive:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-bold text-white backdrop-blur transition-colors hover:border-white/50 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
  dense:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-outline-variant/40 bg-surface-container/60 px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
} as const;

/**
 * The one blue filled call to action a screen is allowed. The design contract is exactly one
 * `PrimaryAction` per screen; every other affordance is a `SecondaryAction`.
 */
export function PrimaryAction({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={`${PRIMARY_CLASS} ${className}`.trim()}>
      {children}
    </Link>
  );
}

/** The glass (immersive) or outline (dense) counterpart to the primary action. */
export function SecondaryAction({
  href,
  variant = "dense",
  children,
  className = "",
}: {
  href: string;
  variant?: keyof typeof SECONDARY_CLASS;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={`${SECONDARY_CLASS[variant]} ${className}`.trim()}>
      {children}
    </Link>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-action.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/action.tsx tests/unit/experience/primitive-action.test.tsx
git commit -m "feat(design): add the CTA hierarchy primitives"
```

---

## Task 7: Chrome primitive

Owner: frontend-implementer
Estimated: ~3 min

### Files
- Create: `src/modules/experience/ui/consumer/primitives/chrome.tsx`
- Test: `tests/unit/experience/primitive-chrome.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChromeBar } from "@/src/modules/experience/ui/consumer/primitives/chrome";

describe("ChromeBar", () => {
  it("renders a banner landmark carrying the brand, nav and actions", () => {
    render(
      <ChromeBar
        brand={<a href="/">Okkhor</a>}
        nav={<a href="/home">Home</a>}
        actions={<button type="button">Search</button>}
      />,
    );

    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Okkhor" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
  });

  it("goes transparent when it overlays a hero", () => {
    render(<ChromeBar overlay brand={<span>Okkhor</span>} />);
    const bar = screen.getByRole("banner");
    expect(bar.className).toContain("bg-transparent");
    expect(bar.className).toContain("h-16");
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-chrome.test.tsx
```

Expected: fails to resolve `primitives/chrome`.

### Step 3 — Implement the complete code

```tsx
import type { ReactNode } from "react";

/**
 * The sticky product bar: brand lockup, primary nav, and the action cluster (search, bell, avatar).
 * Behaviour — keyboard shortcuts, the viewer fetch, the theme toggle — stays in the consumer shell;
 * this primitive owns only the shared markup, so the bar looks identical on every surface.
 */
export function ChromeBar({
  overlay = false,
  leading,
  brand,
  nav,
  actions,
  className = "",
}: {
  overlay?: boolean;
  leading?: ReactNode;
  brand: ReactNode;
  nav?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const tone = overlay
    ? "border-b border-transparent bg-transparent"
    : "border-b border-outline-variant/20 bg-surface/90 shadow-sm backdrop-blur-md";

  return (
    <header
      className={`sticky top-0 z-40 flex h-16 items-center justify-between gap-4 px-4 transition-colors duration-300 lg:px-8 ${tone} ${className}`.trim()}
    >
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        {brand}
      </div>
      {nav ? <nav className="hidden items-center gap-1 lg:flex">{nav}</nav> : null}
      <div className="flex items-center gap-1.5">{actions}</div>
    </header>
  );
}
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-chrome.test.tsx
npm run typecheck
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/primitives/chrome.tsx tests/unit/experience/primitive-chrome.test.tsx
git commit -m "feat(design): add the chrome-bar primitive"
```

---

## Task 8: Export the seven primitives from the consumer barrel

Owner: frontend-implementer
Estimated: ~2 min

### Files
- Modify: `src/modules/experience/ui/consumer/index.ts`
- Create: `tests/unit/experience/primitive-barrel.test.ts`

### Step 1 — Write the failing test

```ts
import { describe, expect, it } from "vitest";

import * as consumer from "@/src/modules/experience/ui/consumer";

describe("consumer barrel", () => {
  it("publishes the seven design primitives", () => {
    for (const name of [
      "ImmersiveSurface",
      "HeroFrame",
      "TitleRail",
      "PosterCard",
      "Badge",
      "MetadataRow",
      "PrimaryAction",
      "SecondaryAction",
      "ChromeBar",
    ] as const) {
      expect(consumer[name], name).toBeDefined();
    }
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/primitive-barrel.test.ts
```

Expected: fails — the barrel does not re-export the primitives yet.

### Step 3 — Implement the complete code

Append to `src/modules/experience/ui/consumer/index.ts`:

```ts
export { ImmersiveSurface, IMMERSIVE_PRIMARY_OVERRIDES } from "./primitives/surface-canvas";
export { HeroFrame } from "./primitives/hero";
export { TitleRail } from "./primitives/rail";
export { PosterCard } from "./primitives/card";
export { Badge, MetadataRow } from "./primitives/meta";
export { PrimaryAction, SecondaryAction } from "./primitives/action";
export { ChromeBar } from "./primitives/chrome";
```

Also create `tests/unit/experience/primitive-barrel.test.ts` with the Step 1 body, since this task's
test is that file.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/primitive-barrel.test.ts
npm run typecheck
npm run lint
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/index.ts tests/unit/experience/primitive-barrel.test.ts
git commit -m "feat(design): publish the design primitives from the consumer barrel"
```

---

## Task 9: Move the shell header onto the Chrome primitive

Owner: frontend-implementer
Estimated: ~5 min

### Files
- Modify: `src/modules/experience/ui/consumer/consumer-shell.tsx`
- Modify: `tests/unit/experience/consumer-shell-safety.test.ts`

### Step 1 — Write the failing test

Add this `it` to `tests/unit/experience/consumer-shell-safety.test.ts`, inside the existing
`describe`, reading the shell source from disk the same way the file's import-graph walk already
does:

```ts
it("builds its header from the shared chrome primitive", () => {
  const source = readFileSync(
    new URL("../../../src/modules/experience/ui/consumer/consumer-shell.tsx", import.meta.url),
    "utf8",
  );
  expect(source).toContain('from "./primitives/chrome"');
  expect(source).toContain("<ChromeBar");
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/consumer-shell-safety.test.ts
```

Expected: fails — the shell still hand-rolls its `<header>`.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/consumer-shell.tsx`:

1. Add the import:
   ```ts
   import { ChromeBar } from "./primitives/chrome";
   ```
2. Replace the shell's existing top-level `header` element (the one carrying the mobile menu
   button, the brand lockup, the desktop nav and the action cluster) with:

   ```tsx
   <ChromeBar
     overlay={heroOverlay}
     leading={
       <button
         type="button"
         onClick={() => setMobileMenuOpen(true)}
         aria-label="Open navigation menu"
         className="flex h-9 w-9 items-center justify-center rounded-lg text-on-surface lg:hidden"
       >
         <span className="material-symbols-outlined">menu</span>
       </button>
     }
     brand={
       <Link href="/" className="flex shrink-0 items-center gap-2">
         <OkkhorBrandLockup />
       </Link>
     }
     nav={
       <>
         {navLinks.map((item) => (
           <Link
             key={item.href}
             href={item.href}
             className="rounded-lg px-3 py-2 text-sm font-semibold text-on-surface-variant transition-colors hover:bg-white/5 hover:text-on-surface"
           >
             {item.label}
           </Link>
         ))}
       </>
     }
     actions={
       <>
         <button
           type="button"
           onClick={() => setSearchOpen(true)}
           aria-label="Search"
           className="flex h-9 items-center gap-2 rounded-lg border border-outline-variant/30 px-2.5 text-on-surface-variant transition-colors hover:border-primary/50 hover:text-primary"
         >
           <span className="material-symbols-outlined text-lg">search</span>
           <kbd className="hidden text-[10px] font-semibold sm:inline">⌘K</kbd>
         </button>
         <button
           type="button"
           onClick={() => setShortcutsOpen(true)}
           aria-label="Keyboard shortcuts"
           className="hidden h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:text-on-surface sm:flex"
         >
           <span className="material-symbols-outlined text-lg">keyboard</span>
         </button>
         <button
           type="button"
           onClick={toggleTheme}
           aria-label="Toggle theme"
           className="flex h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:text-on-surface"
         >
           <span className="material-symbols-outlined text-lg">
             {theme === "dark" ? "light_mode" : "dark_mode"}
           </span>
         </button>
         <ViewerChrome planLabels={planLabels} accountMenuLabels={accountMenuLabels} />
       </>
     }
   />
   ```

3. Delete the now-unused `headerClassName` expression and the `scrolled` state **only if** nothing
   else reads them. If `scrolled` still drives the mobile drawer or any other element, keep both and
   let `ChromeBar` receive `overlay={heroOverlay}` alone — do not change unrelated behaviour.

The rest of the shell body — the mobile drawer, the `main` wrapper, the overlays, the toast
container — is unchanged.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/consumer-shell-safety.test.ts
npm run typecheck
npm run lint
```

The whole existing safety suite must stay green: the shell body is still a pure function of
(locale, children) and its import graph still carries no request-time read.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/consumer-shell.tsx tests/unit/experience/consumer-shell-safety.test.ts
git commit -m "refactor(shell): build the header from the shared chrome primitive"
```

---

## Task 10: Rebuild `/` on the immersive canvas

Owner: frontend-implementer
Estimated: ~5 min

### Files
- Modify: `src/modules/experience/ui/consumer/archive-landing-screen.tsx`
- Create: `tests/unit/experience/landing-immersive.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildLandingLabels } from "@/src/modules/experience/localize";
import { ArchiveLandingScreen } from "@/src/modules/experience/ui/consumer/archive-landing-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

const item = {
  id: "m-1",
  title: "Neural Painting and the Vellum Archive",
  abstract: "A study of generative imaging on canonical paper.",
  summaryBn: "সারসংক্ষেপ।",
  tags: ["Computer Vision"],
  sourceLanguage: "en",
  authorId: "u-1",
  authorName: "Ahsan Habib",
  publishedAt: "2024-03-01T00:00:00.000Z",
};

describe("landing immersive head", () => {
  it("paints the black canvas, one h1 and exactly one blue primary", () => {
    const { container } = render(
      <ScholarOsChromeProvider showToast={() => {}}>
        <ArchiveLandingScreen
          items={[item]}
          labels={buildLandingLabels("en")}
          stats={{ episodeCount: 12, scholarCount: 4 }}
        />
      </ScholarOsChromeProvider>,
    );

    expect(container.querySelector(".bg-black")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();

    const primaries = container.querySelectorAll('a[class*="bg-primary"]');
    expect(primaries.length).toBe(1);
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/landing-immersive.test.tsx
```

Expected: fails — the landing still renders its light hero and multiple filled CTAs.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/archive-landing-screen.tsx`:

1. Add imports:
   ```ts
   import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";
   import {
     HeroFrame,
     ImmersiveSurface,
     PosterCard,
     PrimaryAction,
     SecondaryAction,
     TitleRail,
   } from "./primitives";
   ```
2. Wrap the returned tree's outermost element in the canvas:

   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       {/* the page's sections, unchanged in order */}
     </ImmersiveSurface>
   );
   ```

   The negative margins let the canvas reach the edges of the shell's `max-w-[1400px]` content
   wrapper; the shell keeps its transparent-over-hero header (`heroOverlay`) and scroll solidify.
3. Replace the hero `<section>` (the one that begins with `editorial-grid` and holds
   `heroTitleLead` + `heroTitleAccent`, the stat row and the hero visual card) with:

   ```tsx
   <HeroFrame
     variant="immersive"
     eyebrow={labels.badge}
     title={`${labels.heroTitleLead} ${labels.heroTitleAccent}`}
     lead={labels.heroLead}
     actions={
       <>
         <PrimaryAction href="/archive">{labels.exploreLibrary}</PrimaryAction>
         <SecondaryAction href="/scholars" variant="immersive">
           {labels.meetScholars}
         </SecondaryAction>
       </>
     }
   />
   ```

   The stat row (`statEpisodes` / `statScholars` / `statBilingual`) moves directly under the hero as
   a plain three-up band, not inside the hero.
4. Replace the "Curated Knowledge Pillars" card grid with a `TitleRail` of `PosterCard`s:

   ```tsx
   <TitleRail title={labels.curatedTracks} titleHref="/archive" titleHrefLabel={labels.browseFullArchive}>
     {pillars.map((entry) => (
       <PosterCard
         key={entry.item.id}
         href={`/archive/${entry.item.id}`}
         title={entry.item.title}
         imageSrc={resolveResearchCover(entry.item.id)}
         eyebrow={labels.episodeLabel}
         meta={entry.item.authorName}
         className="w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]"
       />
     ))}
   </TitleRail>
   ```
5. Swap the remaining section surfaces to the dark-canvas idiom — replace `bg-surface-container-low`
   with `bg-white/5`, `border-outline-variant/25` with `border-white/10`, and any remaining filled
   button with `SecondaryAction`. The two pricing cards keep their copy and become
   `border-white/10 bg-white/5` cards with a `PrimaryAction` only on the recommended tier.
6. Keep unchanged: `ArchiveLandingScreen`'s props and export name, the `readMinutes` /
   `accessBadgeLabel` helpers, the ecosystem and pull-quote copy, the strategist modal
   (`z-[130]`) and its `/api/institutional-inquiries` POST, the inline `<footer>`, and the
   `useScholarOsChrome().showToast` usage.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/landing-immersive.test.tsx
npm run typecheck
npm run lint
```

### Step 5 — Commit

```
git add "src/modules/experience/ui/consumer/archive-landing-screen.tsx" tests/unit/experience/landing-immersive.test.tsx
git commit -m "feat(landing): rebuild the archive landing on the immersive canvas"
```

---

## Task 11: Rebuild `/home` as billboard plus rails

Owner: frontend-implementer
Estimated: ~5 min

### Files
- Modify: `src/modules/experience/ui/consumer/home-screen.tsx`
- Modify: `tests/integration/home-continue-watching.test.tsx`

### Step 1 — Write the failing test

Keep the file's three existing `it` blocks exactly as they are — they are the pinned semantics — and
add a fourth inside the same `describe`:

```tsx
it("presents the desk as a billboard heading and rails of poster cards", () => {
  const { container } = renderHome();

  expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  const rails = container.querySelectorAll("section > h2");
  expect(rails.length).toBeGreaterThanOrEqual(2);
  expect(container.querySelectorAll('a[href^="/archive/"]').length).toBeGreaterThan(0);
});
```

The second assertion pins that each shelf heading is a direct child of its own `<section>` — the
`TitleRail` shape — and the third pins that the desk still links out to individual monographs.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/integration/home-continue-watching.test.tsx
```

Expected: the new `it` fails — the desk still renders a gradient welcome card and a `grid` rail.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/home-screen.tsx`:

1. Add imports:
   ```ts
   import { HeroFrame, PosterCard, PrimaryAction, SecondaryAction, TitleRail } from "./primitives";
   ```
2. Replace the welcome section (the one carrying the rounded gradient card, the eyebrow, the
   `labels.welcome` headline and the three CTAs) with:

   ```tsx
   <HeroFrame
     variant="immersive"
     eyebrow={labels.deskEyebrow}
     title={labels.welcome.replace("{name}", viewerName)}
     lead={labels.deskLead}
     actions={
       <>
         <PrimaryAction href="/archive">{labels.exploreWatch}</PrimaryAction>
         <SecondaryAction href="/scholars" variant="immersive">
           {labels.scholarsDirectory}
         </SecondaryAction>
       </>
     }
   />
   ```
   The scholar-only `/scholar-os` CTA stays, rendered as a second `SecondaryAction` behind the same
   `roles` check it has today. The three-up stat grid moves directly under the hero.
3. Replace the Continue Watching `<section>` with:

   ```tsx
   {continueWatching.length > 0 && (
     <TitleRail
       title={labels.continueWatching}
       titleHref="/archive"
       titleHrefLabel={labels.continueWatchingAll}
     >
       {continueWatching.slice(0, 6).map((item) => (
         <PosterCard
           key={item.id}
           href={`/archive/${item.id}`}
           title={item.title}
           imageSrc={resolveResearchCover(item.id)}
           meta={item.authorName}
           progress={
             item.durationSeconds && item.durationSeconds > 0
               ? Math.min(
                   100,
                   Math.max(0, Math.round((item.positionSeconds / item.durationSeconds) * 100)),
                 )
               : undefined
           }
           fallbackLabel={labels.resume}
           className="w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]"
         />
       ))}
     </TitleRail>
   )}
   ```

   `progress` is `undefined` when the runtime is unknown, so `PosterCard` draws no bar and renders
   the literal `labels.resume` label instead — the two halves the existing test pins.
4. Convert the latest-research region and the sessions / threads cards into two further rails:

   ```tsx
   <TitleRail title={labels.latestTitle} titleHref="/archive" titleHrefLabel={labels.fullCatalog}>
     {latestItems.slice(0, 8).map((item) => (
       <PosterCard
         key={item.id}
         href={`/archive/${item.id}`}
         title={item.title}
         imageSrc={resolveResearchCover(item.id)}
         meta={item.authorName}
         className="w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]"
       />
     ))}
   </TitleRail>
   ```

   and a community-picks rail titled `labels.threadsTitle` linking each entry to `/community`; the
   sessions list stays as a `SecondaryAction`-terminated dense list under its own `TitleRail`. Keep
   every empty-state string (`latestEmpty`, `sessionsEmpty`, `threadsEmpty`) rendering exactly when
   its source array is empty, as today.
5. Keep unchanged: the `HomeLabels` type and all 25 keys, the `ConsumerHomeScreen` export name and
   props signature, and `resolveResearchCover` usage. Add
   `import { resolveResearchCover } from "./cover-art";` if the file does not already import it.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/integration/home-continue-watching.test.tsx
npm run typecheck
npm run lint
```

All four `it`s must pass, including the three original Continue Watching ones.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/home-screen.tsx tests/integration/home-continue-watching.test.tsx
git commit -m "feat(home): rebuild the member desk as a billboard and rails"
```

---

## Wave acceptance

Run the full gate once every task above has landed:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

Then walk `/` and `/home` with chrome-devtools against the local dev server and confirm, per the
spec's acceptance rule: each page renders on the immersive treatment, carries exactly one blue
primary action, and composes only the shared primitives.

## Wave roadmap (Waves 2–5)

Each later wave gets its own plan document, written after its predecessor's green gate and browser
walk, because the per-page restructure approach depends on the primitives landing first.

| Wave | Surfaces | Notes |
|---|---|---|
| 2 | `/archive/[id]` title detail + player, `/account/plan`, `/account/membership`, `/account/welcome` | Immersive. Keeps `WatchTitleScreen`, the video source, blob playback and citations. |
| 3 | `/archive` + tag/discipline variants, `/learning`, `/topics`, `/search`, `/library` | Browse family — dense hero band + filter bar + poster grid. |
| 4 | `/community*`, `/scholars`, `/u/[id]`, `/sessions*`, `/inbox`, `/account/*` settings, `/scholar-verify`, `/feedback` | Detail, workbench, community and form shapes. |
| 5 | `/admin-console/*`, `/scholar-os/*`, `/studio/*`, `/owner/*`, staff `/auth/*` | Console — shells stay, inner presentations change. |

<!--
Source spec: docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
Guardrails: green gate after every wave; no new runtime dependency; no new token family; no
migrations; i18n parity en/bn in the same change; each task's ### Files list is the diff boundary.
-->

<!--
Wave-executor hand-off: run the 11 tasks above as one wave. Tasks 1–7 are file-disjoint and can run
in parallel; Task 8 must land after them; Task 9 after 8; Tasks 10 and 11 after 9.
-->
