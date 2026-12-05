# Functions and modelling

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- Parameters are sliders: `a = Slider(-5, 5, 0.1)` or just `a = 2` (a free number; the user can show it as a slider). Define the model with them: `f(x) = a x^2 + b x + c`.
- Piecewise: `If(x < 0, -x, x^2)`; three pieces nest: `If(x < 0, 0, x < 2, x, 2)`. Restrict a graph to an interval: `Function(f, 0, 5)` or `If(0 <= x <= 5, f(x))`.
- Implicit curves: type the equation, `x^2 + y^2 = 25`, `x^3 + y^3 = 6x y`.
- Parametric: `Curve(cos(t), sin(2t), t, 0, 2 pi)`. Polar: `Curve(r(t) cos(t), r(t) sin(t), t, 0, 2 pi)` or `r = 1 + cos(θ)` typed directly.
- Modelling from data: put the points in a list, then a Fit command (see probability-statistics). For a model with a known form use `Fit(points, a function with sliders)`, which tunes the slider values: `Fit(pts, a exp(b x))` needs `a` and `b` defined first.
- Inverse function: `Inverse(f)` (numeric graph); exact form via cas `Solve(y = f(x), x)`.
- Composition: `f(g(x))`. Transformations of graphs: `f(x - h) + k`, `a f(b x)`.
- Read a model: values `f(3)`, solving `f(x) = 10` with `Intersect(f, y = 10)` or cas `NSolve(f(x) = 10)`, growth rate `f'(x)`.

## Recipes
Sliders and a family of curves:
```ggb
a = Slider(-5, 5, 0.1)
b = 1
c = -2
f(x) = a x^2 + b x + c  → =
SetValue(a, 2)  → (silent)
f(1)  → =
```
Piecewise and restricted:
```ggb
g(x) = If(x < 0, -x, x^2)  → =
g(-3)  → =
h(x) = If(x < 0, 0, x < 2, x, 2)  → =
h(5)  → =
k = Function(x^2, 0, 3)  → =
```
Implicit, parametric, polar:
```ggb
c1: x^2 + y^2 = 25  → =
c2: x^3 + y^3 = 6x y  → =
p = Curve(cos(t), sin(2t), t, 0, 2 pi)  → =
q = Curve((1 + cos(t)) cos(t), (1 + cos(t)) sin(t), t, 0, 2 pi)  → =
```
Model from data with Fit and a chosen form:
```ggb
pts = {(0, 3), (1, 4.4), (2, 6.7), (3, 9.9), (4, 14.8)}
a = 1
b = 0.1
m = Fit(pts, a exp(b x))  → =
FitGrowth(pts)  → =
```
Solve a model equation:
```ggb
f(x) = 200 / (1 + 9 exp(-0.5x))
S = Intersect(f, y = 100)  → =
```
```cas
ggb: f(x) = 200 / (1 + 9 exp(-0.5x))
Solve(f(x) = 100, x)  → =
Inverse(2x + 3)  → =
```

## Traps
- `If(x < 0, -x, x^2)` works; `If[...]` square brackets are old syntax: avoid.
- `Fit(pts, f)` needs the parameters to exist as numbers first, otherwise they become new undefined names.
- `c: x^2 + y^2 = 25` names a conic; `c(x) = ...` would be a function.
- An implicit equation that is a function of x (`y = x^2`) becomes a function, not a curve.
