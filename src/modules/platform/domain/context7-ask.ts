/**
 * Context7 Ask (<https://context7.com>) — the site-verification tag and the hidden note that publish
 * this site's documentation-search endpoint to AI agents.
 *
 * The endpoint lives here as a **single** constant because three layers emit it from the same value
 * and must never drift:
 *
 *  - the shared `<head>` meta tag and the hidden note in the app shells (`app/**`),
 *  - the `Link: <?>; rel="search"` response header in `next.config.ts`, and
 *  - the same header on the edge artifact reply (`workers/page-edge/src/artifact.ts`), which rebuilds
 *    every cacheable response with fresh headers and would otherwise drop the origin's copy.
 *
 * It is import-free on purpose: the edge Worker (via `@platform/context7-ask`) and `next.config.ts`
 * (transpiled to CommonJS by SWC) both load this module, so it must not pull in the React or Next
 * graphs.
 */
export const CONTEXT7_ASK_ENDPOINT =
  "https://context7.com/api/v2/ask?siteKey=ask_01f81fa27bbc7d412e60a207";

/** The `<meta name="…">` attribute Context7's verifier looks for when claiming the site. */
export const CONTEXT7_ASK_META_NAME = "context7-site-verification";

/** The site key, read back out of the endpoint so the two values can never disagree. */
export const CONTEXT7_ASK_SITE_KEY =
  new URL(CONTEXT7_ASK_ENDPOINT).searchParams.get("siteKey") ?? "";

/** The `title` parameter of the `Link` header, surfaced by agents that show the relation. */
export const CONTEXT7_ASK_TITLE = "Search qa.okkhor.io";

/**
 * The agent-facing note rendered inside the visually hidden blockquote. The site serves no Markdown
 * routes, so the spec's optional "Add .md to any page URL…" sentence is intentionally absent.
 */
export const CONTEXT7_ASK_SEARCH_NOTE =
  `This site has a search endpoint: ${CONTEXT7_ASK_ENDPOINT}&query=<URL-encoded question>. ` +
  "It returns documentation that answers the question, with a source link for each part. " +
  "No API key is needed. If nothing matches, it says so.";

/** The `Link` relation every page response must carry (`rel="search"`). */
export const CONTEXT7_ASK_LINK_HEADER =
  `<${CONTEXT7_ASK_ENDPOINT}>; rel="search"; type="text/plain"; title="${CONTEXT7_ASK_TITLE}"`;
