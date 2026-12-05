"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ACCOUNT_SECTIONS } from "./account-sections";
import type { AccountNavLabels } from "./account-labels";

/**
 * The Account Hub sub-nav, shared by every `/account/*` page. It marks the active tab from the
 * pathname (the layout cannot know the child route) and renders the Material Symbols icon per
 * section. Copy is resolved server-side and passed in (`ADR-002`).
 */
export function AccountNav({ labels }: { labels: AccountNavLabels }) {
  const pathname = usePathname();

  return (
    <nav aria-label={labels.ariaLabel} className="flex flex-wrap gap-1 border-b border-outline-variant/25 mb-6">
      {ACCOUNT_SECTIONS.map((section) => {
        const active = pathname === section.href || pathname.startsWith(`${section.href}/`);

        return (
          <Link
            key={section.key}
            href={section.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 px-3 py-2.5 -mb-px border-b-2 font-headline text-xs font-semibold transition-colors ${
              active
                ? "border-primary text-primary"
                : "border-transparent text-on-surface-variant hover:text-on-surface hover:border-outline-variant"
            }`}
          >
            <span className="material-symbols-outlined text-lg">{section.icon}</span>
            <span>{labels[section.key]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
