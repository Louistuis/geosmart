// Derivation A of the answer key: Node, BigInt rationals and BigInt fixed point.
// Prints {id: answer} as JSON. Compare with key_py.py using compare.mjs.
const R = (n, d = 1n) => { n = BigInt(n); d = BigInt(d); if (d < 0n) { n = -n; d = -d; } const g = gcd(n < 0n ? -n : n, d) || 1n; return [n / g, d / g]; };
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
const add = (a, b) => R(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const sub = (a, b) => R(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const mul = (a, b) => R(a[0] * b[0], a[1] * b[1]);
const div = (a, b) => R(a[0] * b[1], a[1] * b[0]);
const S = (r) => (r[1] === 1n ? `${r[0]}` : `${r[0]}/${r[1]}`);
const fact = (n) => { let r = 1n; for (let k = 2n; k <= BigInt(n); k++) r *= k; return r; };
const binom = (n, k) => fact(n) / (fact(k) * fact(n - k));
function modpow(b, e, m) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; }
function isqrt(n) { if (n < 2n) return n; let x = n, y = (x + 1n) / 2n; while (y < x) { x = y; y = (x + n / x) / 2n; } return x; }
// fixed point with G guard digits, truncated to D digits after the point
function fixedStr(v, scaleDigits, D) { const s = v.toString().padStart(scaleDigits + 1, '0'); const ip = s.slice(0, s.length - scaleDigits); return ip + '.' + s.slice(s.length - scaleDigits, s.length - scaleDigits + D); }
const P = 60; const ONE = 10n ** BigInt(P);
function eFixed() { let s = 0n, t = ONE; for (let k = 1n; t > 0n; k++) { s += t; t /= k; } return s; }
function arctanInv(x) { x = BigInt(x); let s = 0n, t = ONE / x, k = 1n, sign = 1n; const x2 = x * x; while (t > 0n) { s += sign * (t / k); t /= x2; k += 2n; sign = -sign; } return s; }
const piFixed = () => 4n * (4n * arctanInv(5) - arctanInv(239));
function lnFixed(xr) { // ln of rational x>0 via atanh series: ln x = 2 atanh((x-1)/(x+1))
  const [n, d] = xr; const yn = n - d, yd = n + d; let s = 0n, t = (ONE * yn) / yd, k = 1n;
  while (t !== 0n) { s += t / k; t = (t * yn * yn) / (yd * yd); k += 2n; } return 2n * s; }

const out = {};
// r1-stationary: f(x)=x^3-6x^2+9x+1, f'=3x^2-12x+9 -> quadratic formula
{ const a = 3n, b = -12n, c = 9n; const D = b * b - 4n * a * c; const r = isqrt(D); out['r1-stationary'] = [S(R(-b - r, 2n * a)), S(R(-b + r, 2n * a))]; }
// r1-dice-sum8
{ let k = 0n; for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if (i + j === 8) k++; out['r1-dice-sum8'] = S(R(k, 36n)); }
// r1-cross
{ const a = [2n, -1n, 3n], b = [1n, 4n, -2n]; out['r1-cross'] = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map(String); }
// r1-fence: rectangle against a wall, 60 m fence on three sides, max area: x(60-2x), x=15 -> 450
{ let best = R(0n); for (let x2 = 0n; x2 <= 120n; x2++) { const x = R(x2, 2n); const A = mul(x, sub(R(60n), mul(R(2n), x))); if (sub(A, best)[0] > 0n) best = A; } out['r1-fence'] = S(best); }
// r1-atleast-six: 1-(5/6)^4
{ let q = R(1n); for (let i = 0; i < 4; i++) q = mul(q, R(5n, 6n)); out['r1-atleast-six'] = S(sub(R(1n), q)); }
// nt-modpow: 7^(10^18) mod 1e9+7
out['nt-modpow'] = modpow(7n, 10n ** 18n, 1000000007n).toString();
// nt-digitsum-fact: digit sum of 200!
out['nt-digitsum-fact'] = String([...fact(200).toString()].reduce((s, c) => s + Number(c), 0));
// nt-crt: x = 3 mod 7, 5 mod 11, 7 mod 13, smallest positive
{ let x = 1n; while (!(x % 7n === 3n && x % 11n === 5n && x % 13n === 7n)) x++; out['nt-crt'] = x.toString(); }
// nt-trailing-zeros: trailing zeros of 1000! in base 10 (count directly)
{ const s = fact(1000).toString(); out['nt-trailing-zeros'] = String(s.length - s.replace(/0+$/, '').length); }
// comb-paths: lattice paths (0,0)->(8,6) avoiding (4,3) : C(14,6) - C(7,3)*C(7,3)
{ // dynamic programming instead of the formula
  const W = 8, H = 6; const g = Array.from({ length: W + 1 }, () => Array(H + 1).fill(0n));
  for (let i = 0; i <= W; i++) for (let j = 0; j <= H; j++) { if (i === 4 && j === 3) { g[i][j] = 0n; continue; } if (i === 0 && j === 0) { g[i][j] = 1n; continue; } g[i][j] = (i ? g[i - 1][j] : 0n) + (j ? g[i][j - 1] : 0n); }
  out['comb-paths'] = g[W][H].toString(); }
// comb-derange-prob: P(no fixed point) for n=10
{ let D = [1n, 0n]; for (let n = 2n; n <= 10n; n++) D.push((n - 1n) * (D[Number(n) - 1] + D[Number(n) - 2])); out['comb-derange-prob'] = S(R(D[10], fact(10))); }
// comb-necklace: binary necklaces of length 12 up to rotation (Burnside by brute force over rotations)
{ let tot = 0n; for (let r = 0; r < 12; r++) { let fixed = 0n; for (let m = 0; m < 4096; m++) { const rot = ((m << r) | (m >> (12 - r))) & 4095; if (rot === m) fixed++; } tot += fixed; } out['comb-necklace'] = (tot / 12n).toString(); }
// series-telescope: sum 1/(n(n+2)) n>=1 : limit of exact partial sums S_N = 3/4 - (2N+3)/(2(N+1)(N+2))
{ let s = R(0n); for (let n = 1n; n <= 200n; n++) s = add(s, R(1n, n * (n + 2n))); const N = 200n; const tail = R(2n * N + 3n, 2n * (N + 1n) * (N + 2n)); out['series-telescope'] = S(add(s, tail)); }
// hp-sqrt2-40
out['hp-sqrt2-40'] = fixedStr(isqrt(2n * 10n ** 120n), 60, 40);
// hp-e-35
out['hp-e-35'] = fixedStr(eFixed(), P, 35);
// hp-pi-35
out['hp-pi-35'] = fixedStr(piFixed(), P, 35);
// hp-ln3-30
out['hp-ln3-30'] = fixedStr(lnFixed([3n, 1n]), P, 30);
// la-det4
{ const M = [[2, -1, 0, 3], [1, 3, -2, 0], [0, 4, 1, -1], [5, 0, 2, 1]].map((r) => r.map((v) => R(BigInt(v))));
  let det = R(1n); const A = M.map((r) => r.slice());
  for (let c = 0; c < 4; c++) { let p = c; while (A[p][c][0] === 0n) p++; if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; det = mul(det, R(-1n)); }
    det = mul(det, A[c][c]); for (let r = c + 1; r < 4; r++) { const f = div(A[r][c], A[c][c]); for (let k = c; k < 4; k++) A[r][k] = sub(A[r][k], mul(f, A[c][k])); } }
  out['la-det4'] = S(det); }
// la-solve3: 2x+y-z=3, x-3y+2z=-1, 4x+2y+5z=7 (Gauss-Jordan with rationals)
{ const A = [[2, 1, -1, 3], [1, -3, 2, -1], [4, 2, 5, 7]].map((r) => r.map((v) => R(BigInt(v))));
  for (let c = 0; c < 3; c++) { let p = c; while (A[p][c][0] === 0n) p++; [A[p], A[c]] = [A[c], A[p]]; const piv = A[c][c]; A[c] = A[c].map((v) => div(v, piv));
    for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c]; A[r] = A[r].map((v, k) => sub(v, mul(f, A[c][k]))); } }
  out['la-solve3'] = A.map((r) => S(r[3])); }
// geo-circumcentre: A(0,0) B(4,0) C(1,3): intersect perpendicular bisectors x=2 and of AC
{ // bisector of AB: x = 2. Bisector of AC: points equidistant from A and C: x*1 + y*3 = (1+9)/2
  const x = R(2n); const y = div(sub(R(5n), x), R(3n)); out['geo-circumcentre'] = [S(x), S(y)];
  const r2 = add(mul(x, x), mul(y, y)); out['geo-circumradius-sq'] = S(r2); }
// geo-shoelace: (1,2),(4,-1),(6,5)
{ const p = [[1n, 2n], [4n, -1n], [6n, 5n]]; let s = 0n; for (let i = 0; i < 3; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % 3]; s += a * d - b * c; } out['geo-shoelace'] = S(R(s < 0n ? -s : s, 2n)); }
// 3d-point-plane: P(1,2,3) to 2x-y+2z=7, |n|=3
{ const num = 2n * 1n - 2n + 2n * 3n - 7n; out['3d-point-plane'] = S(R(num < 0n ? -num : num, 3n)); }
// 3d-tetra-volume: O, (2,0,0),(0,3,0),(1,1,4): |det|/6
{ const a = [2n, 0n, 0n], b = [0n, 3n, 0n], c = [1n, 1n, 4n]; const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); out['3d-tetra-volume'] = S(R(det < 0n ? -det : det, 6n)); }
// conic-ecc: 9x^2+25y^2=225 -> a=5,b=3,c=4,e=4/5
{ const a2 = 25n, b2 = 9n; const c = isqrt(a2 - b2); out['conic-ecc'] = S(R(c, isqrt(a2))); }
// int-xex: integral_0^2 x e^x dx = e^2+1 ; numeric with 30 digits from fixed point e
{ const e = eFixed(); const e2 = (e * e) / ONE; out['int-xex-30'] = fixedStr(e2 + ONE, P, 28); }

// ----- batch 2 -----
// calc-deriv-expr: key 2x ln x + x checked against a central difference of x^2 ln x
{ const f = (x) => x * x * Math.log(x), k = (x) => 2 * x * Math.log(x) + x; let err = 0; for (const x of [0.4, 1.3, 2.7, 5.1]) { const h = 1e-5; err = Math.max(err, Math.abs((f(x + h) - f(x - h)) / (2 * h) - k(x))); } out['calc-deriv-expr'] = err < 1e-6 ? '2*x*ln(x)+x' : 'MISMATCH ' + err; }
// int-quartic: integral_0^1 x^3/(1+x^4) dx vs ln(2)/4 by composite Simpson
{ const f = (x) => x ** 3 / (1 + x ** 4); const n = 2000, h = 1 / n; let s = f(0) + f(1); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(i * h); const v = (s * h) / 3; out['int-quartic'] = Math.abs(v - Math.log(2) / 4) < 1e-12 ? 'ln(2)/4' : 'MISMATCH ' + v; }
// ode-ivp: y'=y+x, y(0)=1, RK4 to x=1, compare with 2e-2
{ let x = 0, y = 1; const h = 1e-3, F = (x, y) => y + x; for (let i = 0; i < 1000; i++) { const k1 = F(x, y), k2 = F(x + h / 2, y + h * k1 / 2), k3 = F(x + h / 2, y + h * k2 / 2), k4 = F(x + h, y + h * k3); y += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6; x += h; } out['ode-ivp'] = Math.abs(y - (2 * Math.E - 2)) < 1e-10 ? '2*e-2' : 'MISMATCH ' + y; }
// series-n2-3n: sum n^2/3^n, exact partial sum to 400 terms must be within 1e-150 of 3/2
{ let s = R(0n); for (let n = 1n; n <= 400n; n++) s = add(s, R(n * n, 3n ** n)); const gap = sub(R(3n, 2n), s); out['series-n2-3n'] = gap[0] > 0n && gap[0] * 10n ** 150n < gap[1] ? '3/2' : 'MISMATCH'; }
// nt-tower: 3^(3^100) mod 10^10 by square-and-multiply
out['nt-tower'] = modpow(3n, 3n ** 100n, 10n ** 10n).toString();
// nt-totient-sum: sum phi(n), n<=1000, by sieve
{ const N = 1000; const phi = Array.from({ length: N + 1 }, (_, i) => i); for (let p = 2; p <= N; p++) if (phi[p] === p) for (let m = p; m <= N; m += p) phi[m] -= phi[m] / p; out['nt-totient-sum'] = String(phi.slice(1).reduce((a, b) => a + b, 0)); }
// prob-flush: 4*C(13,5)/C(52,5)
out['prob-flush'] = S(R(4n * binom(13n, 5n), binom(52n, 5n)));
// la-inverse3: Gauss-Jordan on [M | I]
{ const M = [[1, 2, 0], [0, 1, 3], [2, 0, 1]]; const A = M.map((r, i) => [...r, ...[0, 1, 2].map((j) => (i === j ? 1 : 0))].map((v) => R(BigInt(v))));
  for (let c = 0; c < 3; c++) { let p = c; while (A[p][c][0] === 0n) p++; [A[p], A[c]] = [A[c], A[p]]; const piv = A[c][c]; A[c] = A[c].map((v) => div(v, piv)); for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c]; A[r] = A[r].map((v, k) => sub(v, mul(f, A[c][k]))); } }
  out['la-inverse3'] = A.flatMap((r) => r.slice(3).map(S)); }
// geo-incentre: (0,0),(6,0),(0,8): weighted by opposite side lengths a=10 (opp O), b=8 (opp (6,0)), c=6 (opp (0,8))
{ const P = [[0n, 0n], [6n, 0n], [0n, 8n]], w = [10n, 8n, 6n]; const W = w.reduce((a, b) => a + b); out['geo-incentre'] = [0, 1].map((k) => S(R(P.reduce((s, p, i) => s + w[i] * p[k], 0n), W))); }
// 3d-skew: (1,0,0)+t(1,1,0) and (0,1,3)+s(0,1,1): |(P2-P1).(d1 x d2)|^2/|d1 x d2|^2
{ const d1 = [1n, 1n, 0n], d2 = [0n, 1n, 1n], w = [-1n, 1n, 3n]; const n = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]]; const dot = n.reduce((s, v, i) => s + v * w[i], 0n); const d2sq = R(dot * dot, n.reduce((s, v) => s + v * v, 0n)); out['3d-skew'] = S(d2sq) === '1/3' ? 'sqrt(3)/3' : 'MISMATCH ' + S(d2sq); }

// ----- batch 3 -----
{ const k = (x) => x * Math.sin(x) + Math.cos(x); let err = 0; for (const x of [0.3, 1.1, 2.4, 4.0]) { const h = 1e-5; err = Math.max(err, Math.abs((k(x + h) - k(x - h)) / (2 * h) - x * Math.cos(x))); } out['r2-antideriv'] = err < 1e-6 ? 'x*sin(x)+cos(x)' : 'MISMATCH'; }
{ const r = [1 - Math.SQRT2, 1 + Math.SQRT2]; out['r1-quad-closed'] = r.every((x) => Math.abs(x * x - 2 * x - 1) < 1e-12) ? ['1-sqrt(2)', '1+sqrt(2)'] : 'MISMATCH'; }
out['r2-binom'] = S(R(binom(10n, 3n) * 3n ** 7n, 4n ** 10n));
{ // |PA|^2 = 4|PB|^2 -> 3x^2+3y^2-24x+36=0 -> centre (4,0), r^2 = 16-12
  const cx = R(24n, 6n), r2 = sub(mul(cx, cx), R(12n)); out['locus-apollonius'] = [S(cx), '0', S(R(isqrt(r2[0]), isqrt(r2[1])))]; }
{ const N = 10n * 10n ** 96n; let x = 10n ** 33n; for (let i = 0; i < 200; i++) x = (2n * x + N / (x * x)) / 3n; while (x * x * x > N) x--; while ((x + 1n) ** 3n <= N) x++; out['hp-cbrt10-32'] = fixedStr(x, 32, 32); }
{ const mr = (n) => { if (n % 2n === 0n) return false; let d = n - 1n, s = 0n; while (d % 2n === 0n) { d /= 2n; s++; } for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) { let x = modpow(a, d, n); if (x === 1n || x === n - 1n) continue; let ok = false; for (let r = 1n; r < s; r++) { x = (x * x) % n; if (x === n - 1n) { ok = true; break; } } if (!ok) return false; } return true; };
  let n = 10n ** 12n + 1n; while (!mr(n)) n++; out['nt-next-prime'] = n.toString(); }
{ const t = [1n, 1n]; for (let n = 2; n <= 12; n++) t.push(t[n - 1] + t[n - 2]); out['comb-domino'] = t[12].toString(); }
{ const f = (x) => (x === 0 ? 1 : Math.log1p(x) / x); const n = 2000, h = 1 / n; let s = f(0) + f(1); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(i * h); out['int-log1p'] = Math.abs((s * h) / 3 - Math.PI ** 2 / 12) < 1e-12 ? 'pi^2/12' : 'MISMATCH'; }
{ const u = [-1n, 2n, 0n], v = [-1n, 0n, 3n]; const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const d = n[0] * 1n; const nn = n.reduce((a, b) => a + b * b, 0n); const q = R(d * d, nn); out['r2-plane-origin'] = S(R(isqrt(q[0]), isqrt(q[1]))); }
{ const N = 10000000; const comp = new Uint8Array(N >> 1); let c = 1; for (let i = 3; i * i < N; i += 2) if (!comp[i >> 1]) for (let j = i * i; j < N; j += 2 * i) comp[j >> 1] = 1; for (let i = 3; i < N; i += 2) if (!comp[i >> 1]) c++; out['nt-pi-1e7'] = String(c); }

// ----- batch 4 -----
{ const M = 10n ** 12n; const fd = (n) => { if (n === 0n) return [0n, 1n]; const [a, b] = fd(n >> 1n); const c = (a * ((2n * b - a + M) % M)) % M, d = (a * a + b * b) % M; return n & 1n ? [d, (c + d) % M] : [c, d]; }; out['nt-fib-1e15'] = fd(10n ** 15n)[0].toString().padStart(12, '0'); }
{ const A = [[4, 1, 0], [1, 4, 1], [0, 1, 4]]; const det = (l) => { const m = A.map((r, i) => r.map((v, j) => v - (i === j ? l : 0))); return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]); };
  out['la-eigen3'] = [4 - Math.SQRT2, 4, 4 + Math.SQRT2].every((l) => Math.abs(det(l)) < 1e-12) ? ['4-sqrt(2)', '4', '4+sqrt(2)'] : 'MISMATCH'; }
{ let e = R(0n); for (let k = 1n; k <= 6n; k++) e = add(e, R(6n, k)); out['prob-coupon'] = S(e); }
out['hp-ln2-40'] = fixedStr(lnFixed([2n, 1n]), P, 40);
{ const St = [[1n]]; for (let n = 1; n <= 10; n++) { St[n] = []; for (let k = 0; k <= n; k++) St[n][k] = (k === 0 ? 0n : (St[n - 1][k - 1] ?? 0n)) + BigInt(k) * (St[n - 1][k] ?? 0n); } out['comb-stirling'] = St[10][4].toString(); }
{ const a = 5, b = 6, c = 7, s2 = (a + b + c) / 2; const A = Math.sqrt(s2 * (s2 - a) * (s2 - b) * (s2 - c)); out['geo-heron'] = Math.abs(A - 6 * Math.sqrt(6)) < 1e-12 ? '6*sqrt(6)' : 'MISMATCH'; }
{ let x = 0, y = 1, v = 2; const n = 2000, h = Math.PI / 4 / n; const f = (y) => -4 * y; for (let i = 0; i < n; i++) { const k1y = v, k1v = f(y), k2y = v + h * k1v / 2, k2v = f(y + h * k1y / 2), k3y = v + h * k2v / 2, k3v = f(y + h * k2y / 2), k4y = v + h * k3v, k4v = f(y + h * k3y); y += h * (k1y + 2 * k2y + 2 * k3y + k4y) / 6; v += h * (k1v + 2 * k2v + 2 * k3v + k4v) / 6; } out['ode-second'] = Math.abs(y - 1) < 1e-10 ? '1' : 'MISMATCH ' + y; }
{ let s = 0; for (let n = 0; n < 60; n++) s += (-1) ** n / (3 ** n * (2 * n + 1)); out['series-arctan'] = Math.abs(s - Math.sqrt(3) * Math.PI / 6) < 1e-14 ? 'sqrt(3)*pi/6' : 'MISMATCH'; }
out['conic-hyperbola'] = (2n * isqrt(16n + 9n)).toString();
{ let a = 2n ** 120n - 1n, b = 2n ** 84n - 1n; while (b) [a, b] = [b, a % b]; out['nt-gcd-mersenne'] = a.toString(); }

// ----- batch 5 -----
{ const m = R(2n * 1n), b = sub(R(1n), m); out['construct-tangent'] = [S(m), S(b)]; }
{ const x = 1e-4; out['r1-limit'] = Math.abs((1 - Math.cos(x)) / (x * x) - 0.5) < 1e-6 ? '1/2' : 'MISMATCH'; }
out['hp-sqrt2-sqrt3-30'] = fixedStr(isqrt(2n * 10n ** 120n) + isqrt(3n * 10n ** 120n), 60, 30);
{ let c = [1n, 0n, 0n, 0n, 0n]; for (let k = 1; k <= 20; k++) { const n = c.slice(); for (let r = 0; r < 5; r++) n[(r + k) % 5] += c[r]; c = n; } out['comb-subsets-mod5'] = c[0].toString(); }
{ const p = R(1n, 100n), se = R(99n, 100n), fp = R(5n, 100n); const pos = add(mul(p, se), mul(sub(R(1n), p), fp)); out['prob-bayes'] = S(div(mul(p, se), pos)); }
{ let lo = 0, hi = 3; const g = (x) => x * x + (x * x - 3) ** 2; for (let i = 0; i < 200; i++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (g(a) < g(b)) hi = b; else lo = a; } out['calc-min-dist'] = Math.abs(Math.sqrt(g(lo)) - Math.sqrt(11) / 2) < 1e-9 ? 'sqrt(11)/2' : 'MISMATCH'; }
{ const u = [1n, 2n, 2n], v = [2n, -1n, 2n]; const d = u.reduce((s, x, i) => s + x * v[i], 0n); out['vec-cos'] = S(R(d, isqrt(u.reduce((s, x) => s + x * x, 0n)) * isqrt(v.reduce((s, x) => s + x * x, 0n)))); }
{ const f = (x) => x ** 3 * Math.exp(-2 * x); const n = 20000, a = 0, b = 40, h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h); out['int-improper'] = Math.abs((s * h) / 3 - 0.375) < 1e-10 ? '3/8' : 'MISMATCH'; }
{ let k = 1, x = 10 % 97; while (x !== 1) { x = (x * 10) % 97; k++; } out['nt-order'] = String(k); }

// ----- batch 6 -----
out['nt-digitsum-3pow'] = String([...(3n ** 500n).toString()].reduce((s, c) => s + Number(c), 0));
{ const g = (a, b) => { while (b) [a, b] = [b, a % b]; return a; }; const isPrime = (n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return n > 1; };
  let n = 10001; for (; ; n += 2) { if (isPrime(n)) continue; let ok = true; for (let a = 2; a < n && ok; a++) if (g(a, n) === 1 && modpow(BigInt(a), BigInt(n - 1), BigInt(n)) !== 1n) ok = false; if (ok) break; } out['nt-carmichael'] = String(n); }
{ let s = 0n; for (let n = 1n; n <= 120n; n++) { const t = ONE / (n ** 3n * binom(2n * n, n)); s += n % 2n ? t : -t; } out['hp-zeta3-30'] = fixedStr((5n * s) / 2n, P, 30); }
{ const M = [1n, 1n]; for (let n = 2; n <= 10; n++) { let v = M[n - 1]; for (let k = 0; k <= n - 2; k++) v += M[k] * M[n - 2 - k]; M.push(v); } out['comb-motzkin'] = M[10].toString(); }

// ----- batch 7 -----
{ const m = 3n * 2n * 2n, b = 8n - m * 2n; out['r1-tangent-expr'] = `${m}*x${b < 0n ? '-' : '+'}${b < 0n ? -b : b}`; }
{ let lo = 0, hi = 5; const g = (x) => (x + 1) * Math.log(2) - x * Math.log(3); for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (g(lo) * g(m) <= 0) hi = m; else lo = m; } out['r1-exp-eq'] = Math.abs(lo - Math.log(2) / (Math.log(3) - Math.log(2))) < 1e-12 ? 'ln(2)/(ln(3)-ln(2))' : 'MISMATCH'; }
{ let s = 0n; for (let k = 3n; k <= 399n; k += 4n) s += k; out['r2-arith'] = s.toString(); }
{ let s = R(0n), t = R(5n); for (let n = 0; n < 300; n++) { s = add(s, t); t = mul(t, R(2n, 3n)); } const gap = sub(R(15n), s); out['r2-geom-series'] = gap[0] > 0n && gap[0] * 10n ** 40n < gap[1] ? '15' : 'MISMATCH'; }
{ const A = [[1, 2, 3], [4, 5, 6], [7, 8, 9]].map((r) => r.map((v) => R(BigInt(v)))); let rank = 0; for (let c = 0; c < 3 && rank < 3; c++) { let p = rank; while (p < 3 && A[p][c][0] === 0n) p++; if (p === 3) continue; [A[p], A[rank]] = [A[rank], A[p]]; for (let r = rank + 1; r < 3; r++) { const f = div(A[r][c], A[rank][c]); A[r] = A[r].map((v, k) => sub(v, mul(f, A[rank][k]))); } rank++; } out['la-rank'] = String(rank); }
out['prob-distinct4'] = S(R(10n * 9n * 8n * 7n, 10n ** 4n));
{ const n = 3n * 3n + 4n * 4n - 5n; out['geo-point-line'] = S(R(n < 0n ? -n : n, isqrt(9n + 16n))); }
{ const r2 = 1n + 4n + 9n + 2n; out['3d-sphere'] = isqrt(r2).toString(); }
out['comb-anagram'] = (fact(8) / (fact(2) * fact(2))).toString();
{ const g = (a, b) => { while (b) [a, b] = [b, a % b]; return a; }; let l = 1n; for (let k = 1n; k <= 30n; k++) l = (l * k) / g(l, k); out['nt-lcm30'] = l.toString(); }
{ const P3 = (x) => sub(mul(R(1n), mul(x, x)), div(mul(x, mul(x, x)), R(3n))); out['calc-area'] = S(sub(P3(R(2n)), P3(R(0n)))); }
// ===== wave 2: object specs for the construction tasks (method A) =====
const RB = (v) => R(BigInt(v));
const normLine = (a, b, c) => { const k = a[0] !== 0n ? a : b; return { kind: 'line', abc: [S(div(a, k)), S(div(b, k)), S(div(c, k))] }; };
const circA = (x, y, r2) => ({ kind: 'circle', center: [S(x), S(y)], r2: S(r2) });
// circumcircle as the intersection of two perpendicular bisectors: (Pj - Pi).X = (|Pj|^2 - |Pi|^2)/2
function circumA(pts) {
  const p = pts.map(([x, y]) => [RB(x), RB(y)]);
  const row = (i, j) => [sub(p[j][0], p[i][0]), sub(p[j][1], p[i][1]), div(sub(add(mul(p[j][0], p[j][0]), mul(p[j][1], p[j][1])), add(mul(p[i][0], p[i][0]), mul(p[i][1], p[i][1]))), R(2n))];
  const [a1, b1, c1] = row(0, 1), [a2, b2, c2] = row(0, 2);
  const d = sub(mul(a1, b2), mul(a2, b1));
  const x = div(sub(mul(c1, b2), mul(c2, b1)), d), y = div(sub(mul(a1, c2), mul(a2, c1)), d);
  const dx = sub(p[0][0], x), dy = sub(p[0][1], y);
  return circA(x, y, add(mul(dx, dx), mul(dy, dy)));
}
out['geo-circumcircle-construct'] = circumA([[0, 0], [4, 0], [1, 3]]);
// construct-tangent: f'(x) = 2x, so at x = 1 the tangent is y = 2(x - 1) + 1, i.e. -2x + y = -1
out['construct-tangent'] = normLine(RB(-2), RB(1), RB(-1));
// con-incircle: centre = (a A + b B + c C)/(a + b + c) with side lengths, r = 2 * area / perimeter
{ const A = [0n, 0n], B = [14n, 0n], C = [5n, 12n]; const len = (P, Q) => isqrt((P[0] - Q[0]) ** 2n + (P[1] - Q[1]) ** 2n);
  const a = len(B, C), b = len(C, A), c = len(A, B); const per = a + b + c;
  const area2 = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
  const r = R(area2 < 0n ? -area2 : area2, per);
  out['con-incircle'] = circA(R(a * A[0] + b * B[0] + c * C[0], per), R(a * A[1] + b * B[1] + c * C[1], per), mul(r, r)); }
// con-perp-bisector: through the midpoint, normal to AB: (B - A).X = (B - A).M
{ const A = [-1n, 2n], B = [5n, -2n]; const M = [R(A[0] + B[0], 2n), R(A[1] + B[1], 2n)]; const d = [RB(B[0] - A[0]), RB(B[1] - A[1])];
  out['con-perp-bisector'] = normLine(d[0], d[1], add(mul(d[0], M[0]), mul(d[1], M[1]))); }
// con-locus-ratio: M = A + (P - A)/3 is the image of P under the homothety with centre A and ratio 1/3,
// so the circle (O, 3) goes to the circle with centre A + (O - A)/3 and radius 1
{ const A = [RB(4), RB(1)], k = R(1n, 3n); out['con-locus-ratio'] = circA(add(A[0], mul(k, sub(RB(0), A[0]))), add(A[1], mul(k, sub(RB(0), A[1]))), mul(mul(k, k), RB(9))); }
// con-plane-3pts: normal n = (Q - P) x (R - P), d = n.P
{ const P = [1n, 0n, 2n], Q = [0n, 3n, 1n], Rr = [2n, 1n, 0n]; const u = Q.map((v, i) => v - P[i]), v = Rr.map((x, i) => x - P[i]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const d = n.reduce((s, x, i) => s + x * P[i], 0n);
  out['con-plane-3pts'] = { kind: 'plane', abcd: [...n, d].map((x) => S(R(x, n[0]))) }; }
// con-slider-family: the member lines at k = -2, 1, 3; the fixed point is where the members k = 0 and k = 1 meet
{ const line = (k) => [RB(k + 1), RB(2 * k - 1), RB(3 * k + 4)];
  const [a1, b1, c1] = line(0), [a2, b2, c2] = line(1); const d = sub(mul(a1, b2), mul(a2, b1));
  const x = div(sub(mul(c1, b2), mul(c2, b1)), d), y = div(sub(mul(a1, c2), mul(a2, c1)), d);
  const onAll = [-2, 1, 3, 7].every((k) => { const [a, b, c] = line(k); return sub(add(mul(a, x), mul(b, y)), c)[0] === 0n; });
  out['con-slider-family'] = onAll ? { kind: 'all', of: [{ kind: 'family', values: ['-2', '1', '3'], each: [-2, 1, 3].map((k) => normLine(...line(k))) }, { kind: 'point', at: [S(x), S(y)] }] } : 'MISMATCH'; }
// con-tangents-ext: touch points on the polar line 5x = 9; the tangent at T is T.X = 9
{ const tx = R(9n, 5n); const ty2 = sub(RB(9), mul(tx, tx)); const ty = R(isqrt(ty2[0]), isqrt(ty2[1]));
  out['con-tangents-ext'] = { kind: 'all', of: [ty, mul(ty, RB(-1))].map((y) => normLine(tx, y, RB(9))) }; }
out['con-circumcircle-en'] = circumA([[-2, 1], [4, 3], [1, -5]]);

// ===== wave 2: level 4 and 5 (method A) =====
// nt-egyptian-2024: brute force over x; y = 2024x/(x - 2024) must be an integer
{ let c = 0; for (let x = 2025; x <= 2024 + 2024 * 2024; x++) if ((2024 * x) % (x - 2024) === 0) c++; out['nt-egyptian-2024'] = String(c); }
{ let n = 1; while (((n * n) % 10000) * n % 10000 !== 2027) n++; out['nt-cube-2027'] = String(n); }
{ let c = 0; for (let n = 1n; n <= 10000n; n++) if ((modpow(2n, n, n) + 1n) % n === 0n) c++; out['nt-n-div-2n1'] = String(c); }
{ const N = 5 ** 10 * 13 ** 2; const s = Math.floor(Math.sqrt(N)); let c = 0;
  for (let x = -s; x <= s; x++) { const y2 = N - x * x; const y = Math.round(Math.sqrt(y2)); if (y * y === y2) c += y === 0 ? 1 : 2; } out['nt-two-squares-count'] = String(c); }
{ let s = 0; for (let n = 1; n <= 100000; n++) { const v = n * n + 20 * n + 2024; const r = Math.round(Math.sqrt(v)); if (r * r === v) s += n; } out['nt-square-quadratic'] = String(s); }
{ const N = 10800; const ds = []; for (let d = 1; d <= N; d++) if (N % d === 0) ds.push(d); const g = (a, b) => { while (b) [a, b] = [b, a % b]; return a; }; const l = (a, b) => (a / g(a, b)) * b;
  let c = 0; for (const a of ds) for (const b of ds) { const ab = l(a, b); for (const cc of ds) if (l(ab, cc) === N) c++; } out['nt-lcm-triples'] = String(c); }
{ const N = 40000; const phi = Array.from({ length: N + 1 }, (_, i) => i); for (let p = 2; p <= N; p++) if (phi[p] === p) for (let m = p; m <= N; m += p) phi[m] -= phi[m] / p;
  let n = 1; while (5 * phi[n] >= n) n++; out['nt-phi-ratio'] = String(n); }
{ let N = Number(fact(10)); const d = []; for (let k = 9; k >= 2; k--) while (N % k === 0) { d.push(k); N /= k; } out['nt-digit-product'] = N === 1 ? d.sort((a, b) => a - b).join('') : 'MISMATCH'; }
{ const N = 1000000; const sg = new Float64Array(N + 1); for (let d = 1; d <= N; d++) for (let m = d; m <= N; m += d) sg[m] += d; let s = 0; for (let n = 1; n <= N; n++) s += sg[n]; out['nt-sigma-sum'] = String(s); }
{ const s = fact(1000).toString().replace(/0+$/, ''); out['nt-last-nonzero'] = s.slice(-3); }

const simpsonA = (f, a, b, n = 4000) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h); return (s * h) / 3; };
const near = (v, w, tol = 1e-10) => Math.abs(v - w) < tol;
const PI = Math.PI, LN2 = Math.LN2;
// tanh-sinh on [0, 1], written so points near 0 keep full precision
function tanhSinh01(f, h = 1 / 64, T = 3) {
  let s = 0;
  for (let t = -T; t <= T + 1e-12; t += h) { const v = (PI / 2) * Math.sinh(t); const x = 1 / (1 + Math.exp(-2 * v)); const w = (PI / 2) * Math.cosh(t) / (2 * Math.cosh(v) ** 2); if (x > 0 && x < 1) s += w * f(x); }
  return s * h;
}
out['int-ln1px-1px2'] = near(simpsonA((x) => Math.log(1 + x) / (1 + x * x), 0, 1), PI * LN2 / 8) ? 'pi*ln(2)/8' : 'MISMATCH';
out['int-frullani-log'] = near(simpsonA((x) => (x === 0 ? 0 : x === 1 ? 3 : (x ** 5 - x ** 2) / Math.log(x)), 0, 1, 20000), LN2) ? 'ln(2)' : 'MISMATCH';
out['int-xsin-1cos2'] = near(simpsonA((x) => (x * Math.sin(x)) / (1 + Math.cos(x) ** 2), 0, PI), PI ** 2 / 4) ? 'pi^2/4' : 'MISMATCH';
out['int-1px6'] = near(simpsonA((t) => (t === 1 ? 0 : 1 / (1 + (t / (1 - t)) ** 6) / (1 - t) ** 2), 0, 1), PI / 3) ? 'pi/3' : 'MISMATCH';
// int-lnx-ln1px: ln(1+x) = sum (-1)^(k+1) x^k/k and the integral of x^k ln x over [0,1] is -1/(k+1)^2
{ let s = 0; for (let k = 200000; k >= 1; k--) s += (k % 2 ? -1 : 1) / (k * (k + 1) ** 2); out['int-lnx-ln1px'] = near(s, 2 - 2 * LN2 - PI ** 2 / 12) ? '2-2*ln(2)-pi^2/12' : 'MISMATCH ' + s; }
out['int-x2-sin2'] = near(simpsonA((x) => (x === 0 ? 1 : x * x / Math.sin(x) ** 2), 0, PI / 2), PI * LN2) ? 'pi*ln(2)' : 'MISMATCH';
// int-ln1px2-1px2: [1, inf) folded by x -> 1/u: 2 * integral over [0,1] of (ln(1+u^2) - ln u)/(1+u^2), log-singular at 0
out['int-ln1px2-1px2'] = near(2 * tanhSinh01((u) => (Math.log1p(u * u) - Math.log(u)) / (1 + u * u)), PI * LN2) ? 'pi*ln(2)' : 'MISMATCH';

{ let s = 0; const N = 100000; for (let n = N; n >= 1; n--) s += 1 / (n * n * (n + 1) * (n + 1)); s += 1 / (3 * N ** 3); out['series-inv-sq-pairs'] = near(s, PI ** 2 / 3 - 3, 1e-12) ? 'pi^2/3-3' : 'MISMATCH'; }
{ let s = 0, H = 0; for (let n = 1; n < 200; n++) { H += 1 / n; s += H / 2 ** n; } out['series-harmonic-2n'] = near(s, 2 * LN2, 1e-14) ? '2*ln(2)' : 'MISMATCH'; }
{ let s = 0n; for (let n = 1n; n <= 150n; n++) s += ONE / (n * n * binom(2n * n, n)); const pi = piFixed(); const want = (pi * pi) / ONE / 18n; const d = s - want; out['series-central-binom'] = (d < 0n ? -d : d) < 10n ** 12n ? 'pi^2/18' : 'MISMATCH'; }
{ let s = R(0n); for (let n = 1n; n <= 400n; n++) s = add(s, R(n ** 4n, 3n ** n)); const gap = sub(R(15n), s); out['series-n4-3n'] = gap[0] > 0n && gap[0] * 10n ** 120n < gap[1] ? '15' : 'MISMATCH'; }
// series-alt-harmonic: partial sums, then repeated averaging of neighbours (Euler transform of the tail)
{ const ps = []; let s = 0, H = 0; for (let n = 1; n <= 1040; n++) { H += 1 / n; s += (n % 2 ? 1 : -1) * H / n; if (n >= 1000) ps.push(s); }
  let a = ps; while (a.length > 1) a = a.slice(1).map((v, i) => (v + a[i]) / 2); out['series-alt-harmonic'] = near(a[0], PI ** 2 / 12 - LN2 ** 2 / 2, 1e-12) ? 'pi^2/12-ln(2)^2/2' : 'MISMATCH ' + a[0]; }
{ let s = 0n; for (let n = 1n; n <= 150n; n++) s += ONE / (n * binom(2n * n, n)); const want = (isqrt(3n * ONE * ONE) * piFixed()) / ONE / 9n; const d = s - want; out['series-inv-n-binom'] = (d < 0n ? -d : d) < 10n ** 12n ? 'sqrt(3)*pi/9' : 'MISMATCH'; }

// exact determinant by Gaussian elimination with rationals
function detR(M) { const A = M.map((r) => r.slice()); const n = A.length; let det = R(1n);
  for (let c = 0; c < n; c++) { let p = c; while (p < n && A[p][c][0] === 0n) p++; if (p === n) return R(0n); if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; det = mul(det, R(-1n)); }
    det = mul(det, A[c][c]); for (let r = c + 1; r < n; r++) { const f = div(A[r][c], A[c][c]); for (let k = c; k < n; k++) A[r][k] = sub(A[r][k], mul(f, A[c][k])); } } return det; }
function rankR(M) { const A = M.map((r) => r.slice()); let rk = 0; for (let c = 0; c < A[0].length && rk < A.length; c++) { let p = rk; while (p < A.length && A[p][c][0] === 0n) p++; if (p === A.length) continue; [A[p], A[rk]] = [A[rk], A[p]];
  for (let r = rk + 1; r < A.length; r++) { const f = div(A[r][c], A[rk][c]); A[r] = A[r].map((v, k) => sub(v, mul(f, A[rk][k]))); } rk++; } return rk; }
// polynomial through (x_i, y_i) by Lagrange interpolation; coefficients low to high
function interp(xs, ys) { let coef = xs.map(() => R(0n));
  xs.forEach((xi, i) => { let basis = [R(1n)], den = R(1n); xs.forEach((xj, j) => { if (j === i) return; const nb = basis.map(() => R(0n)).concat([R(0n)]); basis.forEach((b, k) => { nb[k + 1] = add(nb[k + 1], b); nb[k] = sub(nb[k], mul(b, xj)); }); basis = nb; den = mul(den, sub(xi, xj)); });
    basis.forEach((b, k) => { coef[k] = add(coef[k], div(mul(b, ys[i]), den)); }); });
  return coef; }
function rationalRoots(coef) { // coef with rational entries; scale to integers first
  let L = 1n; for (const c of coef) L = (L * c[1]) / gcd(L, c[1]); const ic = coef.map((c) => (c[0] * L) / c[1]);
  while (ic.length && ic[ic.length - 1] === 0n) ic.pop(); let low = 0; while (ic[low] === 0n) low++;
  const roots = low > 0 ? [R(0n)] : []; const a0 = ic[low] < 0n ? -ic[low] : ic[low], an = ic[ic.length - 1] < 0n ? -ic[ic.length - 1] : ic[ic.length - 1];
  const dv = (n) => { const r = []; for (let d = 1n; d <= n; d++) if (n % d === 0n) r.push(d); return r; };
  const ev = (z) => ic.reduce((s, c, k) => add(s, mul(R(c), R(z[0] ** BigInt(k), z[1] ** BigInt(k)))), R(0n));
  for (const p of dv(a0)) for (const q of dv(an)) for (const z of [R(p, q), R(-p, q)]) if (ev(z)[0] === 0n && !roots.some((r) => r[0] === z[0] && r[1] === z[1])) roots.push(z);
  return roots.sort((a, b) => (a[0] * b[1] < b[0] * a[1] ? -1 : 1)); }
{ const Mx = (x) => Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => (i === j ? x : R(1n))));
  const xs = [0, 1, 2, 3, 4, 5, 6].map(RB); out['la-param-singular6'] = rationalRoots(interp(xs, xs.map((x) => detR(Mx(x))))).map(S); }
{ const Ma = (a) => [[RB(1), RB(1), a], [RB(1), a, RB(1)], [a, RB(1), RB(1)]]; const bv = (a) => [RB(2), RB(2), add(a, RB(1))];
  const xs = [0, 1, 2, 3].map(RB); const roots = rationalRoots(interp(xs, xs.map((a) => detR(Ma(a)))));
  const none = [], inf = []; for (const z of roots) { const M = Ma(z), b = bv(z); (rankR(M.map((r, i) => [...r, b[i]])) > rankR(M) ? none : inf).push(z); }
  out['la-param-system'] = none.length === 1 && inf.length === 1 ? [S(none[0]), S(inf[0])] : 'MISMATCH'; }
{ const det = (k) => 1 * (1 - k * k) - k * (k * 1 - k * 0); // cofactor expansion along the first row
  // det is a quadratic in k: fit c0 + c1 k + c2 k^2 from k = 0, 1, 2 and check a fourth point, then use the formula
  const c0 = det(0), c2 = (det(2) - 2 * det(1) + c0) / 2, c1 = det(1) - c0 - c2; const ok4 = Math.abs(c0 + 3 * c1 + 9 * c2 - det(3)) < 1e-12;
  const r = [(-c1 - Math.sqrt(c1 * c1 - 4 * c2 * c0)) / (2 * c2), (-c1 + Math.sqrt(c1 * c1 - 4 * c2 * c0)) / (2 * c2)].sort((a, b) => a - b);
  out['la-param-eigen0'] = ok4 && near(r[0], -Math.SQRT2 / 2, 1e-12) && near(r[1], Math.SQRT2 / 2, 1e-12) ? ['-sqrt(2)/2', 'sqrt(2)/2'] : 'MISMATCH'; }
{ const H = Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, j) => R(1n, BigInt(i + j + 1)))); out['la-hilbert-det'] = S(div(R(1n), detR(H))); }
{ const mm = (X, Y) => [[X[0][0] * Y[0][0] + X[0][1] * Y[1][0], X[0][0] * Y[0][1] + X[0][1] * Y[1][1]], [X[1][0] * Y[0][0] + X[1][1] * Y[1][0], X[1][0] * Y[0][1] + X[1][1] * Y[1][1]]];
  let Rm = [[1n, 0n], [0n, 1n]], B = [[3n, 1n], [2n, 2n]], e = 40; while (e) { if (e & 1) Rm = mm(Rm, B); B = mm(B, B); e >>= 1; } out['la-matrix-power'] = Rm.flat().map(String); }

// conic-tangent-slopes: discriminant of the intersection quadratic as a function of the slope, roots by bisection
{ const disc = (m) => { const c = 1 - 4 * m; const A = 1 / 8 + m * m / 2, B = m * c, C = c * c / 2 - 1; return B * B - 4 * A * C; };
  const roots = []; for (let x = -5; x < 5; x += 0.01) { let a = x, b = x + 0.01; if (disc(a) * disc(b) > 0) continue; for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (disc(a) * disc(m) <= 0) b = m; else a = m; } roots.push((a + b) / 2); }
  out['conic-tangent-slopes'] = roots.length === 2 && near(roots[0], (2 - Math.sqrt(6)) / 4, 1e-12) && near(roots[1], (2 + Math.sqrt(6)) / 4, 1e-12) ? ['(2-sqrt(6))/4', '(2+sqrt(6))/4'] : 'MISMATCH'; }
// conic-rotated-ecc: e^2 = 2 sqrt((A-C)^2 + B^2) / (eta (A+C) + sqrt((A-C)^2 + B^2)), eta = -sign(det of the 3x3 matrix)
{ const [A, B, C, D, E, Fc] = [3, 10, 3, -2, -14, -13]; const M3 = [[A, B / 2, D / 2], [B / 2, C, E / 2], [D / 2, E / 2, Fc]];
  const d3 = M3[0][0] * (M3[1][1] * M3[2][2] - M3[1][2] * M3[2][1]) - M3[0][1] * (M3[1][0] * M3[2][2] - M3[1][2] * M3[2][0]) + M3[0][2] * (M3[1][0] * M3[2][1] - M3[1][1] * M3[2][0]);
  const q = Math.sqrt((A - C) ** 2 + B ** 2); const e = Math.sqrt((2 * q) / ((d3 < 0 ? 1 : -1) * (A + C) + q)); out['conic-rotated-ecc'] = near(e, Math.sqrt(5), 1e-12) ? 'sqrt(5)' : 'MISMATCH ' + e; }
// conic-ellipse-area: x^T M x = k has area pi k / sqrt(det M)
{ const area = (PI * 6) / Math.sqrt(5 * 2 - 2 * 2); out['conic-ellipse-area'] = near(area, PI * Math.sqrt(6), 1e-12) ? 'pi*sqrt(6)' : 'MISMATCH'; }
// conic-focal-area: intersect y = 2(x - 3) with y^2 = 12x, shoelace with the origin
{ const r = Math.sqrt(81 - 36); const xs = [(9 - r) / 2, (9 + r) / 2]; const P = xs.map((x) => [x, 2 * (x - 3)]); const area = Math.abs(P[0][0] * P[1][1] - P[1][0] * P[0][1]) / 2;
  out['conic-focal-area'] = near(area, 9 * Math.sqrt(5), 1e-12) ? '9*sqrt(5)' : 'MISMATCH'; }
// conic-line-ellipse-dist: golden-section search over the ellipse point (2 cos t, sin t)
{ const g = (t) => Math.abs(2 * Math.cos(t) + 2 * Math.sin(t) - 10) / Math.sqrt(5); let a = 0, b = PI / 2; const k = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 200; i++) { const c = b - k * (b - a), d = a + k * (b - a); if (g(c) < g(d)) b = d; else a = c; } out['conic-line-ellipse-dist'] = near(g((a + b) / 2), (10 - 2 * Math.SQRT2) / Math.sqrt(5), 1e-12) ? '(10-2*sqrt(2))/sqrt(5)' : 'MISMATCH'; }

// solve a linear system exactly (Gauss-Jordan)
function solveR(M, b) { const A = M.map((r, i) => [...r, b[i]]); const n = A.length;
  for (let c = 0; c < n; c++) { let p = c; while (A[p][c][0] === 0n) p++; [A[p], A[c]] = [A[c], A[p]]; const piv = A[c][c]; A[c] = A[c].map((v) => div(v, piv)); for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; A[r] = A[r].map((v, k) => sub(v, mul(f, A[c][k]))); } }
  return A.map((r) => r[n]); }
// prob-sum7-vs-66: P_r = chance that "sum 7" wins when the last roll was r; 6 P_r - sum of continuing P_s = 1
{ const M = [], b = []; for (let r = 1; r <= 6; r++) { const row = Array.from({ length: 6 }, () => R(0n)); row[r - 1] = add(row[r - 1], R(6n)); for (let s = 1; s <= 6; s++) { if (r + s === 7 || (r === 6 && s === 6)) continue; row[s - 1] = sub(row[s - 1], R(1n)); } M.push(row); b.push(R(1n)); }
  const Pv = solveR(M, b); out['prob-sum7-vs-66'] = S(div(Pv.reduce(add, R(0n)), R(6n))); }
{ let c = 0n; for (let a = 1; a <= 20; a++) for (let b = a + 1; b <= 20; b++) for (let d = b + 1; d <= 20; d++) if (a + b > d) c++; out['prob-triangle-sides'] = S(R(c, binom(20n, 3n))); }
// prob-rolls-to-20: E = sum over k of P(total after k rolls < 20), with exact counts of k-roll totals
{ let cnt = new Map([[0, 1n]]), E = R(0n); for (let k = 0; k <= 20; k++) { let below = 0n; for (const [s, c] of cnt) if (s < 20) below += c; E = add(E, R(below, 6n ** BigInt(k)));
    const nx = new Map(); for (const [s, c] of cnt) for (let j = 1; j <= 6; j++) nx.set(s + j, (nx.get(s + j) ?? 0n) + c); cnt = nx; } out['prob-rolls-to-20'] = S(E); }
// prob-gambler: h(i) = 2/3 h(i+1) + 1/3 h(i-1) on -2..4, h(-3) = 0, h(5) = 1
{ const st = [-2, -1, 0, 1, 2, 3, 4]; const M = st.map((i) => st.map((j) => (j === i ? R(1n) : j === i + 1 ? R(-2n, 3n) : j === i - 1 ? R(-1n, 3n) : R(0n)))); const b = st.map((i) => (i === 4 ? R(2n, 3n) : R(0n)));
  out['prob-gambler'] = S(solveR(M, b)[st.indexOf(0)]); }
{ const memo = new Map(); const f = (r, b, ann) => { if (r === 0) return R(0n); const key = `${r},${b},${ann}`; if (memo.has(key)) return memo.get(key);
    const pr = R(BigInt(r), BigInt(r + b)); let v = mul(pr, R(ann ? 1n : 0n)); if (b > 0) v = add(v, mul(R(BigInt(b), BigInt(r + b)), f(r, b - 1, !ann))); memo.set(key, v); return v; };
  out['prob-urn-alternate'] = S(f(5, 7, true)); }

// hp-ramanujan58: BigInt fixed point with 80 digits: Machin pi, integer square root, exp by halving and squaring
{ const P8 = 80n, O8 = 10n ** P8; const atanInv = (x) => { let s = 0n, t = O8 / x, k = 1n, sg = 1n; while (t > 0n) { s += sg * (t / k); t /= x * x; k += 2n; sg = -sg; } return s; };
  const pi = 4n * (4n * atanInv(5n) - atanInv(239n)); const sq = isqrt(58n * O8 * O8); let x = (pi * sq) / O8;
  const K = 12n; x /= 2n ** K; let s = 0n, t = O8; for (let k = 1n; t !== 0n; k++) { s += t; t = (t * x) / O8 / k; } for (let i = 0n; i < K; i++) s = (s * s) / O8;
  out['hp-ramanujan58'] = fixedStr(s, 80, 19); }
{ let s = 0n; for (let n = 1n; ; n++) { const t = ONE / n ** n; if (t === 0n) break; s += n % 2n ? t : -t; } out['hp-sophomore'] = fixedStr(s, P, 32); }
console.log(JSON.stringify(out, null, 1));
