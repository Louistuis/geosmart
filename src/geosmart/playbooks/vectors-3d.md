# Vectors and 3D

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. `→ =` shows the exact string returned.

## Rules
- A triple `(x, y, z)` is a 3D point; `Vector((x, y, z))` or `Vector(A, B)` is a vector. Lowercase names default to vectors, uppercase to points: `u = (1, 2, 3)` makes a vector.
- Products: `Dot(u, v)` (or `u * v`), `Cross(u, v)` (or `u ⊗ v`). Length: `Length(u)` or `abs(u)`. Unit vector: `UnitVector(u)`.
- Lines: `Line(A, B)` or `Line(A, u)` (through A along vector u). Planes: `Plane(A, B, C)`, `Plane(A, l)` (point and line), `PerpendicularPlane(A, u)` (normal vector u), or an equation `2x - y + z = 4`.
- Intersections: `Intersect(line, plane)` gives a point, `IntersectPath(plane, plane)` or `Intersect(plane, plane)` gives the line, `Intersect(sphere, plane)` gives a circle.
- Distances and angles: `Distance(P, plane)`, `Distance(P, line)`, `Distance(line, line)` (skew lines too), `Angle(u, v)`, `Angle(line, plane)`, `Angle(plane, plane)`.
- Solids: `Sphere(M, r)`, `Cube(A, B)`, `Pyramid(A, B, C, apex)`, `Prism(A, B, C, top)`, `Cone(base centre, apex, r)`, `Cylinder(A, B, r)`, `Tetrahedron(A, B)`. `Volume(solid)`, `Area` on faces, `Net(solid, 1)`.
- Surfaces: `z = x^2 + y^2` as a function `f(x, y)`, parametric `Surface(u, v, expr..., u, a, b, v, c, d)`, revolution `Surface(f, 2 pi)` (about the x-axis).
- Exact work (normal vectors, parameters, systems) belongs in the cas tool; the drawing belongs in run_commands.
- The 3D view: `SetPerspective("AGT")` shows algebra, graphics, 3D; `SetViewDirection(Vector((1, 1, 1)))`, `ZoomIn(-5, -5, -5, 5, 5, 5)` frames a box (six arguments).

## Recipes
Vectors:
```ggb
A = (1, 2, 3)
B = (3, 0, 1)
u = Vector(A, B)  → =
v = Vector((1, 1, 0))  → =
Dot(u, v)  → =
w = Cross(u, v)  → =
Length(u)  → =
Angle(u, v)  → =
UnitVector(v)  → =
```
Lines, planes, intersections, distances:
```ggb
A = (1, 0, 2)
B = (3, 1, 0)
l = Line(A, B)  → =
p = Plane((0, 0, 1), (1, 0, 1), (0, 1, 2))  → =
q: 2x - y + z = 4  → =
S = Intersect(l, q)  → =
g = IntersectPath(p, q)  → =
Distance((0, 0, 0), q)  → =
Angle(l, q)  → =
n = PerpendicularPlane(A, Vector((1, 2, 2)))  → =
```
Solids:
```ggb
s = Sphere((0, 0, 0), 3)  → =
k = Cube((0, 0, 0), (2, 0, 0))  → =
Volume(k)  → =
P = Pyramid((0, 0, 0), (4, 0, 0), (4, 4, 0), (0, 4, 0), (2, 2, 3))  → =
Volume(P)  → =
c = Intersect(s, z = 1)  → =
```
Exact in CAS:
```cas
Cross((1, 2, 3), (4, 5, 6))  → =
Solve({x + y + z = 6, 2x - y + z = 3, x + 2y - z = 2}, {x, y, z})  → =
```

## Traps
- `u = (1, 2, 3)` is a vector, `U = (1, 2, 3)` a point. Name points with capitals.
- `Line(A, B)` with two vectors is not the line through them; use points.
- `Intersect(plane, plane)` and `IntersectPath(plane, plane)` both give the line in recent versions; if one returns `?`, try the other.
- Angle between a line and a plane is between 0° and 90°; between two lines GeoGebra may give the obtuse one.
- Volume of a revolved region is a calculus job (see calculus); `Surface(f, 2 pi)` only draws it.
