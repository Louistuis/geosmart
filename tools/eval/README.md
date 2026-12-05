# GeoSmart maths eval

Measures how well GeoSmart answers maths questions, from R1/R2 exam level to hard number theory and 30+ digit numerics.

| File | What it is |
|---|---|
| `tasks.json` | The tasks. 36 so far (target 80+), all with a double-checked key. |
| `check.mjs` | Decides pass or fail for one answer. Pure Node. |
| `check.test.mjs` | Unit tests for the checker: `node tools/eval/check.test.mjs` (45/45 pass). |
| `verify/key_node.mjs`, `verify/key_py.py` | Two independent derivations of every key (Node BigInt, Python fractions/decimal). |
| `verify/compare.mjs` | Re-derives the key both ways and compares with `tasks.json`. |
| `run.mjs` | Drives a hidden GeoSmart test app and scores it. **Not yet run.** |

## Check the key

```bash
node tools/eval/verify/compare.mjs   # "36 ok, 0 bad"
node tools/eval/check.test.mjs
```

`compare.mjs` fails if a task marked `"verified": true` disagrees with either derivation, or if its own key does not pass `check.mjs` when written plainly.

## Run against the app

Start a hidden test app as in the main README (mock API for a dry run, or your own configured provider), then:

```bash
node tools/eval/run.mjs --port 9334 --level 1-3 --repeat 1 --timeout 300
node tools/eval/run.mjs --port 9334 --ids hp-pi-35,nt-tower
node tools/eval/run.mjs --port 9334 --area geometry
```

For each task it starts a new chat, empties the construction, asks the prompt, waits for `done`, `stopped` or `error` (or the timeout), and scores the pinned result card (`result` event) if there is one, else the last reply. Object tasks run their `check.js` snippet in the page. It writes `results/results-<time>.json` and a Markdown table by area and level. It never reads keys.

## Scoring

The checker takes the last `\boxed{}`, else the last `Answer:`/`Svar:` line, else the last line, then the math in it.

| Type | Passes when |
|---|---|
| `exact` | The value equals the rational key exactly. 0.5 for 1/2 passes, 0.3333 for 1/3 fails. |
| `closed` | A closed form (√, π, ln) within 1e-12. A decimal approximation fails. |
| `numeric` | At least `digits` significant digits agree (BigInt, 1 unit of slack in the last place). |
| `set`, `tuple` | Every value matches, unordered or ordered. Matrices are flattened row by row. |
| `expr` | Same value as the key at sample points. `upToConstant` for antiderivatives. |
| `object` | The page snippet returns `true`. |

`x = 3/7 ≈ 0.43` is scored on `3/7`. Norwegian decimal commas and spaced thousands are understood.

## Add a task

1. Write the prompt yourself (no published problems).
2. Add its derivation to both `verify/key_node.mjs` and `verify/key_py.py`, using a different method in each.
3. Add the task to `tasks.json` with `"verified": true` only after `compare.mjs` passes. Leave `false` otherwise.
