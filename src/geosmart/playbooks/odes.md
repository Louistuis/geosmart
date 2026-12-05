# Differential equations

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call. After `→ =` is the exact string the app returned.

## Rules
- Exact solutions: cas tool, `SolveODE(equation)` with `y'` and `y''`: `SolveODE(y' = 2y)`, `SolveODE(y'' + y = 0)`. The general solution has constants `c_{1}`, `c_{2}`.
- Initial value: `SolveODE(y' = 2y, (0, 3))` (a point on the solution). Second order: `SolveODE(y'' + y = 0, (0, 1), (0, 0))`: points on y, then points on y' (here y(0) = 1, y'(0) = 0).
- Use fractions or exact numbers where you can; decimal coefficients still work.
- run_commands: `SolveODE(f, P)` with the right-hand side f(x, y) of y' = f(x, y) and a point returns the exact particular solution as a function: `SolveODE(x y, (0, 1))` gives `ℯ^(1/2 x²)`.
- Numeric curve: `SolveODE(f, x0, y0, x end, step)` gives a locus of points (`Length` counts them). Use it when no formula exists.
- Systems numerically: define each derivative as a function of the variable and the unknowns, `p'(t, p, q) = q`, `q'(t, p, q) = -p`, then `NSolveODE({p', q'}, t0, {p0, q0}, t end)`: one locus per unknown.
- Direction field: `SlopeField(f(x, y))` with the same right-hand side.
- Growth, cooling, logistic models: write y' = ..., solve exactly in CAS, then plot the solution and the slope field together.

## Recipes
Exact (CAS):
```cas
SolveODE(y' = 2y)  → = y = c_{1} ℯ^(2x)
SolveODE(y' = 2y, (0, 3))  → = y = 3ℯ^(2x)
SolveODE(y' = x y)  → = y = c_{1} ℯ^(x² / 2)
SolveODE(y'' + y = 0)  → = y = c_{1} cos(x) + c_{2} sin(x)
SolveODE(y'' + y = 0, (0, 1), (0, 0))  → = y = cos(x)
SolveODE(y' = 0.5 y (1 - y / 10), (0, 1))  → = y = 10 / (9ℯ^((-x) / 2) + 1)
SolveODE(y' = -0.1 (y - 20), (0, 90))  → = y = 70ℯ^((-x) / 10) + 20
```
Graphics: slope field, exact and numeric curves:
```ggb
f(x, y) = x y
s = SlopeField(f)  → = s = SlopeField(f)
c = SolveODE(f, (0, 1))  → = c(x) = ℯ^(1 / 2 x²)
n = SolveODE(f, 0, 1, 2, 0.1)
np = Length(n)  → = np = 21
```
Logistic model end to end:
```ggb
f(x, y) = 0.5 y (1 - y / 10)
F = SlopeField(f)
P = (0, 1)
l = SolveODE(f, P)  → = l(x) = 10 / (9ℯ^(-1 / 2 x) + 1)
l3 = l(3)  → = l3 = 3.32
```
A system (harmonic oscillator):
```ggb
p'(t, p, q) = q
q'(t, p, q) = -p
N = NSolveODE({p', q'}, 0, {1, 0}, 10)
np = Length(N_1)  → = np = 1002
```

## Traps
- In the cas tool write the equation with `y'`; in run_commands `SolveODE` wants the right-hand side only, not `y' = ...`.
- A CAS answer with `c_{1}` is the general solution; add the condition to fix it.
- `NSolveODE` names its results `N_1`, `N_2`, ... from the name you give.
