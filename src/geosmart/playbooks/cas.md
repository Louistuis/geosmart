# CAS: solving and symbolic algebra

Blocks: `cas` = one expression for the cas tool (a `ggb:` line is set-up sent through run_commands first). `→ =` shows the exact string returned.

## Rules
- One expression per cas call, exact arithmetic, result as a string. `?` means the CAS could not do it. `{}` means no solution, which is an answer, not an error.
- The cas tool keeps no state: nothing assigned in one call exists in the next. To reuse a function, define it with run_commands (`f(x) = ...`) and refer to `f` in cas calls. Objects from the construction (functions, numbers, points, matrices) are visible to the CAS.
- Equations use `=`. Give the unknown as the second argument when it is not x: `Solve(a t^2 = b, t)`.
- `Solve` returns equations `{x = 2, x = 3}`. `Solutions` returns bare values `{2, 3}`, better for feeding into another command.
- `Solve` and `Solutions` are real-only; `CSolve` and `CSolutions` include complex roots. `NSolve` is numeric and takes a start value: `NSolve(eq, x = 1)`. It returns what it finds near the start, not every root.
- Systems: `Solve({eq1, eq2}, {x, y})`. Inequalities: `Solve(x^2 > 4)`.
- Trig equations return the general solution with integer parameters `k_1`, `k_2`. Pick the values in the wanted interval yourself, or count roots with `Roots(f, a, b)` in run_commands.
- Decimals in the input are kept as decimals in the output. Use fractions (`1/2`, not `0.5`) to stay exact; `Numeric(expr, digits)` converts at the end.
- `Assume(condition, expression)` evaluates under an assumption; join conditions with `&&`.
- `Substitute(expr, x, value)` or `Substitute(expr, {x = 1, y = 2})`.
- Symbolic calculus: `Derivative(expr, var, n)`, `Integral(expr, var)`, `Integral(expr, var, a, b)`, `Limit(expr, var, value)`, `LimitAbove`, `LimitBelow`, `TaylorPolynomial(expr, var, at, order)`, `Sum(expr, k, a, b)`, `Product(expr, k, a, b)`. Use `infinity` and `-infinity`.

## Recipes
Equations:
```cas
Solve(x^2 - 5x + 6 = 0)  → =
Solutions(x^2 - 5x + 6 = 0)  → =
Solve(a x^2 + b x + c = 0, x)  → =
Solve(x^2 + 1 = 0)  → =
CSolve(x^2 + 2x + 5 = 0)  → =
Solve({x + y = 5, 2x - y = 1}, {x, y})  → =
Solve({x^2 + y^2 = 25, y = x + 1}, {x, y})  → =
Solve(x^2 - 3x > 4)  → =
Solve(abs(x - 2) < 3)  → =
Solve(sin(x) = 1/2)  → =
Solve(e^(2x) - 3e^x + 2 = 0)  → =
Solve(ln(x) + ln(x - 3) = ln(10))  → =
Solve(sqrt(x + 3) = x - 3)  → =
Solve(2^x = 10)  → =
NSolve(cos(x) = x, x = 1)  → =
NSolve(x^5 - x - 1 = 0)  → =
NSolutions(cos(x) = x, x = 1)  → =
```
Rewriting:
```cas
Expand((2x - 3)^3)  → =
Factor(x^4 - 16)  → =
Factor(x^2 - 2)  → =
IFactor(x^2 - 2)  → =
CFactor(x^2 + 4)  → =
Simplify((x^2 - 9)/(x - 3))  → =
Simplify(sin(x)^2 + cos(x)^2)  → =
PartialFractions((3x + 5)/(x^2 + 3x + 2))  → =
CompleteSquare(x^2 - 6x + 5)  → =
Division(x^3 - 2x + 1, x - 2)  → =
Substitute(x^2 + y, x, 3)  → =
Substitute(x^2 + y, {x = 3, y = 1})  → =
LeftSide(2x + 1 = 7)  → =
RightSide(2x + 1 = 7)  → =
Numerator((x + 1)/(x - 2))  → =
Coefficients(2x^3 - x + 4)  → =
Degree(x^4 - x)  → =
GCD(x^2 - 1, x^2 - 2x + 1)  → =
TrigExpand(sin(2x))  → =
TrigCombine(sin(x) cos(x))  → =
TrigSimplify(1 - sin(x)^2)  → =
Assume(x > 0, Simplify(sqrt(x^2)))  → =
Assume(a > 0, Integral(e^(-a x), x, 0, infinity))  → =
Numeric(pi, 30)  → =
Rationalize(0.3125)  → =
```
Calculus:
```cas
Derivative(x^3 sin(x))  → =
Derivative(a x^3, x, 2)  → =
Derivative(x^2 y^3, y)  → =
Integral(x e^x)  → =
Integral(1/(x^2 + 1), x, 0, 1)  → =
Integral(sqrt(1 - x^2), -1, 1)  → =
NIntegral(e^(-x^2), 0, 1)  → =
Limit(sin(x)/x, 0)  → =
Limit((1 + 1/n)^n, n, infinity)  → =
LimitAbove(1/x, 0)  → =
LimitBelow(1/x, 0)  → =
TaylorPolynomial(cos(x), 0, 4)  → =
Sum(k^2, k, 1, n)  → =
Sum(1/k^2, k, 1, infinity)  → =
Product(k, k, 1, 5)  → =
```
Using objects from the construction:
```cas
ggb: f(x) = x^3 - 3x + 1
ggb: a = 4
Derivative(f)  → =
Solve(f'(x) = 0)  → =
f(2)  → =
Integral(f, 0, 2)  → =
Solve(f(x) = a)  → =
f(a)  → =
```

## CAS view against Algebra view
- Through run_commands the names `Solve`, `Solutions`, `NSolve`, `Factor`, `Expand`, `Simplify`, `Derivative`, `Integral`, `Limit`, `TaylorPolynomial`, `PartialFractions` also work, but only in their one-variable Algebra forms, they create objects on the canvas and they show decimals:
```ggb
s = Solve(x^2 - 2 = 0)  → =
d = Derivative(x^3 sin(x))  → =
i = Integral(x^2)  → =
l = Limit(sin(x) / x, 0)  → =
t = TaylorPolynomial(cos(x), 0, 4)  → =
fa = Factor(x^2 - 5x + 6)  → =
```
- CAS-only commands (use the cas tool): `Assume`, `Substitute`, `CSolve`, `CSolutions`, `CFactor`, `CIFactor`, `Eigenvalues`, `Eigenvectors`, `JordanDiagonalization`, `Rationalize`, `MixedNumber`, `ToExponential`, `SolveCubic`, and every form with an explicit variable argument.
- Algebra-only commands (use run_commands): everything that makes geometry or reads the canvas, `Extremum(f, a, b)`, `Roots(f, a, b)`, `Intersect`, `Fit*`, `Slider`, scripting commands.
- A definite `Integral(f, a, b)` in run_commands draws the shaded area and returns a decimal; in the cas tool it returns the exact value and draws nothing.

## Traps
These return `?` or nothing in the cas tool:
```cas-trap
Limit(sin(1/x), 0)  → no limit
Solve(x^2 = 4  → unbalanced bracket
Slove(x^2 = 4)  → unknown command
```
- `Solve(cos(x) = x)` and other transcendental equations without a closed form give `{}` or `?`: use `NSolve` with a start value, or `Roots`/`Intersect` in run_commands.
- `Solve` on a trig equation never lists "all solutions in [0, 2π]" by itself: substitute k = 0, 1, ... and keep the ones in range.
- Check solutions of equations with roots or logarithms by substituting them back: the CAS may or may not drop extraneous roots.
- `Factor` works over the rationals: `Factor(x^2 - 2)` stays as it is, `IFactor` gives the irrational factors, `CFactor` the complex ones.
- A constant of integration appears as `c_1` (and `c_2`, ...); the cas tool removes the helper object but the name stays in the string.
- `Integral(f, a, b)` assumes the variable is x. For any other variable use the four-argument form `Integral(expr, t, a, b)`.
