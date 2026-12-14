import { expect, type Page, type TestInfo } from "@playwright/test";
import { runChecks } from "../checks.js";
import { judgeContent, type JudgeResult } from "../judge.js";

export async function generate(
  page: Page,
  tone: string,
  sector: string,
  brief: string,
): Promise<string> {
  await page.goto("/");
  await page.locator('[data-test="tone"]').selectOption(tone);
  await page.locator('[data-test="sector"]').selectOption(sector);
  await page.locator('[data-test="brief"]').fill(brief);
  await page.locator('[data-test="generator-form"] button').click();
  // Live models can take a while; stop early if the app shows its error instead.
  const error = page.locator('[data-test="error"]');
  await expect(
    page.locator('[data-test="result"]:not([hidden]), [data-test="error"]:not([hidden])'),
  ).toBeVisible({ timeout: 60_000 });
  if (await error.isVisible()) {
    throw new Error(`App returned an error: ${await error.textContent()}`);
  }
  return (await page.locator('[data-test="generated-message"]').textContent()) ?? "";
}

export async function scoreAndAttach(
  text: string,
  tone: string,
  sector: string,
  brief: string,
  testInfo: TestInfo,
): Promise<{ result: JudgeResult; checks: ReturnType<typeof runChecks> }> {
  const [result, checks] = await Promise.all([
    judgeContent({ text, tone, sector, brief }),
    Promise.resolve(runChecks(text, brief)),
  ]);
  await testInfo.attach("generated-text.txt", {
    body: text,
    contentType: "text/plain",
  });
  await testInfo.attach("judge-scores-and-evidence.json", {
    body: JSON.stringify({ result, checks }, null, 2),
    contentType: "application/json",
  });
  return { result, checks };
}
