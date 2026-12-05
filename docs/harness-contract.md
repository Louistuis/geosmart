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

- Tools in `src/geosmart/ext-tools.js` (28). Read: find_objects, dependency_graph, checkpoint, evaluate, cas_batch, sample_function, analyze_function, prove, fit_data, solve_ode, read_cells, read_cas, view_state, construction_protocol, export_view, filmstrip, highlight, wait_for_user, user_activity. Edit: build, restore_checkpoint, set_properties, add_control, place_text, set_script, animate, write_cells, protocol_step.
- The wave-1 freeze was `setRounding`, not sampling: `scratch()` set 13 significant figures and back on every tool call. Each call recomputes the whole construction (update scripts run, random numbers change) and, once the CAS or prover has run, costs about five times the last (130 ms, 540 ms, 2.8 s, then `UpdateConstruction` alone took 3.7 s) until the renderer sits at 100% CPU. No page code may call `setRounding`; ext-check fails if any tool does. Full precision now comes from `getValue`, coordinates, `getListValue` and `fullValue()` (an independent copy's XML).
- Shapes for highlight and export_view come from `geomOf()`: plain JS from `getValue` expressions (`x(Point(c, 0.25))`, `f(1.5)`, `x(Vertex(poly, 2))`, `x(Corner(text, 1))`, checked to add no objects) and XML (line equations, conic matrices, slider and button positions). No GeoGebra lists. Highlights follow moving objects, re-sampling within 24 ms per 120 ms tick, and the ticker stops when nothing is shown or the page is hidden.
- export_view with objects or a region inside the visible window crops a sharper whole-view export, so the user's view is never moved; only regions outside it move the view and back (which can leave a rounding-error change in its scale).
- Tool bodies run one at a time (a promise chain in `def()`), because core runs read calls of one step in parallel and a tool that pauses could let another `scratch()` delete its helpers. wait_for_user holds the lock only for its own GeoGebra work, never while waiting.
- wait_for_user ends on Skip, timeout, the panel's Stop (menu `stop`, events `stopped` and `error`) and `runTool('__end')`.
- set_script with `""` removes a script. GeoGebra merges element XML and its reader skips empty script attributes, so the slot is set to a one-space script that does nothing (`readScripts` treats blank as none). A true removal would need a whole-file `setXML`.
- GeoGebra's messages follow its UI language (Louis: nb) with localized command names in the syntax help, while `evalCommand` only takes English names (`Midtpunkt(A, B)` is "Unknown command" even in nb). `cleanErr()` translates messages back with the language tables GeoGebra loaded in the page (`window.__GGB__keysVar[lang]`: `menu` Error.* phrases, `command` names). Object types, `getCommandString(n, false)`, booleans and CAS output are English in nb too.
- GeoGebra's CAS keeps its arbitrary constants (`c_{1}` from integrals and ODEs, `k_{1}` from periodic solutions) as hidden numerics whose XML has `arbitraryConstant="true"`, and refers back to them: deleting one makes later answers print `1.00000000000000` (or 0) in its place. Ext page code never deletes them (`isCasConst`) and leaves them out of "did this change the file" checks (`xmlNoConst`, `signature`). The panel's own `casEval` in `src/renderer/geosmart.js` still deletes every new object after a CAS call: PANEL should skip these too.
- `evalCommand` returns true, and `evalCommandGetLabels` returns the text "undefined", for a command that is accepted but makes nothing (`InflectionPoint(sin(x))`, also with `P=` in front). `run()` keeps only labels that exist; build fails such a line (and rolls back), evaluate reports "made nothing". Scripting commands (SetColor, ZoomIn ...) are judged by the file changing and only get a note when nothing changed. The panel's `run_commands` treats `true` as success: PANEL should apply the same rule.
- `window.GeoSmartExt.context()` returns one short paragraph, or '' when there is nothing to say: what the user has selected, what they added, deleted or changed since the AI's last turn, their last few actions ("moved U to (3.5, 3) (4 s ago)") and the active tool. It is synchronous and cheap. PANEL or CORE should append it to the turn context (for example in the panel's `buildContext`). Turn start and end are detected from `runTool('__begin')` and `runTool('__end')`.
- Regression check: with the hidden app on port P, `node tools/cdp.mjs P @tools/ext-check.js`, repeated until it prints the table (it replaces the construction). `localStorage.gsxLast` names the check that ran last if the page hangs. Run it with `LANG=nb_NO.UTF-8` too.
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
