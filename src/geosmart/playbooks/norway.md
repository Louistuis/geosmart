# Norwegian R1, R2, S1, S2 (videregående)

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- Answer in Norwegian when the student writes Norwegian. Keep GeoGebra command names in English (the tools need them); the student's Norwegian GeoGebra shows the same command under its Norwegian name, so name both the first time (Norwegian names from the nb interface, not run by playbook-check; if the student says a name does not exist, trust the student): `Løs` = `Solve`, `NLøs` = `NSolve`, `Derivert` = `Derivative`, `Integral` = `Integral`, `Ekstremalpunkt` = `Extremum`, `Vendepunkt` = `InflectionPoint`, `Nullpunkt` = `Root`, `Skjæring` = `Intersect`, `Asymptote` = `Asymptote`, `Grenseverdi` = `Limit`, `Regresjon...`: `RegLin` = `FitLine`, `RegEksp` = `FitExp`, `RegPoly` = `FitPoly`, `RegPot` = `FitPow`, `RegLog` = `FitLog`, `RegLogistisk` = `FitLogistic`, `RegSin` = `FitSin`, `Normalfordeling` = `Normal`, `Vektor` = `Vector`, `Kryssprodukt` = `Cross`, `Skalarprodukt` = `Dot`, `Plan` = `Plane`, `Kule` = `Sphere`, `LøsODE` = `SolveODE`, `Retningsdiagram` = `SlopeField`, `Sum` = `Sum`, `Følge` = `Sequence`.
- Del 2 (med hjelpemidler) expects a CAS line per step with a short comment: show the CAS line and its output, then one sentence of conclusion. Del 1 is by hand: explain the steps and use the tools only to check.
- Exact answers ("eksakt") come from the cas tool; "tilnærmet" or "avrund" means NSolve or numeric output with the stated decimals.
- Terms: drøft = analyse (sign charts, extrema, inflection), fortegnslinje = sign chart, toppunkt / bunnpunkt = max / min point, vendepunkt / vendetangent = inflection point / its tangent, definisjonsmengde / verdimengde = domain / range, momentan / gjennomsnittlig vekstfart = derivative / average rate of change, likningssett = system, rekke = series, følge = sequence, kontinuerlig / deriverbar = continuous / differentiable, sannsynlighet = probability, forventningsverdi = expected value, standardavvik = standard deviation, hypotesetest = hypothesis test, signifikansnivå = significance level, konfidensintervall = confidence interval, normalvektor = normal vector, parameterframstilling = parametric form, differensiallikning = differential equation.

## Task types and approach
- R1 drøfting: define f, `Extremum`/`InflectionPoint` to draw, cas `Solve(f'(x) = 0)` and `f''(x0)` for exact answers.
- R1 grenseverdier and kontinuitet: cas `Limit(f, a)`, one-sided `LimitAbove`/`LimitBelow`; for a parameter that makes f continuous, `Solve(LimitBelow(...) = LimitAbove(...), k)`.
- R1/R2 vektorer: points and vectors in run_commands, exact products in cas (see vectors-3d). Parameterframstilling of a line: `Line(A, u)`; of a plane: `Plane(A, B, C)` with B = A + u and C = A + v, or the normal form `a x + b y + c z = d`.
- R2 integrasjon: `Integral(f, a, b)`, volume `pi Integral(f(x)^2, a, b)`, separable ODE with `SolveODE`.
- R2 rekker: cas `Sum(a_n, n, 1, infinity)`; geometric series converge when |k| < 1: `Solve(abs(k) < 1)`.
- R2 trigonometri: `Solve(sin(x) = 1/2, x)` gives the general solution with an integer constant; for an interval use `Solve(sin(x) = 1/2, x, 0 < x < 2 pi)`.
- S1/S2 modellering: points in a list, the matching Fit command, `RSquare` for fit quality, answer questions with `Intersect` or `NSolve`.
- S2 sannsynlighet: `BinomialDist`, `Normal`, hypothesis tests with the computed P-value against the stated level (see probability-statistics).
- S1 økonomi: kostnad, inntekt, overskudd: `O(x) = I(x) - K(x)`, maximum with `Extremum`, grensekostnad = `K'(x)`.

## Recipes
```cas
ggb: f(x) = x^3 - 6x^2 + 9x + 1
Solve(f'(x) = 0, x)  → =
f''(1)  → =
Solve(f''(x) = 0, x)  → =
Limit((x^2 - 4) / (x - 2), 2)  → =
Solve(sin(x) = 1/2, x, 0 < x < 2 pi)  → =
Sum(3 (1/2)^(n - 1), n, 1, infinity)  → =
```
S1 economics:
```ggb
K(x) = 0.02x^2 + 20x + 5000
I(x) = 80x
O(x) = I(x) - K(x)  → =
T = Extremum(O)  → =
g = K'(500)  → =
```

## Traps
- Norwegian decimal comma in the student's text: send decimal points to the tools.
- The student's Norwegian GeoGebra uses `;` as argument separator in some versions; the tools always take commas.
- "Løs likningen" with a parameter: name the unknown, `Solve(eq, x)`, or GeoGebra may solve for the parameter.
