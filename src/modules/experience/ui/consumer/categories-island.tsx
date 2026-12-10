"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type CategorySummary = { category: string; count: number };

/**
 * `/topics`' members-only category half (`cacheable-public-surface.md` §7.3, ADR-012 2c). The tag
 * half and the page chrome are the static artifact; this island fetches the category index for a
 * signed-in visitor and renders the sign-in prompt for everyone else.
 */
export function CategoriesIsland({
  labels,
}: {
  labels: {
    empty: string;
    signIn: string;
    signInSuffix: string;
    threadOne: string;
    threadOther: string;
    href: string;
  };
}) {
  const [state, setState] = useState<{ status: "loading" | "guest" | "member"; categories: CategorySummary[] }>({
    status: "loading",
    categories: [],
  });

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch("/api/community/categories", {
          credentials: "include",
          signal: controller.signal,
        });

        if (response.status === 401) {
          setState({ status: "guest", categories: [] });
          return;
        }
        if (!response.ok) {
          setState({ status: "guest", categories: [] });
          return;
        }

        const body = (await response.json()) as { categories: CategorySummary[] };
        setState({ status: "member", categories: body.categories });
      } catch {
        // Abort on unmount is expected; otherwise leave the loading state and retry on the next mount.
      }
    })();

    return () => controller.abort();
  }, []);

  if (state.status === "loading")
    return (
      <p className="text-sm text-on-surface-variant" aria-busy="true">
        …
      </p>
    );

  if (state.status === "guest") {
    return (
      <p className="text-sm text-on-surface-variant">
        <Link className="text-primary hover:underline font-bold" href={labels.href}>
          {labels.signIn}
        </Link>{" "}
        {labels.signInSuffix}
      </p>
    );
  }

  if (state.categories.length === 0) {
    return <p className="text-sm text-on-surface-variant">{labels.empty}</p>;
  }

  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {state.categories.map((topic) => (
        <li
          className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors"
          key={topic.category}
        >
          <Link
            className="font-headline font-bold text-on-surface hover:text-primary transition-colors"
            href={`/categories/${encodeURIComponent(topic.category)}`}
          >
            {topic.category}
          </Link>
          <span className="text-[11px] font-semibold text-on-surface-variant">
            {topic.count === 1
              ? labels.threadOne.replace("{count}", String(topic.count))
              : labels.threadOther.replace("{count}", String(topic.count))}
          </span>
        </li>
      ))}
    </ul>
  );
}
