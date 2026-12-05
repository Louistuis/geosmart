# Probability and statistics

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call. After `→ =` is the exact string the app returned (2 decimals; read more with ggb_api `getValue(name)`).

## Rules
- Distributions: parameters, then the value, then `true` = cumulative P(X ≤ k) or `false` = P(X = k) or the density. Without the value they draw the distribution.
  - `BinomialDist(n, p, k, true|false)`, `Poisson(λ, k, true|false)`, `HyperGeometric(N, K, n, k, true|false)` (population N with K successes, n drawn without replacement).
  - `Normal(μ, σ, x)` is P(X ≤ x); `Normal(μ, σ, x, false)` is the density. σ, not σ².
  - Inverses: `InverseNormal(μ, σ, p)`, `InverseBinomial(n, p, prob)` (smallest k with P(X ≤ k) ≥ prob).
- P(a ≤ X ≤ b) for a binomial: `BinomialDist(n, p, b, true) - BinomialDist(n, p, a - 1, true)`. P(X ≥ k) = `1 - BinomialDist(n, p, k - 1, true)`.
- Counting: `nCr(n, r)`, `nPr(n, r)`, `n!`.
- Lists: `Mean`, `Median`, `Mode`, `Q1`, `Q3`, `SD` (population, divides by n), `SampleSD` (divides by n − 1), `Variance`, `SampleVariance`. Frequencies: `Mean(values, frequencies)`, `SD(values, frequencies)`.
- Regression on a list of points: `FitLine`, `FitPoly(pts, degree)`, `FitExp` (a e^(bx)), `FitGrowth` (a b^x), `FitPow` (a x^b), `FitLog` (a + b ln(x)), `FitLogistic`, `FitSin`. Quality: `RSquare(pts, f)`, `CorrelationCoefficient(pts)`.
- Tests return `{P value, test statistic}`; the tail is the text "<", ">" or "≠": `ZMeanTest(mean, σ, n, μ0, tail)`, `TTest(list, μ0, tail)`, `ZProportionTest(p̂, n, p0, tail)`.
- Confidence intervals return `{low, high}`: `ZMeanEstimate(mean, σ, n, level)`, `TMeanEstimate(list, level)`, `ZProportionEstimate(p̂, n, level)`. There is no `ZMeanInterval`.
- Charts: `BarChart(values, heights)`, `Histogram(boundaries, heights)`, `BoxPlot(yOffset, yScale, list)`.
- Random: `RandomBetween(a, b)`, `RandomBinomial(n, p)`, `RandomNormal(μ, σ)`. Never use them for an answer.
- In the cas tool `BinomialDist` with fractions is exact; `Normal` gives an erf expression. Use run_commands for decimals.
- The probability calculator is a view, not a command: give the command result and mention the view if the user wants the shaded picture.
- Never name a result `z` (that is the plane z = ...) or `e`.

## Recipes
Distributions:
```ggb
a = BinomialDist(20, 0.3, 5, false)  → = a = 0.18
b = BinomialDist(20, 0.3, 5, true)  → = b = 0.42
c = 1 - BinomialDist(20, 0.3, 7, true)  → = c = 0.23
d = Normal(100, 15, 115)  → = d = 0.84
nd = Normal(100, 15, 115, false)  → = nd = 0.02
pb = Normal(100, 15, 130) - Normal(100, 15, 85)  → = pb = 0.82
q = InverseNormal(0, 1, 0.975)  → = q = 1.96
k = InverseBinomial(20, 0.3, 0.9)  → = k = 9
g = Poisson(3, 2, false)  → = g = 0.22
hg = HyperGeometric(20, 6, 5, 2, false)  → = hg = 0.35
hc = HyperGeometric(20, 6, 5, 2, true)  → = hc = 0.87
n1 = nCr(10, 3)  → = n1 = 120
n2 = nPr(10, 3)  → = n2 = 720
```
List statistics:
```ggb
data = {2, 4, 4, 5, 7, 9, 11}
m = Mean(data)  → = m = 6
md = Median(data)  → = md = 5
s = SD(data)  → = s = 2.93
ss = SampleSD(data)  → = ss = 3.16
q1 = Q1(data)  → = q1 = 4
q3 = Q3(data)  → = q3 = 9
mo = Mode(data)  → = mo = {4}
va = Variance(data)  → = va = 8.57
sv = SampleVariance(data)  → = sv = 10
mf = Mean({1, 2, 3}, {5, 3, 2})  → = mf = 1.7
sf = SD({1, 2, 3}, {5, 3, 2})  → = sf = 0.78
bp = BoxPlot(1, 0.5, data)
bc = BarChart({1, 2, 3}, {5, 3, 2})
hi = Histogram({0, 1, 2, 3}, {5, 3, 2})
rb = RandomBinomial(10, 0.5)
rn = RandomNormal(0, 1)
```
```api
ggb: pts = {(1, 2.1), (2, 3.9), (3, 6.2), (4, 7.8), (5, 10.1)}
ggb: r2 = RSquare(pts, FitLine(pts))
getValueString("r2")  → = r2 = 1
getValue("r2")  → = 0.9973053289009771
```
Regression:
```ggb
pts = {(1, 2.1), (2, 3.9), (3, 6.2), (4, 7.8), (5, 10.1)}
f = FitLine(pts)  → = f: y = 1.99x + 0.05
h = FitPoly(pts, 2)  → = h(x) = 0.02x² + 1.86x + 0.2
r2 = RSquare(pts, f)  → = r2 = 1
r = CorrelationCoefficient(pts)  → = r = 1
ep = {(0, 2), (1, 2.9), (2, 4.1), (3, 6)}
g = FitExp(ep)  → = g(x) = 2ℯ^(0.36x)
gr = FitGrowth(ep)  → = gr(x) = 2 * 1.44^x
pp = {(1, 2), (2, 2.8), (3, 3.5), (4, 4), (5, 4.5)}
fp = FitPow(pp)  → = fp(x) = 1.99x^0.51
fl = FitLog(pp)  → = fl(x) = 1.89 + 1.54ln(x)
lp = {(0, 1), (1, 2), (2, 4.5), (3, 8), (4, 12), (5, 15), (6, 16.5), (7, 17)}
fs = FitLogistic(lp)  → = fs(x) = 17.6 / (1 + 19.23ℯ^(-0.93x))
```
Tests and intervals:
```ggb
zt = ZMeanTest(52, 8, 40, 50, ">")  → = zt = {0.06, 1.58}
tt = TTest({12, 15, 11, 14, 13, 16}, 12, "≠")  → = tt = {0.11, 1.96}
pt = ZProportionTest(0.56, 200, 0.5, ">")  → = pt = {0.04, 1.7}
zi = ZMeanEstimate(52, 8, 40, 0.95)  → = zi = {49.52, 54.48}
ti = TMeanEstimate({12, 15, 11, 14, 13, 16}, 0.95)  → = ti = {11.54, 15.46}
pi1 = ZProportionEstimate(0.56, 200, 0.95)  → = pi1 = {0.49, 0.63}
```
Exact in CAS:
```cas
BinomialDist(10, 1/2, 3, false)  → = 15 / 128
nCr(52, 5)  → = 2598960
Normal(0, 1, 1)  → = (erf(sqrt(2) / 2) + 1) / 2
```

## Traps
```ggb-trap
zi = ZMeanInterval(52, 8, 40, 0.95)  → no such command: ZMeanEstimate
ti = TMeanInterval({12, 15, 11, 14, 13, 16}, 0.95)  → no such command: TMeanEstimate
```
- The distribution is `BinomialDist`; the coefficient is `nCr(n, r)`.
- `SD` is the population formula; a sample usually wants `SampleSD`.
- `FitExp` is a e^(bx) and `FitGrowth` is a b^x: same curve, different form. The Norwegian names are swapped against what you may guess (see norway).
- `RSquare` shows 2 decimals: 0.997 prints as 1. Read it with `getValue`.
