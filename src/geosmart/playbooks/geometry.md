# Geometry: construction and proof

Blocks: `ggb` = lines for run_commands (`ggb:` lines in a trap block are set-up). After `→ =` is the exact string the app returned.

## Rules
- Build from free points, then derive everything (Midpoint, Line, Intersect, ...). Derived objects stay correct when a point is dragged; typed coordinates do not.
- `Polygon(A, B, C)` also creates the sides `a`, `b`, `c` (side a opposite A). Do not reuse those letters: `c = Circle(...)` afterwards replaces side c and deletes the polygon. Name circles k, k1, ...
- Circles: `Circle(A, B, C)` (through three points, there is no `Circumcircle`), `Circle(M, r)`, `Circle(M, P)`, `Incircle(A, B, C)`.
- Lines: `Line(A, B)`, `Segment(A, B)`, `Ray(A, B)`, `PerpendicularLine(P, l)`, `Line(P, l)` (parallel), `PerpendicularBisector(A, B)`, `AngleBisector(A, B, C)` (at B).
- `Angle(A, B, C)` is the angle at B, anticlockwise from A to C; swap A and C for the other one. `Angle(l, m)` between lines.
- Triangle centres: `TriangleCenter(A, B, C, n)` with n = 1 incentre, 2 centroid, 3 circumcentre, 4 orthocentre. `Centroid(polygon)`.
- Transformations take the object first: `Reflect(obj, line or point)`, `Rotate(obj, 90°, centre)`, `Translate(obj, Vector((4, 0)))`, `Dilate(obj, factor, centre)`. Images are named A', B', ...
- Conics: `Ellipse(F1, F2, a)` (a = semi-major axis), `Hyperbola(F1, F2, a)`, `Parabola(focus, directrix)`, `Conic` through five points. `Center`, `Vertex` (all vertices), `Eccentricity`.
- Loci: the moving point must be ON a path, `P = Point(c)`. `Locus(Q, P)` draws the trace, `LocusEquation(Q, P)` gives its equation.
- Proof: `Prove(statement)` returns true, false, or `?` (cannot decide) for every position of the free points, not just the drawn one. `ProveDetails` adds the conditions that must hold, for example `{true, {"AreEqual[A,M]"}}` (true unless A = M). Statements: `AreCollinear`, `AreConcurrent`, `AreConcyclic`, `AreParallel`, `ArePerpendicular`, `AreEqual`, `AreCongruent`.
- Prove only knows what the construction says. Typed coordinates are free: `B = (3, 0)` is not "the reflection of A". Build relations with commands (`B = Reflect(A, M)`), and build centres from lines (intersections of bisectors, altitudes, medians): the prover answers `?` for `TriangleCenter` and `Centroid` points.
- `AreCollinear(...)` or `a == b` alone tests only the current drawing: evidence, not proof. Say so.

## Recipes
Triangle and its special objects:
```ggb
A = (0, 0)
B = (6, 0)
C = (2, 4)
t = Polygon(A, B, C)  → = t = 12; c = 6; a = 5.66; b = 4.47
M = Midpoint(A, B)  → = M = (3, 0)
k = Circle(A, B, C)  → = k: (x - 3)² + (y - 1)² = 10
O = Center(k)  → = O = (3, 1)
H = TriangleCenter(A, B, C, 4)  → = H = (2, 2)
G = Centroid(t)  → = G = (2.67, 1.33)
I = TriangleCenter(A, B, C, 1)  → = I = (2.41, 1.49)
ki = Incircle(A, B, C)  → = ki: (x - 2.41)² + (y - 1.49)² = 2.21
α = Angle(B, A, C)  → = α = 63.43°
d = Distance(A, C)  → = d = 4.47
ar = Area(t)  → = ar = 12
mb = PerpendicularBisector(A, B)  → = mb: x = 3
w = AngleBisector(B, A, C)  → = w: -0.53x + 0.85y = 0
hc = PerpendicularLine(C, Line(A, B))  → = hc: x = 2
```
Transformations:
```ggb
A = (1, 1)
B = (3, 1)
C = (2, 3)
t = Polygon(A, B, C)
r = Reflect(t, xAxis)
s = Rotate(t, 90°, A)  → = A'_{1} = (1, 1); B'_{1} = (1, 3); C'_{1} = (-1, 2); s = 2; c'_{1} = 2; a'_{1} = 2.24; b'_{1} = 2.24
u = Translate(t, Vector((4, 0)))
v = Dilate(t, 2, A)
av = Area(v)  → = av = 8
```
Conics:
```ggb
F1 = (-3, 0)
F2 = (3, 0)
el = Ellipse(F1, F2, 5)  → = el: 16x² + 25y² = 400
hy = Hyperbola(F1, F2, 2)  → = hy: -5x² + 4y² = -20
pa = Parabola((0, 1), y = -1)  → = pa: x² - 4y = 0
ec = Eccentricity(el)  → = ec = 0.6
V = Vertex(el)  → = V_{1} = (-5, 0); V_{2} = (5, 0); V_{3} = (0, -4); V_{4} = (0, 4)
```
Locus of a midpoint:
```ggb
c = Circle((0, 0), 4)
P = Point(c)
B = (8, 0)
Q = Midpoint(P, B)
L = Locus(Q, P)
le = LocusEquation(Q, P)  → = le: x² - 8x + y² = -12
```
Proof: Euler line, centres built from lines:
```ggb
A = (0, 0)
B = (6, 0)
C = (2, 4)
O = Intersect(PerpendicularBisector(A, B), PerpendicularBisector(B, C))  → = O = (3, 1)
H = Intersect(PerpendicularLine(C, Line(A, B)), PerpendicularLine(A, Line(B, C)))  → = H = (2, 2)
G = Intersect(Line(A, Midpoint(B, C)), Line(B, Midpoint(A, C)))  → = G = (2.67, 1.33)
p = Prove(AreCollinear(O, H, G))  → = p = true
pd = ProveDetails(AreCollinear(O, H, G))  → = pd = {true, {"AreCollinear[A,B,C]", "AreEqual[A,B]"}}
n = AreCollinear(O, H, G)  → = n = true
```
Proof: Thales (B built from A), four points on a circle:
```ggb
M = (0, 0)
A = (-3, 0)
B = Reflect(A, M)
c = Circle(M, A)
C = Point(c)
p = Prove(ArePerpendicular(Line(A, C), Line(B, C)))  → = p = true
pd = ProveDetails(ArePerpendicular(Line(A, C), Line(B, C)))  → = pd = {true, {"AreEqual[A,M]"}}
D = Point(c)
E = Point(c)
q = Prove(AreConcyclic(A, B, D, E))  → = q = true
SetCoords(D, 0, 3)
yD = y(D)  → = yD = 3
```
The same Thales statement with B typed in is false (B is free):
```ggb
M = (0, 0)
A = (-3, 0)
B = (3, 0)
c = Circle(M, A)
C = Point(c)
p = Prove(ArePerpendicular(Line(A, C), Line(B, C)))  → = p = false
```

## Traps
```ggb-trap
Circumcircle((0, 0), (4, 0), (0, 3))  → not a command
ggb: A = (0, 0)
ggb: B = (6, 0)
ggb: C = (2, 4)
ggb: O = TriangleCenter(A, B, C, 3)
ggb: H = TriangleCenter(A, B, C, 4)
ggb: G = TriangleCenter(A, B, C, 2)
p = Prove(AreCollinear(O, H, G))  → ?: the prover cannot use TriangleCenter
ggb: P = (4, 0)
ggb: Q = Midpoint(P, (8, 0))
L = Locus(Q, P)  → P has typed coordinates, not Point(path)
```
- `Prove` answering `?` means "could not decide". Report "could not prove", never "false".
- Several points made with `Point(c)` all start at the same spot; they are still independent for `Prove`, but move them apart with `SetCoords` before showing the drawing.
