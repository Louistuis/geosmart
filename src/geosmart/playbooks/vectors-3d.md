# Vectors and 3D

Blocks: `ggb` = lines for run_commands, `cas` = one expression per cas call, `api` = ggb_api calls (`ggb:` lines are set-up through run_commands; `wait:` is a pause in ms). After `→ =` is the exact string the app returned.

## Rules
- `(x, y, z)` named with a capital is a point, with a lowercase letter a vector: `A = (1, 2, 3)`, `u = (1, 2, 3)`. `Vector(A, B)` and `Vector((1, 1, 0))` are always vectors.
- Products: `Dot(u, v)`, `Cross(u, v)`. Length `Length(u)`, unit vector `UnitVector(u)`, angle `Angle(u, v)`.
- Lines: `Line(A, B)`, `Line(A, u)` (through A along u), shown as `X = A + λ u`. Planes: `Plane(A, B, C)`, `Plane(P, line)`, `PerpendicularPlane(A, normal vector)`, or an equation `q: 2x - y + z = 4`.
- Intersections: `Intersect(line, plane)` gives a point; `Intersect(plane, plane)` and `IntersectPath(plane, plane)` give the line; `Intersect(sphere, plane)` gives a circle.
- Distances and angles: `Distance(P, plane)`, `Distance(P, line)`, `Distance(line, line)` (skew lines too), `Angle(line, plane)` (0° to 90°), `Angle(plane, plane)`.
- Solids create their vertices, edges and faces with free letters: name the solid and read it with `Volume(solid)`. `Sphere(M, r)`, `Cube(A, B)`, `Tetrahedron(A, B)` (regular, base in the xy-plane), `Pyramid(base points..., apex)`, `Prism(base points..., first top point)`, `Cylinder(A, B, r)`, `Cone(base centre, apex, r)`, `Net(solid, 1)` (unfolded, value = area).
- Surfaces: `h(x, y) = x^2 + y^2`, parametric `Surface(u, v, expr, u, a, b, v, c, d)` gives (u, v, expr), revolution `Surface(f, 2 pi)` about the x-axis.
- Exact work (normal vectors, parameters, systems) in the cas tool: `Cross((2, 1, -2), (1, 0, 3))`, and solve for the line parameter.
- The 3D view: `SetViewDirection(Vector((1, 1, 1)))` and the six-number `ZoomIn(xmin, ymin, zmin, xmax, ymax, zmax)` act only when the 3D view is open. Open it with ggb_api `setPerspective("AGT")`, give it a moment, then send the view commands in the next call. The view turns and zooms with an animation.

## Recipes
Vectors:
```ggb
A = (1, 2, 3)
B = (3, 0, 1)
u = Vector(A, B)  → = u = (2, -2, -2)
v = Vector((1, 1, 0))  → = v = (1, 1, 0)
sp = Dot(u, v)  → = sp = 0
w = Cross(u, v)  → = w = (2, -2, 4)
L = Length(u)  → = L = 3.46
α = Angle(u, v)  → = α = 90°
e1 = UnitVector(v)  → = e1 = (0.71, 0.71, 0)
```
Lines, planes, intersections, distances:
```ggb
A = (1, 0, 2)
B = (3, 1, 0)
l = Line(A, B)  → = l: X = (1, 0, 2) + λ (2, 1, -2)
p = Plane((0, 0, 1), (1, 0, 1), (0, 1, 2))  → = p: -y + z = 1
q: 2x - y + z = 4  → = q: 2x - y + z = 4
S = Intersect(l, q)  → = S = (1, 0, 2)
g = Intersect(p, q)  → = g: X = (1.5, -0.5, 0.5) + λ (0, 2, 2)
g2 = IntersectPath(p, q)  → = g2: X = (1.5, -0.5, 0.5) + λ (0, 2, 2)
d = Distance((0, 0, 0), q)  → = d = 1.63
β = Angle(l, q)  → = β = 7.82°
n = PerpendicularPlane(A, Vector((1, 2, 2)))  → = n: x + 2y + 2z = 5
m = Line((0, 0, 5), Vector((1, 0, 0)))  → = m: X = (0, 0, 5) + λ (1, 0, 0)
pl = Plane((0, 0, 5), l)  → = pl: 3x - 4y + z = 5
```
Skew lines:
```ggb
l = Line((0, 0, 0), (1, 0, 0))
m = Line((0, 1, 1), (0, 2, 1))
d = Distance(l, m)  → = d = 1
```
Solids:
```ggb
s = Sphere((0, 0, 0), 3)  → = s: x² + y² + z² = 9
c = Intersect(s, z = 1)  → = c: X = (0, 0, 1) + (2.83 cos(t), 2.83 sin(t), 0)
k = Cube((0, 0, 0), (2, 0, 0))
vk = Volume(k)  → = vk = 8
P = Pyramid((0, 0, 0), (4, 0, 0), (4, 4, 0), (0, 4, 0), (2, 2, 3))
vp = Volume(P)  → = vp = 16
T = Tetrahedron((0, 0, 0), (2, 0, 0))
vt = Volume(T)  → = vt = 0.94
cy = Cylinder((0, 0, 0), (0, 0, 4), 1)
vc = Volume(cy)  → = vc = 12.57
co = Cone((0, 0, 0), (0, 0, 3), 2)
vo = Volume(co)  → = vo = 12.57
pr = Prism((0, 0, 0), (2, 0, 0), (0, 2, 0), (0, 0, 3))
vr = Volume(pr)  → = vr = 6
```
Net of a cube:
```ggb
k = Cube((0, 0, 0), (2, 0, 0))
nk = Net(k, 1)  → its value is the area of the net, 24
```
Surfaces:
```ggb
f(x) = sqrt(x)
s = Surface(f, 2 pi)  → = s(u,v) = (u, sqrt(u) cos(v), sqrt(u) sin(v))
s2 = Surface(u, v, u^2 + v^2, u, -1, 1, v, -1, 1)  → = s2(u,v) = (u, v, u² + v²)
h(x, y) = x^2 + y^2  → = h(x, y) = x² + y²
```
Exact in CAS (normal vector, plane, line parameter):
```cas
Cross((2, 1, -2), (1, 0, 3))  → = (3, -8, -1)
Dot((3, -8, -1), (x - 1, y, z - 2)) = 0  → = 3x - 8y - z - 1 = 0
Solve(2(1 + 2t) - t + (2 - 2t) = 4, t)  → = {t = 0}
Solve({x + y + z = 6, 2x - y + z = 3, x + 2y - z = 2}, {x, y, z})  → = {{x = 1, y = 2, z = 3}}
```
3D view:
```api
setPerspective("AGT")
wait: 2500
ggb: k = Cube((0, 0, 0), (2, 0, 0))
ggb: SetViewDirection(Vector((1, 1, 1)))
ggb: ZoomIn(-3, -3, -3, 3, 3, 3)
setPerspective("AG")
```

## Traps
```ggb-trap
ggb: u = (1, 2, 0)
ggb: v = (3, 1, 0)
g = Line(u, v)  → two vectors are not two points: nothing is made
```
```ggb
l = Line((0, 0, 0), (1, 0, 0))
m = Line((0, 0, 0), (-1, 1, 0))
γ = Angle(l, m)  → = γ = 135°
```
- Name points with capitals: `u = (1, 2, 3)` is a vector, `U = (1, 2, 3)` a point.
- Solids name their parts with free letters; `Cylinder` and `Cone` take small letters for their circles and surfaces, `e` included. After that `e^x` is no longer Euler's number: write `exp(x)`.
- `Angle(l, m)` between two lines may give the obtuse angle; take 180° minus it if needed.
- A volume of revolution is a calculus job (pi Integral(f(x)^2, a, b)); `Surface(f, 2 pi)` only draws it.
