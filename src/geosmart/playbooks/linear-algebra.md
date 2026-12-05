# Linear algebra

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call. After `→ =` is the exact string the app returned.

## Rules
- A matrix is a list of rows: `M = {{1, 2}, {3, 4}}`. A column vector is `{{1}, {2}}`.
- `M * {{1}, {2}}` is the matrix product (a column), `M * (1, 2)` maps the point or vector (1, 2). A plain list `{1, 2}` is not a vector: `M * {1, 2}` multiplies row by row and is almost never what you want.
- Arithmetic: `M + N`, `M * N`, `k M`, `M^2`, `M^(-1)`.
- Commands: `Determinant(M)`, `Invert(M)`, `Transpose(M)`, `MatrixRank(M)`, `ReducedRowEchelonForm(M)`, `Identity(n)`, `Element(M, i, j)`.
- cas tool only: `Eigenvalues(M)`, `Eigenvectors(M)` (the eigenvectors are the COLUMNS, in the order of the eigenvalues), `JordanDiagonalization(M)` returns {P, D} with M = P D P^(-1), and every matrix with letters in it.
- A linear system: cas `Solve({eq1, eq2, eq3}, {x, y, z})`, or `ReducedRowEchelonForm` of the augmented matrix. A free variable in the answer (`y = y`) means infinitely many solutions; `{}` means none.
- Show a matrix nicely with `FormulaText(M)` (see presentation).

## Recipes
Numeric matrices:
```ggb
M = {{2, 1}, {1, 3}}  → = M = {{2, 1}, {1, 3}}
d = Determinant(M)  → = d = 5
N = Invert(M)  → = N = {{0.6, -0.2}, {-0.2, 0.4}}
T = Transpose({{1, 2, 3}, {4, 5, 6}})  → = T = {{1, 4}, {2, 5}, {3, 6}}
P = M * N  → = P = {{1, 0}, {0, 1}}
Q = M^2  → = Q = {{5, 5}, {5, 10}}
r = MatrixRank({{1, 2}, {2, 4}})  → = r = 1
R = ReducedRowEchelonForm({{1, 2, 3}, {4, 5, 6}, {7, 8, 10}})  → = R = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}}
I3 = Identity(3)  → = I3 = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}}
m21 = Element(M, 2, 1)  → = m21 = 1
w1 = M * {{1}, {2}}  → = w1 = {{4}, {7}}
w2 = M * (1, 2)  → = w2 = (4, 7)
w3 = M * {1, 2}  → = w3 = {{2, 1}, {2, 6}}
```
Eigen and symbolic work in CAS:
```cas
Eigenvalues({{2, 1}, {1, 2}})  → = {3, 1}
Eigenvectors({{2, 1}, {1, 2}})  → = {{1, -1}, {1, 1}}
JordanDiagonalization({{2, 1}, {1, 2}})  → = {{{1, -1}, {1, 1}}, {{3, 0}, {0, 1}}}
Determinant({{a, b}, {c, d}})  → = a d - b c
Invert({{a, b}, {c, d}})  → = {{d / (a d - b c), (-b) / (a d - b c)}, {(-c) / (a d - b c), a / (a d - b c)}}
Determinant({{1, 2, 3}, {0, k, 1}, {2, 1, 0}})  → = -6 k + 3
Solve(Determinant({{1, 2, 3}, {0, k, 1}, {2, 1, 0}}) = 0, k)  → = {k = 1 / 2}
Solve({x + 2y = 5, 3x - y = 1}, {x, y})  → = {{x = 1, y = 2}}
Solve({x + y + z = 1, 2x + 2y + 2z = 2}, {x, y, z})  → = {{x = -y - z + 1, y = y, z = z}}
Solve({x + y = 1, x + y = 2}, {x, y})  → = {}
```

## Traps
```ggb-trap
rk = Rank({{1, 2}, {2, 4}})  → not the matrix rank: use MatrixRank
ev = Eigenvalues({{2, 1}, {1, 2}})  → cas tool only
```
```cas-trap
Invert({{1, 2}, {2, 4}})  → singular: ?
```
- Check `Determinant` before inverting: a singular matrix gives `?`.
