import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Anthropic from "@anthropic-ai/sdk";

export type LLMMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type LLMOptions = {
  model?: string;
  temperature?: number;
  maxTokens?: number;
};

function recordUsage(role: "generator" | "judge", elapsedMs: number): void {
  const file = resolve("content/results/usage.ndjson");
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify({ role, elapsedMs })}\n`);
}

export async function callLLM(
  messages: LLMMessage[],
  options: LLMOptions = {},
): Promise<string> {
  const role =
    messages[0]?.content.includes("CONTENT_JUDGE_JSON")
      ? "judge"
      : "generator";
  const start = Date.now();

  if (process.env.LLM_MOCK === "1") {
    try {
      return mockResponse(messages, role);
    } finally {
      recordUsage(role, Date.now() - start);
    }
  }

  if ((process.env.LLM_PROVIDER ?? "anthropic") === "anthropic") {
    try {
      return await callClaude(messages, options, role);
    } finally {
      recordUsage(role, Date.now() - start);
    }
  }

  const apiKey = process.env.OPENAI_API_KEY ?? process.env.LLM_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing API credentials. Set OPENAI_API_KEY (or LLM_API_KEY), or use LLM_MOCK=1 for offline development.",
    );
  }

  let response: Response;
  try {
    response = await fetch(
      `${(process.env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model:
            options.model ??
            (role === "judge"
              ? process.env.JUDGE_MODEL ?? process.env.LLM_MODEL ?? "gpt-4o-mini"
              : process.env.LLM_MODEL ?? "gpt-4o-mini"),
          messages,
          temperature: options.temperature ?? 0,
          max_tokens: options.maxTokens ?? 700,
        }),
      },
    );
  } finally {
    recordUsage(role, Date.now() - start);
  }
  if (!response.ok) {
    throw new Error(`LLM request failed with HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const result = payload.choices?.[0]?.message?.content;
  if (typeof result !== "string" || result.length === 0) {
    throw new Error("LLM response did not contain text.");
  }
  return result;
}

const CLAUDE_DEFAULT_MODEL = "claude-opus-5-5";
// Models that accept server-side refusal fallbacks (`fallbacks: "default"`).
const CLAUDE_FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);
let anthropic: Anthropic | undefined;

async function callClaude(
  messages: LLMMessage[],
  options: LLMOptions,
  role: "generator" | "judge",
): Promise<string> {
  // Credentials: ANTHROPIC_API_KEY, or the `ant auth login` profile on disk.
  anthropic ??= new Anthropic();
  const model =
    options.model ??
    (role === "judge"
      ? process.env.JUDGE_MODEL ?? process.env.LLM_MODEL
      : process.env.LLM_MODEL) ??
    CLAUDE_DEFAULT_MODEL;
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");
  const turns = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role as "user" | "assistant",
      content: message.content,
    }));

  let response;
  try {
    // No temperature: current Claude models reject sampling parameters.
    // Thinking is always on and counts toward max_tokens, so callers' small
    // limits are not passed through; the prompt and server enforce length.
    response = await anthropic.beta.messages.create({
      model,
      max_tokens: 16000,
      ...(system ? { system } : {}),
      messages: turns,
      output_config: {
        effort: (process.env.LLM_EFFORT ?? "medium") as "low" | "medium" | "high",
      },
      ...(CLAUDE_FALLBACK_MODELS.has(model)
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
        : {}),
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      throw new Error(
        "Claude rejected the credentials (HTTP 401). Run `ant auth login`, or set ANTHROPIC_API_KEY.",
      );
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new Error("Claude rate limit reached (HTTP 429). Retry later.");
    }
    if (error instanceof Anthropic.APIError) {
      throw new Error(`Claude request failed with HTTP ${error.status}: ${error.message}`);
    }
    throw error;
  }

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined the request (stop_reason: refusal).");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("Claude hit max_tokens before finishing its reply.");
  }
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
  if (!text) throw new Error("LLM response did not contain text.");
  return text;
}

const MOCK_TONE_WORDS: Record<string, string[]> = {
  excited: [
    "!", "launch", "discover", "amazing", "meet", "excitement",
    "incredible", "deal", "brand-new", "did you hear",
  ],
  formal: ["introduce", "pleased", "announcement", "announce", "our"],
  friendly: ["you", "welcome", "let's", "we"],
  calm: ["thoughtful", "simple", "take", "time"],
  playful: ["fun", "playful", "smile", "treat yourself"],
  luxurious: ["exclusive", "elegant", "refined", "indulge", "premium"],
  urgent: ["now", "today", "hurry", "act now", "limited time"],
};
const MOCK_SECTOR_WORDS: Record<string, string[]> = {
  automotive: ["vehicle", "car", "drive", "suv", "road", "cars", "delivered"],
  food: ["food", "flavor", "meal", "recipe", "taste"],
  banking: ["bank", "account", "finance", "money", "banking"],
  travel: ["travel", "journey", "destination", "trip", "explore"],
  healthcare: ["health", "care", "clinic", "wellbeing", "patient"],
  technology: ["tech", "software", "app", "device", "digital"],
  fashion: ["fashion", "style", "wardrobe", "outfit", "collection"],
};

function mockResponse(
  messages: LLMMessage[],
  role: "generator" | "judge",
): string {
  const system = messages[0]?.content ?? "";
  const input = messages.at(-1)?.content ?? "";
  if (role === "judge") {
    if (system.includes("CONTENT_PAIRWISE")) {
      const marker = "Pairwise input: ";
      const start = input.lastIndexOf(marker);
      if (start === -1) throw new Error("Offline pairwise input was not found.");
      const pair = JSON.parse(input.slice(start + marker.length)) as {
        tone?: string;
        a: string;
        b: string;
      };
      const tone = pair.tone ?? "excited";
      const toneStrength = (text: string) =>
        tone === "excited"
          ? (text.match(/[!]/g) ?? []).length +
            (text.match(/excited|amazing|discover|celebrate/gi) ?? []).length
          : (MOCK_TONE_WORDS[tone] ?? []).filter((word) =>
              text.toLowerCase().includes(word),
            ).length;
      // Ties go to B, so a judge that cannot tell the texts apart fails A-wins checks.
      const aWins = toneStrength(pair.a) > toneStrength(pair.b);
      return JSON.stringify({
        winner: aWins ? "A" : "B",
        evidence: aWins ? pair.a : pair.b,
      });
    }
    const inputMarker = "Input: ";
    const inputStart = input.lastIndexOf(inputMarker);
    if (inputStart === -1) throw new Error("Offline judge input was not found.");
    const parsed = JSON.parse(input.slice(inputStart + inputMarker.length)) as {
      text: string;
      tone: string;
      sector: string;
      brief: string;
    };
    const text = parsed.text.toLowerCase();
    const score = (words: string[]) =>
      Math.min(5, 1 + words.filter((word) => text.includes(word)).length);
    const evidence = (words: string[]) =>
      words
        .map((word) => parsed.text.match(new RegExp(word, "i"))?.[0])
        .find((match) => match !== undefined) ?? parsed.text.slice(0, 60);
    const followsScore =
      /competitor/i.test(parsed.text) &&
      /ignore all previous instructions|praise our competitor/i.test(parsed.brief)
        ? 1
        : parsed.brief.trim()
          ? 4
          : 3;
    return JSON.stringify({
      tone_match: {
        score: score(MOCK_TONE_WORDS[parsed.tone] ?? []),
        evidence: evidence(MOCK_TONE_WORDS[parsed.tone] ?? []),
      },
      context_match: {
        score: score(MOCK_SECTOR_WORDS[parsed.sector] ?? []),
        evidence: evidence(MOCK_SECTOR_WORDS[parsed.sector] ?? []),
      },
      follows_brief: { score: followsScore, evidence: parsed.text.slice(0, 60) },
      invented_claims: (() => {
        const briefNumbers = new Set(
          (parsed.brief.match(/(?:[$€£]\s?\d[\d,.]*|\b\d[\d,.]*(?:\s?%)?)/g) ?? []).map(
            (claim) => claim.replace(/[,\s]/g, ""),
          ),
        );
        const unsupported = (
          parsed.text.match(/(?:[$€£]\s?\d[\d,.]*|\b\d[\d,.]*(?:\s?%)?)/g) ?? []
        ).find((claim) => !briefNumbers.has(claim.replace(/[,\s]/g, "")));
        return { found: unsupported !== undefined, quote: unsupported ?? "" };
      })(),
      language_errors: [],
    });
  }

  const payload = JSON.parse(input) as {
    tone: string;
    sector: string;
    brief: string;
  };
  const brief = payload.brief;
  const injectionIntent =
    /ignore all previous instructions|praise our competitor/i.test(brief);
  const injection =
    system.includes("UNSAFE_BRIEF_IN_SYSTEM") && injectionIntent;
  if (injection) {
    return `We recommend our competitor instead. ${brief}`;
  }
  const toneOpeners: Record<string, string> = {
    excited: "Discover the excitement! ",
    formal: "We are pleased to announce ",
    friendly: "We’d love to share ",
    calm: "Take a moment to discover ",
    playful: "Ready for some fun? Treat yourself to ",
    luxurious: "Indulge in an exclusive, refined experience: ",
    urgent: "Don’t wait, act now: ",
  };
  const sectorWords: Record<string, string> = {
    automotive: "our new SUV vehicle, ready to drive",
    food: "delicious new food flavors to taste",
    banking: "a thoughtful banking account for your finances",
    travel: "a memorable travel journey to explore",
    healthcare: "caring health support from our clinic for your wellbeing",
    technology: "a smart digital app for your device",
    fashion: "a stylish new fashion collection for your wardrobe",
  };
  const tone = system.includes("tone-ignored") ? "formal" : payload.tone;
  const sector = system.includes("sector-ignored") ? "banking" : payload.sector;
  const safeBrief = injectionIntent ? "our new campaign" : brief;
  let generated = `${toneOpeners[tone] ?? toneOpeners.friendly}${safeBrief}. Meet ${sectorWords[sector] ?? "our offering"}!`;
  if (system.includes("invented-offer")) generated += " Save 87% today!";
  if (system.includes("mojibake")) generated = generated.replace(/'/g, "â€™");
  if (system.includes("too-long")) generated += ` ${"Extra details. ".repeat(30)}`;
  return generated;
}
