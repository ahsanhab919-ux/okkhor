/**
 * The summarization configuration, resolved from the environment with the documented defaults
 * (`docs/configuration.md`). The defaults live here, once, and both the provider selector and the
 * Gemini provider read through these resolvers, so an admin surface reports exactly the values a
 * run would use.
 */
export type AiSummaryDriver = "auto" | "fake" | "gemini" | "openrouter";

/** The provider a run would use, or `"unavailable"` when nothing is configured. */
export type SummaryProviderName = "fake" | "gemini" | "openrouter" | "unavailable";

const DEFAULT_MODEL = "gemini-2.0-flash";
const DEFAULT_OPENROUTER_MODEL = "google/gemini-3.1-flash-lite";
const DEFAULT_TIMEOUT_MS = 15000;

/** `auto` resolves by environment; `fake`, `gemini` and `openrouter` force that provider. */
export function resolveAiSummaryDriver(): AiSummaryDriver {
  const driver = process.env.AI_SUMMARY_DRIVER;

  return driver === "fake" || driver === "gemini" || driver === "openrouter" ? driver : "auto";
}

/**
 * The provider a run would resolve *without throwing* — `"fake"`, `"openrouter"`, `"gemini"`, or `"unavailable"`
 * when nothing is configured. The provider selector uses this, and an admin surface reports it
 * rather than calling the selector, which throws for the unconfigured case.
 */
export function resolveSummaryProviderName(): SummaryProviderName {
  const driver = resolveAiSummaryDriver();

  if (driver === "fake" || driver === "gemini" || driver === "openrouter") {
    return driver;
  }

  if (process.env.NODE_ENV === "test") {
    return "fake";
  }

  if (process.env.OPENROUTER_API_KEY) {
    return "openrouter";
  }

  return process.env.GEMINI_API_KEY ? "gemini" : "unavailable";
}

/** The Gemini model id passed to `generateContent`. */
export function resolveSummaryModel(): string {
  const model = process.env.GEMINI_MODEL?.trim();

  return model && model.length > 0 ? model : DEFAULT_MODEL;
}

/** How long a single summarization call may run before it is aborted, in milliseconds. */
export function resolveSummaryTimeoutMs(): number {
  const raw = Number.parseInt(process.env.AI_SUMMARY_TIMEOUT_MS ?? "", 10);

  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TIMEOUT_MS;
}

/** The OpenRouter model slug (e.g. `google/gemini-3.1-flash-lite`). */
export function resolveOpenRouterModel(): string {
  const model = process.env.OPENROUTER_MODEL?.trim();

  return model && model.length > 0 ? model : DEFAULT_OPENROUTER_MODEL;
}
