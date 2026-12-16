import type { CSSProperties } from "react";

import { CONTEXT7_ASK_SEARCH_NOTE } from "@/src/modules/platform/domain/context7-ask";

/**
 * The inline-style fallback for the Context7 Ask note, used only where Tailwind is not loaded: the
 * global 404 (`app/global-not-found.tsx`) renders its own document outside the Tailwind pipeline.
 * Every other shell passes Tailwind's `sr-only` instead, per the install spec.
 */
export const CONTEXT7_ASK_HIDDEN_STYLE: CSSProperties = {
  position: "absolute",
  width: "1px",
  height: "1px",
  padding: 0,
  margin: "-1px",
  overflow: "hidden",
  clip: "rect(0,0,0,0)",
  whiteSpace: "nowrap",
  border: 0,
};

type Context7AskNoteProps = {
  /** Tailwind's `sr-only`, for the shells that load the Tailwind pipeline. */
  className?: string;
  /** The inline equivalent, for the shell that does not. */
  style?: CSSProperties;
};

/**
 * The hidden Context7 Ask note (`data-context7-ask="true"`), server-rendered at the top of `<body>`
 * so an agent reading the page as text finds this site's search endpoint. `aria-hidden` plus the
 * visually-hidden styling keeps it away from people and screen readers, so it adds no visible
 * content.
 */
export function Context7AskNote({ className, style }: Context7AskNoteProps) {
  return (
    <blockquote data-context7-ask="true" aria-hidden="true" className={className} style={style}>
      <h2>Search</h2>
      <p>{CONTEXT7_ASK_SEARCH_NOTE}</p>
    </blockquote>
  );
}
