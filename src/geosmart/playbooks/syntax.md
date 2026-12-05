# Command language: rules and pitfalls

Blocks: `ggb` = lines for run_commands, `cas` = one expression for the cas tool. Text after `→` is the result, never part of the command; `→ =` shows the exact string the app returns.

## Rules
- English command names with parentheses: `Circle(A, 3)`. Decimal point, comma between arguments: `(1.5, 2)`.
- Name everything: `name = expression`. Without a name GeoGebra picks one (points A, B; numbers a, b; functions f, g; lists l1; texts text1) and run_commands returns it in `created`.
- The first letter decides the type of a coordinate pair: `A = (1, 2)` is a point, `v = (1, 2)` a vector. `(2; 30°)` is polar.
- `f(x) = ...` makes a function. `g: y = 2x + 1` names a line, `c: x^2 + y^2 = 9` a conic. An equation in x and y is never a function: `y = x^2` is a parabola object and `p(2)` on it fails.
- `=` assigns, `==` compares. Assigning to an existing name redefines it (and can delete objects that depended on its old type).
- A name must exist before it is used. `r = k + 1` with no `k` fails: no sliders are made for you.
- Reserved: `x`, `y`, `z`, `xAxis`, `yAxis`, `zAxis`, `xOyPlane`. `e` is Euler's number and `i` the imaginary unit only while no object has that name, so never name objects `e` or `i`. Use `pi`, `exp(x)` or `e^x`.
- Multiplication: `2x`, `2 x`, `a x`, `a*x`. Write `*` or a space between names; `a(x + 1)` is a product when `a` is a number and a function call when `a` is a function. In the CAS a multi-letter word such as `ab` is ONE variable.
- Subscripts: `A_1`, `x_{12}`. Primes are allowed in names: `A'`. `f'(x)` and `f''(x)` are derivatives.
- Functions are in radians. Degrees need the degree sign: `sin(30°)`. Inverse functions return radians (`asin`) or degrees (`asind`, `acosd`, `atand`).
- `ln(x)` natural, `lg(x)` base 10, `ld(x)` base 2, `log(b, x)` base b. Avoid bare `log(x)`. Also `sqrt`, `cbrt`, `nroot(x, n)`, `abs`, `floor`, `ceil`, `round(x, digits)`, `sgn`, `exp`.
- Display is rounded (2 decimals by default), the stored value is a double. For more digits call ggb_api `setRounding("5")` or read ggb_api `getValue(name)`.
- run_commands (Algebra view) computes in floating point. The cas tool is exact. Same input, different answer type: see the last two blocks.
- Lists: `{1, 2, 3}`, index from 1 with `l(2)` or `Element(l, 2)`, negative index counts from the end. Arithmetic on lists is element by element.
- Conditions: `If(cond, then)`, `If(cond, then, else)`, chain `If(c1, a, c2, b, else)`. Operators `&&`, `||`, `!`, `==`, `!=`, `<=`, `>=`, and `a < x < b`.
- Text is `"..."`; `+` joins text with any object's value: `"n = " + n`.

## Recipes
```ggb
a = 5
b = 2a + 1  → =
A = (1, 2)
v = (3, 4)
P = (2; 30°)  → =
x(A) + y(A)  → =
Length(v)  → =
f(x) = x^2 - 4x + 3
f(2)  → =
f'(x)  → =
g: y = 2x + 1
c: x^2 + y^2 = 9
a == 5  → =
c2 = a b  → =
k(x) = a x^2 + b x  → =
m(x) = x (x + 1)  → =
```
Degrees and radians:
```ggb
sin(30°)  → =
sin(30)  → =
asin(0.5)  → =
asind(0.5)  → =
α = 40°
cos(α)  → =
B = (1, 0)
O = (0, 0)
C = (0, 1)
Angle(B, O, C)  → =
Angle(C, O, B)  → =
ln(e^2)  → =
lg(1000)  → =
log(2, 8)  → =
```
Lists and sequences:
```ggb
l = {4, 8, 15, 16, 23, 42}
l(2)  → =
l(-1)  → =
Length(l)  → =
Sum(l)  → =
2 l + 1  → =
Sequence(k^2, k, 1, 5)  → =
Sequence(k, k, 0, 1, 0.25)  → =
Sequence(4)  → =
3..7  → =
Zip(p * q, p, {1, 2, 3}, q, {4, 5, 6})  → =
KeepIf(x > 10, l)  → =
CountIf(x > 10, l)  → =
First(l, 2)  → =
Last(l, 2)  → =
Take(l, 2, 4)  → =
Append(l, 99)  → =
Join(l, {1, 2})  → =
Sort({3, 1, 2})  → =
Reverse({3, 1, 2})  → =
IndexOf(15, l)  → =
Unique({1, 1, 2})  → =
Remove({1, 2, 3, 4}, {2, 4})  → =
Flatten({{1, 2}, {3}})  → =
pts = Sequence((k, k^2), k, -2, 2)  → =
```
Conditions, booleans, text:
```ggb
h(x) = If(x < 0, -x, x^2)
h(-3)  → =
p(x) = If(x < 0, 0, x < 2, x, 2)
p(1)  → =
q(x) = If(0 <= x <= 3, x^2)
q(2)  → =
n = 7
t = If(n > 5, "big", "small")  → =
ok = n > 5 && n < 10  → =
Mod(n, 2) == 1  → =
IsDefined(n)  → =
txt = "n = " + n  → =
```
Exact (cas tool) against floating point (run_commands):
```cas
1/3 + 1/6  → =
sqrt(8)  → =
2^100  → =
sin(pi/3)  → =
Numeric(sqrt(8), 12)  → =
```
```ggb
1/3 + 1/6  → =
sqrt(8)  → =
2^100  → =
```

## Traps
Each of these lines fails or gives an undefined object (`?`):
```ggb-trap
r = k + 1  → k does not exist
Midpoint(1, 2)  → wrong argument types
Circl((0, 0), 1)  → unknown command
Element({1, 2, 3}, 5)  → index out of range
sqrt(-4)  → no real value (complex: see discrete-complex)
ln(0)  → undefined
Intersect(x^2 + y^2 = 1, y = 5)  → no intersection: the point exists but is undefined
```
- "No effect" from run_commands means rejected: unknown command, wrong argument count or types, or an unknown name. Fix the syntax; do not repeat the same line.
- A created object whose value is `?` is undefined: outside the domain, no intersection, empty result. Dependent objects become `?` too.
- `Angle(B, O, C)` is measured anticlockwise from B to C around O. A reflex result means the outer points are in the wrong order.
- `Rotate(A, 90)` rotates by 90 radians. Write `90°`.
- A function restricted with `If(0 <= x <= 3, ...)` is `?` outside that interval.
- Keep lists homogeneous: mixed types cannot be plotted or used in statistics commands.
- Sequence needs the variable as the second argument: `Sequence(k^2, k, 1, 5)`, not `Sequence(k^2, 1, 5)`.
- Scripting commands (SetColor, ZoomIn, SetValue) create nothing: see the scripting playbook for how success is reported.
