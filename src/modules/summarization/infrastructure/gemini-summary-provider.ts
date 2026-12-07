import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";
import { resolveSummaryModel } from "@/src/modules/summarization/domain/summarization-config";
import { SummarizationError } from "@/src/modules/summarization/domain/summarization-errors";
import type { SummaryProvider, SummaryResult } from "@/src/modules/summarization/domain/summarization-types";

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    summaryEn: { type: "STRING" },
    summaryBn: { type: "STRING" },
  },
  required: ["summaryEn", "summaryBn"],
} as const;

function buildPrompt(input: { title: string; abstract: string; sourceLanguage: string }): string {
  return [
    "You write plain-language research summaries for a South Asian audience.",
    `The source abstract is written in "${input.sourceLanguage}".`,
    "Return two summaries of the abstract:",
    "1. summaryEn: a concise plain-language English summary for a general reader.",
    "2. summaryBn: the same summary in Bangla (bn-BD), plain language, for a similar reader.",
    "Do not translate the title. Do not add commentary, only the summaries.",
    `Title: ${input.title}`,
    `Abstract: ${input.abstract}`,
  ].join("\n");
}

type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
};

/** Reads the JSON summary text out of the Gemini envelope, or throws `AI_SUMMARY_FAILED`. */
function extractSummaryText(payload: GeminiResponse): string {
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";

  if (!text.trim()) {
    throw new SummarizationError("The summary provider returned no content.", "AI_SUMMARY_FAILED", 502);
  }

  return text;
}

/** Parses the model's JSON output into a `SummaryResult`, or throws `AI_SUMMARY_FAILED`. */
function parseSummaryText(text: string): SummaryResult {
  try {
    const parsed = JSON.parse(text) as Partial<SummaryResult>;

    return {
      summaryEn: typeof parsed.summaryEn === "string" ? parsed.summaryEn : "",
      summaryBn: typeof parsed.summaryBn === "string" ? parsed.summaryBn : "",
    };
  } catch {
    throw new SummarizationError("The summary provider returned an unreadable response.", "AI_SUMMARY_FAILED", 502);
  }
}

export function createGeminiSummaryProvider(): SummaryProvider {
  return {
    async summarize(input) {
      const apiKey = process.env.GEMINI_API_KEY;
      const model = resolveSummaryModel();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

      // The resilience command owns the timeout, breaker, and bulkhead (spec §6); the envelope
      // extraction and JSON parsing happen outside it so a domain/parse failure keeps its own message
      // and never trips the breaker (plan §1120).
      const outcome = await withResilience(DEPENDENCY_POLICIES.gemini, async (signal) => {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey ?? "",
          },
          signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: buildPrompt(input) }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: RESPONSE_SCHEMA,
            },
          }),
        });

        if (!response.ok) {
          throw new DependencyRejected("The summary provider rejected the request.");
        }

        return (await response.json()) as GeminiResponse;
      });

      if (!outcome.ok) {
        throw new SummarizationError(
          outcome.reason === "rejected"
            ? "The summary provider rejected the request."
            : "The summary provider could not be reached.",
          "AI_SUMMARY_FAILED",
          502,
        );
      }

      return parseSummaryText(extractSummaryText(outcome.value));
    },
  };
}

let provider: SummaryProvider | undefined;

export function getGeminiSummaryProvider(): SummaryProvider {
  provider ??= createGeminiSummaryProvider();

  return provider;
}

export function resetGeminiSummaryProviderForTesting() {
  provider = undefined;
}
