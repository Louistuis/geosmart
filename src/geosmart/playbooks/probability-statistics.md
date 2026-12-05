# Probability and statistics

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- Distribution commands take the parameters, then the value, then a boolean: `true` = cumulative P(X ≤ k), `false` = point probability or density. Without the value they draw the distribution.
  - `BinomialDist(n, p, k, true|false)`, `Normal(μ, σ, x)` (cumulative), `Normal(μ, σ, x, false)` (density), `Poisson(λ, k, true|false)`, `HyperGeometric(N, K, n, k, true|false)`, `Exponential(λ, x)`.
  - Inverses: `InverseNormal(μ, σ, p)`, `InverseBinomial(n, p, prob)`.
- P(a ≤ X ≤ b) for a binomial: `BinomialDist(n, p, b, true) - BinomialDist(n, p, a - 1, true)`. P(X ≥ k) = `1 - BinomialDist(n, p, k - 1, true)`.
- Counting: `nCr(n, r)`, `nPr(n, r)`, `n!`.
- List statistics: `Mean`, `Median`, `Mode`, `Q1`, `Q3`, `SD` (population, divides by n), `SampleSD` (divides by n − 1), `Variance`, `SampleVariance`, `Sum`, `Length`. Frequency tables: `Mean(values, frequencies)`, `SD(values, frequencies)`.
- Regression on a list of points: `FitLine`, `FitPoly(pts, degree)`, `FitExp` (a e^(bx)), `FitGrowth` (a b^x), `FitPow`, `FitLog`, `FitLogistic`, `FitSin`. Quality: `RSquare(pts, f)`, `CorrelationCoefficient(pts)`.
- Tests return `{P value, test statistic}`; tail is the text "<", ">" or "≠": `ZMeanTest(mean, σ, n, μ0, tail)`, `TTest(list, μ0, tail)`, `ZProportionTest(p̂, n, p0, tail)`. Intervals return `{low, high}`: `ZMeanInterval(mean, σ, n, level)`, `TMeanInterval(list, level)`, `ZProportionInterval(p̂, n, level)`.
- Charts: `BarChart(values, heights)`, `Histogram(boundaries, heights)`, `BoxPlot(yOffset, yScale, list)`.
- Random: `RandomBetween(a, b)`, `RandomBinomial(n, p)`, `RandomNormal(μ, σ)`, `Sample(list, n)`. They change on every recompute; never use them for an answer.
- The probability calculator is a view, not a command; give the user the command result and mention the view if they want the shaded picture.

## Recipes
Distributions:
```ggb
a = BinomialDist(20, 0.3, 5, false)  → =
b = BinomialDist(20, 0.3, 5, true)  → =
c = 1 - BinomialDist(20, 0.3, 7, true)  → =
d = Normal(100, 15, 115)  → =
e = Normal(100, 15, 130) - Normal(100, 15, 85)  → =
f = InverseNormal(0, 1, 0.975)  → =
g = Poisson(3, 2, false)  → =
h = nCr(10, 3)  → =
k = InverseBinomial(20, 0.3, 0.9)  → =
```
List statistics:
```ggb
data = {2, 4, 4, 5, 7, 9, 11}
Mean(data)  → =
Median(data)  → =
SD(data)  → =
SampleSD(data)  → =
Q1(data)  → =
Q3(data)  → =
Mean({1, 2, 3}, {5, 3, 2})  → =
```
Regression:
```ggb
pts = {(1, 2.1), (2, 3.9), (3, 6.2), (4, 7.8), (5, 10.1)}
f = FitLine(pts)  → =
g = FitExp({(0, 2), (1, 2.9), (2, 4.1), (3, 6)})  → =
h = FitPoly(pts, 2)  → =
RSquare(pts, f)  → =
CorrelationCoefficient(pts)  → =
```
Tests and intervals:
```ggb
z = ZMeanTest(52, 8, 40, 50, ">")  → =
t = TTest({12, 15, 11, 14, 13, 16}, 12, "≠")  → =
p = ZProportionTest(0.56, 200, 0.5, ">")  → =
i = ZMeanInterval(52, 8, 40, 0.95)  → =
j = ZProportionInterval(0.56, 200, 0.95)  → =
```
Exact in CAS:
```cas
BinomialDist(10, 1/2, 3, false)  → =
nCr(52, 5)  → =
```

## Traps
- The distribution is `BinomialDist`; the coefficient is `nCr(n, r)` (or `BinomialCoefficient(n, r)`).
- `SD` is the population formula; school statistics on a sample usually wants `SampleSD`.
- `Normal(μ, σ, x)` is P(X ≤ x), not the density; add `false` for the density.
- Normal takes σ, not σ².
