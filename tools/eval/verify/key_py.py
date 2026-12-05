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
print(json.dumps(out, indent=1))
