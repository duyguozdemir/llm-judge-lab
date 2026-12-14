import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export type BugRun = {
  bug: string;
  exitCode: number;
  elapsedMs: number;
  failedTests: string[];
  /** Failure messages per failed test title, for measured attribution. */
  failureMessages: Record<string, string[]>;
  passedTests: number;
  error?: string;
};

const BUGS = [
  "",
  "tone-ignored",
  "sector-ignored",
  "invented-offer",
  "mojibake",
  "prompt-injection",
  "too-long",
];

function collectSpecs(
  suites: Array<Record<string, unknown>>,
  failed: string[],
  messages: Record<string, string[]> = {},
): number {
  let passed = 0;
  for (const suite of suites) {
    const specs = suite.specs as Array<Record<string, unknown>> | undefined;
    for (const spec of specs ?? []) {
      const tests = spec.tests as Array<Record<string, unknown>> | undefined;
      for (const test of tests ?? []) {
        const results = test.results as Array<Record<string, unknown>> | undefined;
        const lastResult = results?.at(-1);
        if (lastResult?.status === "passed") passed += 1;
        else if (lastResult?.status !== "skipped") {
          const title = String(spec.title ?? "unnamed test");
          failed.push(title);
          const errors = lastResult?.errors as Array<{ message?: string }> | undefined;
          messages[title] = (errors ?? []).map((entry) => entry.message ?? "");
        }
      }
    }
    const children = suite.suites as Array<Record<string, unknown>> | undefined;
    if (children) passed += collectSpecs(children, failed, messages);
  }
  return passed;
}

export function runMatrix(): BugRun[] {
  const runs: BugRun[] = [];
  for (const bug of BUGS) {
    const started = Date.now();
    const result = spawnSync(
      process.execPath,
      [resolve("node_modules/@playwright/test/cli.js"), "test", "--reporter=json"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          APP_BUG: bug,
          CI: "1",
        },
        maxBuffer: 20 * 1024 * 1024,
      },
    );
    const failedTests: string[] = [];
    const failureMessages: Record<string, string[]> = {};
    let passedTests = 0;
    let error: string | undefined;
    try {
      const report = JSON.parse(result.stdout ?? "") as {
        suites: Array<Record<string, unknown>>;
        errors?: Array<{ message?: string }>;
        stats?: { expected?: number };
      };
      if (!report.stats?.expected) {
        error =
          report.errors?.map((entry) => entry.message).filter(Boolean).join("\n") ||
          "Playwright returned no test results.";
      } else {
        passedTests = collectSpecs(report.suites, failedTests, failureMessages);
      }
    } catch {
      error = (result.stderr || result.stdout || "No Playwright report was returned")
        .slice(-2000);
    }
    runs.push({
      bug: bug || "correct",
      exitCode: result.status ?? 1,
      elapsedMs: Date.now() - started,
      failedTests,
      failureMessages,
      passedTests,
      ...(result.status === 0 && error
        ? { error: "Playwright exited without test results." }
        : {}),
      ...(error ? { error } : {}),
    });
  }
  return runs;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("content/matrix.ts")) {
  const runs = runMatrix();
  for (const run of runs) {
    console.log(
      `${run.bug}: ${run.passedTests} passed, ${run.failedTests.length} failed, ${run.elapsedMs}ms`,
    );
    for (const title of run.failedTests) console.log(`  - ${title}`);
    if (run.error) console.log(run.error);
  }
}
