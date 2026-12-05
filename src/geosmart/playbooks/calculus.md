# Calculus and analysis

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call (`ggb:` lines are set-up through run_commands). After `→ =` is the exact string the app returned.

## Rules
- Define the function once with run_commands (`f(x) = ...`) so it is drawn, make the special points as named objects, and take exact values from the cas tool.
- Polynomials: `Extremum(f)`, `InflectionPoint(f)`, `Root(f)` return every point (named E_{1}, E_{2}, ... when you write `E = Extremum(f)`).
- Other functions: use an interval. `Extremum(f, a, b)` (one extremum inside), `Roots(f, a, b)` (all roots), `Root(f, a, b)`, `Root(f, start)`, `Max(f, a, b)`, `Min(f, a, b)`. `Extremum(f)` alone searches only the visible window, and `InflectionPoint(f)` alone does nothing.
- Exact extrema: cas `Solve(f'(x) = 0)`, the sign of `f''` at each solution, then `f(x0)`. Inflection points: cas `Solve(f''(x) = 0)` and check that f'' changes sign.
- `Asymptote(f)` returns a list of lines (vertical, horizontal, oblique). Confirm with cas `Limit` at infinity and one-sided limits at the poles.
- Tangent at x = a: `Tangent(a, f)`; slope `Slope(t)` or `f'(a)`. Normal: `PerpendicularLine(point, tangent)`.
- `Integral(f, a, b)` is the signed area and shades it. `IntegralBetween(f, g, a, b)` is the integral of f − g. Where curves cross inside [a, b], split at the intersections or integrate `abs(f(x) - g(x))`.
- Volume about the x-axis: `pi Integral(f(x)^2, a, b)`; about the y-axis (shells): `2 pi Integral(x f(x), a, b)`. Draw the solid with `Surface(f, 2 pi)` (vectors-3d).
- Arc length `Length(f, a, b)`. Riemann sums `LowerSum`, `UpperSum`, `TrapezoidalSum(f, a, b, n)`, `RectangleSum(f, a, b, n, d)` with d from 0 (left) to 1 (right).
- Series, improper integrals, limits: cas tool with `infinity`. Divergence shows as `∞`, `-∞` or `?`. Use `exp(x)` in the cas tool, not `e^x`.

## Recipes
Polynomial, all special points:
```ggb
f(x) = x^3 - 3x^2 - 9x + 5
E = Extremum(f)  → = E_{1} = (-1, 10); E_{2} = (3, -22)
W = InflectionPoint(f)  → = W = (1, -6)
N = Root(f)  → = N_{1} = (-2.18, 0); N_{2} = (0.49, 0); N_{3} = (4.69, 0)
f'(x)  → = f'(x) = 3x² - 6x - 9
f''(x)  → = f''(x) = 6x - 6
t = Tangent(2, f)  → = t: y = -9x + 1
m = Slope(t)  → = m = -9
s = f'(2)  → = s = -9
```
Other functions, interval forms:
```ggb
g(x) = x exp(-x)
E = Extremum(g, 0, 3)  → = E = (1, 0.37)
h(x) = sin(x) - 0.5
R = Roots(h, 0, 2 pi)  → = R_{1} = (0.52, 0); R_{2} = (2.62, 0)
r = Root(cos(x) - x, 0, 1)  → = r = (0.74, 0)
M = Max(g, 0, 3)  → = M = (1, 0.37)
m = Min(g, 1, 4)  → = m = (4, 0.07)
```
The same extremum exactly:
```cas
ggb: g(x) = x exp(-x)
Solve(g'(x) = 0)  → = {x = 1}
g''(1)  → = -1 / ℯ
g(1)  → = 1 / ℯ
Solve(g''(x) = 0)  → = {x = 2}
Limit(g, infinity)  → = 0
```
Asymptotes:
```ggb
h(x) = (x^2 + 1) / (x - 1)
asy = Asymptote(h)  → = asy = {y = x + 1, x = 1}
```
```cas
Limit((x^2 + 1)/(x - 1) - (x + 1), infinity)  → = 0
LimitAbove((x^2 + 1)/(x - 1), 1)  → = ∞
LimitBelow((x^2 + 1)/(x - 1), 1)  → = -∞
```
Area between curves:
```ggb
f(x) = 4 - x^2
g(x) = x + 2
S = Intersect(f, g)  → = S_{1} = (-2, 0); S_{2} = (1, 3)
A = IntegralBetween(f, g, -2, 1)  → = A = 4.5
B = Integral(f, -2, 2)  → = B = 10.67
C = Integral(abs(f(x) - g(x)), -2, 2)  → = C = 6.33
```
```cas
ggb: f(x) = 4 - x^2
ggb: g(x) = x + 2
Solve(f(x) = g(x))  → = {x = -2, x = 1}
IntegralBetween(f, g, -2, 1)  → = 9 / 2
Integral(f(x) - g(x), x, -2, 1)  → = 9 / 2
```
Volume of revolution and arc length:
```ggb
f(x) = sqrt(x)
V = pi Integral(f(x)^2, 0, 4)  → = V = 25.13
W = 2 pi Integral(x f(x), 0, 4)  → = W = 80.42
L = Length(f, 0, 4)  → = L = 4.65
```
```cas
pi Integral(sqrt(x)^2, x, 0, 4)  → = 8π
2 pi Integral(x sqrt(x), x, 0, 4)  → = 128 / 5 π
```
Riemann sums:
```ggb
f(x) = x^2
lo = LowerSum(f, 0, 2, 8)  → = lo = 2.19
up = UpperSum(f, 0, 2, 8)  → = up = 3.19
tr = TrapezoidalSum(f, 0, 2, 8)  → = tr = 2.69
mi = RectangleSum(f, 0, 2, 8, 0.5)  → = mi = 2.66
```
Improper integrals, series, limits, Taylor:
```cas
Integral(1/x^2, x, 1, infinity)  → = 1
Integral(1/x, x, 1, infinity)  → = ∞
Integral(1/sqrt(x), x, 0, 1)  → = 2
Integral(exp(-x^2), x, -infinity, infinity)  → = sqrt(π)
Sum(1/2^k, k, 0, infinity)  → = 2
Sum(1/k!, k, 0, infinity)  → = ℯ
Sum((-1)^(k + 1)/k, k, 1, infinity)  → = ln(2)
Sum(1/k, k, 1, infinity)  → = ∞
Limit((x^2 - 1)/(x - 1), 1)  → = 2
Limit((exp(x) - 1 - x)/x^2, 0)  → = 1 / 2
LimitAbove(x ln(x), 0)  → = 0
TaylorPolynomial(ln(1 + x), 0, 5)  → = x - 1 / 2 x² + 1 / 3 x³ - 1 / 4 x⁴ + 1 / 5 x⁵
TaylorPolynomial(exp(x), x, 1, 3)  → = ℯ + ℯ (x - 1) + ℯ / 2 (x - 1)² + ℯ / 6 (x - 1)³
ImplicitDerivative(x^2 + y^2 - 25)  → = (-x) / y
```

## Traps
```ggb-trap
I = InflectionPoint(sin(x))  → not a polynomial: answers true, creates nothing
```
Wrong or view-dependent, with no warning:
```ggb
v = Integral(1 / x, -1, 1)  → = v = 0
E = Extremum(sin(x))  → six points, x from -7.85 to 7.85: only the visible window
```
- `Integral(1/x, -1, 1)` diverges (pole at 0) but run_commands answers 0. Check for poles inside [a, b] first (cas `Solve(denominator = 0)`), then use cas `Integral` with the limits.
- `Extremum(f, a, b)` finds one extremum; scan several intervals or solve `f'(x) = 0` in the cas tool for all of them.
- `Root(f, start)` returns the root the iteration lands on. `Roots(f, a, b)` can miss double roots where the graph only touches the axis.
- `Integral(f, a, b)` and `IntegralBetween(f, g, a, b)` are signed: area below the axis (or with f under g) counts negative.
- run_commands shows decimals (`Extremum(g, 0, 3)` gives `(1, 0.37)`); quote exact values from the cas tool.
