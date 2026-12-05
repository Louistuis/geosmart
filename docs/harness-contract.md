# GeoSmart 3 harness contract

How the three parts of GeoSmart fit together. Each part has one owner; nobody edits another part's files.

## Parts and files

| Part | Files | Job |
| --- | --- | --- |
| Core | `src/geosmart/main-geosmart.js`, `src/geosmart/providers/*`, new `src/geosmart/*.js` (not `ext-tools.js`), `src/preload-addon.js`, `tools/mock-api.mjs`, `vendor/package.json` | Agent loop, providers, main-process tools, system prompt, IPC |
| Extension | `src/geosmart/ext-tools.js`, `src/renderer/geosmart-ext.js`, `src/renderer/geosmart-ext.css` | Page-side tools and AI-oriented GeoGebra features |
| Panel | `src/renderer/geosmart.js`, `src/renderer/geosmart.css` | Everything the user sees: panel, quick ask, settings, cards |

## Extension tools

`ext-tools.js` exports `{ read: [schema], edit: [schema], prompt: string }`. Schemas use the same shape as `READ_TOOLS` in `main-geosmart.js` (`name`, `description`, `input_schema`). Core offers `read` always and `edit` only when edits are allowed, and appends `prompt` to the system prompt.

`geosmart-ext.js` sets `window.GeoSmartExt.tools[name] = async (input) => result`. A result is `{ ok, result, summary, edited?, image?, partial?, error? }`: `result` is a string or JSON for the model, `summary` is under 80 characters for the steps card, `edited: true` when the construction changed (undo covers it), `image` is base64 PNG. The panel's `runTool` already falls back to these and handles "still loading", exceptions and the edited flag.

On-canvas UI from the extension uses the class prefix `gsx-` and the panel's CSS variables (`--gs-*`).

## Events (main to page, `geosmart:event`)

Existing: `start`, `thinking-start`, `thinking`, `text-start`, `text`, `tool-pending`, `tool-start`, `tool-end`, `notice`, `needs-key`, `error`, `stopped`, `done`. The panel ignores event types and fields it does not know.

New in 3:

- `tool-start` adds `label` (short human sentence, for example "Solving the system exactly") and `kind`: `read`, `edit`, `compute`, `look`, `plan`, `ask`.
- `plan` `{ items: [{ id, text, status }] }` with status `pending`, `active` or `done`. Sent whole each time the plan changes.
- `ask-user` `{ id, question, options?: [string], allowText: boolean }`. The run waits. The panel answers with `geosmartHost.answer(id, value)`; `value` is the chosen option or typed text, `null` when dismissed.
- `result` `{ id, title, markdown }`: a final, checked answer the panel pins as a card (LaTeX allowed).
- `verify` `{ ok, text }`: outcome of a self-check ("Checked numerically at 200 points").
- `progress` `{ step, max }`.

## Host bridge additions (`window.geosmartHost`)

- `answer(id, value)` for `ask-user`.
- `capabilities()` resolves to `{ version, tools: [{ name, kind, label }] }` so the panel can show what the AI can do.

## Testing rules

One hidden test app at a time on this machine. Take the lock, build, run, kill, release.

## Core notes

- Host tools run in the main process and never reach the page: `compute`, `update_plan`, `ask_user`, `present_result`, `verify` (`src/geosmart/host-tools.js`). They are offered whether or not edits are allowed.
- `tool-start` kinds: `compute` (compute, verify), `plan` (update_plan, present_result), `ask` (ask_user), `look`, `edit` (built-in edit tools and every tool in `EXT.edit`), `read` (everything else). Labels come from `labelOf` in `host-tools.js`; unknown tools get their name in words ("find_thing" becomes "Find thing").
- `plan` item ids are `p1`, `p2`, ... in list order. `ask-user` ids are `ask<n>`; `options` is left out when there are none, and `allowText` is always true then.
- A `check.*` verdict returned by `compute` sends `verify` by itself; the model calls the `verify` tool only for checks done another way.
- `progress` is `{ step, max }` per model step (max 80). On the ChatGPT plan path (its own loop) it counts tool calls and `max` is 0 (unknown).
- `capabilities()` also returns `compute: { ok, math }` (math is true when math.js is bundled).
- `answer(id, value)` resolves to true when the question was still waiting. Stop and New chat end a waiting question.
- Test switches (`GEOSMART_DEBUG_PORT`, `GEOSMART_TEST_KEY*`, `GEOSMART_*BASE_URL`, `GEOSMART_CHATGPT_AUTH_URL`, `GEOSMART_FORCE_SAFESTORAGE`, `GEOSMART_MEMORY_SECRETS`, `GEOSMART_SHOT_DIR`, `GEOSMART_TEST_STORE`) only count when `GEOSMART_HEADLESS=1`.
- The GeoGebra window only navigates to its own `app:` page and local `file:` pages (the hidden app showed `location.protocol` is `app:`); https links (navigation or `window.open`) go to the browser, everything else is denied (`guardNavigation`). Not run in the real app yet.
- Not built yet (audit F-01, F-02): sender-frame origin checks on `geosmart:*` IPC and `geosmart:settingsOpen(bool)`.
## Extension notes

- Tools in `src/geosmart/ext-tools.js` (24). Read: find_objects, dependency_graph, checkpoint, evaluate, cas_batch, sample_function, analyze_function, prove, fit_data, solve_ode, read_cells, read_cas, view_state, construction_protocol, user_activity. Edit: build, restore_checkpoint, set_properties, add_control, place_text, set_script, animate, write_cells, protocol_step.
- `window.GeoSmartExt.context()` returns one short paragraph (user selection, what the user changed since the last AI turn, active tool) for the panel or CORE to add to a turn's context. Turn start and end are detected from `runTool('__begin')` and `runTool('__end')`.
- Dropped for now: export_view, filmstrip, highlight, wait_for_user. Their page code is still in `geosmart-ext.js` but has no schema: in the hidden app export_view and highlight kept the renderer at 100% CPU and froze the page. Not debugged yet.
- set_script cannot remove a script (GeoGebra's XML merge keeps the old one), so an empty script is refused.
- Regression check: with the hidden app on port P, `node tools/cdp.mjs P @tools/ext-check.js`, repeated until it prints the table (it replaces the construction). `localStorage.gsxLast` names the check that ran last if the page hangs.
## Panel notes

What `src/renderer/geosmart.js` does with the events above (PANEL lane, GeoSmart 3):

- `plan` replaces the whole checklist each time (rows keyed by `id`, falling back to the index). Unknown `status` values count as `pending`. The card folds once every item is `done`.
- `tool-start` uses `label` as the step text and `kind` (`read`, `look`, `compute`, `edit`, `plan`, `ask`, `tool`) for the icon. Steps with kind `plan` or `ask` are not listed as steps, because the plan card and the question card already show them. Without `label` the panel falls back to its own wording per tool name.
- `progress` `{ step, max }` drives the "step N" counter in the live status line.
- `ask-user` shows a card with numbered option buttons (keys 1 to 9 pick one) and, when `allowText` is true, a text field. The composer placeholder changes to "Type your answer" and a message typed there answers the question. Skip sends `null`. The panel calls `geosmartHost.answer(id, value)` only when it exists; without it the card still renders but cannot answer.
- `result` pins a card with a Copy button (copies the Markdown source); `verify` shows as one quiet line inside the latest result card, or on its own when no result card exists.
- `geosmartHost.capabilities()` feeds the "What GeoSmart can do" view; without it the panel shows a built-in list.
- Unknown event types are ignored.
- Test hook: `GeoSmart._test.fakeRun(question)` starts a fake run and `GeoSmart._test.emit(ev)` feeds one event into it (the `runId` is filled in).
