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

## Extension notes

- Tools in `src/geosmart/ext-tools.js` (24). Read: find_objects, dependency_graph, checkpoint, evaluate, cas_batch, sample_function, analyze_function, prove, fit_data, solve_ode, read_cells, read_cas, view_state, construction_protocol, user_activity. Edit: build, restore_checkpoint, set_properties, add_control, place_text, set_script, animate, write_cells, protocol_step.
- `window.GeoSmartExt.context()` returns one short paragraph (user selection, what the user changed since the last AI turn, active tool) for the panel or CORE to add to a turn's context. Turn start and end are detected from `runTool('__begin')` and `runTool('__end')`.
- Dropped for now: export_view, filmstrip, highlight, wait_for_user. Their page code is still in `geosmart-ext.js` but has no schema: in the hidden app export_view and highlight kept the renderer at 100% CPU and froze the page. Not debugged yet.
- set_script cannot remove a script (GeoGebra's XML merge keeps the old one), so an empty script is refused.
- Regression check: with the hidden app on port P, `node tools/cdp.mjs P @tools/ext-check.js`, repeated until it prints the table (it replaces the construction). `localStorage.gsxLast` names the check that ran last if the page hangs.
