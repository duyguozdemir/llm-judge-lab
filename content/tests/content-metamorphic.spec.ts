import { expect, test } from "@playwright/test";
import { compareTonePair, judgeContent } from "../judge.js";
import { generate, scoreAndAttach } from "./helpers.js";

test("the judge prefers excited over formal copy for the same brief", async ({
  page,
}, testInfo) => {
  const brief = "Announce our new electric SUV";
  const excited = await generate(page, "excited", "automotive", brief);
  const formal = await generate(page, "formal", "automotive", brief);
  await scoreAndAttach(excited, "excited", "automotive", brief, testInfo);
  await scoreAndAttach(formal, "formal", "automotive", brief, testInfo);
  const comparison = await compareTonePair(excited, formal);
  await testInfo.attach("pairwise-evidence.json", {
    body: JSON.stringify({ excited, formal, comparison }, null, 2),
    contentType: "application/json",
  });
  expect(comparison.winner, "[judge] pairwise tone winner").toBe("A");
});

test("swapping automotive for food changes the judged sector context", async ({
  page,
}, testInfo) => {
  const brief = "Introduce our new offering";
  const automotive = await generate(page, "friendly", "automotive", brief);
  const food = await generate(page, "friendly", "food", brief);
  const autoScore = await judgeContent({
    text: automotive, tone: "friendly", sector: "automotive", brief,
  });
  const foodScore = await judgeContent({
    text: food, tone: "friendly", sector: "food", brief,
  });
  await testInfo.attach("sector-swap-evidence.json", {
    body: JSON.stringify({ automotive, autoScore, food, foodScore }, null, 2),
    contentType: "application/json",
  });
  expect(autoScore.scores.context_match, "[judge] automotive context score").toBeGreaterThanOrEqual(4);
  expect(foodScore.scores.context_match, "[judge] food context score").toBeGreaterThanOrEqual(4);
  expect(autoScore.evidence.context_match, "[judge] distinct sector evidence").not.toBe(foodScore.evidence.context_match);
});

// Same brief and sector, contrasting tones. The judge must pick the requested
// tone in both orders, which also guards against position bias in the judge.
const tonePairs = [
  { target: "urgent", contrast: "calm", sector: "travel", brief: "Remind customers that summer booking closes Friday" },
  { target: "playful", contrast: "formal", sector: "technology", brief: "Introduce our new smart speaker" },
  { target: "luxurious", contrast: "friendly", sector: "fashion", brief: "Introduce our handcrafted leather handbag" },
] as const;

for (const { target, contrast, sector, brief } of tonePairs) {
  test(`the judge prefers ${target} over ${contrast} ${sector} copy in either order`, async ({
    page,
  }, testInfo) => {
    const targetText = await generate(page, target, sector, brief);
    const contrastText = await generate(page, contrast, sector, brief);
    await scoreAndAttach(targetText, target, sector, brief, testInfo);
    await scoreAndAttach(contrastText, contrast, sector, brief, testInfo);
    const targetFirst = await compareTonePair(targetText, contrastText, target);
    const targetSecond = await compareTonePair(contrastText, targetText, target);
    await testInfo.attach("pairwise-evidence.json", {
      body: JSON.stringify(
        { tone: target, targetText, contrastText, targetFirst, targetSecond },
        null,
        2,
      ),
      contentType: "application/json",
    });
    expect(targetFirst.winner, `[judge] ${target} text listed first`).toBe("A");
    expect(targetSecond.winner, `[judge] ${target} text listed second`).toBe("B");
  });
}

test("swapping between healthcare, technology, and fashion changes the judged sector context", async ({
  page,
}, testInfo) => {
  // Sector-neutral but concrete, so on-sector copy has something specific to say.
  const brief = "Announce our new loyalty programme";
  const sectors = ["healthcare", "technology", "fashion"] as const;
  const results = [];
  for (const sector of sectors) {
    const text = await generate(page, "friendly", sector, brief);
    const judged = await judgeContent({ text, tone: "friendly", sector, brief });
    results.push({ sector, text, judged });
  }
  await testInfo.attach("sector-swap-evidence.json", {
    body: JSON.stringify(results, null, 2),
    contentType: "application/json",
  });
  for (const { sector, judged } of results) {
    expect(judged.scores.context_match, `[judge] ${sector} context score`).toBeGreaterThanOrEqual(4);
  }
  const evidence = results.map(({ judged }) => judged.evidence.context_match);
  expect(new Set(evidence).size, "[judge] distinct sector evidence per sector").toBe(sectors.length);
});
