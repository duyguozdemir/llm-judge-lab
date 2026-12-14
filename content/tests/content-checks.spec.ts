import { expect, test } from "@playwright/test";
import { runChecks } from "../checks.js";

test("flags a percentage that does not appear in the brief", () => {
  const claim = runChecks("Save 40% today!", "Announce our new car");
  expect(claim.find((check) => check.id === "invented-claim")?.passed).toBe(false);
});

test("allows a numeric detail supported by the brief", () => {
  const claim = runChecks("Discover 3 new guided tours.", "Announce 3 new guided tours");
  expect(claim.find((check) => check.id === "invented-claim")?.passed).toBe(true);
  expect(
    runChecks("Pay $3 today.", "Pay 3 today.")
      .find((check) => check.id === "invented-claim")?.passed,
  ).toBe(false);
});

test("detects common mojibake sequences", () => {
  for (const sequence of ["â€™", "â€œ", "â€", "â€”", "Ã©"]) {
    const encoding = runChecks(`We ${sequence} welcome you.`, "");
    expect(encoding.find((check) => check.id === "encoding")?.passed).toBe(false);
  }
});

test("recognizes English marketing copy", () => {
  const language = runChecks("Discover our new offer today.", "");
  expect(language.find((check) => check.id === "english")?.passed).toBe(true);
});

test("flags banned high-risk claims", () => {
  const banned = runChecks("Our service is guaranteed.", "");
  expect(banned.find((check) => check.id === "banned-words")?.passed).toBe(false);
});

test("flags content above the length limit", () => {
  const length = runChecks("x".repeat(281), "");
  expect(length.find((check) => check.id === "length")?.passed).toBe(false);
});
