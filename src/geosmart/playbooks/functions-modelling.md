# Functions and modelling

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call (`ggb:` lines are set-up through run_commands). After `→ =` is the exact string the app returned.

## Rules
- Parameters: `a = Slider(-5, 5, 0.1)` (starts at 0; set it with `SetValue(a, 2)`) or a plain number `a = 2`. Define the model with them: `f(x) = a x^2 + b x + c`; f follows every change.
- Piecewise: `If(x < 0, -x, x^2)`; three pieces `If(x < 0, 0, x < 2, x, 2)`. Restrict to an interval: `Function(f, 0, 3)` (stored as `If(0 ≤ x ≤ 3, ...)`), undefined outside.
- Implicit curves: type the equation with a name, `c1: x^2 + y^2 = 25`. Parametric: `Curve(cos(t), sin(2t), t, 0, 2 pi)`. Polar: `pc: r = 1 + cos(θ)` (always give it a name; it is stored as a curve).
- Data: put the points in a list, then a Fit command (see probability-statistics). Your own model form: define its parameters as numbers first (they are the start values), then `Fit(pts, a exp(b x))`.
- Inverse function: `Invert(f)` gives the formula when GeoGebra finds one (`Invert(2x + 3)` → `(x - 3) / 2`), `NInvert(f)` a numeric inverse. In the cas tool: `Solve(y = f(x), x)`. There is no `Inverse` command.
- Composition `f(g(x))`; graph transformations `f(x - h) + k`, `a f(b x)`.
- Read a model: values `f(3)`; when does f reach 100: `Intersect(f, y = 100, start point)`, `Intersect(f, y = 100, a, b)`, `Root(f(x) - 100, a, b)` or cas `Solve(f(x) = 100, x)`; growth rate `f'(x)`.
- `Intersect` of a non-polynomial function with a line needs a start point or an interval; without one it is `(?, ?)` even when the intersection is on screen.

## Recipes
Sliders and a family of curves:
```ggb
a = Slider(-5, 5, 0.1)  → = a = 0
b = 1
c = -2
f(x) = a x^2 + b x + c  → = f(x) = x - 2
SetValue(a, 2)
f1 = f(1)  → = f1 = 1
```
Piecewise and restricted:
```ggb
g(x) = If(x < 0, -x, x^2)  → = g(x) = If(x < 0, -x, x²)
g1 = g(-3)  → = g1 = 3
h(x) = If(x < 0, 0, x < 2, x, 2)  → = h(x) = If(x < 0, 0, x < 2, x, 2)
h1 = h(5)  → = h1 = 2
k = Function(x^2, 0, 3)  → = k(x) = If(0 ≤ x ≤ 3, x²)
```
Implicit, parametric, polar:
```ggb
c1: x^2 + y^2 = 25  → = c1: x² + y² = 25
c2: x^3 + y^3 = 6x y  → = c2: x³ + y³ = 6x y
p = Curve(cos(t), sin(2t), t, 0, 2 pi)  → = p:(cos(t), sin(2t))
pc: r = 1 + cos(θ)  → = pc:(cos(θ) (1 + cos(θ)), sin(θ) (1 + cos(θ)))
```
Model from data, your form and a built-in one:
```ggb
pts = {(0, 3), (1, 4.4), (2, 6.7), (3, 9.9), (4, 14.8)}
a = 1
b = 0.1
m = Fit(pts, a exp(b x))  → = m(x) = 2.98ℯ^(0.4x)
gr = FitGrowth(pts)  → = gr(x) = 2.98 * 1.49^x
```
Inverse functions:
```ggb
f(x) = 2x + 3
g = Invert(f)  → = g(x) = (x - 3) / 2
h = NInvert(f)  → = h(x) = NInvert(f)
k = Invert(exp(x))  → = k(x) = ln(x)
```
```cas
Solve(y = 2x + 3, x)  → = {x = 1 / 2 y - 3 / 2}
```
Solve a model equation (logistic growth):
```ggb
f(x) = 200 / (1 + 9 exp(-0.5x))
S1 = Intersect(f, y = 100, (4, 100))  → = S1 = (4.39, 100)
S2 = Intersect(f, y = 100, 0, 10)  → = S2 = (4.39, 100)
r = Root(f(x) - 100, 0, 10)  → = r = (4.39, 0)
```
```cas
ggb: f(x) = 200 / (1 + 9 exp(-0.5x))
Solve(f(x) = 100, x)  → = {x = 2ln(9)}
f'(0)  → = 9
```

## Traps
```ggb-trap
ggb: f(x) = 200 / (1 + 9 exp(-0.5x))
S = Intersect(f, y = 100)  → non-polynomial without a start: (?, ?)
g = Inverse(f)  → no such command: Invert
ggb: k = Function(x^2, 0, 3)
k4 = k(4)  → outside [0, 3]: ?
```
- `If[...]` with square brackets is old syntax; use parentheses.
- `Fit(pts, a exp(b x))` needs `a` and `b` to exist as numbers before the call.
- `c: x^2 + y^2 = 25` names a conic; `c(x) = ...` would be a function.
