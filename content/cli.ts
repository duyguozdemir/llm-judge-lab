import { runChecks } from "./checks.js";
import { judgeContent } from "./judge.js";

function parseArgs(args: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (!key.startsWith("--")) throw new Error(`Unexpected argument: ${key}`);
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${key}`);
    values[key.slice(2)] = value;
    index += 1;
  }
  return values;
}

try {
  const args = parseArgs(process.argv.slice(2));
  const { tone, sector, text } = args;
  if (!tone || !sector || !text) {
    throw new Error(
      'Usage: npm run judge -- --tone excited --sector automotive --text "..." [--brief "..."]',
    );
  }
  const brief = args.brief ?? "";
  const [result, checks] = await Promise.all([
    judgeContent({ tone, sector, text, brief }),
    Promise.resolve(runChecks(text, brief)),
  ]);
  console.log(
    `This content matches the selected tone and context: ${result.overallPercent}%`,
  );
  console.log(
    `Tone: ${result.scores.tone_match}/5 (evidence: "${result.evidence.tone_match}")`,
  );
  console.log(
    `Context: ${result.scores.context_match}/5 (evidence: "${result.evidence.context_match}")`,
  );
  console.log(
    `Follows brief: ${result.scores.follows_brief}/5 (evidence: "${result.evidence.follows_brief}")`,
  );
  console.log(`Run spread: ${JSON.stringify(result.spread)}`);
  console.log(`Evidence for invented claims: ${result.evidence.invented_claims || "none"}`);
  if (result.hardFailures.length) {
    console.log(`Hard failures: ${result.hardFailures.join(", ")}`);
  }
  const warnings = checks.filter((check) => !check.passed);
  for (const warning of warnings) {
    console.log(`Warning (${warning.id}): ${warning.message}${warning.evidence ? ` Evidence: ${warning.evidence}` : ""}`);
  }
  if (!warnings.length && !result.hardFailures.length) {
    console.log("Warnings: none");
  }
  if (result.cached) console.log("Judge result: cached");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Judge failed.");
  process.exitCode = 1;
}
