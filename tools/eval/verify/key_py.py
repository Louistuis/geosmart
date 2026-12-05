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
print(json.dumps(out, indent=1))
