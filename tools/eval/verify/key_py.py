# Derivation B of the answer key: Python stdlib only (fractions, decimal, math).
# Deliberately uses different methods from key_node.mjs. Run: python3 -I key_py.py
import json
from fractions import Fraction as F
from decimal import Decimal as D, getcontext
from itertools import product, permutations
from math import comb, factorial

getcontext().prec = 80
S = lambda f: str(f.numerator) if f.denominator == 1 else f"{f.numerator}/{f.denominator}"
def trunc(d, n):
    s = format(d, 'f'); ip, fp = s.split('.'); return ip + '.' + fp[:n]

out = {}
# r1-stationary: rational root test on 3x^2-12x+9
roots = sorted({F(p, q) for p in range(-9, 10) for q in (1, 3) if 3*F(p, q)**2 - 12*F(p, q) + 9 == 0})
out['r1-stationary'] = [S(r) for r in roots]
# r1-dice-sum8: count with product()
out['r1-dice-sum8'] = S(F(sum(1 for a, b in product(range(1, 7), repeat=2) if a + b == 8), 36))
# r1-cross: via Levi-Civita / determinant cofactors written differently
a, b = (2, -1, 3), (1, 4, -2)
out['r1-cross'] = [str(a[(i+1) % 3]*b[(i+2) % 3] - a[(i+2) % 3]*b[(i+1) % 3]) for i in range(3)]
# r1-fence: vertex of A(x)=60x-2x^2 at x=-b/(2a)
x = F(60, 4); out['r1-fence'] = S(60*x - 2*x*x)
# r1-atleast-six: enumerate 6^4 outcomes
out['r1-atleast-six'] = S(F(sum(1 for t in product(range(6), repeat=4) if 5 in t), 6**4))
# nt-modpow: Fermat reduction of the exponent, then pow
p = 1000000007
out['nt-modpow'] = str(pow(7, (10**18) % (p - 1), p))
out['nt-digitsum-fact'] = str(sum(map(int, str(factorial(200)))))
# nt-crt: constructive CRT
M = 7*11*13; x = 0
for r, m in ((3, 7), (5, 11), (7, 13)):
    Mi = M // m; x += r * Mi * pow(Mi, -1, m)
out['nt-crt'] = str(x % M)
# nt-trailing-zeros: Legendre's formula
n, z, q = 1000, 0, 5
while q <= n: z += n // q; q *= 5
out['nt-trailing-zeros'] = str(z)
# comb-paths: inclusion-exclusion formula
out['comb-paths'] = str(comb(14, 6) - comb(7, 3) * comb(7, 3))
# comb-derange-prob: inclusion-exclusion sum
out['comb-derange-prob'] = S(sum(F((-1)**k, factorial(k)) for k in range(11)))
# comb-necklace: Burnside with Euler phi formula
def phi(n): return sum(1 for k in range(1, n + 1) if __import__('math').gcd(k, n) == 1)
out['comb-necklace'] = str(sum(phi(d) * 2**(12 // d) for d in range(1, 13) if 12 % d == 0) // 12)
# series-telescope: partial fractions 1/(n(n+2)) = (1/2)(1/n - 1/(n+2)); limit = (1/2)(1 + 1/2)
out['series-telescope'] = S(F(1, 2) * (1 + F(1, 2)))
# high precision
out['hp-sqrt2-40'] = trunc(D(2).sqrt(), 40)
out['hp-e-35'] = trunc(D(1).exp(), 35)
# pi by Gauss-Legendre
a_, b_, t_, p_ = D(1), 1 / D(2).sqrt(), D(1) / 4, D(1)
for _ in range(8):
    an = (a_ + b_) / 2; b_ = (a_ * b_).sqrt(); t_ -= p_ * (a_ - an)**2; a_ = an; p_ *= 2
out['hp-pi-35'] = trunc((a_ + b_)**2 / (4 * t_), 35)
out['hp-ln3-30'] = trunc(D(3).ln(), 30)
# la-det4: Laplace expansion with permutations (Leibniz formula)
Mx = [[2, -1, 0, 3], [1, 3, -2, 0], [0, 4, 1, -1], [5, 0, 2, 1]]
def sign(pm):
    s = 1
    for i in range(len(pm)):
        for j in range(i + 1, len(pm)):
            if pm[i] > pm[j]: s = -s
    return s
det = 0
for pm in permutations(range(4)):
    t = sign(pm)
    for i in range(4): t *= Mx[i][pm[i]]
    det += t
out['la-det4'] = str(det)
# la-solve3: Cramer's rule
A = [[2, 1, -1], [1, -3, 2], [4, 2, 5]]; bb = [3, -1, 7]
def det3(m): return (m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1]) - m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0]) + m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]))
d0 = det3(A)
out['la-solve3'] = [S(F(det3([[bb[r] if c == k else A[r][c] for c in range(3)] for r in range(3)]), d0)) for k in range(3)]
# geo-circumcentre: determinant formula
(ax, ay), (bx, by), (cx, cy) = (0, 0), (4, 0), (1, 3)
dd = 2 * (ax*(by-cy) + bx*(cy-ay) + cx*(ay-by))
ux = F((ax*ax+ay*ay)*(by-cy) + (bx*bx+by*by)*(cy-ay) + (cx*cx+cy*cy)*(ay-by), dd)
uy = F((ax*ax+ay*ay)*(cx-bx) + (bx*bx+by*by)*(ax-cx) + (cx*cx+cy*cy)*(bx-ax), dd)
out['geo-circumcentre'] = [S(ux), S(uy)]
out['geo-circumradius-sq'] = S((bx-ux)**2 + (by-uy)**2)
# geo-shoelace: half |cross product| of edge vectors
ux_, uy_, vx_, vy_ = 4-1, -1-2, 6-1, 5-2
out['geo-shoelace'] = S(F(abs(ux_*vy_ - uy_*vx_), 2))
# 3d-point-plane: foot of perpendicular, then length
t = F(7 - (2*1 - 2 + 2*3), 9); foot = (1 + 2*t, 2 - t, 3 + 2*t)
dist2 = (foot[0]-1)**2 + (foot[1]-2)**2 + (foot[2]-3)**2
out['3d-point-plane'] = S(F(int(dist2.numerator**0.5), int(dist2.denominator**0.5)))
# 3d-tetra-volume: base triangle area * height / 3 (base in xy-plane: O,(2,0,0),(0,3,0), apex height 4)
out['3d-tetra-volume'] = S(F(1, 3) * F(2*3, 2) * 4)
# conic-ecc: e = sqrt(1 - b^2/a^2)
e2 = 1 - F(9, 25); out['conic-ecc'] = S(F(int(e2.numerator**0.5), int(e2.denominator**0.5)))
# int-xex: power series of x e^x integrated term by term: sum 2^(k+2)/(k!(k+2))
s = D(0)
for k in range(120): s += D(2)**(k+2) / (D(factorial(k)) * (k+2))
out['int-xex-30'] = trunc(s, 28)

# ----- batch 2 -----
# calc-deriv-expr: compare key with a Decimal central difference at the same style of points
import math
def f(x): return x * x * x.ln()
def kk(x): return 2 * x * x.ln() + x
err = max(abs((f(x + D('1e-20')) - f(x - D('1e-20'))) / D('2e-20') - kk(x)) for x in (D('0.7'), D('1.9'), D('3.3')))
out['calc-deriv-expr'] = '2*x*ln(x)+x' if err < D('1e-15') else 'MISMATCH'
# int-quartic: substitution u = 1+x^4 gives (1/4) ln u from 1 to 2; check that by Decimal Simpson of the original integrand
g = lambda x: x**3 / (1 + x**4)
n = 1000; h = D(1) / n
simp = (g(D(0)) + g(D(1)) + sum((4 if i % 2 else 2) * g(i * h) for i in range(1, n))) * h / 3
out['int-quartic'] = 'ln(2)/4' if abs(simp - D(2).ln() / 4) < D('1e-12') else 'MISMATCH'
# ode-ivp: exact Taylor coefficients (k+1) a_{k+1} = a_k + [k == 1], a_0 = 1, summed at x = 1
a = [F(1)]
for k in range(40): a.append((a[k] + (1 if k == 1 else 0)) / (k + 1))
yy = sum(a); out['ode-ivp'] = '2*e-2' if abs(D(yy.numerator) / D(yy.denominator) - (2 * D(1).exp() - 2)) < D('1e-40') else 'MISMATCH'
# series-n2-3n: closed form sum n^2 x^n = x(1+x)/(1-x)^3 at x = 1/3
x = F(1, 3); out['series-n2-3n'] = S(x * (1 + x) / (1 - x)**3)
out['nt-tower'] = str(pow(3, 3**100, 10**10))
out['nt-totient-sum'] = str(sum(sum(1 for k in range(1, m + 1) if math.gcd(k, m) == 1) for m in range(1, 1001)))
# prob-flush: sequential drawing, second..fifth card same suit as the first
out['prob-flush'] = S(F(12, 51) * F(11, 50) * F(10, 49) * F(9, 48))
# la-inverse3: adjugate / determinant
Mm = [[1, 2, 0], [0, 1, 3], [2, 0, 1]]
def minor(m, i, j): return [[m[r][c] for c in range(3) if c != j] for r in range(3) if r != i]
def det2(m): return m[0][0]*m[1][1] - m[0][1]*m[1][0]
dM = det3(Mm)
out['la-inverse3'] = [S(F((-1)**(i + j) * det2(minor(Mm, j, i)), dM)) for i in range(3) for j in range(3)]
# geo-incentre: right angle at the origin, so the incentre is (r, r) with r = area / semiperimeter
r = F(6 * 8, 2) / F(6 + 8 + 10, 2); out['geo-incentre'] = [S(r), S(r)]
# 3d-skew: minimise |P1 + t d1 - P2 - s d2|^2 with the 2x2 normal equations
d1, d2, w = (1, 1, 0), (0, 1, 1), (1, -1, -3)  # w = P1 - P2
dot = lambda u, v: sum(p * q for p, q in zip(u, v))
a11, a12, a22 = dot(d1, d1), -dot(d1, d2), dot(d2, d2)
b1, b2 = -dot(w, d1), dot(w, d2)
det_ = a11 * a22 - a12 * a12
t = F(b1 * a22 - a12 * b2, det_); s_ = F(a11 * b2 - a12 * b1, det_)
v = [w[i] + t * d1[i] - s_ * d2[i] for i in range(3)]
out['3d-skew'] = 'sqrt(3)/3' if sum(c * c for c in v) == F(1, 3) else 'MISMATCH ' + str(sum(c * c for c in v))

# ----- batch 3 -----
key = lambda t: t * math.sin(t) + math.cos(t)
def simpson(fn, a, b, n=2000):
    h = (b - a) / n
    return (fn(a) + fn(b) + sum((4 if i % 2 else 2) * fn(a + i * h) for i in range(1, n))) * h / 3
ok = all(abs(simpson(lambda x: x * math.cos(x), 0.5, t) - (key(t) - key(0.5))) < 1e-10 for t in (1.0, 2.2, 3.7))
out['r2-antideriv'] = 'x*sin(x)+cos(x)' if ok else 'MISMATCH'
# r1-quad-closed: exact arithmetic in Q(sqrt 2), pairs (a, b) = a + b sqrt2
def qmul(p, q): return (p[0]*q[0] + 2*p[1]*q[1], p[0]*q[1] + p[1]*q[0])
ok = all(qmul(r, r)[0] - 2*r[0] - 1 == 0 and qmul(r, r)[1] - 2*r[1] == 0 for r in ((F(1), F(-1)), (F(1), F(1))))
out['r1-quad-closed'] = ['1-sqrt(2)', '1+sqrt(2)'] if ok else 'MISMATCH'
# r2-binom: distribution by repeated convolution
dist = [F(1)]
for _ in range(10):
    nd = [F(0)] * (len(dist) + 1)
    for k, pk in enumerate(dist): nd[k] += pk * F(3, 4); nd[k + 1] += pk * F(1, 4)
    dist = nd
out['r2-binom'] = S(dist[3])
# locus-apollonius: points on the x-axis with |x| = 2|x-3| are x = 2 and x = 6, a diameter
out['locus-apollonius'] = [S(F(2 + 6, 2)), '0', S(F(6 - 2, 2))]
out['hp-cbrt10-32'] = trunc(D(10) ** (D(1) / 3), 32)
lim = 10**6 + 1; sv = bytearray([1]) * lim; sv[0] = sv[1] = 0
for i in range(2, int(lim**0.5) + 1):
    if sv[i]: sv[i*i::i] = bytearray(len(sv[i*i::i]))
ps = [i for i in range(lim) if sv[i]]
n = 10**12 + 1
while any(n % p == 0 for p in ps if p * p <= n): n += 1
out['nt-next-prime'] = str(n)
out['comb-domino'] = str(sum(comb(12 - k, k) for k in range(7)))
out['int-log1p'] = 'pi^2/12' if abs(sum((-1)**(k + 1) / k**2 for k in range(1, 200001)) - math.pi**2 / 12) < 1e-9 else 'MISMATCH'
# r2-plane-origin: intercept form x/1 + y/2 + z/3 = 1, distance 1/sqrt(1 + 1/4 + 1/9)
q = 1 / (F(1) + F(1, 4) + F(1, 9)); out['r2-plane-origin'] = S(F(math.isqrt(q.numerator), math.isqrt(q.denominator)))
N = 10**7; sv = bytearray([1]) * N; sv[0] = sv[1] = 0
for i in range(2, int(N**0.5) + 1):
    if sv[i]: sv[i*i::i] = bytearray(len(sv[i*i::i]))
out['nt-pi-1e7'] = str(sum(sv))

# ----- batch 4 -----
Mod = 10**12
def mm(X, Y): return [[(X[0][0]*Y[0][0] + X[0][1]*Y[1][0]) % Mod, (X[0][0]*Y[0][1] + X[0][1]*Y[1][1]) % Mod], [(X[1][0]*Y[0][0] + X[1][1]*Y[1][0]) % Mod, (X[1][0]*Y[0][1] + X[1][1]*Y[1][1]) % Mod]]
Rm, Bm, e = [[1, 0], [0, 1]], [[1, 1], [1, 0]], 10**15
while e:
    if e & 1: Rm = mm(Rm, Bm)
    Bm = mm(Bm, Bm); e >>= 1
out['nt-fib-1e15'] = str(Rm[0][1]).zfill(12)
# la-eigen3: det(A - l I) exactly in Q(sqrt2), l = 4 + b sqrt2
def qm(p, q): return (p[0]*q[0] + 2*p[1]*q[1], p[0]*q[1] + p[1]*q[0])
def qs(p, q): return (p[0] - q[0], p[1] - q[1])
def chk(l):
    d = qs((F(4), F(0)), l)  # 4 - l
    # det of tridiagonal [[d,1,0],[1,d,1],[0,1,d]] = d^3 - 2d
    return qs(qm(qm(d, d), d), qm((F(2), F(0)), d)) == (0, 0)
out['la-eigen3'] = ['4-sqrt(2)', '4', '4+sqrt(2)'] if all(chk(l) for l in ((F(4), F(-1)), (F(4), F(0)), (F(4), F(1)))) else 'MISMATCH'
# prob-coupon: expected steps E_k from k seen faces, E_k = 1 + (k/6) E_k + (1-k/6) E_{k+1}
E = F(0)
for k in range(5, -1, -1): E = (1 + (1 - F(k, 6)) * E) / (1 - F(k, 6))
out['prob-coupon'] = S(E)
out['hp-ln2-40'] = trunc(D(2).ln(), 40)
out['comb-stirling'] = str(sum((-1)**j * comb(4, j) * (4 - j)**10 for j in range(5)) // factorial(4))
out['geo-heron'] = '6*sqrt(6)' if F(9 * 4 * 3 * 2) == 36 * 6 else 'MISMATCH'
# ode-second: exact Taylor coefficients of y'' = -4y, y(0)=1, y'(0)=2, at x = pi/4 (Decimal)
cf = [F(1), F(2)]
for k in range(60): cf.append(-4 * cf[k] / ((k + 1) * (k + 2)))
pi_d = (a_ + b_)**2 / (4 * t_); xq = pi_d / 4
val = sum(D(c.numerator) / D(c.denominator) * xq**k for k, c in enumerate(cf))
out['ode-second'] = '1' if abs(val - 1) < D('1e-40') else 'MISMATCH'
sa = sum(D(-1)**n / (D(3)**n * (2*n + 1)) for n in range(150))
out['series-arctan'] = 'sqrt(3)*pi/6' if abs(sa - D(3).sqrt() * pi_d / 6) < D('1e-60') else 'MISMATCH'
out['conic-hyperbola'] = str(2 * math.isqrt(16 + 9))
out['nt-gcd-mersenne'] = str(2**math.gcd(120, 84) - 1)

# ----- batch 5 -----
h_ = F(1, 10**9); m_ = ((1 + h_)**2 - 1) / h_   # difference quotient, then round to the nearest integer slope
m_ = round(m_); out['construct-tangent'] = [str(m_), str(1 - m_ * 1)]
# r1-limit: Taylor series 1 - cos x = x^2/2 - x^4/24 ..., leading coefficient
out['r1-limit'] = S(F(1, factorial(2)))
out['hp-sqrt2-sqrt3-30'] = trunc(D(2).sqrt() + D(3).sqrt(), 30)
out['comb-subsets-mod5'] = str((2**20 + 4 * 16) // 5)
sick, healthy = 100, 9900
out['prob-bayes'] = S(F(sick * 99 // 100, sick * 99 // 100 + healthy * 5 // 100))
# calc-min-dist: d^2 = x^4 - 5x^2 + 9, critical point x^2 = 5/2
x2 = F(5, 2); d2 = x2 * x2 - 5 * x2 + 9
out['calc-min-dist'] = 'sqrt(11)/2' if d2 == F(11, 4) else 'MISMATCH'
out['vec-cos'] = S(F(1*2 + 2*(-1) + 2*2, 9))
out['int-improper'] = S(F(factorial(3), 2**4))
# nt-order: period of the decimal expansion of 1/97 by long division
seen, r, k = {}, 1, 0
while r not in seen: seen[r] = k; r = (r * 10) % 97; k += 1
out['nt-order'] = str(k - seen[r])

# ----- batch 6 -----
out['nt-digitsum-3pow'] = str(sum(int(c) for c in str(pow(3, 500))))
def factor(n):
    f, d = {}, 2
    while d * d <= n:
        while n % d == 0: f[d] = f.get(d, 0) + 1; n //= d
        d += 1
    if n > 1: f[n] = f.get(n, 0) + 1
    return f
n = 10001
while True:
    fa = factor(n)
    if len(fa) >= 2 and all(e == 1 for e in fa.values()) and all((n - 1) % (p - 1) == 0 for p in fa): break
    n += 1
out['nt-carmichael'] = str(n)
# zeta(3): direct sum to N plus Euler-Maclaurin tail
Nz = 10000
z = sum(D(1) / D(k)**3 for k in range(1, Nz))
Nd = D(Nz)
z += 1 / (2 * Nd**2) + 1 / (2 * Nd**3) + 1 / (4 * Nd**4) - 1 / (12 * Nd**6) + 1 / (12 * Nd**8)
out['hp-zeta3-30'] = trunc(z, 30)
out['comb-motzkin'] = str(sum(comb(10, 2 * k) * comb(2 * k, k) // (k + 1) for k in range(6)))

# ----- batch 7 -----
hq = F(1, 10**12); sl = round(((2 + hq)**3 - 8) / hq); out['r1-tangent-expr'] = f"{sl}*x-{abs(8 - 2 * sl)}" if 8 - 2 * sl < 0 else f"{sl}*x+{8 - 2 * sl}"
xr = D(2).ln() / (D(3).ln() - D(2).ln())
out['r1-exp-eq'] = 'ln(2)/(ln(3)-ln(2))' if abs((xr + 1) * D(2).ln() - xr * D(3).ln()) < D('1e-60') else 'MISMATCH'
nn = (399 - 3) // 4 + 1; out['r2-arith'] = str(nn * (3 + 399) // 2)
out['r2-geom-series'] = S(F(5) / (1 - F(2, 3)))
Mr = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
out['la-rank'] = '2' if det3(Mr) == 0 and det2([[1, 2], [4, 5]]) != 0 else 'MISMATCH'
out['prob-distinct4'] = S(F(sum(1 for t in product(range(10), repeat=4) if len(set(t)) == 4), 10**4))
tf = F(-(3*3 + 4*4 - 5), 25); fx, fy = 3 + 3*tf, 4 + 4*tf; dd2 = (fx - 3)**2 + (fy - 4)**2
out['geo-point-line'] = S(F(math.isqrt(dd2.numerator), math.isqrt(dd2.denominator)))
cx_, cy_, cz_ = 1, -2, 3  # gradient of x^2+y^2+z^2-2x+4y-6z is zero here
out['3d-sphere'] = str(math.isqrt(2 + cx_**2 + cy_**2 + cz_**2))
out['comb-anagram'] = str(len(set(permutations('GEOGEBRA'))))
lc = 1
for pp in [p for p in range(2, 31) if all(p % q for q in range(2, p))]:
    q = pp
    while q * pp <= 30: q *= pp
    lc *= q
out['nt-lcm30'] = str(lc)
fq = lambda x: 2 * x - x * x
out['calc-area'] = S((F(2) - 0) / 6 * (fq(F(0)) + 4 * fq(F(1)) + fq(F(2))))
# ===== wave 2: object specs for the construction tasks (method B) =====
def norm_line(a, b, c):
    a, b, c = F(a), F(b), F(c); k = a if a != 0 else b
    return {'kind': 'line', 'abc': [S(a / k), S(b / k), S(c / k)]}
def circ(cx, cy, r2): return {'kind': 'circle', 'center': [S(F(cx)), S(F(cy))], 'r2': S(F(r2))}
def circum(P):  # determinant formula for the circumcentre of three points
    (ax, ay), (bx, by), (cx, cy) = P
    dd = 2 * (ax*(by-cy) + bx*(cy-ay) + cx*(ay-by))
    ux = ((ax*ax+ay*ay)*(by-cy) + (bx*bx+by*by)*(cy-ay) + (cx*cx+cy*cy)*(ay-by)) / dd
    uy = ((ax*ax+ay*ay)*(cx-bx) + (bx*bx+by*by)*(ax-cx) + (cx*cx+cy*cy)*(bx-ax)) / dd
    return ux, uy, (ax-ux)**2 + (ay-uy)**2
cc = circum([(F(0), F(0)), (F(4), F(0)), (F(1), F(3))]); out['geo-circumcircle-construct'] = circ(*cc)
out['construct-tangent'] = norm_line(-m_, 1, 1 - m_)  # y = m x + b from the difference quotient above
# con-incircle: the centre is at the same signed distance r from the three side lines; solve the 3x3 system (x, y, r)
# AB: y = 0; AC: (12x - 5y)/13; BC: (168 - 12x - 9y)/15
Mi = [[F(0), F(1), F(-1)], [F(12, 13), F(-5, 13), F(-1)], [F(-12, 15), F(-9, 15), F(-1)]]; bi = [F(0), F(0), F(-168, 15)]
di = det3(Mi); sol = [det3([[bi[r] if c == k else Mi[r][c] for c in range(3)] for r in range(3)]) / di for k in range(3)]
out['con-incircle'] = circ(sol[0], sol[1], sol[2]**2)
# con-perp-bisector: |P-A|^2 = |P-B|^2 expands to 2(Bx-Ax)x + 2(By-Ay)y = |B|^2 - |A|^2
Ax, Ay, Bx, By = -1, 2, 5, -2
out['con-perp-bisector'] = norm_line(2*(Bx-Ax), 2*(By-Ay), Bx*Bx + By*By - Ax*Ax - Ay*Ay)
# con-locus-ratio: three rational points P on x^2+y^2=9, M = A + (P-A)/3, circle through the three M
Pts = [(F(3*(1-t*t), 1+t*t), F(6*t, 1+t*t)) for t in (0, 1, 2)]
out['con-locus-ratio'] = circ(*circum([(4 + (px-4)/3, 1 + (py-1)/3) for px, py in Pts]))
# con-plane-3pts: a x + b y + c z = 1 through the points (Cramer), then scaled so a = 1
Mp = [[F(1), F(0), F(2)], [F(0), F(3), F(1)], [F(2), F(1), F(0)]]; dp = det3(Mp)
co = [det3([[F(1) if c == k else Mp[r][c] for c in range(3)] for r in range(3)]) / dp for k in range(3)]
out['con-plane-3pts'] = {'kind': 'plane', 'abcd': [S(co[0]/co[0]), S(co[1]/co[0]), S(co[2]/co[0]), S(1/co[0])]}
# con-slider-family: (k+1)x + (2k-1)y - 3k - 4 = k(x + 2y - 3) + (x - y - 4): fixed point solves x + 2y = 3, x - y = 4
yf = F(3 - 4, 3); xf = 4 + yf
fam = [norm_line(k + 1, 2*k - 1, 3*k + 4) for k in (-2, 1, 3)]
out['con-slider-family'] = {'kind': 'all', 'of': [{'kind': 'family', 'values': ['-2', '1', '3'], 'each': fam}, {'kind': 'point', 'at': [S(xf), S(yf)]}]}
# con-tangents-ext: y = m(x - 5) is tangent when its distance to the origin is 3: 25 m^2 = 9 (1 + m^2)
m2 = F(9, 16); mt = F(math.isqrt(m2.numerator), math.isqrt(m2.denominator))
out['con-tangents-ext'] = {'kind': 'all', 'of': [norm_line(m, -1, 5*m) for m in (-mt, mt)]}
out['con-circumcircle-en'] = circ(*circum([(F(-2), F(1)), (F(4), F(3)), (F(1), F(-5))]))

# ===== wave 2: level 4 and 5 (method B) =====
def factorize(n):
    f, d = {}, 2
    while d * d <= n:
        while n % d == 0: f[d] = f.get(d, 0) + 1; n //= d
        d += 1
    if n > 1: f[n] = f.get(n, 0) + 1
    return f
def tau(n):
    r = 1
    for e in factorize(n).values(): r *= e + 1
    return r
# nt-egyptian-2024: (x-2024)(y-2024) = 2024^2, one pair per divisor
out['nt-egyptian-2024'] = str(tau(2024**2))
# nt-cube-2027: x -> x^3 is a bijection on units mod 10^4 with inverse x -> x^167 (3*167 = 501 = 1 mod lambda(10^4) = 500)
cr = pow(2027, 167, 10**4); assert pow(cr, 3, 10**4) == 2027
out['nt-cube-2027'] = str(cr)
# nt-n-div-2n1: exact big integers, 2^n built by doubling
cnt, p2 = 0, 1
for n in range(1, 10001):
    p2 *= 2
    if (p2 + 1) % n == 0: cnt += 1
out['nt-n-div-2n1'] = str(cnt)
# nt-two-squares-count: r2(n) = 4 (d1(n) - d3(n)) over the divisors of n
Nq = 5**10 * 13**2
fq = factorize(Nq); divs = [1]
for pr, e in fq.items(): divs = [d * pr**k for d in divs for k in range(e + 1)]
out['nt-two-squares-count'] = str(4 * (sum(1 for d in divs if d % 4 == 1) - sum(1 for d in divs if d % 4 == 3)))
# nt-square-quadratic: (m - n - 10)(m + n + 10) = 1924 with both factors even
tot = 0
for a_ in range(1, 482):
    if 481 % a_ == 0 and a_ < 481 // a_:
        nn_ = (481 // a_ - a_) - 10   # m - k = 2a, m + k = 2b, k = n + 10 = b - a
        if nn_ > 0: tot += nn_
out['nt-square-quadratic'] = str(tot)
# nt-lcm-triples: per prime, exponent triples in [0, e] with max e: (e+1)^3 - e^3
r = 1
for e in (4, 3, 2): r *= (e + 1)**3 - e**3
out['nt-lcm-triples'] = str(r)
# nt-phi-ratio: phi(n)/n depends only on the distinct primes; the first k primes give the smallest n
prod, n_, pk = F(1), 1, 2
while prod >= F(1, 5):
    if all(pk % q for q in range(2, pk)): prod *= 1 - F(1, pk); n_ *= pk
    pk += 1
out['nt-phi-ratio'] = str(n_)
# nt-digit-product: every multiset of digits 2..9 with product 10! = 2^8 3^4 5^2 7, smallest number
best = None
for c8 in range(3):
    for c4 in range(5):
        for c6 in range(5):
            c2 = 8 - 3*c8 - 2*c4 - c6
            if c2 < 0: continue
            for c9 in range(3):
                c3 = 4 - c6 - 2*c9
                if c3 < 0: continue
                ds = sorted('2'*c2 + '3'*c3 + '4'*c4 + '55' + '6'*c6 + '7' + '8'*c8 + '9'*c9)
                v = int(''.join(ds))
                if best is None or v < best: best = v
out['nt-digit-product'] = str(best)
# nt-sigma-sum: sum over d of d * floor(N/d), in blocks where floor(N/d) is constant
N, s, d = 10**6, 0, 1
while d <= N:
    q = N // d; e = N // q
    s += q * (d + e) * (e - d + 1) // 2; d = e + 1
out['nt-sigma-sum'] = str(s)
# nt-last-nonzero: product of 1..1000 with all 2s and 5s removed, mod 1000, times the surplus 2s
pm, e2, e5 = 1, 0, 0
for k in range(1, 1001):
    while k % 2 == 0: k //= 2; e2 += 1
    while k % 5 == 0: k //= 5; e5 += 1
    pm = pm * k % 1000
out['nt-last-nonzero'] = str(pm * pow(2, e2 - e5, 1000) % 1000).zfill(3)

def simpson(fn, a, b, n=4000):
    h = (b - a) / n
    return (fn(a) + fn(b) + sum((4 if i % 2 else 2) * fn(a + i * h) for i in range(1, n))) * h / 3
pi = math.pi; L2 = math.log(2)
def close(v, w, tol=1e-10): return abs(v - w) < tol
# int-ln1px-1px2: x = tan t gives the integral of ln(1 + tan t) over [0, pi/4]
out['int-ln1px-1px2'] = 'pi*ln(2)/8' if close(simpson(lambda t: math.log(1 + math.tan(t)), 0, pi/4), pi*L2/8) else 'MISMATCH'
# int-frullani-log: x = e^-t gives the integral of (e^-3t - e^-6t)/t over [0, inf)
v = simpson(lambda t: 3.0 if t == 0 else (math.exp(-3*t) - math.exp(-6*t)) / t, 0, 40, 40000)
out['int-frullani-log'] = 'ln(2)' if close(v, L2) else 'MISMATCH %r' % v
# int-xsin-1cos2: x -> pi - x halves it to (pi/2) * integral of sin x/(1 + cos^2 x)
v = pi / 2 * simpson(lambda x: math.sin(x) / (1 + math.cos(x)**2), 0, pi)
out['int-xsin-1cos2'] = 'pi^2/4' if close(v, pi**2/4) else 'MISMATCH'
# int-1px6: [1, inf) folded onto [0, 1] by x -> 1/x: integral of (1 + x^4)/(1 + x^6) over [0, 1]
out['int-1px6'] = 'pi/3' if close(simpson(lambda x: (1 + x**4) / (1 + x**6), 0, 1), pi/3) else 'MISMATCH'
# int-lnx-ln1px: x = u^2 removes the log singularity: 4 u ln u ln(1+u^2)
v = simpson(lambda u: 0.0 if u == 0 else 4 * u * math.log(u) * math.log(1 + u*u), 0, 1, 20000)
out['int-lnx-ln1px'] = '2-2*ln(2)-pi^2/12' if close(v, 2 - 2*L2 - pi**2/12) else 'MISMATCH %r' % v
# int-x2-sin2: by parts it is 2 * integral of x cot x over [0, pi/2]
v = 2 * simpson(lambda x: 1.0 if x == 0 else x / math.tan(x), 0, pi/2)
out['int-x2-sin2'] = 'pi*ln(2)' if close(v, pi*L2) else 'MISMATCH'
# int-ln1px2-1px2: x = tan t gives -2 * integral of ln sin over [0, pi/2]; split off ln t (integrated exactly)
v = -2 * (simpson(lambda t: 0.0 if t == 0 else math.log(math.sin(t) / t), 0, pi/2) + pi/2 * (math.log(pi/2) - 1))
out['int-ln1px2-1px2'] = 'pi*ln(2)' if close(v, pi*L2) else 'MISMATCH %r' % v

# series-inv-sq-pairs: 1/(n^2(n+1)^2) = 1/n^2 + 1/(n+1)^2 - 2/n + 2/(n+1) (checked exactly), so the sum is 2 zeta(2) - 3;
# zeta(2) from the fast series 3 * sum 1/(n^2 C(2n,n)), pi from Gauss-Legendre
assert all(F(1, n*n*(n+1)**2) == F(1, n*n) + F(1, (n+1)**2) - F(2, n) + F(2, n+1) for n in range(1, 50))
z2 = 3 * sum(D(1) / (D(n*n) * D(comb(2*n, n))) for n in range(1, 200))
out['series-inv-sq-pairs'] = 'pi^2/3-3' if abs(2*z2 - 3 - (pi_d**2/3 - 3)) < D('1e-40') else 'MISMATCH'
# series-harmonic-2n: exact rational partial sums, compared with 2 ln 2 (Decimal)
Hn, sh = F(0), F(0)
for n in range(1, 400): Hn += F(1, n); sh += Hn / 2**n
out['series-harmonic-2n'] = '2*ln(2)' if abs(D(sh.numerator) / D(sh.denominator) - 2 * D(2).ln()) < D('1e-45') else 'MISMATCH'
# series-central-binom: sum (2x)^(2n)/(n^2 C(2n,n)) = 2 arcsin(x)^2 at x = 1/2; arcsin by its Taylor series
def asin_d(x):
    s, t, n = D(0), x, 0
    while True:
        term = D(factorial(2*n)) / (D(4)**n * D(factorial(n))**2 * (2*n + 1)) * x**(2*n + 1)
        if term < D('1e-60'): return s + term
        s += term; n += 1
a6 = asin_d(D(1) / 2)
out['series-central-binom'] = 'pi^2/18' if abs(2 * a6**2 - pi_d**2 / 18) < D('1e-40') else 'MISMATCH'
# series-n4-3n: sum n^4 x^n = x(1 + 11x + 11x^2 + x^3)/(1-x)^5 (Eulerian numbers) at x = 1/3
x = F(1, 3); out['series-n4-3n'] = S(x * (1 + 11*x + 11*x*x + x**3) / (1 - x)**5)
# series-alt-harmonic: equals the integral of ln(1+u)/(u(1+u)) over [0, 1]
v = simpson(lambda u: 1.0 if u == 0 else math.log(1 + u) / (u * (1 + u)), 0, 1)
out['series-alt-harmonic'] = 'pi^2/12-ln(2)^2/2' if close(v, pi**2/12 - L2**2/2) else 'MISMATCH'
# series-inv-n-binom: sum (2x)^(2n)/(n C(2n,n)) = 2x arcsin(x)/sqrt(1-x^2) at x = 1/2
v = 2 * D('0.5') * a6 / (1 - D('0.25')).sqrt()
out['series-inv-n-binom'] = 'sqrt(3)*pi/9' if abs(v - D(3).sqrt() * pi_d / 9) < D('1e-40') else 'MISMATCH'

# la-param-singular6: M = (x-1) I + J, J (all ones) has eigenvalues 6, 0, 0, 0, 0, 0: det = (x-1)^5 (x+5).
# Check that closed form against the Leibniz determinant at 8 points, then read off the roots.
def leib(Mx):
    n = len(Mx); tot = 0
    for pm in permutations(range(n)):
        t = sign(pm)
        for i in range(n): t *= Mx[i][pm[i]]
        tot += t
    return tot
ok = all(leib([[F(xv) if i == j else F(1) for j in range(6)] for i in range(6)]) == (F(xv) - 1)**5 * (F(xv) + 5) for xv in (-3, 0, 2, 3, F(1, 2), 4, 7, -6))
out['la-param-singular6'] = ['-5', '1'] if ok else 'MISMATCH'
# la-param-system: det as a polynomial in a by symbolic expansion, rational roots, then Cramer numerators
def pmul(p, q):
    r = [F(0)] * (len(p) + len(q) - 1)
    for i, x in enumerate(p):
        for j, y in enumerate(q): r[i + j] += x * y
    return r
def padd(p, q):
    n = max(len(p), len(q)); return [(p[i] if i < len(p) else 0) + (q[i] if i < len(q) else 0) for i in range(n)]
def psc(p, c): return [c * x for x in p]
def pdet3(m): # entries are coefficient lists in a
    t = lambda i, j, k, l: padd(pmul(m[i][j], m[k][l]), psc(pmul(m[i][l], m[k][j]), -1))
    return padd(padd(pmul(m[0][0], t(1, 1, 2, 2)), psc(pmul(m[0][1], t(1, 0, 2, 2)), -1)), pmul(m[0][2], t(1, 0, 2, 1)))
one, A_ = [F(1)], [F(0), F(1)]
Ms = [[one, one, A_], [one, A_, one], [A_, one, one]]; rhs = [[F(2)], [F(2)], [F(1), F(1)]]
dp_ = pdet3(Ms)
peval = lambda p, z: sum(c * z**i for i, c in enumerate(p))
lead, const = dp_[-1], dp_[0]
cands = {F(sg * p_, q_) for p_ in range(1, int(abs(const)) + 1) if const % p_ == 0 for q_ in range(1, int(abs(lead)) + 1) if lead % q_ == 0 for sg in (1, -1)}
roots = sorted(z for z in cands if peval(dp_, z) == 0)
none_, inf_ = [], []
for z in roots:
    num = [peval(pdet3([[rhs[r] if c == k else Ms[r][c] for c in range(3)] for r in range(3)]), z) for k in range(3)]
    (none_ if any(num) else inf_).append(z)
out['la-param-system'] = [S(none_[0]), S(inf_[0])] if len(none_) == 1 and len(inf_) == 1 else 'MISMATCH %r %r' % (none_, inf_)
# la-param-eigen0: det = 1 - 2k^2, evaluated exactly in Q(sqrt2) at k = +-sqrt(2)/2
def q2(a, b): return (F(a), F(b))
def qm2(p, q): return (p[0]*q[0] + 2*p[1]*q[1], p[0]*q[1] + p[1]*q[0])
def qa2(p, q): return (p[0] + q[0], p[1] + q[1])
def det_k(k):  # [[1,k,0],[k,1,k],[0,k,1]]: 1*(1 - k^2) - k*(k*1 - k*0)
    kk = qm2(k, k); return qa2(qa2(q2(1, 0), qm2(q2(-1, 0), kk)), qm2(q2(-1, 0), kk))
out['la-param-eigen0'] = ['-sqrt(2)/2', 'sqrt(2)/2'] if all(det_k(k) == (0, 0) for k in (q2(0, F(-1, 2)), q2(0, F(1, 2)))) else 'MISMATCH'
# la-hilbert-det: Cauchy determinant: det H_n = prod_{i<j} (j-i)^2 / prod_{i,j} (i+j-1)
num_, den_ = 1, 1
for i in range(1, 9):
    for j in range(1, 9):
        den_ *= i + j - 1
        if i < j: num_ *= (j - i)**2
hd = F(num_, den_); out['la-hilbert-det'] = S(1 / hd)
# la-matrix-power: A = [[3,1],[2,2]] = P diag(4, 1) P^-1 with eigenvectors (1,1) and (1,-2)
Pm = [[F(1), F(1)], [F(1), F(-2)]]; dP = Pm[0][0]*Pm[1][1] - Pm[0][1]*Pm[1][0]
Pi = [[Pm[1][1]/dP, -Pm[0][1]/dP], [-Pm[1][0]/dP, Pm[0][0]/dP]]
Dn = [4**40, 1]
An = [[sum(Pm[i][k] * Dn[k] * Pi[k][j] for k in range(2)) for j in range(2)] for i in range(2)]
out['la-matrix-power'] = [S(An[i][j]) for i in range(2) for j in range(2)]

# conic-tangent-slopes: y - 1 = m(x - 4) is tangent to x^2/8 + y^2/2 = 1 iff (1 - 4m)^2 = 8m^2 + 2, i.e. 8m^2 - 8m - 1 = 0;
# check the two roots exactly in Q(sqrt6)
def qm6(p, q): return (p[0]*q[0] + 6*p[1]*q[1], p[0]*q[1] + p[1]*q[0])
ok = True
for sg in (-1, 1):
    m = (F(1, 2), F(sg, 4)); mm = qm6(m, m)
    ok = ok and (8*mm[0] - 8*m[0] - 1, 8*mm[1] - 8*m[1]) == (0, 0)
out['conic-tangent-slopes'] = ['(2-sqrt(6))/4', '(2+sqrt(6))/4'] if ok else 'MISMATCH'
# conic-rotated-ecc: eigenvalues of [[3,5],[5,3]] are 8 and -2; centre from the gradient; value at the centre
cx_, cy_ = F(2), F(-1)
assert 6*cx_ + 10*cy_ - 2 == 0 and 10*cx_ + 6*cy_ - 14 == 0
k0 = 3*cx_**2 + 10*cx_*cy_ + 3*cy_**2 - 2*cx_ - 14*cy_ - 13      # 8u^2 - 2v^2 + k0 = 0
a2_, b2_ = -k0 / 8, -k0 / 2                                       # u^2/a2 - v^2/b2 = 1
e2_ = 1 + b2_ / a2_
out['conic-rotated-ecc'] = 'sqrt(5)' if e2_ == 5 else 'MISMATCH %s' % e2_
# conic-ellipse-area: area = 1/2 * integral of r(t)^2 over a full turn (trapezoid rule is spectrally exact here)
nT = 2000; ar = sum(6 / (5*math.cos(t)**2 + 4*math.cos(t)*math.sin(t) + 2*math.sin(t)**2) for t in (2*pi*i/nT for i in range(nT))) * (2*pi/nT) / 2
out['conic-ellipse-area'] = 'pi*sqrt(6)' if close(ar, pi*math.sqrt(6)) else 'MISMATCH'
# conic-focal-area: exact in Q(sqrt5): y = 3 +- 3 sqrt5, x = (y + 6)/2, area = |x_A y_B - x_B y_A| / 2
def qm5(p, q): return (p[0]*q[0] + 5*p[1]*q[1], p[0]*q[1] + p[1]*q[0])
yA, yB = (F(3), F(3)), (F(3), F(-3)); xA, xB = ((yA[0] + 6) / 2, yA[1] / 2), ((yB[0] + 6) / 2, yB[1] / 2)
cr2 = qm5(xA, yB); cr1 = qm5(xB, yA); ar5 = ((cr2[0] - cr1[0]) / 2, (cr2[1] - cr1[1]) / 2)
out['conic-focal-area'] = '9*sqrt(5)' if ar5 in ((0, F(9)), (0, F(-9))) else 'MISMATCH %r' % (ar5,)
# conic-line-ellipse-dist: the parallel tangent x + 2y = c touches x^2/4 + y^2 = 1 when c^2 = 4*1 + 1*4
c2_ = 4 * 1 + 1 * 4
out['conic-line-ellipse-dist'] = '(10-2*sqrt(2))/sqrt(5)' if c2_ == 8 else 'MISMATCH'

# prob-sum7-vs-66: symmetry: P2 = P5 = P3 = P4 = (1 + S)/7; P1 = (1 + S - P6)/6, 7 P6 = 1 + S - P1; S = sum of all six
# Write P1, P6 in terms of S, then solve S = P1 + P6 + 4(1 + S)/7.
# From 6P1 + P6 = 1 + S and P1 + 7P6 = 1 + S: P1 = 6(1+S)/41, P6 = 5(1+S)/41
cP1, cP6 = F(6, 41), F(5, 41)
assert 6*cP1 + cP6 == 1 and cP1 + 7*cP6 == 1
Ssum = (cP1 + cP6 + F(4, 7)) / (1 - cP1 - cP6 - F(4, 7))  # S = (1+S)(c1 + c6 + 4/7)
out['prob-sum7-vs-66'] = S(Ssum / 6)
# prob-triangle-sides: for the largest side c, pairs a < b < c with a + b > c number sum over b of (2b - c - 1)
good_ = sum(2*b - c - 1 for c in range(1, 21) for b in range(c // 2 + 1, c) if 2*b - c - 1 > 0)
out['prob-triangle-sides'] = S(F(good_, comb(20, 3)))
# prob-rolls-to-20: E(n) = 1 + mean of E(n - j), E(m) = 0 for m <= 0
E_ = {}
for n in range(-5, 21): E_[n] = F(0) if n <= 0 else 1 + sum(E_[n - j] for j in range(1, 7)) / 6
out['prob-rolls-to-20'] = S(E_[20])
# prob-gambler: ruin formula with r = q/p = 1/2, start 3 above the lower barrier, width 8
rr = F(1, 2); out['prob-gambler'] = S((1 - rr**3) / (1 - rr**8))
# prob-urn-alternate: first red at position k has C(12-k, 4)/C(12, 5); Ann draws the odd positions
out['prob-urn-alternate'] = S(sum(F(comb(12 - k, 4), comb(12, 5)) for k in range(1, 13, 2)))

# hp-ramanujan58: Decimal at 80 digits
getcontext().prec = 80
v = (pi_d * D(58).sqrt()).exp()
out['hp-ramanujan58'] = trunc(v, 19)
# hp-sophomore: tanh-sinh quadrature of x^x in Decimal (not the series)
getcontext().prec = 60
def tanh_sinh01(fn, h):
    hp_ = pi_d / 2; tot = D(0); n = int(D(4) / h)
    for i in range(-n, n + 1):
        t = h * i; et = t.exp(); sh_ = (et - 1 / et) / 2; ch_ = (et + 1 / et) / 2
        u = hp_ * sh_; e2u = (2 * u).exp(); th = (e2u - 1) / (e2u + 1); cu = (u.exp() + (-u).exp()) / 2
        xx = (th + 1) / 2
        if 0 < xx < 1: tot += hp_ * ch_ / (cu * cu) * fn(xx) / 2
    return tot * h
v = tanh_sinh01(lambda z: (z * z.ln()).exp(), D(1) / 16)
out['hp-sophomore'] = trunc(v, 32)
getcontext().prec = 80
print(json.dumps(out, indent=1))
