DRAFT. Not posted. Check every box in claims.md first.

Post in: r/geogebra, once. Do not cross-post it to other subreddits on the same day.

Sub rules this draft follows: be polite, the post must relate to GeoGebra and have a succinct subject, and "Show" posts must not be spammed. So this is written as one useful update for people who use GeoGebra Classic 6, not as an advert.

Before posting:

- If the 2.0 post already went up in r/geogebra, do not post a second thread close to it. Either wait, or add 3.0 as a comment or an edit on the 2.0 thread. Ask the mods if unsure.
- Post it yourself, from your own account, and stay around to answer.

Flair suggestion: "Resource" or "Discussion", whichever exists and fits. Not "Show". Look at the flair list on the day; do not pick a flair meant for questions.

Images, in order (real GeoSmart 3.0 screenshots from the hidden test app, in `shots/reddit-3.0/`):

1. `1-plan-and-answer.png`: the plan ticked off, the steps, and the pinned answer card with its "Checked" line.
2. `2-question-with-buttons.png`: the AI asking a question with buttons.
3. `3-dark.png`: the same run in dark mode.

Title (pick one):

1. GeoSmart 3.0: free, open-source AI assistant inside GeoGebra Classic 6, now with plans, exact maths and Prove
2. Free add-on for GeoGebra Classic 6: an AI assistant that plans, checks its answers and uses the Prove commands (GeoSmart 3.0)
3. Update: GeoSmart 3.0, the open-source AI add-on for GeoGebra Classic 6 (unofficial)

Body:

Hi all. A while ago I made GeoSmart, a free, open-source add-on that puts an AI assistant inside the GeoGebra Classic 6 desktop app on macOS and Windows. Version 3.0 is out, and it is a big enough change that I thought an update could be useful here. It is unofficial and not affiliated with GeoGebra.

The short version: you right-click an object or press a shortcut, ask in plain language, and the AI works on your actual construction with GeoGebra's own commands, CAS and API.

What is new in 3.0, from a GeoGebra user's point of view:

- It makes a visible plan for bigger tasks and ticks off the steps, so you can see what it is doing to your construction.
- It builds in one batch that rolls back if a step fails, so a failed attempt does not leave half a construction behind.
- Named checkpoints, and a diff of what changed in the construction.
- It can use GeoGebra's Prove commands to check a geometric statement, and it tells you when the prover cannot decide.
- It can query objects and the dependency graph, which helps with "why does this point move when I drag that one?"
- High-resolution export of any view, spreadsheet tables, perspectives, animation and scripted objects.
- A sandboxed compute tool for exact and high-precision maths (big integers, rationals, linear algebra, number theory, numeric methods). It runs on your own computer with no file or network access.
- It checks its own answers and says how (for example "Checked numerically at 200 points"). The final answer is pinned as a card.
- If your request is ambiguous, it asks you a question with buttons.
- It knows what you select and change on the canvas. It can wait for you to drag something, and it can point at objects while it explains.
- The panel, the quick-ask palette and the settings are reworked, in English and Norwegian.

What stays the same:

- Free and MIT licensed. No account with me, and no GeoSmart server.
- You use your ChatGPT plan (the official "Sign in with ChatGPT"), or your own Claude, OpenAI or Gemini API key. Keys stay encrypted on your computer.
- Everything the AI changed in a reply undoes in one click, and there is a read-only mode if you only want explanations.

Setup is one command: `curl -fsSL https://gs.lou15.com | bash` on a Mac, `irm https://gs.lou15.com | iex` in PowerShell on Windows. It backs up GeoGebra's original files, and there is an uninstall command. After a GeoGebra update you run it again.

Honest caveats:

- The AI can still be wrong. The checks help, but please verify anything that matters.
- The Windows build is tested on GeoGebra's real Windows files on a Mac, not yet on a real Windows PC. Feedback from Windows users would be very welcome.
- It only works with the Classic 6 desktop app, not the web app and not the Microsoft Store version.

Site: https://gs.lou15.com
Source: https://github.com/Louistuis/geosmart

Again, this is unofficial and not affiliated with GeoGebra. I am happy to answer questions, and I would like to hear which GeoGebra tasks it handles badly.
