# GeoSmart

**An AI assistant inside GeoGebra Classic 6, on macOS and Windows.** GeoSmart is a free, open-source add-on for the GeoGebra Classic 6 you already have installed. Ask it to explain, check, solve or build, and it works on your real construction.

Use your ChatGPT plan through the official Sign in with ChatGPT, or your own Claude, OpenAI or Gemini API key.

Website: [gs.lou15.com](https://gs.lou15.com)

> Unofficial. Not affiliated with or endorsed by GeoGebra GmbH. GeoGebra® is a registered trademark of GeoGebra GmbH. This repository contains no GeoGebra code; it patches your own installed copy, and GeoGebra's [license](https://www.geogebra.org/license) (non-commercial use) still applies to it.

## New in 3.0

Version 3 changes how the AI works. It plans, computes, checks itself and follows what you do on the canvas.

- **A plan you can follow.** For a bigger task the AI writes a short plan in the panel and ticks off each step as it goes.
- **Exact maths with `compute`.** A sandboxed tool for exact and high-precision work: big integers, rationals, linear algebra, number theory and numeric methods. It runs on your computer, with no file or network access.
- **Checked answers.** The AI checks its own results, numerically or exactly, and says how it checked. The final answer is pinned as a card.
- **It asks when a task is unclear.** You get a question with buttons, so it does not have to guess.
- **Many new GeoGebra tools:**
  - build in one atomic batch that rolls back if a step fails
  - named checkpoints you can return to
  - a diff of what changed in the construction
  - object queries and the dependency graph
  - theorem proving through GeoGebra's own Prove commands
  - high-resolution export of any view
  - animation and scripted objects
  - spreadsheet tables
  - perspectives
- **It follows the canvas.** It knows what you select and change, can react to it, can wait for you to drag something, and can point at objects while it explains.
- **Maths playbooks.** Built-in guides for common topics, so it writes correct GeoGebra commands.
- **Long runs.** Long tasks stay reliable on all four providers.
- **New panel, quick ask and settings.** The side panel, the quick-ask command palette and the settings are reworked, in English and Norwegian.
- **New site** at [gs.lou15.com](https://gs.lou15.com).

The full history is in [CHANGELOG.md](CHANGELOG.md).

## Install

You need GeoGebra Classic 6 and one of: a ChatGPT plan, or an API key from [Anthropic](https://console.anthropic.com/settings/keys), [OpenAI](https://platform.openai.com/api-keys) or [Google AI Studio](https://aistudio.google.com/apikey).

**One command.** It downloads the current release, checks its SHA-256 against the value pinned on the site, and only then runs the patcher. Read [install.sh](https://gs.lou15.com/install.sh) or [install.ps1](https://gs.lou15.com/install.ps1) first if you like.

```bash
curl -fsSL https://gs.lou15.com | bash        # macOS, in Terminal
```

```powershell
irm https://gs.lou15.com | iex                 # Windows, in PowerShell
```

Uninstall: the same with `https://gs.lou15.com/uninstall`.

On macOS the script checks for about 1.5 GB of free disk space and asks for your Mac password. On Windows the usual per-user GeoGebra install needs no administrator rights. If GeoGebra is open, the script asks before it closes it.

Or install by hand from the zips:

### macOS

1. Install [GeoGebra Classic 6](https://apps.apple.com/app/geogebra-classic-6/id1182481622) into `/Applications` and quit it.
2. Download **[GeoSmart-macOS.zip](https://github.com/Louistuis/geosmart/releases/latest/download/GeoSmart-macOS.zip)** and unzip it.
3. Right-click **Install GeoSmart.command** and choose Open (it asks for your Mac password), or in Terminal: `cd GeoSmart && sudo ./patch.sh`.
4. Open GeoGebra, press **⌘,** and continue with ChatGPT or paste an API key.

### Windows

1. Install [GeoGebra Classic 6](https://www.geogebra.org/download?lang=en) (the installer from geogebra.org, not the Microsoft Store version) and close it.
2. Download **[GeoSmart-Windows.zip](https://github.com/Louistuis/geosmart/releases/latest/download/GeoSmart-Windows.zip)** and extract it.
3. Double-click **Install GeoSmart.cmd**. For a portable GeoGebra: `powershell -ExecutionPolicy Bypass -File patch.ps1 -Path "D:\GeoGebra"`.
4. Open GeoGebra, press **Ctrl+,** and continue with ChatGPT or paste an API key.

**After a GeoGebra update, install GeoSmart again.** Updates replace the patched files (App Store updates on macOS; GeoGebra updates itself on Windows). Updating GeoSmart itself is the same step: run the command again.

## Use it

GeoGebra looks and works as before. GeoSmart adds a few entry points:

- **Right-click** an object, or empty space, in GeoGebra's own menus: *Explain f with AI*, *Analyse f with AI*, *Draw here with AI…*, *Ask AI…*. The items are in Norwegian when GeoGebra runs in Norwegian.
- **Quick ask:** ⌘K / Ctrl+K. Type a request from anywhere. Option/Alt-right-click goes straight to quick ask.
- **Side panel:** ⌘J / Ctrl+J. The whole conversation, next to your drawing.
- **Images:** paste one into the ask box, drop it on the panel, or pick it with the picture button. Up to 6 per message, for example a photo of a task or a screenshot of a graph.
- **Settings:** ⌘, / Ctrl+,. Pick a provider, model and effort.
- **Stop:** ⌘. / Ctrl+. ends a run. **New chat:** Shift+⌘K / Shift+Ctrl+K.
- On macOS there is also an **AI** menu in the menu bar.

Things to ask:

- "Explain my construction step by step."
- "Draw f(x) = x^3 - 3x and mark its extrema."
- "Check my work for mistakes."
- "Prove that the medians of triangle ABC meet in one point."
- "Work out this determinant exactly."
- "Make a slider that rotates the triangle, then export the view as a large image."

What you see while it works:

- **The plan and the steps.** The plan is ticked off as the AI goes. Every tool step is listed, and long runs fold into a steps card.
- **Questions.** When the task is unclear, the AI asks and waits for your answer.
- **The answer card.** A checked final answer is pinned as a card, with a note on how it was verified.
- **Rich replies:** tables, nested and task lists, quotes, LaTeX via KaTeX (inline, display and aligned; click a formula to copy its LaTeX), and code blocks with Copy. GeoGebra command blocks get a **Run in GeoGebra** button.
- **Right-click any message** to copy it (plain text, Markdown or LaTeX), copy the whole chat, try again, or edit an earlier question and continue from there.
- **One-step undo** for everything the AI changed in a reply, even a full rebuild.
- **Read-only mode.** Turn off "Allow the AI to edit the construction" in settings. The AI can then read, look and explain, but never changes your drawing.
- **Light and dark.** The panel follows the system, or you pick one.

What the AI can reach in GeoGebra: input-bar commands, GeoGebra's CAS, any method of GeoGebra's JavaScript API (views, perspective, axes, grid, animation, traces, layers, scripts), GeoGebra's XML for settings nothing else reaches, and a look at the drawing or the whole window. Version 3 adds the tools listed under [New in 3.0](#new-in-30).

## Providers

Four ways in, each with its top models and an **effort** level (low to max):

| Provider | What you need | Models |
| --- | --- | --- |
| **ChatGPT** | Your ChatGPT plan. *Continue with ChatGPT* uses OpenAI's official Sign in with ChatGPT for open-source apps, so replies count toward your plan. | GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol |
| **Claude** | An Anthropic API key. | Opus 5.5, Sonnet 5.5 |
| **OpenAI** | An OpenAI API key. | GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol |
| **Gemini** | A Google AI Studio key. Free keys work with Hydrogen. | Gemini 4 Carbon, Neon, Hydrogen |

Claude and Gemini subscriptions can't be used: Anthropic and Google don't allow third-party apps to use them. API keys are billed by the provider. Longer runs and higher effort use more.

## Privacy

- **No GeoSmart server.** Requests go straight from your computer to the provider you picked: Anthropic, OpenAI or Google. Nothing is sent to the author.
- **Keys stay on your computer, encrypted.** On macOS they are in the Keychain. On Windows they use Windows encryption tied to your user account. The same goes for the ChatGPT sign-in. A key only goes in: the GeoGebra page can save one but can never read it back.
- **What the provider receives:**
  - what you type, and the conversation so far
  - a short context: GeoGebra's interface language, what you right-clicked, the visible window bounds and a summary of the construction
  - the results of the tools the AI calls: object lists and details, CAS and `compute` results, GeoGebra XML when it reads it, and what you select or change on the canvas when it follows along
  - pictures, when the AI looks: the graphics view, the 3D view or the whole GeoGebra window
  - images you paste, drop or upload into the chat, scaled down first
- **What stays local:** the `compute` tool runs on your computer with no file or network access. Only its result goes into the conversation.
- **Sign in with ChatGPT** opens OpenAI's page in your browser and returns to a local port on your computer. OpenAI asks for an install id, so GeoSmart sends a random one that says nothing about you.
- The conversation lives in memory while the window is open. Optional reasoning summaries can be turned off in settings.
- Each provider handles what it receives under its own terms.

## How it works

GeoGebra Classic 6 is an Electron app. GeoSmart patches the copy installed on your computer.

### What the patch changes

- Saves GeoGebra's original `main.js`, `preload.js` and HTML pages to `resources/app/.geosmart-original/` (used by restore).
- Adds one `require` and a menu hook to `main.js`, appends a small bridge to `preload.js`, and loads GeoSmart's scripts, styles and KaTeX in the HTML pages.
- The patcher (`patcher/patch.js`) runs on GeoGebra's own Electron in Node mode, so nothing else needs installing.
- If a GeoGebra update has changed the lines GeoSmart hooks into, the patcher stops and says so.
- macOS only: the app is re-signed ad-hoc. Changed files break Apple's signature anyway; ad-hoc signing also removes the App Store sandbox, so GeoGebra's own settings move to `~/Library/Application Support/GeoGebra` and start fresh.

### After a GeoGebra update

Updates replace the patched files, so GeoSmart is gone until you install it again. The scripts are safe to re-run. On Windows each GeoGebra update is a new `app-x.y.z` folder; the script patches every copy it finds.

### Uninstall

`curl -fsSL https://gs.lou15.com/uninstall | bash` on a Mac, `irm https://gs.lou15.com/uninstall | iex` on Windows. Or by hand: **Uninstall GeoSmart** (`.command` / `.cmd`), `sudo ./patch.sh --restore` or `patch.ps1 -Restore`. This puts the original files back and removes GeoSmart's files and the backup folder.

### Why the main process

The API call runs in the main process because GeoGebra's page blocks requests to anything but its own domains. The tools run in the page against `ggbApplet`, GeoGebra's JavaScript API.

## Development

### Layout

| File | Role |
| --- | --- |
| `src/geosmart/main-geosmart.js` | Main process: settings, encrypted keys, tool schemas and the provider-neutral agent loop. |
| `src/geosmart/providers/` | `anthropic.js` (official `@anthropic-ai/sdk`, adaptive thinking, effort), `openai.js` (Responses API, stateless with encrypted reasoning), `chatgpt.js` (Sign in with ChatGPT: PKCE on a loopback port, rotating refresh tokens), `gemini.js` (generateContent with thought signatures), `sse.js` (shared helpers for the providers called with plain fetch). |
| `src/geosmart/ext-tools.js` | New in 3: schemas and prompt text for the extension tools. |
| `src/preload-addon.js` | The narrow bridge the page may call (`window.geosmartHost`). |
| `src/renderer/geosmart.js`, `geosmart.css` | Everything you see: GeoGebra's right-click items, the panel, quick ask, settings and cards. Runs the AI's tools against `ggbApplet`. |
| `src/renderer/geosmart-ext.js`, `geosmart-ext.css` | New in 3: page-side extension tools and on-canvas features. |
| `patcher/patch.js` | Cross-platform apply / restore / status. |
| `patch.sh`, `patch.ps1` | macOS and Windows front ends. |
| `src/geosmart/host-tools.js`, `compute.js`, `compute-worker.js`, `toolkit.js` | New in 3: the main-process tools (plan, questions, answer card, checks) and the `compute` sandbox. |
| `src/geosmart/history.js`, `retry.js` | New in 3: keeps long conversations small and retries temporary provider errors. |
| `src/geosmart/playbooks/` | New in 3: twelve maths guides the AI loads on demand, each recipe checked in GeoGebra. |
| `release.sh` | Builds the two release zips with only the files that run, plus `SHA256SUMS` and `release.json`. `./release.sh pin` pins a published release for the site. |
| `tools/` | `mock-api.mjs` (fake provider APIs), `cdp.mjs` (drives the hidden app), `core-test-*.{mjs,cjs}` (main-process suites), `ext-check.js` (extension tools in the app), `playbook-check.js` (runs every playbook recipe), `eval/` (maths evaluation suite). |
| `vendor/` | Runtime dependencies: the Anthropic SDK, KaTeX and math.js. Only the files that run are shipped. `vendor/package.json` holds the version number. |
| `site/` | gs.lou15.com: a Cloudflare Worker that serves the page to browsers and the setup script to `curl` and PowerShell. |

### The three-part contract

Version 3 splits the code into three parts. Each part has one owner, and nobody edits another part's files. The full text is in [docs/harness-contract.md](docs/harness-contract.md).

| Part | Files | Job |
| --- | --- | --- |
| **Core** | `src/geosmart/main-geosmart.js`, `src/geosmart/providers/*`, other `src/geosmart/*.js` except `ext-tools.js`, `src/preload-addon.js`, `tools/mock-api.mjs`, `vendor/package.json` | Agent loop, providers, main-process tools, system prompt, IPC |
| **Extension** | `src/geosmart/ext-tools.js`, `src/renderer/geosmart-ext.js`, `src/renderer/geosmart-ext.css` | Page-side tools and AI-oriented GeoGebra features |
| **Panel** | `src/renderer/geosmart.js`, `src/renderer/geosmart.css` | Everything the user sees: panel, quick ask, settings, cards |

How the parts meet:

- **Extension tools.** `ext-tools.js` exports `{ read, edit, prompt }`. The schemas have the same shape as the core tools (`name`, `description`, `input_schema`). Core always offers `read`, offers `edit` only when edits are allowed, and appends `prompt` to the system prompt.
- **Running a tool.** `geosmart-ext.js` sets `window.GeoSmartExt.tools[name] = async (input) => result`. A result is `{ ok, result, summary, edited?, image?, partial?, error? }`. `summary` is a short line for the steps card. `edited: true` means the construction changed, so undo covers it. `image` is a base64 PNG.
- **Events.** The main process sends `geosmart:event` messages to the page. Version 3 adds `plan`, `ask-user`, `result`, `verify` and `progress`, and gives `tool-start` a `label` and a `kind`. The panel ignores event types and fields it does not know.
- **Host bridge.** `window.geosmartHost` gains `answer(id, value)` for questions and `capabilities()` so the panel can show what the AI can do.
- **On-canvas UI** from the extension uses the class prefix `gsx-` and the panel's CSS variables (`--gs-*`).

### Testing with the hidden app and the mock

```bash
(cd vendor && npm ci)
./patch.sh --test                       # patch a throwaway copy in build/
node tools/mock-api.mjs 8787 shots/api.log &
GEOSMART_HEADLESS=1 GEOSMART_DEBUG_PORT=9334 GEOSMART_SHOT_DIR=$PWD/shots \
GEOSMART_TEST_KEY=sk-ant-test-x GEOSMART_BASE_URL=http://127.0.0.1:8787 \
  "build/GeoGebra Classic 6.app/Contents/MacOS/GeoGebra Classic 6" &
node tools/cdp.mjs 9334 'GeoSmart.ask("draw y=2x+1", null)'
```

- `tools/mock-api.mjs` fakes the provider APIs: the Anthropic Messages API, the OpenAI Responses API, the ChatGPT sign-in and Gemini. No real key or network is needed.
- `tools/cdp.mjs` drives the hidden app over the DevTools protocol. It evaluates an expression in the GeoSmart page, or sends a click or pointer move.
- `GEOSMART_HEADLESS=1` keeps the window hidden. Hidden test runs use their own settings file, so they never change your real settings.
- `GEOSMART_OPENAI_BASE_URL`, `GEOSMART_GEMINI_BASE_URL` and `GEOSMART_CHATGPT_AUTH_URL` point the other providers at the mock. `GEOSMART_TEST_KEY_OPENAI` and `GEOSMART_TEST_KEY_GEMINI` set their test keys.
- `GEOSMART_MEMORY_SECRETS=1` keeps test secrets in memory, never in the real Keychain.
- `GEOSMART_FORCE_SAFESTORAGE=1` exercises the Windows key storage on a Mac.
- All of these test switches only work together with `GEOSMART_HEADLESS=1`. A normal install ignores them.
- Run one hidden test app at a time on a machine.
- Kill test instances with `pkill -9`: a normal quit waits on GeoGebra's hidden "save changes?" prompt.

### Release steps

1. Set the new version in `vendor/package.json` and add it to `CHANGELOG.md`. Commit.
2. Run `./release.sh`. It builds `dist/GeoSmart-macOS.zip`, `dist/GeoSmart-Windows.zip`, `dist/SHA256SUMS` and `dist/release.json`. Upload exactly these files; a rebuild changes the hashes.
3. `gh release create vX.Y.Z --repo Louistuis/geosmart dist/GeoSmart-macOS.zip dist/GeoSmart-Windows.zip dist/SHA256SUMS` (published, not a draft).
4. `./release.sh pin` checks GitHub's hashes and sizes for that release and writes `site/scripts/release.json`. Commit it; never edit it by hand. Until this step the site keeps installing the previous version.
5. `cd site && npx wrangler@4 deploy`. The setup scripts the site serves download `releases/download/vX.Y.Z/...` and refuse to run if the SHA-256 does not match.
6. Check: `curl -fsSL https://gs.lou15.com | grep -E "VERSION=|SHA256="` shows the new version.

## Limits and honest caveats

- **The AI can be wrong.** Self-checks catch many mistakes, not all of them. Check results that matter, and keep using your own judgement for schoolwork and exams.
- **Windows is not yet tested on a Windows PC.** Tested so far: the full AI loop on macOS, and GeoGebra's actual Windows app files patched and run on the same Electron version on a Mac. The PowerShell installer was parsed and dry-run on PowerShell 7 for Linux. Reports from Windows users are welcome.
- **GeoGebra Classic 6 desktop only.** Not the web app, not the other GeoGebra apps, and not the Microsoft Store version on Windows, which cannot be patched.
- **GeoGebra updates remove GeoSmart.** Install it again after each update. A future GeoGebra update can change the files GeoSmart hooks into; then this version stops with a message until GeoSmart is updated.
- **macOS signing.** The patched app is signed ad-hoc and runs outside the App Store sandbox. Uninstall puts the original files back, but not Apple's original signature. Reinstall GeoGebra from the App Store if you want that back.
- **Proofs come from GeoGebra's prover.** It cannot decide every statement, and the AI says so when it cannot.
- **You pay the provider, not GeoSmart.** GeoSmart is free. A ChatGPT plan has its own limits, and API keys are billed by use.
- **No subscriptions for Claude or Gemini.** Those providers only allow API keys in third-party apps.

## License

MIT for the code in this repository (see `LICENSE`). Made by Louis Nordbø. Bundled dependencies keep their own licenses: the Anthropic SDK and KaTeX are MIT, math.js is Apache-2.0, and the libraries built into math.js are MIT. Their license files ship with GeoSmart.

GeoSmart is unofficial and not affiliated with or endorsed by GeoGebra GmbH. GeoGebra® is a registered trademark of GeoGebra GmbH, and GeoGebra is licensed separately by GeoGebra GmbH. Claude is made by Anthropic, ChatGPT by OpenAI and Gemini by Google; GeoSmart is not affiliated with them.
