# Calculus and analysis

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool (`ggb:` lines are set-up through run_commands). `→ =` shows the exact string returned.

## Rules
- Define the function once with run_commands (`f(x) = ...`) so it is drawn, then make the special points as objects and get exact values from the cas tool.
- Polynomials: `Extremum(f)`, `InflectionPoint(f)`, `Root(f)` return every point.
- Any other function needs an interval or a start: `Extremum(f, a, b)` (one extremum inside the open interval), `Roots(f, a, b)` (all roots in the interval), `Root(f, start)`, `Root(f, a, b)`, `Max(f, a, b)`, `Min(f, a, b)`.
- Exact extrema of any function: cas `Solve(f'(x) = 0)`, then the sign of `f''` at each solution, then `f(x0)`. Inflection: cas `Solve(f''(x) = 0)` and check that `f''` changes sign.
- `Asymptote(f)` returns a list of lines (vertical, horizontal, oblique). Confirm with cas `Limit(f, infinity)` and one-sided limits at the poles.
- Tangent at x = a: `Tangent(a, f)`. Its slope: `Slope(t)` or `f'(a)`. Normal: `PerpendicularLine(Point, tangent)`.
- Area: `Integral(f, a, b)` is the signed area and shades it. `IntegralBetween(f, g, a, b)` is the integral of f − g (positive where f is on top). When the curves cross inside [a, b], split at the intersections or integrate `abs(f(x) - g(x))`.
- Volume of revolution about the x-axis: `pi Integral(f(x)^2, a, b)`. About the y-axis (shells): `2 pi Integral(x f(x), a, b)`. Draw it with `Surface(f, 2 pi)` (see vectors-3d).
- Arc length: `Length(f, a, b)`.
- Riemann sums: `LowerSum`, `UpperSum`, `LeftSum`, `TrapezoidalSum(f, a, b, n)`, `RectangleSum(f, a, b, n, d)` with d from 0 (left) to 1 (right).
- Series, improper integrals and limits: cas tool with `infinity`. A divergent result comes back as `∞`, `-∞` or `?`.

## Recipes
Polynomial, all special points:
```ggb
f(x) = x^3 - 3x^2 - 9x + 5
Extremum(f)  → =
InflectionPoint(f)  → =
Root(f)  → =
f'(x)  → =
Derivative(f, 2)  → =
t = Tangent(2, f)  → =
Slope(t)  → =
f'(2)  → =
```
Non-polynomial, interval forms:
```ggb
g(x) = x exp(-x)
E = Extremum(g, 0, 3)  → =
h(x) = sin(x) - 0.5
R = Roots(h, 0, 2 pi)  → =
r = Root(cos(x) - x, 0, 1)  → =
M = Max(g, 0, 3)  → =
m = Min(g, 1, 4)  → =
```
The same extremum exactly:
```cas
ggb: g(x) = x exp(-x)
Solve(g'(x) = 0)  → =
g''(1)  → =
g(1)  → =
Solve(g''(x) = 0)  → =
Limit(g, infinity)  → =
```
Asymptotes:
```ggb
h(x) = (x^2 + 1) / (x - 1)
Asymptote(h)  → =
```
```cas
Limit((x^2 + 1)/(x - 1) - (x + 1), infinity)  → =
LimitAbove((x^2 + 1)/(x - 1), 1)  → =
LimitBelow((x^2 + 1)/(x - 1), 1)  → =
```
Area between curves:
```ggb
f(x) = 4 - x^2
g(x) = x + 2
S = Intersect(f, g)  → =
A = IntegralBetween(f, g, -2, 1)  → =
B = Integral(f, -2, 2)  → =
C = Integral(abs(f(x) - g(x)), -2, 2)  → =
```
```cas
ggb: f(x) = 4 - x^2
ggb: g(x) = x + 2
Solve(f(x) = g(x))  → =
IntegralBetween(f, g, -2, 1)  → =
Integral(f(x) - g(x), x, -2, 1)  → =
```
Volume of revolution and arc length:
```ggb
f(x) = sqrt(x)
V = pi Integral(f(x)^2, 0, 4)  → =
W = 2 pi Integral(x f(x), 0, 4)  → =
L = Length(f, 0, 4)  → =
```
```cas
pi * Integral(sqrt(x)^2, x, 0, 4)  → =
2 pi * Integral(x sqrt(x), x, 0, 4)  → =
```
Riemann sums:
```ggb
f(x) = x^2
LowerSum(f, 0, 2, 8)  → =
UpperSum(f, 0, 2, 8)  → =
TrapezoidalSum(f, 0, 2, 8)  → =
RectangleSum(f, 0, 2, 8, 0.5)  → =
```
Improper integrals, series, limits, Taylor:
```cas
Integral(1/x^2, x, 1, infinity)  → =
Integral(1/x, x, 1, infinity)  → =
Integral(1/sqrt(x), x, 0, 1)  → =
Integral(e^(-x^2), x, -infinity, infinity)  → =
Sum(1/2^k, k, 0, infinity)  → =
Sum(1/k!, k, 0, infinity)  → =
Sum((-1)^(k + 1)/k, k, 1, infinity)  → =
Sum(1/k, k, 1, infinity)  → =
Limit((x^2 - 1)/(x - 1), 1)  → =
Limit((e^x - 1 - x)/x^2, 0)  → =
LimitAbove(x ln(x), 0)  → =
TaylorPolynomial(ln(1 + x), 0, 5)  → =
TaylorPolynomial(e^x, x, 1, 3)  → =
ImplicitDerivative(x^2 + y^2 - 25)  → =
```

## Traps
These fail or come back undefined:
```ggb-trap
Extremum(x exp(-x))  → not a polynomial: give an interval
InflectionPoint(sin(x))  → polynomial only
Integral(1 / x, -1, 1)  → pole inside the interval
```
- `Extremum(f, a, b)` finds one extremum; scan several intervals or solve `f'(x) = 0` in the cas tool for all of them.
- `Root(f, start)` returns the root the iteration lands on, not necessarily the nearest one. `Roots(f, a, b)` can miss roots where the graph only touches the axis.
- `Integral(f, a, b)` is signed: area below the axis counts negative. Area in the geometric sense needs `abs` or a split at the roots.
- `IntegralBetween(f, g, a, b)` with f below g is negative.
- Names: after `f(x) = ...` do not create a number or point called `f`.
- The Algebra view shows decimals (`Extremum` gives `(1, 0.37)`); quote exact values from the cas tool.
