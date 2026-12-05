# CAS: solving and symbolic algebra

Blocks: `cas` = one expression per cas call (`ggb:` lines are set-up sent through run_commands first). After `→ =` is the exact string the cas tool returned.

## Rules
- One expression per call, exact arithmetic, answer as a string. `?` means the CAS could not do it. `{}` means no solution, or that you solved for a letter that is not in the equation.
- Unknown commands are not errors: `Slove(x^2 = 4)` returns `Slove` and an unknown name comes back unchanged. Check that the answer is evaluated before you use it.
- `e` is a plain letter here: `Derivative(e^x)` returns `e^x ln(e)`. Write `exp(x)`. Answers show Euler's number as `ℯ` and the imaginary unit as `ί`.
- No state between calls. Define functions and numbers with run_commands (`f(x) = ...`, `a = 4`) and use them by name; the CAS sees every construction object.
- Give the unknown when it is not obvious: `Solve(a x^2 + b x + c = 0, x)`, `Solve(a t^2 = b, t)`.
- `Solve` returns equations `{x = 2, x = 3}`; `Solutions` returns values `{2, 3}`. Both are real-only; `CSolve`, `CSolutions` add complex roots.
- `NSolve(eq, x = start)` is numeric (13 digits) and returns the root it finds from the start. When no closed form exists, `Solve` itself may answer with decimals.
- Systems: `Solve({eq1, eq2}, {x, y})`. Inequalities: `Solve(x^2 - 3x > 4)`.
- Trig equations: `Solve(sin(x) = 1/2)` gives the general solution with an integer `k_{1}`; `Solve(sin(x) = 1/2, x, 0 < x < 2 pi)` gives only the solutions in the interval.
- Integrals and differential equations answer with constants `c_{1}`, `c_{2}`. GeoGebra keeps them (and `k_{1}`) as hidden sliders.
- Fractions stay exact; `Numeric(expr, digits)` converts at the end. `Assume(condition, expr)` evaluates under an assumption.
- `Substitute(expr, x, 3)` or `Substitute(expr, {x = 3, y = 1})`.
- Calculus: `Derivative(expr, var, n)`, `Integral(expr, var)`, `Integral(expr, var, a, b)`, `NIntegral(expr, x, a, b)` (the variable is required here), `Limit(expr, var, value)`, `LimitAbove`, `LimitBelow`, `TaylorPolynomial(expr, var, at, order)`, `Sum(expr, k, a, b)`, `Product`. Infinity is `infinity`.

## Recipes
Equations:
```cas
Solve(x^2 - 5x + 6 = 0)  → = {x = 2, x = 3}
Solutions(x^2 - 5x + 6 = 0)  → = {2, 3}
Solve(a x^2 + b x + c = 0, x)  → = {x = (-sqrt(-4 a c + b²) - b) / (2a), x = (sqrt(-4 a c + b²) - b) / (2a)}
Solve(x^2 + 1 = 0)  → = {}
CSolve(x^2 + 2x + 5 = 0)  → = {x = -1 + 2ί, x = -1 - 2ί}
Solve({x + y = 5, 2x - y = 1}, {x, y})  → = {{x = 2, y = 3}}
Solve({x^2 + y^2 = 25, y = x + 1}, {x, y})  → = {{x = 3, y = 4}, {x = -4, y = -3}}
Solve(x^2 - 3x > 4)  → = {x < -1, x > 4}
Solve(abs(x - 2) < 3)  → = {-1 < x < 5}
Solve(sin(x) = 1/2)  → = {x = 2k_{1} π + 1 / 6 π, x = 2k_{1} π + 5 / 6 π}
Solve(sin(x) = 1/2, x, 0 < x < 2 pi)  → = {x = π / 6, x = 5π / 6}
Solve(exp(2x) - 3exp(x) + 2 = 0)  → = {x = 0, x = ln(2)}
Solve(ln(x) + ln(x - 3) = ln(10))  → = {x = 5}
Solve(sqrt(x + 3) = x - 3)  → = {x = 6}
Solve(2^x = 10)  → = {x = (ln(2) + ln(5)) / ln(2)}
NSolve(cos(x) = x, x = 1)  → = {x = 0.7390851332152}
NSolutions(cos(x) = x, x = 1)  → = {0.7390851332152}
NSolve(x^5 - x - 1 = 0)  → = {x = 1.167303978261}
```
Rewriting:
```cas
Expand((2x - 3)^3)  → = 8x³ - 36x² + 54x - 27
Factor(x^4 - 16)  → = (x + 2) (x - 2) (x² + 4)
Factor(x^2 - 2)  → = x² - 2
IFactor(x^2 - 2)  → = (x - sqrt(2)) (x + sqrt(2))
CFactor(x^2 + 4)  → = (x + 2ί) (x - 2ί)
Simplify((x^2 - 9)/(x - 3))  → = x + 3
Simplify(sin(x)^2 + cos(x)^2)  → = 1
PartialFractions((3x + 5)/(x^2 + 3x + 2))  → = 2 / (x + 1) + 1 / (x + 2)
CompleteSquare(x^2 - 6x + 5)  → = (x - 3)² - 4
Division(x^3 - 2x + 1, x - 2)  → = {x² + 2x + 2, 5}
Substitute(x^2 + y, x, 3)  → = y + 9
Substitute(x^2 + y, {x = 3, y = 1})  → = 10
LeftSide(2x + 1 = 7)  → = 2x + 1
Coefficients(2x^3 - x + 4)  → = {2, 0, -1, 4}
GCD(x^2 - 1, x^2 - 2x + 1)  → = x - 1
TrigExpand(sin(2x))  → = 2cos(x) sin(x)
TrigCombine(sin(x) cos(x))  → = 1 / 2 sin(2x)
TrigSimplify(1 - sin(x)^2)  → = cos²(x)
Assume(x > 0, Simplify(sqrt(x^2)))  → = x
Assume(a > 0, Integral(exp(-a x), x, 0, infinity))  → = 1 / a
Numeric(pi, 30)  → = 3.14159265358979323846264338328
Rationalize(0.3125)  → = 5 / 16
```
Calculus:
```cas
Derivative(x^3 sin(x))  → = 3x² sin(x) + x³ cos(x)
Derivative(a x^3, x, 2)  → = 6a x
Derivative(x^2 y^3, y)  → = 3x² y²
Integral(x exp(x))  → = -ℯ^x + x ℯ^x + c_{1}
Integral(1/(x^2 + 1), x, 0, 1)  → = π / 4
Integral(sqrt(1 - x^2), -1, 1)  → = π / 2
Integral(t^2, t, 0, 3)  → = 9
NIntegral(exp(-x^2), x, 0, 1)  → = 0.7468241328124
Limit(sin(x)/x, 0)  → = 1
Limit((1 + 1/n)^n, n, infinity)  → = ℯ
LimitAbove(1/x, 0)  → = ∞
LimitBelow(1/x, 0)  → = -∞
TaylorPolynomial(cos(x), 0, 4)  → = 1 - 1 / 2 x² + 1 / 24 x⁴
Sum(k^2, k, 1, n)  → = 1 / 3 n³ + 1 / 2 n² + 1 / 6 n
Sum(1/k^2, k, 1, infinity)  → = 1 / 6 π²
Product(k, k, 1, 5)  → = 120
```
Objects from the construction:
```cas
ggb: f(x) = x^3 - 3x + 1
ggb: a = 4
Derivative(f)  → = 3x² - 3
Solve(f'(x) = 0)  → = {x = -1, x = 1}
f(2)  → = 3
Integral(f, 0, 2)  → = 0
Solve(f(x) = a)  → = {x = 2.103803402736}
```
Constants stay symbolic, call after call:
```cas
Integral(cos(x))  → = sin(x) + c_{1}
SolveODE(y' = 2y)  → = y = c_{1} ℯ^(2x)
Integral(x^2)  → = 1 / 3 x³ + c_{1}
Solve(cos(x) = 0)  → = {x = k_{1} π + 1 / 2 π}
```

## CAS against run_commands
- run_commands also knows `Solve`, `Solutions`, `NSolve`, `Factor`, `Expand`, `Simplify`, `Derivative`, `Integral`, `Limit`, `TaylorPolynomial`, `PartialFractions` in their one-variable forms. They create objects on the canvas; definite integrals and limits come out as decimals.
```ggb
s = Solve(x^2 - 2 = 0)  → = s = {x = -sqrt(2), x = sqrt(2)}
d = Derivative(x^3 sin(x))  → = d(x) = 3x² sin(x) + x³ cos(x)
ig = Integral(x^2)  → = ig(x) = 1 / 3 x³
l = Limit(sin(x) / x, 0)  → = l = 1
fa = Factor(x^2 - 5x + 6)  → = fa(x) = (x - 2) (x - 3)
```
- cas tool only: `Assume`, `Substitute`, `CSolve`, `CFactor`, `Eigenvalues`, `Eigenvectors`, `JordanDiagonalization`, `Rationalize`, forms with an explicit variable.
- run_commands only: geometry, `Extremum`, `Roots`, `Intersect`, `Fit*`, `Slider`, scripting commands.

## Traps
```cas-trap
Limit(sin(1/x), 0)  → no limit: ?
Solve(x^2 = 4  → unbalanced bracket: nothing
```
Answers that look valid but are not:
```cas
Slove(x^2 = 4)  → = Slove
Inverse(2x + 3)  → = Inverse(2x + 3)
Derivative(e^x)  → = e^x ln(e)
Solve(x^2 = 4, y)  → = {}
```
- `Solve(cos(x) = x)` and other equations without a closed form: use `NSolve` with a start value, or `Roots`/`Intersect` with an interval in run_commands.
- Substitute solutions of root and logarithm equations back in: the CAS may keep extraneous roots.
- `Integral(f, a, b)` assumes the variable is x; for another variable use `Integral(expr, t, a, b)`.
