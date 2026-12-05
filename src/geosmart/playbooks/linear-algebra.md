# Linear algebra

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- A matrix is a list of rows: `M = {{1, 2}, {3, 4}}`. A column vector is `{{1}, {2}}`; `{1, 2}` is a plain list.
- Arithmetic: `M + N`, `M * N` (matrix product), `k M`, `M^2`, `M^(-1)`.
- Commands: `Determinant(M)`, `Invert(M)`, `Transpose(M)`, `MatrixRank(M)`, `ReducedRowEchelonForm(M)`, `Identity(n)`, `Element(M, i, j)`, `Dimension(M)`.
- Eigenvalues and eigenvectors: cas tool, `Eigenvalues(M)`, `Eigenvectors(M)`, `JordanDiagonalization(M)` (returns {P, D}).
- Symbolic matrices (letters) only in the cas tool. Numeric matrices work in both.
- A linear system: cas `Solve({eq1, eq2, eq3}, {x, y, z})`, or the augmented matrix through `ReducedRowEchelonForm`. A free parameter in the answer means infinitely many solutions; `{}` means none.
- Show a matrix nicely with `FormulaText(M)` or `Text(LaTeX)`; see presentation.

## Recipes
Numeric matrices:
```ggb
M = {{2, 1}, {1, 3}}  → =
d = Determinant(M)  → =
N = Invert(M)  → =
T = Transpose({{1, 2, 3}, {4, 5, 6}})  → =
P = M * N  → =
Q = M^2  → =
r = MatrixRank({{1, 2}, {2, 4}})  → =
R = ReducedRowEchelonForm({{1, 2, 3}, {4, 5, 6}, {7, 8, 10}})  → =
I3 = Identity(3)  → =
e = Element(M, 2, 1)  → =
```
Eigen and symbolic work in CAS:
```cas
Eigenvalues({{2, 1}, {1, 2}})  → =
Eigenvectors({{2, 1}, {1, 2}})  → =
JordanDiagonalization({{2, 1}, {1, 2}})  → =
Determinant({{a, b}, {c, d}})  → =
Invert({{a, b}, {c, d}})  → =
Determinant({{1, 2, 3}, {0, k, 1}, {2, 1, 0}})  → =
Solve({x + 2y = 5, 3x - y = 1}, {x, y})  → =
Solve({x + y + z = 1, 2x + 2y + 2z = 2}, {x, y, z})  → =
Solve({x + y = 1, x + y = 2}, {x, y})  → =
```

## Traps
- `Rank(M)` is not the matrix rank; use `MatrixRank(M)`.
- `M * v` needs v as a column matrix `{{1}, {2}}` or a list; a GeoGebra vector `(1, 2)` gives a point-like result.
- `Invert` of a singular matrix returns `?` (undefined); check `Determinant` first.
- `Eigenvalues` in run_commands is unreliable for non-symmetric matrices; use the cas tool.
```cas-trap
Invert({{1, 2}, {2, 4}})
```
