# Presentation: a clear picture

Blocks: `ggb` = lines for run_commands, `api` = ggb_api method calls (`ggb:` lines are set-up through run_commands; `wait:` is a pause in ms). After `→ =` is the exact string the app returned.

## Rules
- Frame the view on what matters: `ZoomIn(xmin, ymin, xmax, ymax)` sets the window at once. Leave about 10% margin around the interesting points (roots, extrema, intersections). Many commands without an interval (`Extremum(sin(x))`) only see the visible window.
- `ZoomIn(factor)` and `ZoomIn(factor, point)` zoom with an animation: the window changes about a second later. `ZoomIn(2, (0, 0))` halves the visible width.
- Hide helpers instead of deleting them: `SetVisibleInView(obj, 1, false)`. Keep only what the answer is about.
- One colour per idea: the main function dark blue, a second function red or orange, special points black, shaded areas in the function's colour with `SetFilling(obj, 0.25)`.
- Labels: `ShowLabel(obj, true|false)`, `SetCaption(obj, "Maximum")`; API `setLabelStyle(name, 0..3)` (0 name, 1 name + value, 2 value, 3 caption). Style 3 shows nothing until a caption is set.
- Lines: thickness 5 to 7 on screen (`SetLineThickness`, 1 to 13), dashed `SetLineStyle(obj, 1)` for asymptotes and helpers; points size 4 to 5.
- Colours: `SetColor(obj, "Blue")`, `"#336699"`, or three numbers 0..1. The API `setColor` takes 0..255.
- Axes and grid: API `setAxesVisible(true, true)`, `setGridVisible(false)`. For round circles use equal x and y ranges per pixel, or API `setCoordSystem(xmin, xmax, ymin, ymax)`.
- Rounding: 2 decimals by default; API `setRounding("4")`, `"4s"` = 4 significant digits. A new construction goes back to 2.
- Text on the drawing: `Text("...", (x, y))`; LaTeX formulas: see scripting.
- Take a look before you say it is done (the look tool), then fix overlaps.

## Recipes
Clean function picture:
```ggb
f(x) = x^3 - 3x
g(x) = 2 - x
E = Extremum(f)  → = E_{1} = (-1, 2); E_{2} = (1, -2)
S = Intersect(f, g)  → = S = (1.77, 0.23)
SetColor(f, "Blue")
SetColor(g, "Orange")
SetLineThickness(f, 6)
SetLineStyle(g, 1)
SetCaption(E_1, "Maximum")
SetPointSize(S, 5)
SetFilling(f, 0.25)
ZoomIn(-3, -4, 4, 4)
```
The same through the API:
```api
ggb: f(x) = x^2
setLabelStyle("f", 3)
getLabelStyle("f")  → = 3
setCaption("f", "parabel")
getCaption("f")  → = parabel
setLineThickness("f", 6)
getLineThickness("f")  → = 6
setCoordSystem(-5, 5, -2, 8)
setAxesVisible(true, true)
setGridVisible(false)
ggb: s = sqrt(2)
getValueString("s")  → = s = 1.41
setRounding("5")
getValueString("s")  → = s = 1.41421
setRounding("2")
```
Animated zoom, read back a second later:
```api
ggb: ZoomIn(-4, -1, 4, 7)
ggb: ZoomIn(2, (0, 0))
wait: 1500
ggb: xr = x(Corner(2)) - x(Corner(1))
getValue("xr")  → about 4: the width was 8
```

## Traps
- `SetColor(obj, 0, 128, 255)` is not 0..255: every value above 1 counts as 1, so it gives cyan (#00FFFF).
- `SetLineThickness` above 13 is clamped.
- Text placed with typed coordinates stays put when the view changes; attach it to a point (`Text("...", A + (0.2, 0.2))`) to follow the object.
