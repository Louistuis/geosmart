# Differential equations

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- Exact solutions: the cas tool, `SolveODE(equation)` or `SolveODE(equation, {initial conditions})`. Write y' and y'' with primes: `y' = 2y`, `y'' + y = 0`. The general solution uses constants `c_1`, `c_2`.
- Initial value: `SolveODE(y' = 2y, (0, 3))` (a point on the solution curve). For second order, solve the general form and fix `c_1`, `c_2` with `Solve` on the conditions.
- In run_commands (graphics), `SolveODE(f'(x, y), point)` draws a numerical solution curve through the point; the first argument is the right-hand side f(x, y) of y' = f(x, y).
- Direction field: `SlopeField(f(x, y))` with the same right-hand side.
- Systems and higher order numerically: `NSolveODE({x', y'}, x0, {start values}, x end)`.
- Logistic growth, cooling, mixing: write the model as y' = ..., solve exactly in CAS, then plot the solution and the slope field together.

## Recipes
Exact (CAS):
```cas
SolveODE(y' = 2y)  → =
SolveODE(y' = 2y, (0, 3))  → =
SolveODE(y' = x y)  → =
SolveODE(y'' + y = 0)  → =
SolveODE(y' = 0.5 y (1 - y / 10), (0, 1))  → =
```
Numerical curve and slope field (graphics):
```ggb
s = SlopeField(x y)  → =
c = SolveODE(x y, (0, 1))  → =
```
Logistic model end to end:
```ggb
f(x, y) = 0.5 y (1 - y / 10)
F = SlopeField(f)
P = (0, 1)
l = SolveODE(f, P)
```

## Traps
- In CAS use `y'`; in graphics `SolveODE` wants the right-hand side only, not `y' = ...`.
- A CAS answer with `c_1` is the general solution; add the condition to fix it.
- `SolveODE` in graphics gives a numeric locus, not a formula; get the formula from the cas tool.
