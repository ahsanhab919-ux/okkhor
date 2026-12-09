"use client";

import { useRouter } from "next/navigation";
import React from "react";

import { setLocaleAction } from "@/app/locale-actions";
import type { Locale } from "@/src/modules/platform/domain/locale";

/**
 * The localized copy the switch needs: the group's accessible label plus the two option names.
 * The shape matches the `ChromeLabels` locale fields, which the server fills so the catalog never
 * enters the client bundle (`ADR-002`, `bangla-localization-slice.md` §8).
 */
export type LocaleSwitchLabels = {
  label: string;
  en: string;
  bn: string;
};

/**
 * The member-facing locale control (`bangla-localization-slice.md` §3, §13.3). It renders the two
 * supported locales as a single-choice radio group, marks the active one with `aria-checked`, and
 * on selection writes the cookie through the server action then refreshes so the whole tree
 * re-renders in the new locale. It takes plain strings via props — it never imports the catalog.
 */
export function LocaleSwitch({
  current,
  labels,
}: {
  current: Locale;
  labels: LocaleSwitchLabels;
}) {
  const router = useRouter();

  async function choose(locale: Locale) {
    if (locale === current) {
      return;
    }

    await setLocaleAction(locale);
    router.refresh();
  }

  return (
    <div
      aria-label={labels.label}
      className="locale-switch"
      data-testid="locale-switch"
      role="radiogroup"
    >
      <button
        aria-checked={current === "en"}
        className={`locale-switch__option${current === "en" ? " locale-switch__option--active" : ""}`}
        data-testid="locale-option-en"
        onClick={() => {
          void choose("en");
        }}
        role="radio"
        type="button"
      >
        {labels.en}
      </button>
      <button
        aria-checked={current === "bn"}
        className={`locale-switch__option${current === "bn" ? " locale-switch__option--active" : ""}`}
        data-testid="locale-option-bn"
        onClick={() => {
          void choose("bn");
        }}
        role="radio"
        type="button"
      >
        {labels.bn}
      </button>
    </div>
  );
}
