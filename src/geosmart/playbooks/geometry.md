# Geometry: construction and proof

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- Build from free points, then derive everything (Midpoint, Line, Intersect...). Dependent objects stay correct when a point is dragged; typed coordinates do not.
- Circle through three points: `Circle(A, B, C)`. Circle by centre and radius: `Circle(M, r)`; by centre and a point: `Circle(M, P)`. Incircle: `Incircle(A, B, C)`.
- Lines: `Line(A, B)`, `Segment(A, B)`, `Ray(A, B)`, `PerpendicularLine(P, l)`, `Line(P, l)` (parallel to l through P), `PerpendicularBisector(A, B)`, `AngleBisector(A, B, C)` (bisects the angle at B).
- Angle at the middle point, counter-clockwise from the first: `Angle(A, B, C)`. Swap A and C for the reflex/other one. Between two lines: `Angle(l, m)`.
- Triangle centres: `Centroid(poly)`, `TriangleCenter(A, B, C, n)` with Kimberling n (1 incentre, 2 centroid, 3 circumcentre, 4 orthocentre).
- Transformations take the object first: `Reflect(obj, line or point)`, `Rotate(obj, angle, centre)`, `Translate(obj, vector)`, `Dilate(obj, factor, centre)`.
- Conics: `Ellipse(F1, F2, a)` (a = semi-major axis), `Hyperbola(F1, F2, a)`, `Parabola(F, directrix)`, `Conic(A, B, C, D, E)` (five points). Read properties with `Center`, `Focus`, `Vertex`, `Eccentricity`, `MajorAxis`, `Directrix`.
- Loci: the mover must be a point ON a path (`P = Point(c)`). `Locus(Q, P)` draws the trace; `LocusEquation(Q, P)` gives its implicit equation when the construction is algebraic. `Envelope(line, P)` gives the curve a moving line touches.
- Proof, honestly: `Prove(statement)` returns true, false or undefined (cannot decide) for the general configuration, independent of where the points are now. `ProveDetails(statement)` adds the non-degeneracy conditions. Statements: `AreCollinear`, `AreConcurrent`, `AreConcyclic`, `AreParallel`, `ArePerpendicular`, `AreEqual`, `AreCongruent`.
- A numeric check (`a == b`, `AreCollinear(...)` alone) only tests the current drawing. Say so; it is evidence, not proof. Drag the free points or use `Prove` before claiming a theorem.

## Recipes
Triangle and its special objects:
```ggb
A = (0, 0)
B = (6, 0)
C = (2, 4)
t = Polygon(A, B, C)  → =
M = Midpoint(A, B)  → =
c = Circle(A, B, C)  → =
O = Center(c)  → =
H = TriangleCenter(A, B, C, 4)  → =
G = Centroid(t)  → =
k = Incircle(A, B, C)  → =
α = Angle(B, A, C)  → =
d = Distance(A, C)  → =
Area(t)  → =
m = PerpendicularBisector(A, B)  → =
w = AngleBisector(B, A, C)  → =
```
Transformations:
```ggb
A = (1, 1)
B = (3, 1)
C = (2, 3)
t = Polygon(A, B, C)
r = Reflect(t, xAxis)
s = Rotate(t, 90°, A)
u = Translate(t, Vector((4, 0)))
v = Dilate(t, 2, A)
Area(v)  → =
```
Conics:
```ggb
F1 = (-3, 0)
F2 = (3, 0)
e = Ellipse(F1, F2, 5)  → =
h = Hyperbola(F1, F2, 2)  → =
p = Parabola((0, 1), y = -1)  → =
Eccentricity(e)  → =
Vertex(e)  → =
```
Locus of a midpoint (Thales-style):
```ggb
c = Circle((0, 0), 4)
P = Point(c)
B = (8, 0)
Q = Midpoint(P, B)
L = Locus(Q, P)
LocusEquation(Q, P)  → =
```
Proofs (Euler line, Thales):
```ggb
A = (0, 0)
B = (6, 0)
C = (2, 4)
O = TriangleCenter(A, B, C, 3)
H = TriangleCenter(A, B, C, 4)
G = TriangleCenter(A, B, C, 2)
Prove(AreCollinear(O, H, G))  → =
ProveDetails(AreCollinear(O, H, G))  → =
AreCollinear(O, H, G)  → =
```
```ggb
c = Circle((0, 0), 3)
A = Point(c)
B = Point(c)
C = Point(c)
D = Point(c)
Prove(AreConcyclic(A, B, C, D))  → =
```

## Traps
- `Circumcircle` is not a command: use `Circle(A, B, C)`.
- `Angle(A, B, C)` measures at B counter-clockwise; it can give 360° − the expected angle. Check against 180°.
- `Locus(Q, P)` fails if P was typed as free coordinates; P must be made with `Point(path)`.
- `Prove` can return undefined (not false) on hard statements. Report "could not prove", never "false".
- `Relation(a, b)` opens a dialog; prefer `Prove`, `AreEqual` or a cas comparison in headless use.
```ggb-trap
Circumcircle((0, 0), (4, 0), (0, 3))
```
