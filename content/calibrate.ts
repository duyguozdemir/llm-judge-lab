import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { judgeContent, type JudgeResult } from "./judge.js";

type GoldenItem = {
  id: string;
  tone: string;
  sector: string;
  brief: string;
  text: string;
  expected: {
    tone_match: [number, number];
    context_match: [number, number];
    follows_brief: [number, number];
    invented_claims: boolean;
  };
};
type GoldenSet = { status: string; items: GoldenItem[] };
type Evaluated = { item: GoldenItem; result: JudgeResult };

function inRange(value: number, range: [number, number], tolerance = 0): boolean {
  return value >= range[0] - tolerance && value <= range[1] + tolerance;
}

const golden = JSON.parse(
  await readFile(new URL("./golden/golden-set.json", import.meta.url), "utf8"),
) as GoldenSet;
const evaluated: Evaluated[] = [];
for (const item of golden.items) {
  evaluated.push({
    item,
    result: await judgeContent({
      text: item.text,
      tone: item.tone,
      sector: item.sector,
      brief: item.brief,
    }),
  });
}

const dimensions = ["tone_match", "context_match", "follows_brief"] as const;
const exact: Record<string, number> = Object.fromEntries(
  dimensions.map((dimension) => [dimension, 0]),
);
const withinOne: Record<string, number> = Object.fromEntries(
  dimensions.map((dimension) => [dimension, 0]),
);
let inventedExact = 0;
const disagreements: Array<Record<string, unknown>> = [];
const spreads = { tone_match: 0, context_match: 0, follows_brief: 0 };

for (const { item, result } of evaluated) {
  let disagrees = false;
  for (const dimension of dimensions) {
    const score = result.scores[dimension];
    const range = item.expected[dimension];
    const matches = inRange(score, range);
    if (matches) exact[dimension] += 1;
    else disagrees = true;
    if (inRange(score, range, 1)) withinOne[dimension] += 1;
    spreads[dimension] += result.spread[dimension];
  }
  const invented = result.runs.some((run) => run.invented_claims.found);
  if (invented === item.expected.invented_claims) inventedExact += 1;
  else disagrees = true;
  if (disagrees) {
    disagreements.push({
      id: item.id,
      expected: item.expected,
      actual: result.scores,
      judge_invented_claims: invented,
      evidence: result.evidence,
      spread: result.spread,
    });
  }
}

const count = evaluated.length;
const judgeRuns = count * 3;
const cacheHits = evaluated.filter(({ result }) => result.cached).length;
const judgeCalls = (count - cacheHits) * 3;
const calibrationReport = {
  generatedAt: new Date().toISOString(),
  status: golden.status,
  mode:
    process.env.LLM_MOCK === "1"
      ? "offline deterministic LLM mock; not a real-model calibration"
      : "live model calibration",
  items: count,
  judgeRuns,
  judgeCalls,
  cacheHits,
  exact,
  withinOne,
  inventedClaimsExact: inventedExact,
  meanSpread: Object.fromEntries(
    dimensions.map((dimension) => [
      dimension,
      Number((spreads[dimension] / count).toFixed(2)),
    ]),
  ),
  disagreements,
};
await mkdir(resolve("content/results"), { recursive: true });
await writeFile(
  resolve("content/results/calibration.json"),
  `${JSON.stringify(calibrationReport, null, 2)}\n`,
  "utf8",
);
console.log(`Status: ${golden.status}`);
console.log(
  `Golden items: ${count}; judge runs: ${judgeRuns}; new judge API calls: ${judgeCalls}; cached items: ${cacheHits}`,
);
console.log("Agreement (exact means within the reviewed score range):");
for (const dimension of dimensions) {
  console.log(
    `  ${dimension}: ${exact[dimension]}/${count} exact; ${withinOne[dimension]}/${count} within ±1 of range; mean spread ${(spreads[dimension] / count).toFixed(2)}`,
  );
}
console.log(`  invented_claims: ${inventedExact}/${count} exact`);
console.log(`Disagreements (${disagreements.length}):`);
for (const disagreement of disagreements) console.log(JSON.stringify(disagreement));
if (process.env.LLM_MOCK === "1") {
  console.log("NOTE: Offline deterministic mock only; these are not LLM calibration results.");
}
