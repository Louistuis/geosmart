# Claims to verify before publishing GeoSmart 3.0

Every factual claim in `README.md`, `CHANGELOG.md` and `docs/launch-3.0/*` that depends on unfinished 3.0 work, or that 3.0 work could have changed. These files were written from the 3.0 brief, `docs/harness-contract.md` and the 2.0.2 code, before 3.0 was finished.

Tick a box only after you have seen it work in the built 3.0 app, or read it in the final code. If a claim is not true, change or remove the line in every file listed.

File keys: **R** README.md, **C** CHANGELOG.md, **N** release-notes.md, **D** reddit.md, **X** x-thread.md, **S** site-copy.md.

## 1. Release facts

- [ ] 1.1 The version is 3.0.0 in `vendor/package.json`, and the tag will be `v3.0.0`. (R C N D X S)
- [ ] 1.2 The release date is filled in. `CHANGELOG.md` still says "3.0.0 (not yet released)". (C)
- [ ] 1.3 The posts say "3.0 is out". The GitHub release is published with both zips before anything is posted. (N D X)
- [ ] 1.4 Both zips are attached under the exact names `GeoSmart-macOS.zip` and `GeoSmart-Windows.zip`. (R N)
- [ ] 1.5 The one-line install and uninstall commands are unchanged and install 3.0. Running the install line again updates an older GeoSmart. (R N D X S)
- [ ] 1.6 The release notes link to `blob/main/CHANGELOG.md`. The changelog is on `main` when the release goes out. (N)
- [ ] 1.7 The redesigned site is live at gs.lou15.com before the links are posted. (R C N D X)

## 2. New 3.0 features

- [ ] 2.1 The AI makes a visible plan for bigger tasks and ticks off the steps. (R C N D X S)
- [ ] 2.2 The tool is called `compute` wherever a user or developer sees the name. (R C N D X S)
- [ ] 2.3 `compute` covers all five areas named: big integers, rationals, linear algebra, number theory, numeric methods. (R C N D X S)
- [ ] 2.4 `compute` gives exact results and high-precision results. (R C N D X S)
- [ ] 2.5 `compute` runs on the user's computer. (R C N D X S)
- [ ] 2.6 `compute` has no file access. Tested, not assumed. (R C N D X S)
- [ ] 2.7 `compute` has no network access. Tested, not assumed. (R C N D X S)
- [ ] 2.8 The AI checks its own results, and the panel shows the wording "verified numerically" and "verified exactly", or the copy is changed to the real wording. (R C N D X S)
- [ ] 2.9 The final answer is pinned as a card. (R C N D X S)
- [ ] 2.10 The answer card shows how the answer was verified. (R, D image 2, S caption)
- [ ] 2.11 When a task is ambiguous the AI asks a question with buttons, and the run waits for the answer. (R C N D X S)
- [ ] 2.12 Atomic batch building: a batch that fails part way is rolled back and leaves nothing behind. (R C N D X S)
- [ ] 2.13 Named checkpoints exist, and you can return to one. (R C N D X S)
- [ ] 2.14 Construction diff: it shows what changed in the construction. (R C N D X S)
- [ ] 2.15 Object queries and the dependency graph. (R C N D S)
- [ ] 2.16 Theorem proving runs through GeoGebra's own Prove commands. (R C N D X S)
- [ ] 2.17 The AI says so when GeoGebra's prover cannot decide a statement. (R caveats, D)
- [ ] 2.18 High-resolution export works for any view, not only Graphics view 1. (R C N D X S)
- [ ] 2.19 Animation and scripted objects. (R C N D X S)
- [ ] 2.20 Spreadsheet tables. (R C N D X S)
- [ ] 2.21 Perspectives. (R C N D X S)
- [ ] 2.22 The AI knows what the user selects on the canvas. (R C N D X S)
- [ ] 2.23 The AI knows what the user changes on the canvas, and can react to it. (R C N D S)
- [ ] 2.24 The AI can wait for the user to drag something, then carry on. (R C N D X S)
- [ ] 2.25 The AI can point at objects while it explains. (R C N D S, X media note)
- [ ] 2.26 Built-in maths playbooks are in the build. (R C N S)
- [ ] 2.27 Long runs are reliable on all four providers. Tested on each one: ChatGPT plan, Claude key, OpenAI key, Gemini key. (R C N S)
- [ ] 2.28 The panel, the quick ask and the settings are reworked. (R C N D S)
- [ ] 2.29 Quick ask is a command palette. (R C N S)
- [ ] 2.30 The panel, quick ask and settings are complete in both English and Norwegian. (R C N D S)
- [ ] 2.31 The example requests in the README work in 3.0: proving that the medians meet in one point, an exact determinant, a slider followed by a large image export. (R)
- [ ] 2.32 The reddit example "why does this point move when I drag that one?" is answered well with the dependency graph. (D)

## 3. Carried over from 2.x, could have changed in 3.0

- [ ] 3.1 The right-click items are still named *Explain f with AI*, *Analyse f with AI*, *Draw here with AI…*, *Ask AI…*, and are in Norwegian when GeoGebra runs in Norwegian. (R S)
- [ ] 3.2 Shortcuts are unchanged: quick ask ⌘K / Ctrl+K, panel ⌘J / Ctrl+J, settings ⌘, / Ctrl+,, stop ⌘. / Ctrl+., new chat Shift+⌘K / Shift+Ctrl+K, Option/Alt-right-click to quick ask. (R S)
- [ ] 3.3 macOS still has an **AI** menu in the menu bar. (R)
- [ ] 3.4 The models are still: Opus 5.5 and Sonnet 5.5 (Claude), GPT-6.2 Astra and Sol (ChatGPT and OpenAI), Gemini 4 Carbon, Neon and Hydrogen. (R S)
- [ ] 3.5 Effort still goes from low to max. (R S)
- [ ] 3.6 Free Google AI Studio keys still work with Hydrogen. (R S)
- [ ] 3.7 One-step undo covers everything the new tools change, including batches and a full rebuild. (R D S)
- [ ] 3.8 Read-only mode still exists, the setting is still labelled "Allow the AI to edit the construction", and every new tool that edits is off in read-only mode. (R D S)
- [ ] 3.9 Long runs still fold into a steps card. (R)
- [ ] 3.10 Rich replies are unchanged: tables, lists, quotes, KaTeX with click to copy, code blocks with Copy, Run in GeoGebra. (R S)
- [ ] 3.11 Right-click a message still offers copy (plain text, Markdown, LaTeX), copy chat, try again and edit. (R)
- [ ] 3.12 The panel still has light, dark and auto. (R)
- [ ] 3.13 Reasoning summaries can still be turned off in settings. (R)

## 4. Privacy

- [ ] 4.1 There is still no GeoSmart server. The 3.0 code contacts only the chosen provider (Anthropic, OpenAI or Google) and, for Sign in with ChatGPT, OpenAI's sign-in. No telemetry, no update check, nothing sent to the author. Search the final code for URLs. (R N D X S)
- [ ] 4.2 Keys and the ChatGPT sign-in are still stored in the macOS Keychain, or with Windows encryption tied to the user account. (R N D X S)
- [ ] 4.3 The page can still save a key but never read it back, including through the new host bridge calls. (R)
- [ ] 4.4 The list of what the provider receives is complete for 3.0: what you type and the conversation, the context (interface language, what was right-clicked, window bounds, construction summary), tool results, canvas selection and changes, and pictures when the AI looks. Add anything new that 3.0 sends. (R N S)
- [ ] 4.5 Only the result of `compute` goes to the provider. (R S)
- [ ] 4.6 Sign in with ChatGPT still returns to a local port and still sends a random install id. (R)
- [ ] 4.7 The conversation is still kept in memory only. If 3.0 saves chats, plans or checkpoints to disk, say where. (R)

## 5. Install and how it works

- [ ] 5.1 The patch still does what the README says: backs up `main.js`, `preload.js` and the HTML pages to `resources/app/.geosmart-original/`, adds one `require` and a menu hook to `main.js`, appends a bridge to `preload.js`, and loads GeoSmart's scripts, styles and KaTeX in the HTML pages. (R)
- [ ] 5.2 The patcher loads the new extension files, and restore removes them. (R)
- [ ] 5.3 Uninstall still puts back the original files and removes GeoSmart's files and the backup folder. (R N D)
- [ ] 5.4 macOS setup still checks for about 1.5 GB of free space. Windows still needs no administrator rights for a per-user install. (R)
- [ ] 5.5 The Windows statement is true for the 3.0 build: GeoGebra's real Windows files patched and run under the same Electron version on a Mac, the PowerShell installer parsed and dry-run on PowerShell 7 for Linux, not yet run on a Windows PC. If 3.0 was run on a real Windows PC, rewrite this line everywhere. If the 3.0 build was not run against the Windows files at all, say that instead. (R N D X S)
- [ ] 5.6 The full AI loop was tested on macOS with the 3.0 build. (R)

## 6. Developer documentation

- [ ] 6.1 `docs/harness-contract.md` is in the repository at release. The README links to it. (R C)
- [ ] 6.2 These files exist: `src/geosmart/ext-tools.js`, `src/renderer/geosmart-ext.js`, `src/renderer/geosmart-ext.css`. (R)
- [ ] 6.3 The contract summary matches the final contract: `ext-tools.js` exports `{ read, edit, prompt }`; `window.GeoSmartExt.tools[name]`; the result shape `{ ok, result, summary, edited?, image?, partial?, error? }`; the new events `plan`, `ask-user`, `result`, `verify`, `progress`; `label` and `kind` on `tool-start`; `answer(id, value)` and `capabilities()` on `window.geosmartHost`; the `gsx-` prefix and `--gs-*` variables. (R)
- [ ] 6.4 The development commands still work as written, and `tools/mock-api.mjs` still fakes all four providers. (R)
- [ ] 6.5 The environment variables are unchanged: `GEOSMART_HEADLESS`, `GEOSMART_DEBUG_PORT`, `GEOSMART_SHOT_DIR`, `GEOSMART_TEST_KEY`, `GEOSMART_TEST_KEY_OPENAI`, `GEOSMART_TEST_KEY_GEMINI`, `GEOSMART_BASE_URL`, `GEOSMART_OPENAI_BASE_URL`, `GEOSMART_GEMINI_BASE_URL`, `GEOSMART_CHATGPT_AUTH_URL`, `GEOSMART_MEMORY_SECRETS`, `GEOSMART_FORCE_SAFESTORAGE`. (R)
- [ ] 6.6 The runtime dependencies are still only the Anthropic SDK and KaTeX. If `compute` or anything else adds a library, add it and its license to the README license section and the layout table. (R)
- [ ] 6.7 The release steps match `release.sh`, and `release.sh` packs the new files. (R)

## 7. Launch material

- [ ] 7.1 Every image is a real GeoSmart 3.0 screenshot or recording. No GeoGebra logo. No mock-ups. (D X S)
- [ ] 7.2 The three reddit images exist: a plan being ticked off, a pinned answer card with its verified line, a question with buttons. (D)
- [ ] 7.3 r/geogebra rules read again on the day. The flair chosen exists. The 2.0 post is not close in time, or 3.0 goes on that thread. (D)
- [ ] 7.4 Each X post is under 280 characters after any edit. (X)
- [ ] 7.5 "Unofficial, not affiliated with GeoGebra" is still in every piece after editing. (all)
- [ ] 7.6 The name is spelled Louis Nordbø. The product is never called "GeoGebra with AI". No em dashes. (all)
