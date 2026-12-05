# Norwegian R1, R2, S1, S2 (videregående)

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call (`ggb:` lines are set-up through run_commands). After `→ =` is the exact string the app returned.

## Rules
- Answer in Norwegian when the student writes Norwegian.
- Send English command names to the tools. run_commands rejects Norwegian command names, also when GeoGebra runs in Norwegian: in a Norwegian session every Norwegian name below was rejected and every English one worked. The cas tool accepts Norwegian names in a fresh session but not reliably later (ByttUt, Gitt, Numerisk stopped working in one test run); always send English.
- The student's GeoGebra shows the Norwegian names, so name both the first time: "Ekstremalpunkt (Extremum)".
- The student writes decimal commas: send decimal points. Commas separate arguments; semicolons are rejected.
- Del 2 (with aids): one CAS line per step and its output, then one sentence of conclusion. Del 1 (no aids): explain the steps by hand and use the tools only to check.
- "Eksakt" means the cas tool. "Tilnærmet" or "avrund" means NSolve or a numeric result with the stated decimals.
- "Eksponentiell modell" in S1 and S2 is a·b^x: use `FitGrowth` (the student's `RegEksp`), not `FitExp`.

## Norwegian command names
Checked in a Norwegian session against GeoGebra's own command table and the names it shows in definitions (`node tools/playbook-check.js --names`).
- Algebra and CAS: Løs = Solve, Løsninger = Solutions, NLøs = NSolve, NLøsninger = NSolutions, CLøs = CSolve, Faktoriser = Factor, RegnUt = Expand, Forenkle = Simplify, ByttUt = Substitute, Gitt = Assume, Numerisk = Numeric, Delbrøkoppspalting = PartialFractions, FullstendigKvadrat = CompleteSquare, Dersom = If, Følge = Sequence, Sum = Sum.
- Calculus: Derivert = Derivative, Integral = Integral, IntegralMellom = IntegralBetween, Grenseverdi = Limit, GrenseOver = LimitAbove, GrenseUnder = LimitBelow, Taylorpolynom = TaylorPolynomial, ImplisittDerivert = ImplicitDerivative, LøsODE = SolveODE, Retningsdiagram = SlopeField.
- Graphs: Ekstremalpunkt = Extremum, Vendepunkt = InflectionPoint, Nullpunkt = Root, NullpunktIntervall = Roots, Skjæring = Intersect, Asymptote = Asymptote, Tangent = Tangent, Maks = Max, Min = Min.
- Regression: RegLin = FitLine, RegPoly = FitPoly, RegEksp = FitGrowth (a·b^x), RegEksp2 = FitExp (a·e^(bx)), RegPot = FitPow, RegLog = FitLog, RegLogist = FitLogistic, RegSin = FitSin, RKvadrat = RSquare.
- Probability and statistics: FordelingBinomial = BinomialDist, FordelingNormal = Normal, InversNormalfordeling = InverseNormal, InversBinomial = InverseBinomial, FordelingHypergeometrisk = HyperGeometric, Poisson = Poisson, Binomialkoeffisient = BinomialCoefficient (nCr), Gjennomsnitt = Mean, Median = Median, Standardavvik = SD, UtvalgStandardavvik = SampleSD (definitions show gsnitt = Mean, stavvp = SD, stavv = SampleSD), ZGjennomsnittTest = ZMeanTest, ZForholdTest = ZProportionTest, ZGjennomsnittEstimat = ZMeanEstimate, ZForholdEstimat = ZProportionEstimate, TTest = TTest.
- Geometry and vectors: Vektor = Vector, Vektorprodukt = Cross, Skalarprodukt = Dot, Linje = Line, NormalLinje = PerpendicularLine, Plan = Plane, Kule = Sphere, Avstand = Distance, Vinkel = Angle, Midtpunkt = Midpoint, Sirkel = Circle, Mangekant = Polygon, Punkt = Point, Lengde = Length, Egenverdier = Eigenvalues.
- Controls: Glider = Slider, Funksjon = Function, Avkrysningsboks = Checkbox, Knapp = Button.
- Not GeoGebra names: Kryssprodukt, Normalfordeling, RegLogistisk.

## Terms
drøft = analyse (sign charts, extrema, inflection); fortegnslinje = sign chart; toppunkt / bunnpunkt = max / min point; vendepunkt / vendetangent = inflection point / its tangent; definisjonsmengde / verdimengde = domain / range; momentan / gjennomsnittlig vekstfart = derivative / average rate of change; likningssett = system; følge / rekke = sequence / series; kontinuerlig / deriverbar = continuous / differentiable; forventningsverdi = expected value; standardavvik = standard deviation; hypotesetest, signifikansnivå, p-verdi; konfidensintervall; normalvektor; parameterframstilling = parametric form; differensiallikning = differential equation; grensekostnad = marginal cost; overskudd = profit.

## Task types
- R1 drøfting: define f with run_commands, then cas `Solve(f'(x) = 0, x)`, `Solve(f'(x) > 0, x)` for the sign chart, `f''(x0)` for max or min, `f(x0)` for the point, `Solve(f''(x) = 0, x)` for inflection. Draw with `Extremum`, `InflectionPoint`, `Tangent`.
- R1 grenseverdi and kontinuitet: `Limit`, `LimitAbove`, `LimitBelow`; a parameter that makes f continuous: `Solve(LimitBelow(left piece, a) = LimitAbove(right piece, a), k)`.
- R1 vektorer i planet: `Vector`, `Length`, `Angle`; perpendicular when `Dot = 0`, parallel when one is a multiple of the other: solve for the parameter in the cas tool.
- R2 integrasjon: cas `Integral(expr, x, a, b)` for exact values, volume `pi Integral(f(x)^2, x, a, b)`.
- R2 trigonometri: `Solve(eq, x, 0 < x < 2 pi)` gives only the solutions in the interval.
- R2 følger og rekker: `Sum(a_n, n, 1, infinity)`; convergence of a geometric series: `Solve(abs(k) < 1, x)` with the ratio k.
- R2 vektorer i rommet: `Plane(A, B, C)`, normal vector `Cross(Vector(A, B), Vector(A, C))`, `Distance(P, plane)`, `Intersect(line, plane)`; exact numbers from the cas tool.
- R2 differensiallikninger: cas `SolveODE(y' + 2y = 4, (0, 0))`.
- S1 økonomi: O(x) = I(x) − K(x), maximum with `Extremum`, grensekostnad `K'(x)`; S1 and S2 modellering: list of points, `FitGrowth`, `FitLine`, `FitPoly`, `RSquare`.
- S1 and S2 sannsynlighet: `BinomialDist`, `HyperGeometric`, `Normal`, `InverseNormal`; tests and intervals from probability-statistics, P-value against the stated level.
- S2 rekker and nåverdi: `Sum(expr, n, 1, N)`.

## Recipes
R1 drøfting:
```cas
ggb: f(x) = x^3 - 6x^2 + 9x + 1
Solve(f'(x) = 0, x)  → = {x = 1, x = 3}
Solve(f'(x) > 0, x)  → = {x < 1, x > 3}
f''(1)  → = -6
f(1)  → = 5
Solve(f''(x) = 0, x)  → = {x = 2}
f'(2)  → = -3
```
```ggb
f(x) = x^3 - 6x^2 + 9x + 1
T = Extremum(f)  → = T_{1} = (1, 5); T_{2} = (3, 1)
V = InflectionPoint(f)  → = V = (2, 3)
vt = Tangent(2, f)  → = vt: y = -3x + 9
```
R1 limits, continuity, logarithms, vectors:
```cas
Limit((x^2 - 4) / (x - 2), 2)  → = 4
Solve(LimitBelow(x^2 + k, 1) = LimitAbove(2x, 1), k)  → = {k = 1}
Derivative(ln(x^2 + 1))  → = 2x / (x² + 1)
Solve(3 * 2^x = 48)  → = {x = 4}
Solve(Dot((t, 2), (3, 4)) = 0, t)  → = {t = -8 / 3}
Solve({t = 3s, 2 = 4s}, {t, s})  → = {{t = 3 / 2, s = 1 / 2}}
```
R2 integrals, trigonometry, series, differential equations:
```cas
Integral(x exp(-x), x, 0, 2)  → = -3 / ℯ² + 1
pi Integral(sqrt(x)^2, x, 0, 4)  → = 8π
Solve(2 sin(x) + 1 = 0, x, 0 < x < 2 pi)  → = {x = 7π / 6, x = 11π / 6}
Sum(3 (1/2)^(n - 1), n, 1, infinity)  → = 6
Solve(abs((x - 1) / 2) < 1, x)  → = {-1 < x < 3}
Sum(2n - 1, n, 1, k)  → = k²
SolveODE(y' + 2y = 4, (0, 0))  → = y = -2 ℯ^(-2 x) + 2
```
R2 vectors in space:
```ggb
A = (1, 2, 3)
B = (3, 0, 1)
C = (0, 1, 2)
p = Plane(A, B, C)  → = p: y - z = -1
n = Cross(Vector(A, B), Vector(A, C))  → = n = (0, 4, -4)
P = (4, 4, 4)
d = Distance(P, p)  → = d = 0.71
l = Line(P, n)  → = l: X = (4, 4, 4) + λ (0, 4, -4)
S = Intersect(l, p)  → = S = (4, 3.5, 4.5)
```
S1 economics and modelling:
```ggb
K(x) = 0.02x^2 + 20x + 5000
I(x) = 80x
O(x) = I(x) - K(x)  → = O(x) = 80x - (0.02x² + 20x + 5000)
T = Extremum(O)  → = T = (1500, 40000)
g = K'(500)  → = g = 40
pts = {(0, 3), (1, 4.4), (2, 6.7), (3, 9.9), (4, 14.8)}
m = FitGrowth(pts)  → = m(x) = 2.98 * 1.49^x
r2 = RSquare(pts, m)  → = r2 = 1
```
```cas
ggb: K(x) = 0.02x^2 + 20x + 5000
Solve(K'(x) = 50, x)  → = {x = 750}
```
S1 and S2 probability, tests, present value:
```ggb
hg = HyperGeometric(20, 6, 5, 2, false)  → = hg = 0.35
b = BinomialDist(20, 0.3, 5, true)  → = b = 0.42
p1 = Normal(100, 15, 115)  → = p1 = 0.84
p2 = Normal(100, 15, 130) - Normal(100, 15, 85)  → = p2 = 0.82
q = InverseNormal(100, 15, 0.95)  → = q = 124.67
pv = 1 - BinomialDist(20, 0.5, 14, true)  → = pv = 0.02
zt = ZMeanTest(52, 8, 40, 50, ">")  → = zt = {0.06, 1.58}
zi = ZMeanEstimate(52, 8, 40, 0.95)  → = zi = {49.52, 54.48}
nv = Sum(10000 / 1.05^n, n, 1, 10)  → = nv = 77217.35
```

## Traps
```ggb-trap
Løs(x^2 = 4)  → Norwegian name
Ekstremalpunkt(x^3 - 3x)  → Norwegian name
RegEksp({(0, 3), (1, 4.4), (2, 6.7)})  → Norwegian name
Circle((0, 0); 2)  → semicolon
```
- "Løs likningen" with a parameter: name the unknown, `Solve(eq, x)`, or GeoGebra may solve for the parameter.
- An exam binomial test: P(X ≥ 15) = `1 - BinomialDist(n, p, 14, true)`, not `... 15, true`.
