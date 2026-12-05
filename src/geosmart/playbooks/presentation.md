# Presentation: a clear picture

Blocks: `ggb` = lines for run_commands, `api` = ggbApplet method calls. `(silent)` marks commands that work but report nothing.

## Rules
- Frame the view on what matters: `ZoomIn(xmin, ymin, xmax, ymax)` (four arguments, 2D). Leave about 10% margin around the interesting points (roots, extrema, intersections).
- Hide helpers instead of deleting them: `SetVisibleInView(obj, 1, false)`. Keep only the objects the answer is about.
- One colour per idea: the main function dark blue, a second function red or orange, special points black, shaded areas the function colour with filling 0.25.
- Labels: `ShowLabel(obj, true)`, captions `SetCaption(obj, "Maximum")`; label mode via API `setLabelStyle(name, 0..3)` (0 name, 1 name + value, 2 value, 3 caption).
- Thickness 5 to 7 for curves on a screen; points size 4 to 5. Dashed (style 1) for asymptotes and helper lines.
- Axes and grid: API `setAxesVisible(true, true)`, `setGridVisible(false)`. Axis ratio for circles to look round: `ZoomIn` with equal ranges, or API `setCoordSystem(xmin, xmax, ymin, ymax)`.
- Degrees in angles; 2 decimals by default: API `setRounding("2")` changes it (`"4s"` = 4 significant digits).
- Text on the drawing: `Text("...", (x, y))`. Use LaTeX for formulas (see scripting).
- Take a look before you say it is done: the screenshot tool, then fix overlaps.

## Recipes
Clean function picture:
```ggb
f(x) = x^3 - 3x
g(x) = 2 - x
E = Extremum(f)  → =
S = Intersect(f, g)  → =
SetColor(f, "Blue")  → (silent)
SetColor(g, "Orange")  → (silent)
SetLineThickness(f, 6)  → (silent)
SetLineStyle(g, 1)  → (silent)
SetCaption(f, "f")  → (silent)
ShowLabel(f, true)  → (silent)
ZoomIn(-3, -4, 4, 4)  → (silent)
```
The same through the API:
```api
ggb: f(x) = x^2
setLabelStyle("f", 3)
setCaption("f", "parabel")
getCaption("f")  → =
setLineThickness("f", 6)
getLineThickness("f")  → =
setCoordSystem(-5, 5, -2, 8)
setAxesVisible(true, true)
setGridVisible(false)
setRounding("4")
```

## Traps
- `ZoomIn(factor)` zooms around the centre; four numbers set the window. Two-number form `ZoomIn(factor, point)` zooms about a point.
- `SetColor(obj, "Blue")` takes an English colour name or three numbers 0..1, not 0..255. The API `setColor` takes 0..255.
- `SetLineThickness` past 13 is clamped; tiny values disappear on export.
- Label style 3 (caption) shows nothing until a caption is set.
