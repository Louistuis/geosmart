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
- `settingsOpen(open)` tells main whether AI Settings is open; keys, provider, edits and ChatGPT sign-in only change while it is (see Core notes, Security).

## Testing rules

One hidden test app at a time on this machine. Take the lock, build, run, kill, release.

## Core notes

- Host tools run in the main process and never reach the page: `compute`, `playbook`, `update_plan`, `ask_user`, `present_result`, `verify` (`src/geosmart/host-tools.js`). They are offered whether or not edits are allowed.
- `tool-start` kinds: `compute` (compute, verify), `plan` (update_plan, present_result), `ask` (ask_user), `look` (look, export_view, filmstrip), `edit` (built-in edit tools and every tool in `EXT.edit`), `read` (everything else, including `playbook`, `highlight` and `wait_for_user`, so the panel lists them as steps).
- Labels come from `labelOf` in `host-tools.js`, in English or Norwegian. Every one of the 46 tools has its own label in both languages. The language follows the same rule as the panel: the page URL's `lang` (`nb`, `nn` or `no` gives Norwegian), read from the sender frame on `ask` and `capabilities`. Unknown tools get their name in words ("find_thing" becomes "Find thing"), and a label never ends in a dangling ":" or "of" when there is no input.
- Steps: when every call in a step reads or computes, core starts them all at once. Host tools (compute, playbook) and window screenshots really run in parallel; the page queues its own tools and runs them one at a time (Extension notes). Nothing in core relies on page tools overlapping, and results go back to the model in call order. Proven with the mock (`GS3 parallel`): a 400 ms compute finished after four page reads that ran one at a time, and every result matched its call.
- `plan` item ids are `p1`, `p2`, ... in list order. `ask-user` ids are `ask<n>`; `options` is left out when there are none, and `allowText` is always true then.
- A `check.*` verdict returned by `compute` sends `verify` by itself; the model calls the `verify` tool only for checks done another way.
- `progress` is `{ step, max }` per model step (max 80). All four providers (Claude, OpenAI, ChatGPT plan, Gemini) run through the same step loop.
- `capabilities()` also returns `compute: { ok, math }` (math is true when math.js is bundled).
- `answer(id, value)` resolves to true when the question was still waiting. Stop and New chat end a waiting question; the run then ends with `stopped`.
- Test switches (`GEOSMART_DEBUG_PORT`, `GEOSMART_TEST_KEY*`, `GEOSMART_*BASE_URL`, `GEOSMART_CHATGPT_AUTH_URL`, `GEOSMART_FORCE_SAFESTORAGE`, `GEOSMART_MEMORY_SECRETS`, `GEOSMART_SHOT_DIR`, `GEOSMART_TEST_STORE`) only count when `GEOSMART_HEADLESS=1`.
- The GeoGebra window only navigates to its own `app:` page and local `file:` pages; https links (navigation or `window.open`) go to the browser, everything else is denied (`guardNavigation`). In the hidden app a page-initiated navigation to http stayed on `app:`.

### Security (audit F-01, F-02)

- Every `geosmart:*` channel answers only GeoGebra's own page in the window's top frame: `e.senderFrame.url` must be `app://html/<name>.html` (the real URL is `app://html/classic.html?&lang=...`). Anything else (a web page, `file:`, an iframe, a destroyed frame) gets a rejected promise, "GeoSmart: not allowed from this page.", and a console warning (`src/geosmart/guard.js`).
- The preload only exposes `window.geosmartHost` when `location.protocol` is `app:`. In the hidden app a browser-side navigation to a web page left it `undefined`.
- **`geosmartHost.settingsOpen(open)`** (channel `geosmart:settingsOpen`, resolves `true`). PANEL: call `settingsOpen(false)` once when the panel loads (this arms the gate), `settingsOpen(true)` when AI Settings opens and `settingsOpen(false)` when it closes. Until a window has called it at all, everything is allowed. While it is reported closed:
  - `setKey` rejects with "Open AI Settings to change this."
  - `clearKey`, `chatgptSignIn` and `chatgptSignOut` resolve `{ ok: false, message: "Open AI Settings to change this." }`.
  - `setSettings` drops changes to `provider` and `allowEdits` and applies the rest (theme, showThinking, effort, a model within the current provider). The result then also has `refused: ["allowEdits", ...]` and `message`; these two fields are never stored. Sending the current value again is not a change.
  - So the edits chip and the model popover must either call `settingsOpen(true)` before `setSettings({ allowEdits })` or `setSettings({ provider })` and `settingsOpen(false)` after, or check `refused` and open AI Settings.
  - The gate is per window. It is defence in depth: a script that got into the page can call `settingsOpen(true)` itself. The real fixes are the renderer's link handling (F-01) and the sender checks above (F-02).
- `setKey` and `clearKey` never touch the ChatGPT session; only sign-in and sign-out do.
- `ask` while a run is active: the second ask gets an `error` event with `busy: true` and the message "The AI is already working on something. Stop it first." The claim is taken before any await, so two quick asks cannot both start.
- `openExternal(url)` resolves `true` when it opened the link, `false` when refused: only `https:` with a host and no user or password, under 2048 characters, at most 3 at once and then one every 4 s. Page navigations to https share the same limit.

### Long runs

- Before each model step `src/geosmart/history.js` compacts the conversation for the provider's format, in epochs so the prompt cache keeps working: nothing old changes until there are more than 6 screenshots or more than 40 000 characters over the cap in old results. Then, in one go, all but the newest 2 screenshots become the note "[Older screenshot removed ...]" and every text result older than the last 2 result batches is cut to 8000 characters (head and tail kept, `[trimmed N characters]` in the middle). Only result content changes; no message or item is added or removed, so every call keeps its result. With the mock (`GS3 long`, 10 steps) old content changed in only 2 of 11 requests on every provider, every request had at most 6 images and every call stayed paired.
- Passing API errors (429 without a quota or daily limit, 5xx, 529 and overloaded errors, errors inside the stream, dropped connections) retry up to 5 times with backoff 1, 2, 4, 8, 16 s (Retry-After and Gemini's retryDelay win, up to 60 s). Before each wait the panel gets:
  - `notice` `{ kind: "retry", message, provider, why, attempt, max, seconds, discardPartial }`. `why` is `rate`, `busy`, `server` or `network`; `message` is English, for example "Claude is overloaded. Trying again in 2 s (1 of 5)." PANEL may build a Norwegian line from the fields. When `discardPartial` is true the failed attempt had already streamed text or tool-pending cards for this step; they will come again.
  - Stop during a wait ends the run at once (`stopped`; measured 7 ms in the hidden app).

### Prompt caching and usage

- Claude: 4 cache breakpoints at most per request: the last tool, the system block, the user message the previous request ended on (so this request reads exactly what that one wrote) and the last message. The markers go on copies; the stored history never has `cache_control`, and thinking blocks are never marked (`cachedMessages` in `providers/anthropic.js`).
- OpenAI and ChatGPT plan: prefixes are cached by OpenAI. The front of every request (developer prompt, tools, reasoning settings) is the same each step, and each conversation sends one random `prompt_cache_key` (`geosmart-<uuid>`, new after New chat or a provider switch).
- Gemini: implicit prefix caching only; the request front is stable. No explicit cache objects.
- `done` usage is `{ input, output, cacheRead, cacheWrite }`. `input` is uncached input only; all input tokens are `input + cacheRead + cacheWrite`. `cacheWrite` is only non-zero for Claude. Gemini no longer counts cached input twice. PANEL: the "in" number should be `input + cacheRead + cacheWrite` (today it leaves out `cacheWrite`).
- Mock proof (10 steps, `tools/core-test-providers.cjs`): Claude read 270k tokens from cache and wrote 87k, with no uncached input; between compaction epochs each step read everything the step before wrote. OpenAI, ChatGPT and Gemini reused about 74% of input from the prefix cache. The same shapes passed the mock's checks from the hidden app (26 Claude requests, 10 steps with real screenshots). The mock rejects a Claude request with more than 4 breakpoints, a marked thinking block, or a missing tool, system, previous-end or last-message breakpoint, and an OpenAI request without `prompt_cache_key` or with a changed front.

### Mock scenarios (`tools/mock-api.mjs`)

- The latest user message picks a script that runs the same on Claude, OpenAI, ChatGPT plan and Gemini: `GS3 host` (compute, plan, ask_user, verify, present_result), `GS3 parallel` (a slow compute and four page reads in one step), `GS3 playbook`, `GS3 long` (10 steps), `GS3 flaky` (fails twice, then works), `GS3 down` (always fails, for Stop). Call ids are `toolu_<tag><n>`, `call_<tag><n>` or `g_<tag><n>`. The mock now also accepts the brief's OpenAI test key `sk-test-openai-000000000000`. The default, `demo` and `full` flows are unchanged.
- Node tests: `tools/core-test-ipc.cjs` (guards), `tools/core-test-retry.cjs` (retry and trimming), `tools/core-test-providers.cjs` (every scenario on every provider, real agent loop).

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

What `src/renderer/geosmart.js` does with the events and bridge above (PANEL lane, GeoSmart 3):

- `plan` replaces the whole checklist each time (rows keyed by `id`, falling back to the index). Unknown `status` values count as `pending`. The card folds once every item is `done`. The active item is also the text of the live status line. Each row has a screen-reader prefix (Done, Now, To do).
- `tool-start` uses `label` as the step text and `kind` for the icon. Steps with kind `plan` or `ask`, and the `verify` tool, are not listed as steps: the plan card, the question card and the result card show them.
- `progress` `{ step, max }` drives the "step N" counter. It also marks where a model step begins (see `notice`).
- `ask-user` shows a card with numbered option buttons (keys 1 to 9 pick one while the card has focus). When `allowText` is true the card has no text field of its own: a hint points to the composer, whose placeholder becomes "Type your answer", and a message typed there answers. For screen readers the composer is then described by the question. Skip sends `null`. Focus moves to the first option only when it was already in the panel and not in the composer (typed digits must never pick an option). Stop, New chat or the end of the run turns a waiting card into "Not answered". The panel calls `geosmartHost.answer(id, value)` only when it exists.
- `result` pins a card with a Copy button. `verify` lines go into the result card's foot; one that comes before any result waits and moves into the next result card, and with no result at all it stays as a quiet line.
- `notice` with `kind: "retry"` adds no line to the thread. The live status line says why and that it is trying again ("Claude is busy, trying again"), with a countdown and "2 of 5" on the right, built from `why`, `provider`, `attempt`, `max` and `seconds` in English or Norwegian (the English `message` is not shown). The composer's progress sweep rests during the wait. The line goes back to normal on the next event of the run. With `discardPartial: true` the text and reasoning streamed since the step began (the last `start`, `progress` or retry notice) are taken out again. Other notices show as a quiet line.
- `error` with `busy: true`: the panel never asks while it shows a run (send becomes Stop; the palette, the right-click items in GeoGebra and the app menu put the text in the composer instead). If main refuses anyway, because it is still winding the last run down just after Stop or New chat, the panel asks again every 300 ms, up to 10 times, and then shows "The last answer is still stopping. Try again in a moment." as a quiet line and puts the question back in an empty composer. Stop during those waits ends it at once.
- `geosmartHost.settingsOpen` is always feature-detected. The panel calls it with `false` once at load (this arms main's gate), `true` when AI Settings opens and `false` when it closes.
- Outside AI Settings, `allowEdits` and `provider` only change on the user's own click on that control: the edits chip, the palette's edit command, the "Turn on" link in "What can it do?" and a provider's model in the model menu. For those the panel calls `settingsOpen(true)`, `setSettings`, `settingsOpen(false)`. If the reply still has `refused`, or the call fails, the panel redraws from the stored settings, so it never shows a state that was not saved, and opens AI Settings. Inside AI Settings the switches show the stored value after each save.
- `done` usage shows under the reply as "N in · M out", where in is `input + cacheRead + cacheWrite`.
- Links in the thread and in AI Settings never navigate the window; they go to `geosmartHost.openExternal`.
- `geosmartHost.capabilities()` feeds the "What can it do?" view; without it the panel shows a built-in list. Its `version` is shown as "GeoSmart <version>" there and in AI Settings.
- The palette (Cmd/Ctrl+K) and AI Settings centre on the GeoGebra area beside the docked panel (CSS variable `--gs-docked-w`).
- The panel roots carry `lang` (`en` or `nb`), so screen readers pick the right voice; the language comes from GeoGebra's `?lang=`.
- `buildContext()` (the `<context>` block of each turn) ends with `GeoSmartExt.context()` when the extension gives one: selection, what the user changed since the AI's last turn, their last actions and the active tool.
- Page tools in this file: `cas` keeps GeoGebra's CAS constants (`c_1`, `k_1`, `c_{1}`) when it cleans up after a call, as auxiliary objects (deleting them broke later CAS answers); `run_commands` reports a command as no effect when it made no new object and left the construction XML unchanged (an empty `<command>` block for a command with no result does not count), even if `evalCommand` returned true.
- `window.GeoSmart.newChat()` does what the New chat button does: it stops any run (`geosmartHost.newChat`), clears the thread and resets the panel's state. It resolves when done. For the eval runner.
- Unknown event types are ignored.
- Test hooks (`GeoSmart._test`): `fakeRun(question)` starts a fake run and `emit(ev)` feeds one event into it (the `runId` is filled in); `answers` lists every answer sent; `settingsLog` every `settingsOpen` call; set `externalLog` to `[]` and link clicks are recorded there instead of opening the browser; `refresh()` re-reads settings; `scrollState()` shows whether the thread follows new content; `busy()`, `showCaps(caps)`, `setPanelWidth(px)` and `setLang('en' | 'nb')`.
