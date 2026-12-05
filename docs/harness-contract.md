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
