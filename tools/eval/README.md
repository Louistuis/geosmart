# GeoSmart maths eval

Measures how well GeoSmart solves maths problems and builds constructions in the live app. The tasks run from R1/R2 exam level to olympiad-style number theory, hard integrals, series, matrices with parameters, conics, exact probability and 30+ digit numerics.

| File | What it is |
|---|---|
| `tasks.json` | 127 tasks, all with a key derived two independent ways. |
| `check.mjs` | Decides pass or fail for one answer. Pure Node. |
| `check.test.mjs` | Unit tests for the checker: `node tools/eval/check.test.mjs` (67/67). |
| `verify/key_node.mjs`, `verify/key_py.py` | Two independent derivations of every key (Node BigInt and numerics, Python fractions, decimal and other methods). |
| `verify/compare.mjs` | Derives the key both ways and compares with `tasks.json`. |
| `run.mjs` | Drives a hidden GeoSmart app over the DevTools protocol and scores it. |
| `page-check.js` | Checks the real objects in the construction (runs in the page). |
| `fixtures.mjs` | Canned right and wrong constructions for the page-check self-test and the mock. |
| `mock-eval.mjs` | Eval-only mock of the Claude API that answers each task with its key, for dry runs. |
| `page.mjs` | Small DevTools client used by `run.mjs`. |

## The tasks

| Level | Tasks | What |
|---|---|---|
| 1 | 15 | One step, R1 basics |
| 2 | 27 | R1/R2 exam level |
| 3 | 31 | Hard exam level, longer computations |
| 4 | 41 | Olympiad style, needs real working or careful computation |
| 5 | 13 | Very hard: closed forms that need a trick, 10^6-sized sums, 25+ significant digits |

Areas: number theory, combinatorics, probability, integrals, series, linear algebra, conics, geometry, 3D geometry, vectors, calculus, ODE, loci, optimisation, high precision and construction. About a third of the prompts are in Norwegian. Every prompt was written for this eval.

## Check the key (no app needed)

```bash
node tools/eval/verify/compare.mjs   # "127 ok, 0 bad, 0 unverified, 127 tasks"
node tools/eval/check.test.mjs       # "67/67 passed"
```

`compare.mjs` fails if a task disagrees with either derivation, if a key does not pass its own checker when written plainly, or if a construction task's expected objects differ from either derivation.

## Scoring

The runner scores the pinned result card (`result` event) when there is one, otherwise the last reply. The checker takes the last `\boxed{}`, else the last `Answer:` or `Svar:` line, else the last line, then the maths in it.

| Type | Passes when |
|---|---|
| `exact` | The value equals the rational key exactly. 0.5 for 1/2 passes, 0.3333 for 1/3 fails. |
| `closed` | A closed form (√, π, ln) within 1e-12. A decimal approximation fails. |
| `numeric` | At least `digits` significant digits agree (BigInt, 1 unit of slack in the last place). |
| `set`, `tuple` | Every value matches, unordered or ordered. Matrices are flattened row by row. `x = 1 ± √2` counts as two values. |
| `expr` | Same value as the key at sample points. `upToConstant` for antiderivatives. |
| `object` | The construction contains the expected object (see below). |

`x = 3/7 ≈ 0.43` is scored on `3/7`. Norwegian decimal commas and spaced thousands are understood. A run only passes if it ended with `done`: a timeout, a stop or an error is a fail.

### Construction tasks

An object task has `check.expect`, a description of the right object, and `page-check.js` looks for it among the visible objects:

| Kind | Passes when |
|---|---|
| `point` | A point has these coordinates. |
| `line` | Some line, ray, segment, function or curve contains 5 points spread along `a x + b y = c`. So a tangent drawn as `Tangent(1, f)`, as the line `y = 2x - 1` or as the function `t(x) = 2x - 1` all pass. |
| `circle` | Some circle, conic, locus or implicit curve contains 8 points of the circle. `Locus` and `LocusEquation` pass too (loci with a looser tolerance, since GeoGebra samples them). |
| `plane` | A plane contains 4 points of `a x + b y + c z = d`. |
| `all` | Every part passes. |
| `family` | Some free number (a slider), set to each test value, makes the matching part pass. |

Objects hidden from every view do not count. Test the checks themselves in the hidden app with `node tools/eval/run.mjs --port 9345 --selftest`: it builds every right and wrong variant in `fixtures.mjs` and expects each right one to pass and each wrong one to fail (43/43 on 5 Dec 2026).

## Dry run against the mock (no model, no key, no cost)

`mock-eval.mjs` stands in for the Claude API and answers each task with its own key, either through `compute` and `present_result` (a pinned card), as a plain reply, or with `run_commands` building the canned construction. With `--wrong-every N` (or `--wrong id,id`) it plants wrong answers, and `--compare` then checks that exactly those failed. This proves the app, the runner and the scoring end to end.

Build a hidden test copy as in the main README (`./patch.sh --test`, or `bin/testbuild.sh` on Louis's Mac), then from the repo root, each long-running command in its own background shell:

```bash
node tools/eval/mock-eval.mjs 8795 /tmp/eval-mock.log --wrong-every 7
LANG=en_US.UTF-8 GEOSMART_HEADLESS=1 GEOSMART_DEBUG_PORT=9345 GEOSMART_TEST_STORE=geosmart-test-eval \
GEOSMART_MEMORY_SECRETS=1 GEOSMART_TEST_KEY=sk-ant-test-0000000000000000 \
GEOSMART_BASE_URL=http://127.0.0.1:8795 "<test app>/Contents/MacOS/GeoGebra Classic 6"
node tools/eval/run.mjs --port 9345 --selftest
node tools/eval/run.mjs --port 9345 --timeout 30
node tools/eval/mock-eval.mjs --compare /tmp/eval-mock.log tools/eval/results/results-<time>.json
pkill -9 -f "<test app>/"; pkill -f "mock-eval.mjs 8795"
```

The whole suite takes about 1.5 minutes against the mock. On 5 Dec 2026 with exactly these commands: 127 results, 109 pass, the 18 planted wrong answers fail, `--compare` reports 127 agree and 0 disagree. The same session also checked a timeout followed by a normal task, `--resume`, and `--provider/--model/--effort`.

`--slow id` makes the mock never answer that task, to test the timeout.

## Real run

The runner never reads, sets or sends a key. It only talks to the GeoSmart page, and the app uses whatever provider is set up in it. Real runs cost money: see the estimate below.

1. Build a hidden test copy and start it with `GEOSMART_HEADLESS=1 GEOSMART_DEBUG_PORT=9345 GEOSMART_TEST_STORE=geosmart-eval`, and without any `GEOSMART_*BASE_URL`, so it talks to the real provider.
2. Give that app your key yourself. The simplest way is in the shell that starts it: `GEOSMART_TEST_KEY` (Claude), `GEOSMART_TEST_KEY_OPENAI` or `GEOSMART_TEST_KEY_GEMINI`. Take it from your password manager rather than typing it into the command, so it stays out of your shell history. On macOS the hidden copy without `GEOSMART_MEMORY_SECRETS` also reads the key you saved in your normal GeoSmart (same Keychain item); that path has not been tried with the runner. The ChatGPT plan sign-in has not been tried from a hidden copy.
3. Run, choosing the provider, model and effort (these change only the test copy's settings, never keys):

```bash
node tools/eval/run.mjs --port 9345 --provider anthropic --model opus --effort medium --level 1-3 --price 4,20,0.2
node tools/eval/run.mjs --port 9345 --level 4-5 --timeout 600 --price 4,20,0.2
node tools/eval/run.mjs --port 9345 --resume tools/eval/results/results-<time>.json --level 4-5 --timeout 600
```

The runner stops at once if the provider has no key or sign-in, and warns if edits are off (construction tasks need them). For each task it presses New chat, empties the construction, asks the prompt, records every event through `geosmartHost.onEvent`, dismisses any `ask_user` question so an unattended run never hangs, waits for `done`, `stopped` or `error` (stopping the run at the timeout), scores it and writes `results/results-<time>.json` and `.md` after every task. Ctrl-C finishes the current task and writes the report; `--resume` continues an interrupted run and retries tasks that ended in an error. Other options: `--ids a,b` (run in that order), `--area conics`, `--repeat 3`, `--list`, `--out dir`.

The report has the total, pass rates by area and level, a row per task (how it ended, seconds, tool calls, what was scored) and, with `--price input,output,cached` in USD per million tokens, the cost from the token counts the app reported.

### How long and how much (estimate, not measured)

No real model run has been made yet, so these are estimates. Measured in the app: every request carries 41 tool definitions (37,440 characters, about 10,000 tokens) and the system prompt (7,338 characters, about 2,000 tokens). GeoSmart 3.0.0 caches only the tool definitions for Claude, so the system prompt and the growing conversation are paid at the full input price on every step.

Assumed per task, at effort `medium`:

| Tasks | Model steps | Output per step (thinking included) | Tool results per step | Time per task |
|---|---|---|---|---|
| Levels 1-3 (73) | 4 | 1,200 tokens | 600 tokens | about 1.5 min |
| Levels 4-5 (54) | 8 | 2,500 tokens | 1,000 tokens | about 5 min |

That gives about 7.8 million uncached input tokens, 7.2 million cached input tokens and 1.4 million output tokens for the full suite, and about 6 hours (plan for 4 to 8; run it in parts with `--level` and `--resume`).

| Provider and model | Price per million tokens (input / output / cached) | Full run, roughly |
|---|---|---|
| Claude Opus 5.5 | $4 / $20 / $0.20 | $60 (likely between $30 and $120) |
| Claude Sonnet 5.5 | $2 / $10 / $0.10 | $30 (likely between $15 and $60) |
| OpenAI GPT-6.3 Astra, GPT-6.2 Astra or Sol, Gemini 4 Carbon, Neon or Hydrogen | not verified here | about the token counts above |
| ChatGPT plan | no per-token price | counts against the plan's usage limits |

The Claude prices are Anthropic's published API rates as listed in Claude Code's bundled API reference (cached 3 Nov 2026), not looked up live. I could not verify current OpenAI or Gemini prices for these models, so none are given: use the provider's published per-token price with `--price`. Higher effort costs more (mostly output); `xhigh` or `max` can double or triple it. The real figure is in the first report: run `--level 1` (15 tasks) first and scale.
