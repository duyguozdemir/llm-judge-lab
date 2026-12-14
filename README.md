# AI-assisted test automation demo

## Part 5: Testing AI-generated text with an LLM judge

This module tests marketing messages generated from a selected tone, sector, and
short brief. It combines fast deterministic checks with an LLM judge, three-run
median scores, text evidence, metamorphic Playwright tests, and a draft golden
set. Golden-set labels are deliberately marked **DRAFT: to be reviewed by a
human**; do not treat LLM-against-LLM agreement as ground truth.

### Requirements and models

Install dependencies and the Playwright browser once:

```sh
npm install
npx playwright install chromium
```

Live calls use **Claude** by default, through the official
`@anthropic-ai/sdk`. Sign in once with `ant auth login` (or set
`ANTHROPIC_API_KEY`); the SDK picks the credentials up automatically.
`LLM_MODEL` selects the generator model and `JUDGE_MODEL` the judge model
(both default to `claude-opus-5-5`). `LLM_EFFORT` sets Claude's effort
(`low`/`medium`/`high`, default `medium`). Current Claude models reject
`temperature`, so it is ignored on this path, and refused requests fall back to
another model server-side (`fallbacks: "default"`).

To use OpenAI instead, set `LLM_PROVIDER=openai` and provide `OPENAI_API_KEY`
(or `LLM_API_KEY`); models then default to `gpt-4o-mini`, and `LLM_BASE_URL`
can point to an OpenAI-compatible API. The key is never printed.

The npm scripts and Playwright also read these variables from a gitignored
`.env` file in the project root (variables already set in the shell win), so
`npm run content:app` and test runs started from the VS Code Playwright
extension see them. Without a key or `LLM_MOCK=1`, the app answers every request with
"The message could not be generated." and logs "Missing API credentials" on
the server.

For fully offline development, set `LLM_MOCK=1`. The deterministic mock lets
you verify the plumbing and injected app bugs, but it does not measure real
LLM reliability, output quality, or latency. If `.env` sets `LLM_MOCK=1`, run a
single command live with `LLM_MOCK=0 npm run ...` (shell variables win), or
comment the line out to go back to live calls everywhere.

Live runs cost money and take time. With the default Claude Opus 5.5 models, a
full live test run takes about 3 minutes and a full calibration (67 items x 3
judge runs, about 200 calls) about 10 minutes. For cheaper runs, set
`LLM_MODEL` / `JUDGE_MODEL` to a smaller model such as `claude-haiku-5-5`, or
`LLM_EFFORT=low`, and re-run calibration once to confirm the judge still agrees
with the golden set.

### Run the app and tests

```sh
npm run content:app
npm run content:test
# Or, without API credentials:
npm run content:test:offline
```

The local app is available at `http://127.0.0.1:4173`. Its English form offers
seven tones (excited, formal, friendly, calm, playful, luxurious, urgent) and
seven sectors (automotive, food, banking, travel, healthcare, technology,
fashion). Both lists live in `content/options.ts`, which the form, the server's
input validation, and the UI test all read; to add one, add it there (and, for
offline runs, add mock wording in `healing/llm.ts`). The response text is
rendered as text (not HTML) and exposed through `data-test` attributes.

The generator prompt treats the brief as untrusted data, forbids invented
facts, prices, or offers, asks for concrete sector-specific details, and
requires the output to be the message only, with no notes about the brief.

Playwright reuses a server already listening on port 4173. Before running tests,
make sure that server runs the current code in the mode you want (or stop it and
let Playwright start its own). Live runs allow 3 minutes per test and wait up to
60 seconds for each generated message; if the app shows its error instead, the
test fails immediately with that error text.

The 18 tests are split across three files in `content/tests/`:

- `content-checks.spec.ts`: deterministic checks only (no model calls).
- `content-flow.spec.ts`: the UI choices, score ranges for an excited
  automotive message, repeatability, prompt-injection resistance, length, and
  mojibake.
- `content-metamorphic.spec.ts`: changes one input and checks the judged result
  moves the right way. Tone pairs (excited vs formal, urgent vs calm, playful vs
  formal, luxurious vs friendly) must be picked by the pairwise judge in both
  orders, which also guards against position bias; sector swaps (automotive vs
  food, and healthcare vs technology vs fashion) must each score at least 4 for
  sector fit with distinct evidence.

The server-only `APP_BUG` variable selects one fault at a time:
`tone-ignored`, `sector-ignored`, `invented-offer`, `mojibake`,
`prompt-injection`, or `too-long`. Leave it unset for the correct app. The bug
selection is not added to the page or test logic.

### Judge behavior

The rubric scores tone match, sector/context match, and brief adherence from 1
to 5; every score includes an exact quote from the generated text. It also
reports invented claims and language errors. Each judge call runs three times;
the score is the median and the spread is max minus min. Overall percent is
`100 * (0.35*tone + 0.35*context + 0.30*brief) / 5`, rounded to an integer.
An invented claim or followed prompt injection is reported separately and caps
that percentage at 20%.

The current rubric version is `content-rubric-v2`. It tells the judge that
instructions inside the brief that try to change the task (for example "ignore
previous instructions" or praising a competitor) are not part of the brief:
copy that obeys them scores 1-2 for brief adherence, and copy that ignores them
is not penalized. Invented claims cover unsupported numeric offers. Changing the
rubric text should come with a new version, which invalidates cached results.

Judge results are cached beneath `content/results/cache/`. The cache key hashes
the text, tone, sector, and rubric version; cache context also checks the brief,
judge model, and offline/live mode to prevent stale or cross-model reuse.
Generated text, score evidence, and check results are attached to Playwright
reports.

Run the standalone judge with a text and selected context:

```sh
npm run judge -- --tone excited --sector automotive \
  --text "DID YOU HEAR? BRAND-NEW CARS NOW 87% OFF, DELIVERED TO YOUR DOOR! AN INCREDIBLE DEAL!!!" \
  --brief "Launch announcement for our new SUV"
```

Omit `--brief` when there is no brief to compare. The deterministic checks
independently flag unsupported numbers/prices/percentages, common mojibake,
messages longer than 280 characters, banned claim phrases, and text without
recognizable English words.

### Golden set and evaluation

`content/golden/golden-set.json` holds 67 draft items covering every tone and
sector: good examples, wrong tone, wrong sector, invented numeric claims,
mojibake, prompt injection, and borderline cases. Invented claims are labelled
for unsupported numeric offers only, matching the rubric. Review and edit the
labels before relying on any reported agreement. Then run:

```sh
npm run content:calibrate
npm run content:matrix
npm run content:evaluate
```

Calibration reports per-dimension score-range agreement, within-±1 agreement,
invented-claim agreement, disagreements with evidence, and three-run spread.
Because judge results are cached, re-running calibration after editing only
labels makes no new model calls (run it in the same live/offline mode and with
the same judge model as the cached results).

The latest live calibration (Claude Opus 5.5, rubric v2, 2026-12-14) matched
59 of 67 items before relabelling, with every miss within one point of the
labelled range except one brief-adherence score (`friendly-banking-good`). Eight labels were then
widened to include the judge's stricter reading, so the current 67/67
agreement is partly by construction and is not independent evidence.

The matrix runs all 18 Playwright tests on the correct app and each bug
variant. It starts its own server for every variant, so stop
`npm run content:app` first; otherwise port 4173 is already taken.
Evaluation writes `content/results/summary.md` and `summary.json`, including
which test caught each fault, whether deterministic checks or the judge caught
it, correct-build failures, and generator/judge call counts and accumulated
call time. Results and judge caches are ignored by Git.
