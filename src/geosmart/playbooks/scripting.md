# Scripting and interactivity

Blocks: `ggb` = lines for run_commands, `api` = ggbApplet method calls for the ggb_api tool. `(silent)` marks commands that work but report nothing.

## Rules
- Sliders: `a = Slider(min, max, step)`; animate with `StartAnimation(a)` / `StartAnimation(a, false)`; speed and repeat via the API (`setAnimating`, `startAnimation`).
- Controls: `Checkbox()` (boolean), `Button("Caption")`, `InputBox(f)` (edits object f). Checkbox state is a boolean object; use it as a condition.
- Show an object only when a condition holds: API `setVisible` is static; dynamic visibility is the condition-to-show-object, set with `SetConditionToShowObject(obj, condition)`.
- Dynamic colour: `SetDynamicColor(obj, red, green, blue)` with expressions in 0..1, e.g. `SetDynamicColor(c, a/5, 0, 1 - a/5)`.
- Static style: `SetColor(obj, "Red")` or `SetColor(obj, r, g, b)` (0..1), `SetLineThickness(obj, 1..13)`, `SetLineStyle(obj, 0..4)`, `SetPointSize(obj, 1..9)`, `SetFilling(obj, 0..1)`, `SetCaption(obj, "text")`, `ShowLabel(obj, true)`.
- Values: `SetValue(obj, value)`, `SetCoords(P, x, y)`, `UpdateConstruction()`.
- Scripts on objects: no command attaches a script to an object. When the user wants one, give them the GGBScript lines and say where to paste them (Object properties, Scripting tab, On click or On update).
- Live text: `Text("x = " + x(A))`; LaTeX with live values: `FormulaText(f)` or `Text("\\frac{a}{2} = " + (a/2), (1, 1), true, true)` (last two: substitute vars, LaTeX).
- Scripting commands return false from evalCommand even when they work; verify with the API (`getColor`, `getValue`, `getVisible`).

## Recipes
Slider, conditional visibility, dynamic colour:
```ggb
a = Slider(0, 5, 0.1)
c = Circle((0, 0), a)
show = Checkbox()  → =
SetConditionToShowObject(c, show)  → (silent)
SetDynamicColor(c, a / 5, 0, 1 - a / 5)  → (silent)
SetValue(a, 3)  → (silent)
SetColor(c, "Red")  → (silent)
SetLineThickness(c, 7)  → (silent)
SetCaption(c, "radius a")  → (silent)
```
Live text:
```ggb
A = (2, 3)
t = Text("x = " + x(A))  → =
f(x) = x^2 - 1
F = FormulaText(f)  → =
```
Check styles through the API:
```api
ggb: P = (1, 2)
ggb: SetColor(P, "Red")
getColor("P")  → =
setColor("P", 0, 0, 255)
getColor("P")  → =
setVisible("P", false)
getVisible("P")  → =
getValueString("P")  → =
```
Animation:
```api
ggb: a = Slider(0, 10, 1)
setAnimating("a", true)
startAnimation()
isAnimationRunning()  → =
stopAnimation()
isAnimationRunning()  → =
```

## Traps
- `SetColor` and friends return false from evalCommand even when they work; do not retry them blindly.
- `SetValue` on a dependent object does nothing; only free objects take values.
- Names in API methods are strings: `getColor("P")`, not `getColor(P)`.
- `Checkbox()` with no list makes a free boolean; `Checkbox({c})` ties visibility of c to it.
