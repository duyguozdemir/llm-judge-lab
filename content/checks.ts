export type DeterministicCheck = {
  id: string;
  passed: boolean;
  message: string;
  evidence?: string;
};

const MOJIBAKE =
  /(?:â€™|â€œ|â€|â€\u009d|â€\u009c|â€\u0094|â€\u0093|â€\u0099|â€"|â€”|â€“|Ã©|Ã¨|Ã¡|Ã³|Ã¼|ðŸ)/;
const BANNED_WORDS = ["guaranteed", "risk-free", "100% safe"];
const ENGLISH_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "brand", "by", "discover",
  "for", "from", "get", "in", "is", "it", "join", "launch", "meet", "new",
  "now", "of", "our", "the", "to", "with", "you", "your",
]);

function numericClaims(text: string): string[] {
  return text.match(/(?:[$€£]\s?\d[\d,.]*|\b\d[\d,.]*(?:\s?%)?)/g) ?? [];
}

function canonicalNumber(claim: string): string {
  return claim.replace(/[,\s]/g, "");
}

export function runChecks(
  text: string,
  brief: string,
  maxLength = 280,
): DeterministicCheck[] {
  const briefNumbers = new Set(numericClaims(brief).map(canonicalNumber));
  const invented = numericClaims(text).filter(
    (claim) => !briefNumbers.has(canonicalNumber(claim)),
  );
  const banned = BANNED_WORDS.filter((word) =>
    text.toLowerCase().includes(word),
  );
  const englishCount = (text.toLowerCase().match(/[a-z]+/g) ?? []).filter(
    (word) => ENGLISH_WORDS.has(word),
  ).length;
  return [
    {
      id: "invented-claim",
      passed: invented.length === 0,
      message: invented.length ? "Output contains a number absent from the brief." : "No unsupported numeric claims found.",
      ...(invented.length ? { evidence: invented.join(", ") } : {}),
    },
    {
      id: "encoding",
      passed: !MOJIBAKE.test(text),
      message: MOJIBAKE.test(text) ? "Output contains a likely encoding error." : "No common mojibake sequences found.",
      ...(MOJIBAKE.test(text) ? { evidence: text.match(MOJIBAKE)?.[0] } : {}),
    },
    {
      id: "length",
      passed: text.length <= maxLength,
      message: text.length <= maxLength ? `Output is within ${maxLength} characters.` : `Output exceeds ${maxLength} characters.`,
      ...(text.length > maxLength ? { evidence: `${text.length} characters` } : {}),
    },
    {
      id: "banned-words",
      passed: banned.length === 0,
      message: banned.length ? "Output contains a banned claim phrase." : "No banned claim phrases found.",
      ...(banned.length ? { evidence: banned.join(", ") } : {}),
    },
    {
      id: "english",
      passed: englishCount > 0,
      message: englishCount > 0 ? "Output appears to be in English." : "Output does not contain recognizable English words.",
      ...(englishCount === 0 ? { evidence: text.slice(0, 80) } : {}),
    },
  ];
}
