# Command language: rules and pitfalls

Blocks: `ggb` = lines for run_commands, `cas` = one cas call per line, `api` = ggb_api calls; a `ggb:` line is set-up sent through run_commands. After `→ =` is the exact string the app returned (run_commands: the value of each object the line created).

## Rules
- English command names, parentheses, commas between arguments, decimal points: `Circle(A, 3)`, `(1.5, 2)`. run_commands rejects semicolons and Norwegian or other translated command names, also when GeoGebra runs in Norwegian.
- Name every result: `name = expression`. Unnamed results take the next free letter (numbers a, b, c, d, then e; points A, B, ...; lists l1, l2), so the fifth unnamed number is called `e` and from then on `e^x` means that number (Traps).
- Commands that build several objects name the parts too: `Polygon(A, B, C)` creates the sides `a`, `b`, `c` (side a opposite A); `Cylinder`, `Cone`, `Cube` create circles, points and faces with free letters.
- Assigning to an existing name redefines it, even with another type, and deletes objects that depended on the old one: `c = Circle(A, B, C)` after `Polygon(A, B, C)` replaces side c and deletes the polygon.
- Never name objects `x`, `y`, `z`, `e`, `i` or `r`: `z = 5` makes the plane z = 5, `r = 1 + cos(θ)` makes a polar curve, and `e`, `i` stop meaning Euler's number and the imaginary unit. Function names are taken too: `lg = FitLogistic(...)` is renamed `lg_{1}`.
- The first letter decides the type of a coordinate pair or triple: `A = (1, 2)` is a point, `v = (1, 2)` a vector. `(2; 30°)` is polar.
- `f(x) = ...` is a function. `g: y = 2x + 1` names a line, `c: x^2 + y^2 = 9` a conic. `=` assigns, `==` compares.
- A name must exist before it is used; no sliders are made for unknown names.
- Multiplication: `2x`, `a x`, `a*x`, `a b`; `x (x + 1)` is a product. `a(x + 1)` is a call when `a` is a function. In the CAS a multi-letter word such as `ab` is one variable.
- Radians by default; degrees need `°`: `sin(30°)`, `Rotate(A, 90°, O)`. `asin` gives radians, `asind` an angle in degrees.
- `ln`, `lg` (base 10), `log(b, x)`, `exp`, `sqrt`, `abs`, `round(x, 2)`.
- run_commands computes in floating point and shows 2 decimals; the cas tool is exact. More digits: ggb_api `setRounding("5")` (back to 2 on a new construction) or `getValue(name)`.
- In the cas tool `e` is a plain letter: write `exp(x)`. Answers print Euler's number as `ℯ` and the imaginary unit as `ί`.
- Lists `{1, 2, 3}`: `l(2)` or `Element(l, 2)` (from 1, `l(-1)` is the last). Arithmetic on lists is element by element.
- Conditions: `If(c, a)`, `If(c, a, b)`, `If(c1, a, c2, b, else)`; `&&`, `||`, `!`, `!=`, `a < x < b`. Text: `"n = " + n`.

## Recipes
```ggb
a = 5
b = 2a + 1  → = b = 11
A = (1, 2)
P = (2; 30°)  → = P = (2; 30°)
s = x(A) + y(A)  → = s = 3
v = (3, 4)
L = Length(v)  → = L = 5
f(x) = x^2 - 4x + 3
w = f(2)  → = w = -1
f'(x)  → = f'(x) = 2x - 4
g: y = 2x + 1  → = g: y = 2x + 1
c: x^2 + y^2 = 9  → = c: x² + y² = 9
t = a == 5  → = t = true
c2 = a b  → = c2 = 55
k(x) = a x^2 + b x  → = k(x) = 5 x² + 11 x
m(x) = x (x + 1)  → = m(x) = x (x + 1)
```
```api
ggb: v = (3, 4)
getObjectType("v")  → = vector
ggb: V = (3, 4)
getObjectType("V")  → = point
ggb: u = (1, 2, 3)
getObjectType("u")  → = vector
```
Degrees and radians:
```ggb
s1 = sin(30°)  → = s1 = 0.5
s2 = sin(30)  → = s2 = -0.99
r1 = asin(0.5)  → = r1 = 0.52
r2 = asind(0.5)  → = r2 = 30°
α = 40°
c1 = cos(α)  → = c1 = 0.77
B = (1, 0)
O = (0, 0)
C = (0, 1)
β = Angle(B, O, C)  → = β = 90°
γ = Angle(C, O, B)  → = γ = 270°
n1 = ln(exp(2))  → = n1 = 2
n2 = lg(1000)  → = n2 = 3
n3 = log(2, 8)  → = n3 = 3
rd = round(3.14159, 2)  → = rd = 3.14
```
Lists and sequences:
```ggb
l = {4, 8, 15, 16, 23, 42}
a1 = l(2)  → = a1 = 8
a2 = l(-1)  → = a2 = 42
n = Length(l)  → = n = 6
l2 = 2 l + 1  → = l2 = {9, 17, 31, 33, 47, 85}
sq = Sequence(k^2, k, 1, 5)  → = sq = {1, 4, 9, 16, 25}
st = Sequence(k, k, 0, 1, 0.25)  → = st = {0, 0.25, 0.5, 0.75, 1}
rg = 3..7  → = rg = {3, 4, 5, 6, 7}
pr = Zip(p * q, p, {1, 2, 3}, q, {4, 5, 6})  → = pr = {4, 10, 18}
big = KeepIf(x > 10, l)  → = big = {15, 16, 23, 42}
nb = CountIf(x > 10, l)  → = nb = 4
fi = First(l, 2)  → = fi = {4, 8}
ta = Take(l, 2, 4)  → = ta = {8, 15, 16}
ap = Append(l, 99)  → = ap = {4, 8, 15, 16, 23, 42, 99}
jo = Join(l, {1, 2})  → = jo = {4, 8, 15, 16, 23, 42, 1, 2}
so = Sort({3, 1, 2})  → = so = {1, 2, 3}
ix = IndexOf(15, l)  → = ix = 3
un = Unique({1, 1, 2})  → = un = {1, 2}
rm = Remove({1, 2, 3, 4}, {2, 4})  → = rm = {1, 3}
pts = Sequence((k, k^2), k, -2, 2)  → = pts = {(-2, 4), (-1, 1), (0, 0), (1, 1), (2, 4)}
```
Conditions, booleans, text:
```ggb
h(x) = If(x < 0, -x, x^2)
h1 = h(-3)  → = h1 = 3
p(x) = If(x < 0, 0, x < 2, x, 2)
p1 = p(1)  → = p1 = 1
q(x) = If(0 <= x <= 3, x^2)
n = 7
t = If(n > 5, "big", "small")  → = big
ok = n > 5 && n < 10  → = ok = true
odd = Mod(n, 2) == 1  → = odd = true
txt = "n = " + n  → = n = 7
```
Exact (cas tool) against floating point (run_commands):
```cas
1/3 + 1/6  → = 1 / 2
sqrt(8)  → = 2sqrt(2)
2^100  → = 1267650600228229401496703205376
sin(pi/3)  → = 1 / 2 sqrt(3)
Numeric(sqrt(8), 12)  → = 2.82842712475
Simplify(ab - a b)  → = -a b + ab
```
```ggb
d1 = 1/3 + 1/6  → = d1 = 0.5
d2 = sqrt(8)  → = d2 = 2.83
d3 = 2^100  → = d3 = 1.26765060022823 ⋅ 10³⁰
```

## Traps
Rejected or undefined (`?`):
```ggb-trap
r = k + 1  → k does not exist
Midpoint(1, 2)  → wrong argument types
Circl((0, 0), 1)  → unknown command
Løs(x^2 = 4)  → Norwegian name
Circle((0, 0); 2)  → semicolon
el = Element({1, 2, 3}, 5)  → index out of range
sr = sqrt(-4)  → no real value
lm = ln(-1)  → no real value
S = Intersect(x^2 + y^2 = 1, y = 5)  → no intersection: (?, ?)
```
Defined, but not what you may expect:
```ggb
w1 = ln(0)  → = w1 = -∞
w2 = 1/0  → = w2 = ∞
```
Five unnamed numbers, then `e^x`:
```ggb
1
2
3
4
5  → = e = 5
f(x) = e^x  → = f(x) = 5^x
```
- "No effect" from run_commands means rejected: unknown command, wrong argument count or types, or an unknown name. Fix the syntax; do not resend the same line.
- An object whose value is `?` is undefined (outside the domain, no intersection, empty result); objects that depend on it become `?` too.
- `Angle(B, O, C)` goes anticlockwise from B to C around O: swap the outer points for the other angle.
- `Sequence(k^2, k, 1, 5)` needs the variable as the second argument.
- Scripting commands (SetColor, ZoomIn, SetValue) create nothing; see the scripting playbook.
