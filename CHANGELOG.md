# Changelog

All notable changes to GeoSmart. Newest first. Versions 1.0.0 to 2.0.2 are reconstructed from the git log and the GitHub releases.

GeoSmart is unofficial and not affiliated with GeoGebra.

## 3.1.2 (2026-12-12)

### Added

- **GPT-6.3 Astra** for ChatGPT and OpenAI. It is now what "Astra" means, so everyone on Astra moves up. GPT-6.2 Astra and GPT-6.2 Sol stay in the model picker.

## 3.1.1 (2026-12-07)

### Fixed

- **Continue with ChatGPT no longer waits 5 minutes for nothing.** When ChatGPT will not let GeoSmart use a plan (Free plans cannot be used in other apps), its page never sends you back, so the sign-in used to end in "timed out". Settings now show a Cancel button while you sign in, a hint after 45 seconds, and a clear message that suggests an API key instead.
- A refused sign-in (access denied) now says why, in English or Norwegian.
- If OpenAI refuses the first code exchange (invalid_grant), GeoSmart signs in once more with the newly issued client id, as OpenAI's docs require, and keeps that registration for later sign-ins.
- A sign-in that comes back without permission to use the plan is no longer treated as signed in.


### Added

- **Images in the chat.** Paste an image into the ask box, drop it on the panel, or pick it with the new picture button. Up to 6 per message, with or without text. Works with Claude, ChatGPT, OpenAI and Gemini.
- Large images are scaled down before they are sent, so they stay sharp enough to read without costing much.
- Sent images show in your message. Try again and Edit send them again.

### Security

- The main process only accepts PNG, JPEG, WebP and GIF images under 5 MB each. Anything else is dropped.

## 3.0.0 (2026-12-05)

A major update. The AI now plans, computes, checks itself and follows what you do on the canvas.

### Added

- **Plan.** For a bigger task the AI makes a visible plan and ticks it off as it works.
- **`compute` tool.** Sandboxed exact and high-precision maths: big integers, rationals, linear algebra, number theory and numeric methods. Runs on your computer with no file or network access.
- **Self-checks.** The AI checks its results, numerically or exactly, and says how it checked.
- **Answer card.** The final, checked answer is pinned as a card.
- **Questions.** When a task is ambiguous the AI asks you, with buttons to answer.
- **New GeoGebra tools:**
  - atomic batch building with rollback
  - named checkpoints
  - construction diff
  - object queries and the dependency graph
  - theorem proving through GeoGebra's Prove commands
  - high-resolution export of any view
  - animation and scripted objects
  - spreadsheet tables
  - perspectives
- **Canvas awareness.** The AI knows what you select and change, can react, can wait for you to drag something, and can point at objects while it explains.
- **Maths playbooks.** Built-in guides so the AI writes correct GeoGebra commands.
- `docs/harness-contract.md`: how the three parts of the code (Core, Extension, Panel) fit together.
- This changelog.

### Changed

- **Long runs** stay reliable on all four providers.
- **Panel, quick ask and settings** reworked. Quick ask is now a command palette. English and Norwegian.
- **Site** redesigned for 3.0.
- **README** rewritten for 3.0.
- **Cheaper long runs.** Claude requests now cache the system prompt and the conversation, not only the tools; OpenAI requests keep a stable cache key. Old screenshots and very long old results are shortened in batches.
- **Retries.** Rate limits, server errors and dropped connections are retried with a visible notice. Stop still ends a run at once.
- **Smaller downloads.** Only the files that run are shipped: the zips went from 7.6 MB to under 2 MB.
- **Step labels** for every tool, in English and Norwegian.

### Security

- **Fixed: links in AI answers could carry script.** A crafted Markdown link in a reply (for example one planted in a shared `.ggb` file) could add an event handler to the page. Links are now built from checked https URLs only, and every link click is handled by GeoSmart, also while a reply is still streaming. Everyone on 2.0.2 or earlier should update.
- The page bridge now only answers GeoGebra's own page, keys and sign-in can only change while the settings sheet is open, and the GeoGebra window can no longer be navigated away to a web page.
- The one-line installers download a pinned version and refuse to run if its SHA-256 does not match.
- Test switches (`GEOSMART_*`) only work in hidden test runs.

### Fixed

- New chat during a run no longer breaks the run or the new chat.
- GeoGebra's hidden CAS constants are kept, so later CAS answers no longer show `1.000…` in their place.
- Commands that GeoGebra accepts but that create nothing are reported as having no effect.

## 2.0.2 (2026-12-04)

### Fixed

- The Ask AI box no longer draws a second focus outline inside its ring.

### Site

- gs.lou15.com rebuilt: hero, in practice, features, four ways in, setup tabs and FAQ. Light and dark, with real screenshots and a new panel shot.

## 2.0.1 (2026-12-04)

### Changed

- Calmer panel and popups on one set of design tokens, in light and dark. Auto follows the system.
- Long runs fold into a steps card with Show steps. Live runs show the latest 3 steps.
- Model chip popover.
- Quick-ask palette with suggestions and keyboard hints.
- Continue with ChatGPT button with the ChatGPT mark.
- Windows: thin scrollbars, Ctrl labels, Segoe UI and Cascadia fonts.
- Hidden test runs keep their own settings file.

## 2.0.0 (2026-12-04)

Four providers: Claude, ChatGPT plan, OpenAI and Gemini.

### Added

- **Continue with ChatGPT.** OpenAI's Sign in with ChatGPT for open-source apps (PKCE, loopback redirect, rotating refresh tokens). Replies use your ChatGPT plan.
- **OpenAI API keys.** Responses API with GPT-6.2 Astra and Sol, stateless with encrypted reasoning.
- **Gemini API keys.** Gemini 4 Carbon, Neon and Hydrogen, with thought signatures and image results.
- Settings: provider picker, and a key and model per provider.

### Changed

- The agent loop is provider-neutral. Providers live in `src/geosmart/providers`.
- Site and installers updated for 2.0.

## 1.0.4 (2026-12-04)

### Added

- Full GeoGebra control: the `ggb_api`, `get_xml`, `set_xml` and `list_api` tools. `look` can capture the whole window.
- Richer replies: tables, nested and task lists, quotes, aligned maths, copyable LaTeX, and code blocks with Copy and Run in GeoGebra.
- Right-click a message: copy, copy as Markdown, edit, try again, copy chat.

### Changed

- Undo restores a snapshot when a reply rebuilt the whole construction.

## 1.0.3 (2026-12-04)

### Fixed

- `install.sh` only mentions the Mac password when `sudo` will ask for it. With passwordless `sudo` the old line made people type their password into the terminal.
- `install.sh` checks for about 1.5 GB of free disk space first.
- `patch.sh` explains a failed signature. A full disk makes `codesign` fail with "internal error".

## 1.0.2 (2026-11-27)

### Fixed

- Install on fresh App Store copies. `patch.sh` re-signs ad hoc before it runs the patcher. A fresh App Store copy runs sandboxed, so its Electron could not read the patch files (EPERM). This broke every install after a GeoGebra update.
- Scripting commands on first use. GeoGebra loads scripting commands lazily, so the first `SetColor` or `ZoomIn` threw "Scripting commands not loaded yet" and was reported as no effect. GeoSmart now retries until they are loaded and warms them up at start.
- `set_view` uses `setCoordSystem`.

## 1.0.1 (2026-11-18)

### Fixed

- Scripting commands such as `SetColor` and `ZoomIn` are no longer reported as failed. `evalCommand` returns false for commands that define no object, even when they work. Success is now "returned true or the construction XML changed".

### Development

- The test helper gains `move:x,y`. The mock gains a demo mode for site screenshots.

### Site (2026-11-18, after 1.0.1)

- First website at geosmart.lou15.com: a Cloudflare Worker with static assets.
- Moved to gs.lou15.com with one-command setup: `curl -fsSL https://gs.lou15.com | bash` and `irm https://gs.lou15.com | iex`. The Worker serves the page to browsers and `install.sh` or `install.ps1` to terminals, by user agent. `/uninstall` runs the same scripts in restore mode. geosmart.lou15.com redirects.
- Site restyled flat and calm, with real screenshots.

## 1.0.0 (2026-11-18)

First release: Claude inside GeoGebra Classic 6.

### Added

- Right-click actions in GeoGebra's own menus, quick ask on Cmd+K and a side panel.
- Claude through the Anthropic SDK, with model and effort settings.
- Patches your own GeoGebra install. Ships no GeoGebra code.
- **Windows support.** One cross-platform patcher, `patcher/patch.js`, with apply, restore and status. It runs on GeoGebra's own Electron as Node, handles CRLF, and restores byte-identical files.
- `patch.ps1` with `Install GeoSmart.cmd` and `Uninstall GeoSmart.cmd` for Windows: per-user Squirrel installs, Program Files, or `-Path` for a portable copy.
- API key storage on Windows through Electron safeStorage (DPAPI). Ctrl shortcuts on Windows.
- `release.sh` builds `GeoSmart-macOS.zip` and `GeoSmart-Windows.zip`.
