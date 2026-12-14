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
LLM reliability, output quality, or latency.

### Run the app and tests

```sh
npm run content:app
npm run content:test
# Or, without API credentials:
npm run content:test:offline
```

The local app is available at `http://127.0.0.1:4173`. Its English form offers
excited/formal/friendly/calm tones and automotive/food/banking/travel sectors.
The response text is rendered as text (not HTML) and exposed through
`data-test` attributes.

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

Review and edit `content/golden/golden-set.json` before relying on any reported
agreement. Then run:

```sh
npm run content:calibrate
npm run content:matrix
npm run content:evaluate
```

Calibration reports per-dimension score-range agreement, within-±1 agreement,
invented-claim agreement, disagreements with evidence, and three-run spread.
The matrix runs all 18 Playwright tests on the correct app and each bug variant.
Evaluation writes `content/results/summary.md` and `summary.json`, including
which test caught each fault, whether deterministic checks or the judge caught
it, correct-build failures, and generator/judge call counts and accumulated
call time. Results and judge caches are ignored by Git.
