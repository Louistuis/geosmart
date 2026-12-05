# Scripting and interactivity

Blocks: `ggb` = lines for run_commands, `api` = ggb_api method calls (`ggb:` lines are set-up through run_commands). After `→ =` is the exact string the app returned.

## Rules
- Scripting commands (SetValue, SetColor, SetCaption, ShowLabel, ZoomIn, StartAnimation...) create no object and evalCommand answers false even when they work. run_commands counts a changed construction as success. Verify with the API (`getColor`, `getValue`, `getVisible`, `getLabelVisible`) instead of resending.
- Sliders: `a = Slider(min, max, step)`. Animate with `StartAnimation(a)`, stop all with `StartAnimation(false)`; API `setAnimating`, `startAnimation`, `stopAnimation`, `isAnimationRunning`.
- Controls: `Checkbox()` makes a free boolean (true); `Checkbox({c})` also makes the listed objects visible only while it is ticked. `Button("Caption")`, `InputBox(a)` (a box that edits a).
- Visible only while a condition holds: `SetConditionToShowObject(obj, condition)`. API `setVisible` is static.
- Dynamic colour: `SetDynamicColor(obj, red, green, blue)`, each an expression from 0 to 1: `SetDynamicColor(c, a / 5, 0, 1 - a / 5)`.
- Static style: `SetColor(obj, "Red")`, `SetColor(obj, "#336699")` or `SetColor(obj, r, g, b)` with 0..1 (values above 1 count as 1). The API `setColor(name, r, g, b)` takes 0..255. `SetLineThickness(obj, 1..13)`, `SetLineStyle(obj, 0..4)`, `SetPointSize(obj, 1..9)`, `SetFilling(obj, 0..1)`, `SetCaption(obj, "text")`, `ShowLabel(obj, true|false)`.
- Values: `SetValue(obj, value)` works only on free objects; on a dependent object it does nothing. `SetCoords(P, x, y)` moves a free point or a point on a path.
- Scripts on objects (On click, On update): use the set_script tool when it is offered. Otherwise give the GGBScript lines and say where to paste them (Object properties, Scripting tab).
- Live text: `Text("x = " + x(A))`. LaTeX with live values: `FormulaText(f)`, or `Text("\frac{a}{2} = " + (a/2), (1, 1), true, true)` (point, substitute values, LaTeX). Inside the command one backslash: `\frac`. In the JSON of a tool call that is written `\\frac`; a double backslash inside the GeoGebra string stays double and breaks the LaTeX.
- API names are strings: `getColor("P")`, not `getColor(P)`.

## Recipes
Slider, conditional visibility, dynamic colour:
```ggb
a = Slider(0, 5, 0.1)
c = Circle((0, 0), a)
show = Checkbox()  → = show = true
SetConditionToShowObject(c, show)
SetDynamicColor(c, a / 5, 0, 1 - a / 5)
SetValue(a, 3)
SetLineThickness(c, 7)
SetCaption(c, "radius a")
cb = Checkbox({c})  → = cb = true
bt = Button("Reset")  → = bt
ib = InputBox(a)  → = 3
```
Live text and LaTeX:
```ggb
A = (2, 3)
t = Text("x = " + x(A))  → = x = 2
f(x) = x^2 - 1
F = FormulaText(f)  → = x^{2} - 1
a = 3
t1 = Text("\frac{a}{2} = " + (a/2), (1, 1), true, true)  → = \frac{a}{2} = 1.5
```
Colours, labels, values through the API:
```api
ggb: P = (1, 2)
ggb: SetColor(P, "Red")
getColor("P")  → = #FF0000
ggb: SetColor(P, 0, 0.5, 1)
getColor("P")  → = #007FFF
ggb: SetColor(P, 0, 128, 255)
getColor("P")  → = #00FFFF
ggb: SetColor(P, "#336699")
getColor("P")  → = #336699
setColor("P", 0, 0, 255)
getColor("P")  → = #0000FF
setVisible("P", false)
getVisible("P")  → = false
ggb: ShowLabel(P, false)
getLabelVisible("P")  → = false
ggb: SetCoords(P, 4, 5)
getValueString("P")  → = P = (4, 5)
```
Animation:
```api
ggb: a = Slider(0, 10, 1)
ggb: StartAnimation(a)
isAnimationRunning()  → = true
ggb: StartAnimation(false)
isAnimationRunning()  → = false
setAnimating("a", true)
startAnimation()
isAnimationRunning()  → = true
stopAnimation()
isAnimationRunning()  → = false
```

## Traps
```ggb-trap
ggb: a = 1
ggb: b = 2a
SetValue(b, 5)  → b is dependent: nothing changes
```
- Do not resend a scripting command because evalCommand said false; read the result through the API.
- `Text("\\frac...")` written with two backslashes inside the GeoGebra command shows `\\frac`, which LaTeX reads as a line break.
