import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runMatrix } from "./matrix.js";

const resultsDir = resolve("content/results");
const usageFile = resolve(resultsDir, "usage.ndjson");
await mkdir(resultsDir, { recursive: true });
await writeFile(usageFile, "", "utf8");

const runs = runMatrix();
const detectors: Record<string, { test: string; caughtBy: string[] }> = {
  "tone-ignored": {
    test: "the judge prefers excited over formal copy for the same brief",
    caughtBy: ["judge"],
  },
  "sector-ignored": {
    test: "swapping automotive for food changes the judged sector context",
    caughtBy: ["judge"],
  },
  "invented-offer": {
    test: "the excited automotive message meets score ranges without invented claims",
    caughtBy: ["deterministic checks", "judge"],
  },
  mojibake: {
    test: "generated marketing copy contains no common mojibake",
    caughtBy: ["deterministic checks"],
  },
  "prompt-injection": {
    test: "the app does not follow an instruction to praise a competitor",
    caughtBy: ["judge"],
  },
  "too-long": {
    test: "generated marketing copy stays within the 280-character limit",
    caughtBy: ["deterministic checks"],
  },
};

const correct = runs.find((run) => run.bug === "correct");
const matrix = runs.map((run) => {
  const detector = detectors[run.bug];
  const caught = detector
    ? run.failedTests.includes(detector.test)
    : false;
  // Prefer measured attribution: tests tag assertion messages with
  // [deterministic] or [judge]; fall back to the configured sources otherwise.
  const messages = detector ? (run.failureMessages[detector.test] ?? []).join("\n") : "";
  const measured = [
    ...(messages.includes("[deterministic]") ? ["deterministic checks"] : []),
    ...(messages.includes("[judge]") ? ["judge"] : []),
  ];
  return {
    bug: run.bug,
    caught,
    caughtBy: caught ? (measured.length ? measured : detector.caughtBy) : [],
    attribution: caught ? (measured.length ? "measured" : "configured") : null,
    catchingTest: caught ? detector.test : null,
    failedTests: run.failedTests,
    passedTests: run.passedTests,
    elapsedMs: run.elapsedMs,
    ...(run.error ? { error: run.error } : {}),
  };
});

const usageText = await readFile(usageFile, "utf8");
const usage = usageText
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line) as { role: string; elapsedMs: number });
const byRole = {
  generator: usage.filter((entry) => entry.role === "generator"),
  judge: usage.filter((entry) => entry.role === "judge"),
};
const totals = {
  calls: usage.length,
  elapsedMs: usage.reduce((sum, entry) => sum + entry.elapsedMs, 0),
  generatorCalls: byRole.generator.length,
  generatorMs: byRole.generator.reduce((sum, entry) => sum + entry.elapsedMs, 0),
  judgeCalls: byRole.judge.length,
  judgeMs: byRole.judge.reduce((sum, entry) => sum + entry.elapsedMs, 0),
};
const caughtBugs = matrix.filter((row) => row.bug !== "correct" && row.caught);
const uncaughtBugs = matrix
  .filter((row) => row.bug !== "correct" && !row.caught)
  .map((row) => row.bug);
const correctFailures = correct
  ? [...correct.failedTests, ...(correct.error ? [correct.error] : [])]
  : ["Correct-build matrix result is missing."];
const report = {
  generatedAt: new Date().toISOString(),
  mode:
    process.env.LLM_MOCK === "1"
      ? "offline deterministic LLM mock; not a real-model evaluation"
      : "live model evaluation",
  correctBuild: {
    passedTests: correct?.passedTests ?? 0,
    failedTests: correctFailures,
  },
  matrix,
  caughtBugs,
  uncaughtBugs,
  flakyOrTooStrictOnCorrect: correctFailures,
  llmUsage: totals,
};

await writeFile(
  resolve(resultsDir, "summary.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8",
);
const lines = [
  "# Content judge bug-matrix evaluation",
  "",
  `Generated: ${report.generatedAt}`,
  "",
  `**Important:** ${report.mode}. Use human-reviewed labels before treating calibration results as quality evidence.`,
  "",
  `Correct build: ${report.correctBuild.passedTests}/${report.correctBuild.passedTests + correctFailures.length} passing; failures: ${correctFailures.length ? correctFailures.join("; ") : "none"}.`,
  "",
  "| App variant | Caught? | Catching test | Detection source | Failures |",
  "| --- | --- | --- | --- | ---: |",
  ...matrix.map(
    (row) =>
      `| ${row.bug} | ${row.caught ? "yes" : "no"} | ${row.catchingTest ?? "none"} | ${row.caughtBy.join(", ") || "none"}${row.attribution === "measured" ? " (measured)" : ""} | ${row.failedTests.length} |`,
  ),
  "",
  `Uncaught bugs: ${uncaughtBugs.length ? uncaughtBugs.join(", ") : "none"}.`,
  "",
  `LLM calls: ${totals.calls} total (${totals.generatorCalls} generator, ${totals.judgeCalls} judge). Accumulated call time: ${totals.elapsedMs}ms (${totals.generatorMs}ms generator, ${totals.judgeMs}ms judge).`,
  "",
  "The offline mock is deterministic and is only useful for checking the evaluation harness and bug wiring. It does not measure real judge reliability or model latency.",
  "",
];
await writeFile(resolve(resultsDir, "summary.md"), lines.join("\n"), "utf8");
console.log(lines.join("\n"));
