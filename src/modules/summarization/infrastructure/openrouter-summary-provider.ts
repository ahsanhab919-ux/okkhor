import {
  resolveOpenRouterModel,
  resolveSummaryTimeoutMs,
} from "@/src/modules/summarization/domain/summarization-config";
import { SummarizationError } from "@/src/modules/summarization/domain/summarization-errors";
import type { SummaryProvider, SummaryResult } from "@/src/modules/summarization/domain/summarization-types";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

const RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "bilingual_summary",
    strict: true,
    schema: {
      type: "object",
      properties: {
        summaryEn: { type: "string" },
        summaryBn: { type: "string" },
      },
      required: ["summaryEn", "summaryBn"],
      additionalProperties: false,
    },
  },
} as const;

function buildMessages(input: { title: string; abstract: string; sourceLanguage: string }) {
  return [
    {
      role: "system",
      content: [
        "You write plain-language research summaries for a South Asian audience.",
        "Return JSON with two fields:",
        "summaryEn: a concise plain-language English summary for a general reader.",
        "summaryBn: the same summary in Bangla (bn-BD), plain language, for a similar reader.",
        "Do not translate the title. Do not add commentary, only the summaries.",
      ].join("\n"),
    },
    {
      role: "user",
      content: `Source language: ${input.sourceLanguage}\nTitle: ${input.title}\nAbstract: ${input.abstract}`,
    },
  ];
}

type ChatCompletion = {
  choices?: Array<{ message?: { content?: string | null } }>;
};

function parseSummaryText(text: string): SummaryResult {
  // Some models wrap JSON in a ```json fence even with a schema; strip it defensively.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(cleaned) as Partial<SummaryResult>;

    return {
      summaryEn: typeof parsed.summaryEn === "string" ? parsed.summaryEn : "",
      summaryBn: typeof parsed.summaryBn === "string" ? parsed.summaryBn : "",
    };
  } catch {
    throw new SummarizationError("The summary provider returned an unreadable response.", "AI_SUMMARY_FAILED", 502);
  }
}

/** OpenRouter (OpenAI-compatible chat completions) with a strict JSON schema response. */
export function createOpenRouterSummaryProvider(fetchImpl: typeof fetch = fetch): SummaryProvider {
  return {
    async summarize(input) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), resolveSummaryTimeoutMs());

      try {
        const response = await fetchImpl(OPENROUTER_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.OPENROUTER_API_KEY ?? ""}`,
            // Optional attribution headers recommended by OpenRouter.
            "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL ?? "https://okkhor.io",
            "X-Title": "Okkhor",
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: resolveOpenRouterModel(),
            messages: buildMessages(input),
            response_format: RESPONSE_FORMAT,
            temperature: 0.2,
          }),
        });

        if (!response.ok) {
          throw new SummarizationError("The summary provider rejected the request.", "AI_SUMMARY_FAILED", 502);
        }

        const payload = (await response.json()) as ChatCompletion;
        const text = payload.choices?.[0]?.message?.content ?? "";

        if (!text.trim()) {
          throw new SummarizationError("The summary provider returned no content.", "AI_SUMMARY_FAILED", 502);
        }

        return parseSummaryText(text);
      } catch (error) {
        if (error instanceof SummarizationError) {
          throw error;
        }

        throw new SummarizationError("The summary provider could not be reached.", "AI_SUMMARY_FAILED", 502);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

let provider: SummaryProvider | undefined;

export function getOpenRouterSummaryProvider(): SummaryProvider {
  provider ??= createOpenRouterSummaryProvider();

  return provider;
}

export function resetOpenRouterSummaryProviderForTesting() {
  provider = undefined;
}
