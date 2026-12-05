# GeoSmart 3.0

GeoSmart puts an AI assistant inside the GeoGebra Classic 6 desktop app on macOS and Windows. It is free and open source (MIT). Use your ChatGPT plan through the official Sign in with ChatGPT, or your own Claude, OpenAI or Gemini API key.

Version 3 is a major update. The AI now plans its work, computes exactly, checks its answers and follows what you do on the canvas.

## What is new

**It plans and shows its work**

- For a bigger task the AI writes a short plan and ticks off each step.
- When a task is unclear, it asks you a question with buttons.
- The final answer is pinned as a card.

**It computes and checks**

- A new `compute` tool does exact and high-precision maths: big integers, rationals, linear algebra, number theory and numeric methods.
- `compute` is sandboxed. It runs on your computer and has no file or network access.
- The AI checks its own results and tells you how, for example "Checked numerically at 200 points".

**It does more in GeoGebra**

- Builds in one atomic batch that rolls back if a step fails.
- Named checkpoints, and a diff of what changed in the construction.
- Object queries and the dependency graph.
- Theorem proving through GeoGebra's own Prove commands.
- High-resolution export of any view.
- Animation and scripted objects, spreadsheet tables and perspectives.
- Built-in maths playbooks, so it writes correct GeoGebra commands.

**It follows the canvas**

- It knows what you select and change, and can react to it.
- It can wait for you to drag something.
- It can point at objects while it explains.

**The rest**

- Long runs stay reliable on all four providers.
- The side panel, the quick-ask command palette and the settings are reworked, in English and Norwegian.
- The site at [gs.lou15.com](https://gs.lou15.com) is redesigned.

## Security: please update

- **Fixed in 3.0: links in AI answers could carry script.** In 2.0.2 and earlier, a crafted Markdown link in a reply (for example one planted in a shared `.ggb` file the AI read) could add an event handler to the page. Links are now built from checked https URLs only, and GeoSmart handles every link click itself, also while a reply is still streaming.
- The page bridge now only answers GeoGebra's own page, keys and sign-in can only change while settings are open, and the GeoGebra window can no longer be navigated away to a web page.
- The one-line installers now download this exact version and refuse to run if its SHA-256 does not match the value pinned on the site.

Full history: [CHANGELOG.md](https://github.com/Louistuis/geosmart/blob/main/CHANGELOG.md).

## Install or update

You need GeoGebra Classic 6. Then paste one line. Updating from an older GeoSmart is the same line.

macOS, in Terminal:

```bash
curl -fsSL https://gs.lou15.com | bash
```

Windows, in PowerShell:

```powershell
irm https://gs.lou15.com | iex
```

Or download **GeoSmart-macOS.zip** or **GeoSmart-Windows.zip** below and open **Install GeoSmart**. The [README](https://github.com/Louistuis/geosmart#install) has the steps.

To remove it, run the same line with `https://gs.lou15.com/uninstall`. GeoSmart backs up GeoGebra's original files and puts them back.

After a GeoGebra update, run the install line again. Updates replace the patched files.

## Privacy

- There is no GeoSmart server. Requests go straight from your computer to the provider you pick.
- Keys and the ChatGPT sign-in stay encrypted on your computer: the Keychain on macOS, Windows encryption tied to your user account on Windows.
- The provider receives what you type, a summary of your construction, the results of the tools the AI calls, and pictures of the view when the AI looks.

## Good to know

- The AI can be wrong. The checks catch many mistakes, not all of them.
- The Windows build is tested on GeoGebra's real Windows files under the same Electron version on a Mac. It has not yet been run on a Windows PC. Reports from Windows users are welcome.
- GeoGebra Classic 6 desktop only. The Microsoft Store version cannot be patched.
- Claude and Gemini subscriptions can't be used. Anthropic and Google only allow API keys in third-party apps.

## Unofficial

GeoSmart is unofficial and not affiliated with or endorsed by GeoGebra GmbH. GeoGebra® is a registered trademark of GeoGebra GmbH. GeoSmart contains no GeoGebra code; it patches your own installed copy, and GeoGebra's license still applies to it. Claude is made by Anthropic, ChatGPT by OpenAI and Gemini by Google; GeoSmart is not affiliated with them.

Made by Louis Nordbø.
