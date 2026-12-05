// GeoSmart compute toolkit. This file is not a Node module: compute-worker.js
// evaluates it as a plain script inside the sandbox context, after math.js.
// It defines the globals model code can use (print, save, nt, la, poly, num,
// stats, comb, check, fn, hp, Fraction, Decimal, Complex) and returns nothing.
(function () {
    'use strict';
    const G = globalThis;
    const math = typeof G.math === 'object' && G.math ? G.math : null;
    const MISSING = String(G.__gs_missing || '');
    const needMath = () => { if (!math) throw new Error('The math library is not installed, so this helper is unavailable. Plain JavaScript and BigInt still work.'); return math; };
    const isFrac = (x) => !!x && typeof x === 'object' && x.isFraction === true;
    const isDec = (x) => !!x && typeof x === 'object' && (x.isBigNumber === true || (Array.isArray(x.d) && typeof x.e === 'number' && typeof x.s === 'number' && typeof x.toFixed === 'function'));
    const isCx = (x) => !!x && typeof x === 'object' && x.isComplex === true;
    const Fraction = math ? math.Fraction : null;

    // ---------- printing ----------
    function show(v, max) {
        max = max || 30000;
        const seen = new Set();
        let room = max;
        const take = (s) => { room -= s.length; return s; };
        const scalar = (x) => x === null || typeof x !== 'object' || isFrac(x) || isDec(x) || isCx(x);
        function go(x, depth, top) {
            if (room <= 0) return '…';
            try {
                switch (typeof x) {
                    case 'number': return take(Object.is(x, -0) ? '-0' : String(x));
                    case 'bigint': { const s = x.toString(); return take(s.length > 6000 ? s.slice(0, 3000) + '…' + s.slice(-200) + ' (' + s.length + ' digits)' : s); }
                    case 'string': return take(top ? x : JSON.stringify(x));
                    case 'boolean': case 'undefined': return take(String(x));
                    case 'symbol': return take(x.toString());
                    case 'function': return take('[function ' + (x.name || 'anonymous') + ']');
                }
                if (x === null) return take('null');
                if (isFrac(x)) return take(x.toFraction());
                if (isDec(x)) return take(x.toString());
                if (isCx(x)) return take(x.toString());
                if (x.isMatrix === true && typeof x.toArray === 'function') return go(x.toArray(), depth, top);
                if (x.isUnit === true || x.isNode === true || x.isRange === true) return take(x.toString());
                if (x.isResultSet === true) return go(x.entries, depth, top);
                if (x instanceof Error) return take((x.name || 'Error') + ': ' + x.message);
                if (seen.has(x)) return take('[circular]');
                if (depth > 6) return take(Array.isArray(x) ? '[…]' : '{…}');
                seen.add(x);
                let s;
                if (Array.isArray(x) || (ArrayBuffer.isView(x) && !(x instanceof DataView))) {
                    const n = x.length, lim = depth === 0 ? 400 : 60;
                    const rows = n > 1 && Array.isArray(x[0]) && x[0].every(scalar);
                    const parts = [];
                    for (let i = 0; i < Math.min(n, lim) && room > 0; i++) parts.push(go(x[i], depth + 1, false));
                    if (n > lim) parts.push('… ' + (n - lim) + ' more');
                    s = '[' + parts.join(rows ? ',\n ' : ', ') + ']';
                } else if (x instanceof Map) {
                    const parts = [];
                    let i = 0;
                    for (const [k, val] of x) { if (i++ >= 200 || room <= 0) { parts.push('… ' + (x.size - 200) + ' more'); break; } parts.push(go(k, depth + 1, false) + ' => ' + go(val, depth + 1, false)); }
                    s = 'Map {' + parts.join(', ') + '}';
                } else if (x instanceof Set) {
                    s = 'Set ' + go(Array.from(x), depth, false);
                } else if (x instanceof Date) {
                    s = take(x.toISOString());
                } else if (x instanceof Promise) {
                    s = take('[promise]');
                } else {
                    const keys = Object.keys(x), parts = [];
                    for (let i = 0; i < Math.min(keys.length, 200) && room > 0; i++) parts.push(take(/^[A-Za-z_$][\w$]*$/.test(keys[i]) ? keys[i] : JSON.stringify(keys[i])) + ': ' + go(x[keys[i]], depth + 1, false));
                    if (keys.length > 200) parts.push('… ' + (keys.length - 200) + ' more');
                    s = '{' + parts.join(', ') + '}';
                }
                seen.delete(x);
                room -= 2;
                return s;
            } catch (e) { return '[unreadable]'; }
        }
        const s = go(v, 0, true);
        return s.length > max ? s.slice(0, max) + '… (cut)' : s;
    }
    const OUT_MAX = 20000;
    const out = [];
    let outLen = 0, outCut = false;
    function print() {
        const parts = [];
        for (let i = 0; i < arguments.length; i++) parts.push(typeof arguments[i] === 'string' ? arguments[i] : show(arguments[i], 6000));
        const line = parts.join(' ');
        if (outLen >= OUT_MAX) { outCut = true; return; }
        out.push(line.slice(0, OUT_MAX - outLen));
        outLen += line.length + 1;
    }

    // ---------- values kept between compute calls ----------
    function enc(v, depth) {
        depth = depth || 0;
        if (depth > 40) throw new Error('save: the value is nested too deeply');
        switch (typeof v) {
            case 'bigint': return { $big: v.toString() };
            case 'number': return Number.isFinite(v) ? v : { $num: String(v) };
            case 'string': case 'boolean': return v;
            case 'undefined': return { $u: 1 };
            case 'function': case 'symbol': throw new Error('save: functions and symbols cannot be kept, keep data instead');
        }
        if (v === null) return null;
        if (isFrac(v)) return { $frac: [(v.s * v.n).toString(), v.d.toString()] };
        if (isDec(v)) return { $dec: v.toString() };
        if (isCx(v)) return { $cx: [v.re, v.im] };
        if (v.isMatrix === true) return enc(v.toArray(), depth);
        if (Array.isArray(v)) return v.map((x) => enc(x, depth + 1));
        if (ArrayBuffer.isView(v) && !(v instanceof DataView)) return { $ta: Object.prototype.toString.call(v).slice(8, -1), d: Array.from(v, (x) => typeof x === 'bigint' ? x.toString() : x) };
        if (v instanceof Map) return { $map: Array.from(v, (p) => [enc(p[0], depth + 1), enc(p[1], depth + 1)]) };
        if (v instanceof Set) return { $set: Array.from(v, (x) => enc(x, depth + 1)) };
        if (v instanceof Date) return { $date: v.getTime() };
        const keys = Object.keys(v);
        if (keys.some((k) => k[0] === '$')) return { $obj: keys.map((k) => [k, enc(v[k], depth + 1)]) };
        const o = {};
        for (const k of keys) o[k] = enc(v[k], depth + 1);
        return o;
    }
    function dec(v) {
        if (v === null || typeof v !== 'object') return v;
        if (Array.isArray(v)) return v.map(dec);
        if ('$big' in v) return BigInt(v.$big);
        if ('$num' in v) return Number(v.$num);
        if ('$u' in v) return undefined;
        if ('$frac' in v) return Fraction ? new Fraction(BigInt(v.$frac[0]), BigInt(v.$frac[1])) : v.$frac.join('/');
        if ('$dec' in v) return math ? new math.BigNumber(v.$dec) : v.$dec;
        if ('$cx' in v) return math ? new math.Complex(v.$cx[0], v.$cx[1]) : { re: v.$cx[0], im: v.$cx[1] };
        if ('$ta' in v) { const C = G[v.$ta]; return /^Big/.test(v.$ta) ? C.from(v.d.map(BigInt)) : C.from(v.d); }
        if ('$map' in v) return new Map(v.$map.map((p) => [dec(p[0]), dec(p[1])]));
        if ('$set' in v) return new Set(v.$set.map(dec));
        if ('$date' in v) return new Date(v.$date);
        if ('$obj' in v) { const o = {}; for (const p of v.$obj) o[p[0]] = dec(p[1]); return o; }
        const o = {};
        for (const k of Object.keys(v)) o[k] = dec(v[k]);
        return o;
    }
    const saved = {};
    const savedDelta = {};
    try {
        const raw = JSON.parse(String(G.__gs_in || '{}'));
        for (const k of Object.keys(raw)) { try { saved[k] = dec(JSON.parse(raw[k])); } catch (e) { /* skip a broken entry */ } }
    } catch (e) { /* nothing saved */ }
    function save(name, value) {
        if (typeof name !== 'string' || !/^[\w.\- ]{1,60}$/.test(name)) throw new Error('save(name, value): name must be 1 to 60 letters, digits, "_", "-", "." or spaces');
        if (value === undefined) { delete saved[name]; savedDelta[name] = null; return undefined; }
        const text = JSON.stringify(enc(value));
        if (text.length > 1000000) throw new Error('save: "' + name + '" is too large to keep (limit 1 MB). Keep a summary or the parameters instead.');
        saved[name] = value;
        savedDelta[name] = text;
        return value;
    }

    // ---------- integers (BigInt) ----------
    const big = (x) => {
        if (typeof x === 'bigint') return x;
        if (typeof x === 'number') {
            if (!Number.isInteger(x)) throw new RangeError('expected an integer, got ' + x);
            if (!Number.isSafeInteger(x)) throw new RangeError(x + ' is too large to be exact as a number. Pass a BigInt (123n) or a string.');
            return BigInt(x);
        }
        if (typeof x === 'string') return BigInt(x.trim());
        if (isFrac(x)) { if (x.d !== 1n) throw new RangeError('expected an integer, got ' + x.toFraction()); return x.s * x.n; }
        if (isDec(x)) { if (!x.isInteger()) throw new RangeError('expected an integer, got ' + x.toString()); return BigInt(x.toFixed(0)); }
        throw new TypeError('expected an integer');
    };
    const babs = (a) => (a < 0n ? -a : a);
    const gcd2 = (a, b) => { a = babs(a); b = babs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
    const flat = (xs) => (xs.length === 1 && Array.isArray(xs[0]) ? xs[0] : xs);
    const bcmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const nt = {
        gcd() { let g = 0n; for (const x of flat(Array.from(arguments))) g = gcd2(g, big(x)); return g; },
        lcm() { let l = 1n; for (const x of flat(Array.from(arguments))) { const v = babs(big(x)); if (v === 0n) return 0n; l = l / gcd2(l, v) * v; } return l; },
        egcd(a, b) {
            a = big(a); b = big(b);
            let x0 = 1n, y0 = 0n, x1 = 0n, y1 = 1n;
            while (b) { const q = a / b; [a, b] = [b, a - q * b]; [x0, x1] = [x1, x0 - q * x1]; [y0, y1] = [y1, y0 - q * y1]; }
            return a < 0n ? [-a, -x0, -y0] : [a, x0, y0];
        },
        mod(a, m) { a = big(a); m = big(m); if (m <= 0n) throw new RangeError('modulus must be positive'); const r = a % m; return r < 0n ? r + m : r; },
        modpow(b, e, m) {
            b = big(b); e = big(e); m = big(m);
            if (m <= 0n) throw new RangeError('modulus must be positive');
            if (m === 1n) return 0n;
            if (e < 0n) { b = nt.modinv(b, m); e = -e; }
            let r = 1n;
            b = nt.mod(b, m);
            while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; }
            return r;
        },
        modinv(a, m) {
            a = big(a); m = big(m);
            const [g, x] = nt.egcd(nt.mod(a, m), m);
            if (g !== 1n) throw new RangeError(a + ' has no inverse modulo ' + m + ' (gcd ' + g + ')');
            return nt.mod(x, m);
        },
        isqrt(n) {
            n = big(n);
            if (n < 0n) throw new RangeError('isqrt of a negative number');
            if (n < 2n) return n;
            let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
            for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; }
        },
        iroot(n, k) {
            n = big(n); k = big(k);
            if (k < 1n) throw new RangeError('root index must be at least 1');
            if (n < 0n) { if (k % 2n === 0n) throw new RangeError('even root of a negative number'); return -nt.iroot(-n, k); }
            if (n < 2n || k === 1n) return n;
            let x = 1n << BigInt(Math.ceil(n.toString(2).length / Number(k)));
            for (;;) { const y = ((k - 1n) * x + n / x ** (k - 1n)) / k; if (y >= x) return x; x = y; }
        },
        isSquare(n) { n = big(n); if (n < 0n) return false; const r = nt.isqrt(n); return r * r === n; },
        isPrime(n) {
            n = big(n);
            if (n < 2n) return false;
            for (const p of SMALL) { if (n === p) return true; if (n % p === 0n) return false; }
            if (n < 2809n) return true; // below 53^2 with no factor up to 47
            let d = n - 1n, s = 0;
            while (!(d & 1n)) { d >>= 1n; s++; }
            // The first 13 primes as bases are a proof below 3.3e24; above that 40 bases make an error astronomically unlikely.
            const bases = n < 3317044064679887385961981n ? SMALL.slice(0, 13) : MR_BASES;
            next: for (const a of bases) {
                let x = nt.modpow(a, d, n);
                if (x === 1n || x === n - 1n) continue;
                for (let i = 1; i < s; i++) { x = x * x % n; if (x === n - 1n) continue next; }
                return false;
            }
            return true;
        },
        nextPrime(n) { n = big(n) + 1n; if (n <= 2n) return 2n; if (!(n & 1n)) n++; while (!nt.isPrime(n)) n += 2n; return n; },
        prevPrime(n) { n = big(n) - 1n; if (n < 2n) throw new RangeError('there is no prime below 2'); if (n === 2n) return 2n; if (!(n & 1n)) n--; while (!nt.isPrime(n)) n -= 2n; return n; },
        // All primes up to limit (numbers), odds-only sieve.
        primes(limit) {
            limit = Math.floor(Number(limit));
            if (!(limit <= 200000000)) throw new RangeError('primes(limit) works up to 2e8. Use nextPrime or isPrime beyond that.');
            if (limit < 2) return [];
            const half = (limit - 1) >> 1, sieve = new Uint8Array(half + 1), res = [2];
            for (let i = 1; 2 * i * (i + 1) <= half; i++) if (!sieve[i]) for (let j = 2 * i * (i + 1); j <= half; j += 2 * i + 1) sieve[j] = 1;
            for (let i = 1; i <= half; i++) if (!sieve[i]) res.push(2 * i + 1);
            return res;
        },
        // [[prime, exponent], ...] in increasing order; -1 first for negative n.
        factor(n) {
            n = big(n);
            if (n === 0n) throw new RangeError('0 has no prime factorisation');
            const f = new Map();
            const add = (p, k) => f.set(p, (f.get(p) || 0) + (k || 1));
            if (n < 0n) { add(-1n); n = -n; }
            for (const p of trialPrimes()) {
                const P = BigInt(p);
                if (P * P > n) break;
                while (n % P === 0n) { add(P); n /= P; }
            }
            const split = (m) => {
                if (m === 1n) return;
                if (m < 10000000000n || nt.isPrime(m)) return add(m);
                const r = nt.isqrt(m);
                const d = r * r === m ? r : rho(m);
                split(d); split(m / d);
            };
            split(n);
            return Array.from(f).sort((a, b) => bcmp(a[0], b[0]));
        },
        divisors(n) {
            n = babs(big(n));
            let ds = [1n];
            for (const [p, e] of nt.factor(n)) {
                const cur = ds.length;
                if (cur * (e + 1) > 2000000) throw new RangeError('too many divisors to list');
                let pk = 1n;
                for (let i = 0; i < e; i++) { pk *= p; for (let j = 0; j < cur; j++) ds.push(ds[j] * pk); }
            }
            return ds.sort(bcmp);
        },
        phi(n) { n = big(n); if (n < 1n) throw new RangeError('phi needs a positive integer'); let r = n; for (const [p] of nt.factor(n)) r = r / p * (p - 1n); return r; },
        sigma(n, k) { n = big(n); k = BigInt(k === undefined ? 1 : k); let r = 1n; for (const [p, e] of nt.factor(n)) { let s = 0n; for (let i = 0; i <= e; i++) s += p ** (k * BigInt(i)); r *= s; } return r; },
        tau(n) { let r = 1; for (const [, e] of nt.factor(big(n))) r *= e + 1; return r; },
        mobius(n) { let r = 1; for (const [, e] of nt.factor(big(n))) { if (e > 1) return 0; r = -r; } return r; },
        // Solves x = r[i] (mod m[i]); moduli need not be coprime. Returns [x, modulus] or null.
        crt(rs, ms) {
            let x = 0n, M = 1n;
            for (let i = 0; i < rs.length; i++) {
                const m = big(ms[i]), r = nt.mod(big(rs[i]), m);
                const [g, p] = nt.egcd(M, m);
                if ((r - x) % g !== 0n) return null;
                x += M * nt.mod((r - x) / g * p, m / g);
                M = M / g * m;
                x = nt.mod(x, M);
            }
            return [x, M];
        },
        jacobi(a, n) {
            a = big(a); n = big(n);
            if (n <= 0n || !(n & 1n)) throw new RangeError('jacobi needs a positive odd n');
            a = nt.mod(a, n);
            let r = 1;
            while (a) {
                while (!(a & 1n)) { a >>= 1n; const m = n % 8n; if (m === 3n || m === 5n) r = -r; }
                [a, n] = [n, a];
                if (a % 4n === 3n && n % 4n === 3n) r = -r;
                a %= n;
            }
            return n === 1n ? r : 0;
        },
        // A square root of a modulo a prime p, or null.
        sqrtMod(a, p) {
            a = nt.mod(big(a), big(p)); p = big(p);
            if (a === 0n) return 0n;
            if (p === 2n) return a;
            if (nt.modpow(a, (p - 1n) / 2n, p) !== 1n) return null;
            if (p % 4n === 3n) { const r = nt.modpow(a, (p + 1n) / 4n, p); return r < p - r ? r : p - r; }
            let q = p - 1n, s = 0n;
            while (!(q & 1n)) { q >>= 1n; s++; }
            let z = 2n;
            while (nt.modpow(z, (p - 1n) / 2n, p) !== p - 1n) z++;
            let m = s, c = nt.modpow(z, q, p), t = nt.modpow(a, q, p), r = nt.modpow(a, (q + 1n) / 2n, p);
            while (t !== 1n) {
                let i = 0n, u = t;
                while (u !== 1n) { u = u * u % p; i++; }
                const b = nt.modpow(c, 1n << (m - i - 1n), p);
                m = i; c = b * b % p; t = t * c % p; r = r * b % p;
            }
            return r < p - r ? r : p - r;
        },
        order(a, n) {
            a = big(a); n = big(n);
            if (gcd2(a, n) !== 1n) throw new RangeError('order needs gcd(a, n) = 1');
            let o = nt.phi(n);
            for (const [p] of nt.factor(o)) while (o % p === 0n && nt.modpow(a, o / p, n) === 1n) o /= p;
            return o;
        },
        primitiveRoot(p) {
            p = big(p);
            if (!nt.isPrime(p)) throw new RangeError('primitiveRoot needs a prime');
            if (p === 2n) return 1n;
            const qs = nt.factor(p - 1n).map((f) => f[0]);
            for (let g = 2n; g < p; g++) if (qs.every((q) => nt.modpow(g, (p - 1n) / q, p) !== 1n)) return g;
            return null;
        },
        factorial(n) {
            n = Number(big(n));
            if (n < 0) throw new RangeError('factorial of a negative number');
            if (n > 2000000) throw new RangeError('factorial argument too large');
            const prod = (a, b) => { if (a > b) return 1n; if (b - a < 8) { let r = BigInt(a); for (let i = a + 1; i <= b; i++) r *= BigInt(i); return r; } const m = (a + b) >> 1; return prod(a, m) * prod(m + 1, b); };
            return prod(1, n);
        },
        binomial(n, k) {
            n = big(n); k = big(k);
            if (k < 0n) return 0n;
            if (n >= 0n && k > n) return 0n;
            if (n >= 0n && k > n - k) k = n - k;
            let r = 1n;
            for (let i = 1n; i <= k; i++) r = r * (n - k + i) / i;
            return r;
        },
        fibonacci(n) {
            n = big(n);
            if (n < 0n) { const f = nt.fibonacci(-n); return n % 2n === 0n ? -f : f; }
            const fd = (m) => { if (m === 0n) return [0n, 1n]; const [a, b] = fd(m >> 1n); const c = a * (2n * b - a), d = a * a + b * b; return m & 1n ? [d, c + d] : [c, d]; };
            return fd(n)[0];
        },
        digits(n, base) { n = babs(big(n)); base = BigInt(base || 10); if (base < 2n) throw new RangeError('base must be at least 2'); if (n === 0n) return [0]; const ds = []; while (n) { ds.push(Number(n % base)); n /= base; } return ds.reverse(); },
        digitSum(n, base) { return nt.digits(n, base).reduce((a, b) => a + b, 0); },
        // Continued fraction of a rational (Fraction, "p/q", [p, q], integer or decimal).
        cf(x, maxTerms) {
            let p, q;
            if (Array.isArray(x)) { p = big(x[0]); q = big(x[1]); } else { const f = F(x); p = f.s * f.n; q = f.d; }
            if (q < 0n) { p = -p; q = -q; }
            const terms = [];
            while (q !== 0n && terms.length < (maxTerms || 1000)) {
                let a = p / q;
                if (p % q !== 0n && p < 0n) a -= 1n;
                terms.push(a);
                [p, q] = [q, p - a * q];
            }
            return terms;
        },
        convergents(terms) {
            let h0 = 1n, h1 = 0n, k0 = 0n, k1 = 1n;
            const res = [];
            for (const t of terms) { const a = big(t); [h0, h1] = [a * h0 + h1, h0]; [k0, k1] = [a * k0 + k1, k0]; res.push(Fraction ? new Fraction(h0, k0) : [h0, k0]); }
            return res;
        },
        // sqrt(D) = [a0; (period)]
        cfSqrt(D) {
            D = big(D);
            const a0 = nt.isqrt(D);
            if (a0 * a0 === D) return { a0, period: [] };
            const period = [];
            let m = 0n, d = 1n, a = a0;
            do { m = d * a - m; d = (D - m * m) / d; a = (a0 + m) / d; period.push(a); } while (a !== 2n * a0);
            return { a0, period };
        },
        // Smallest positive solution [x, y] of x^2 - D y^2 = 1.
        pell(D) {
            D = big(D);
            const { a0, period } = nt.cfSqrt(D);
            if (!period.length) throw new RangeError('D must not be a perfect square');
            const n = period.length, terms = [a0];
            const count = n % 2 === 0 ? n - 1 : 2 * n - 1;
            for (let i = 0; i < count; i++) terms.push(period[i % n]);
            let h0 = 1n, h1 = 0n, k0 = 0n, k1 = 1n;
            for (const a of terms) { [h0, h1] = [a * h0 + h1, h0]; [k0, k1] = [a * k0 + k1, k0]; }
            return [h0, k0];
        },
    };
    const SMALL = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n];
    const MR_BASES = SMALL.concat([53n, 59n, 61n, 67n, 71n, 73n, 79n, 83n, 89n, 97n, 101n, 103n, 107n, 109n, 113n, 127n, 131n, 137n, 139n, 149n, 151n, 157n, 163n, 167n, 173n]);
    let trialCache = null;
    const trialPrimes = () => trialCache || (trialCache = nt.primes(100000));
    // Pollard rho (Brent). m is odd, composite, not a perfect square, with no factor below 1e5.
    function rho(m) {
        for (let c = 1n; ; c++) {
            const f = (v) => (v * v + c) % m;
            let x = 2n, y = 2n, ys = 2n, d = 1n, q = 1n, r = 1;
            do {
                x = y;
                for (let i = 0; i < r; i++) y = f(y);
                let k = 0;
                do {
                    ys = y;
                    const lim = Math.min(128, r - k);
                    for (let i = 0; i < lim; i++) { y = f(y); q = q * babs(x - y) % m; }
                    d = gcd2(q, m);
                    k += 128;
                } while (k < r && d === 1n);
                r *= 2;
            } while (d === 1n);
            if (d === m) { do { ys = f(ys); d = gcd2(babs(x - ys), m); } while (d === 1n); }
            if (d !== m) return d;
        }
    }

    // ---------- exact rationals ----------
    // Anything sensible becomes a Fraction: integers, BigInt, "3/4", "0.125", [p, q], Fraction, Decimal.
    function F(x) {
        needMath();
        if (isFrac(x)) return x;
        if (typeof x === 'bigint') return new Fraction(x, 1n);
        if (typeof x === 'number') { if (!Number.isFinite(x)) throw new RangeError('cannot make an exact fraction from ' + x); return new Fraction(x); }
        if (typeof x === 'string') {
            const s = x.trim(), i = s.indexOf('/');
            if (i > 0 && /^[-+]?\d+$/.test(s.slice(0, i).trim()) && /^[-+]?\d+$/.test(s.slice(i + 1).trim())) return new Fraction(BigInt(s.slice(0, i).trim()), BigInt(s.slice(i + 1).trim()));
            if (/^[-+]?\d+$/.test(s)) return new Fraction(BigInt(s), 1n);
            return new Fraction(s);
        }
        if (Array.isArray(x) && x.length === 2) return new Fraction(big(x[0]), big(x[1]));
        if (isDec(x)) return new Fraction(x.toFixed());
        throw new TypeError('cannot make an exact fraction from this value');
    }
    const ZERO = () => new Fraction(0n, 1n);
    const ONE = () => new Fraction(1n, 1n);
    const isZero = (f) => f.n === 0n;

    // ---------- exact linear algebra over the rationals ----------
    function matF(M, what) {
        if (M && M.isMatrix === true) M = M.toArray();
        if (!Array.isArray(M) || !M.length || !Array.isArray(M[0])) throw new TypeError((what || 'matrix') + ' must be an array of rows, like [[1, 2], [3, 4]]');
        const c = M[0].length;
        return M.map((r) => { if (!Array.isArray(r) || r.length !== c) throw new RangeError('rows have different lengths'); return r.map(F); });
    }
    function eliminate(A, cols) { // in place, reduced row echelon form
        const rows = A.length, pivots = [];
        let r = 0, sign = 1, detv = ONE();
        for (let c = 0; c < cols && r < rows; c++) {
            let p = r;
            while (p < rows && isZero(A[p][c])) p++;
            if (p === rows) continue;
            if (p !== r) { [A[p], A[r]] = [A[r], A[p]]; sign = -sign; }
            const piv = A[r][c];
            detv = detv.mul(piv);
            const inv = piv.inverse();
            for (let j = c; j < A[r].length; j++) A[r][j] = A[r][j].mul(inv);
            for (let i = 0; i < rows; i++) {
                if (i === r || isZero(A[i][c])) continue;
                const f = A[i][c];
                for (let j = c; j < A[i].length; j++) if (!isZero(A[r][j])) A[i][j] = A[i][j].sub(f.mul(A[r][j]));
            }
            pivots.push(c);
            r++;
        }
        return { pivots, sign, det: detv };
    }
    const la = {
        matrix: (M) => matF(M),
        identity(n) { return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE() : ZERO()))); },
        transpose(M) { M = matF(M); return M[0].map((_, j) => M.map((r) => r[j])); },
        add(A, B) { A = matF(A); B = matF(B); return A.map((r, i) => r.map((x, j) => x.add(B[i][j]))); },
        sub(A, B) { A = matF(A); B = matF(B); return A.map((r, i) => r.map((x, j) => x.sub(B[i][j]))); },
        scale(A, c) { A = matF(A); c = F(c); return A.map((r) => r.map((x) => x.mul(c))); },
        // Matrix times matrix, or matrix times vector.
        mul(A, B) {
            A = matF(A);
            const vec = Array.isArray(B) && !Array.isArray(B[0]);
            const Bm = vec ? B.map((x) => [F(x)]) : matF(B);
            if (A[0].length !== Bm.length) throw new RangeError('sizes do not match: ' + A.length + 'x' + A[0].length + ' times ' + Bm.length + 'x' + Bm[0].length);
            const R = A.map((row) => Bm[0].map((_, j) => { let s = ZERO(); for (let k = 0; k < Bm.length; k++) if (!isZero(row[k]) && !isZero(Bm[k][j])) s = s.add(row[k].mul(Bm[k][j])); return s; }));
            return vec ? R.map((r) => r[0]) : R;
        },
        pow(A, k) {
            A = matF(A); k = Number(big(k));
            if (A.length !== A[0].length) throw new RangeError('pow needs a square matrix');
            if (k < 0) { A = la.inverse(A); k = -k; }
            let R = la.identity(A.length);
            while (k > 0) { if (k & 1) R = la.mul(R, A); k >>= 1; if (k) A = la.mul(A, A); }
            return R;
        },
        trace(A) { A = matF(A); let s = ZERO(); for (let i = 0; i < Math.min(A.length, A[0].length); i++) s = s.add(A[i][i]); return s; },
        rref(M) { const A = matF(M); const { pivots } = eliminate(A, A[0].length); return { matrix: A, pivots, rank: pivots.length }; },
        rank(M) { return la.rref(M).rank; },
        det(M) {
            const A = matF(M);
            if (A.length !== A[0].length) throw new RangeError('det needs a square matrix');
            const { pivots, sign, det } = eliminate(A, A.length);
            if (pivots.length < A.length) return ZERO();
            return sign < 0 ? det.neg() : det;
        },
        inverse(M) {
            const A = matF(M), n = A.length;
            if (n !== A[0].length) throw new RangeError('inverse needs a square matrix');
            const I = la.identity(n);
            const aug = A.map((r, i) => r.concat(I[i]));
            if (eliminate(aug, n).pivots.length < n) throw new RangeError('the matrix is singular (determinant 0)');
            return aug.map((r) => r.slice(n));
        },
        nullspace(M) {
            const { matrix, pivots } = la.rref(M);
            const n = matrix[0].length, basis = [];
            for (let c = 0; c < n; c++) {
                if (pivots.includes(c)) continue;
                const v = Array.from({ length: n }, () => ZERO());
                v[c] = ONE();
                pivots.forEach((pc, i) => { v[pc] = matrix[i][c].neg(); });
                basis.push(v);
            }
            return basis;
        },
        // Unique solution as an array. No solution throws. Infinitely many: { unique: false, particular, nullspace }.
        solve(A, b) {
            A = matF(A);
            const bv = (b && b.isMatrix === true ? b.toArray() : b).map((x) => (Array.isArray(x) ? F(x[0]) : F(x)));
            if (bv.length !== A.length) throw new RangeError('the right-hand side needs ' + A.length + ' entries');
            const n = A[0].length;
            const aug = A.map((r, i) => r.concat([bv[i]]));
            const { pivots } = eliminate(aug, n + 1);
            if (pivots.includes(n)) throw new RangeError('the system has no solution');
            const x = Array.from({ length: n }, () => ZERO());
            pivots.forEach((pc, i) => { x[pc] = aug[i][n]; });
            if (pivots.length === n) return x;
            return { unique: false, particular: x, nullspace: la.nullspace(A) };
        },
        // Coefficients of det(x I - A), lowest power first (Faddeev-LeVerrier).
        charpoly(M) {
            const A = matF(M), n = A.length;
            if (n !== A[0].length) throw new RangeError('charpoly needs a square matrix');
            const c = Array.from({ length: n + 1 }, () => ZERO());
            c[n] = ONE();
            let Mk = la.identity(n);
            for (let k = 1; k <= n; k++) {
                const AM = la.mul(A, Mk);
                c[n - k] = la.trace(AM).div(F(k)).neg();
                Mk = AM.map((r, i) => r.map((x, j) => (i === j ? x.add(c[n - k]) : x)));
            }
            return c;
        },
        toNumbers(M) { return M.map((r) => (Array.isArray(r) ? r.map((x) => F(x).valueOf()) : F(r).valueOf())); },
    };

    // ---------- polynomials over the rationals (coefficients lowest power first) ----------
    let fmathCache = null;
    const fmath = () => fmathCache || (fmathCache = needMath().create({ number: 'Fraction' }));
    const trim = (p) => { let n = p.length; while (n && isZero(p[n - 1])) n--; return n === p.length ? p : p.slice(0, n); };
    function P(x, variable) {
        needMath();
        if (typeof x === 'string') return poly.parse(x, variable);
        if (Array.isArray(x)) return trim(x.map(F));
        return trim([F(x)]);
    }
    const poly = {
        // "x^3 - 2x + 1" (any single variable) to coefficients.
        parse(str, variable) {
            const node = parseG(fmath(), str);
            let v = variable || null;
            const walk = (n) => {
                if (n.isParenthesisNode) return walk(n.content);
                if (n.isConstantNode) return P(n.value);
                if (n.isSymbolNode) { if (v && n.name !== v) throw new Error('more than one variable: ' + v + ' and ' + n.name); v = n.name; return [ZERO(), ONE()]; }
                if (n.isOperatorNode) {
                    const a = n.args.map(walk);
                    switch (n.fn) {
                        case 'add': return poly.add(a[0], a[1]);
                        case 'subtract': return poly.sub(a[0], a[1]);
                        case 'multiply': return poly.mul(a[0], a[1]);
                        case 'unaryMinus': return poly.neg(a[0]);
                        case 'unaryPlus': return a[0];
                        case 'divide': if (a[1].length !== 1) throw new Error('division by a non-constant is not a polynomial'); return poly.scale(a[0], a[1][0].inverse());
                        case 'pow': { if (a[1].length > 1 || (a[1].length === 1 && (a[1][0].d !== 1n || a[1][0].s < 0n))) throw new Error('exponents must be non-negative integers'); return poly.pow(a[0], a[1].length ? Number(a[1][0].n) : 0); }
                    }
                }
                throw new Error('not a polynomial: ' + n.toString());
            };
            return walk(node);
        },
        from: (x, variable) => P(x, variable),
        fromRoots(roots) { let p = [ONE()]; for (const r of roots) p = poly.mul(p, [F(r).neg(), ONE()]); return p; },
        degree(p) { return P(p).length - 1; },
        add(a, b) { a = P(a); b = P(b); const n = Math.max(a.length, b.length), r = []; for (let i = 0; i < n; i++) r.push((a[i] || ZERO()).add(b[i] || ZERO())); return trim(r); },
        neg(a) { return P(a).map((x) => x.neg()); },
        sub(a, b) { return poly.add(a, poly.neg(b)); },
        scale(a, c) { c = F(c); return trim(P(a).map((x) => x.mul(c))); },
        mul(a, b) {
            a = P(a); b = P(b);
            if (!a.length || !b.length) return [];
            const r = Array.from({ length: a.length + b.length - 1 }, () => ZERO());
            for (let i = 0; i < a.length; i++) { if (isZero(a[i])) continue; for (let j = 0; j < b.length; j++) if (!isZero(b[j])) r[i + j] = r[i + j].add(a[i].mul(b[j])); }
            return r;
        },
        pow(a, n) { a = P(a); n = Number(n); if (!Number.isInteger(n) || n < 0) throw new RangeError('power must be a non-negative integer'); let r = [ONE()]; while (n > 0) { if (n & 1) r = poly.mul(r, a); n >>= 1; if (n) a = poly.mul(a, a); } return r; },
        divmod(a, b) {
            let r = P(a).slice(); b = P(b);
            if (!b.length) throw new RangeError('division by the zero polynomial');
            const q = Array.from({ length: Math.max(0, r.length - b.length + 1) }, () => ZERO());
            const lead = b[b.length - 1];
            for (let i = r.length - b.length; i >= 0; i--) {
                const c = r[i + b.length - 1].div(lead);
                q[i] = c;
                if (!isZero(c)) for (let j = 0; j < b.length; j++) r[i + j] = r[i + j].sub(c.mul(b[j]));
            }
            return [trim(q), trim(r.slice(0, b.length - 1))];
        },
        monic(p) { p = P(p); return p.length ? poly.scale(p, p[p.length - 1].inverse()) : p; },
        gcd(a, b) { a = P(a); b = P(b); while (b.length) { const r = poly.divmod(a, b)[1]; a = b; b = r; } return poly.monic(a); },
        // Exact for Fraction, BigInt or string x; floating point for a number; Complex works too.
        eval(p, x) {
            p = P(p);
            if (typeof x === 'number') { let s = 0; for (let i = p.length - 1; i >= 0; i--) s = s * x + p[i].valueOf(); return s; }
            if (isCx(x)) { let s = math.complex(0, 0); for (let i = p.length - 1; i >= 0; i--) s = math.add(math.multiply(s, x), p[i].valueOf()); return s; }
            const fx = F(x);
            let s = ZERO();
            for (let i = p.length - 1; i >= 0; i--) s = s.mul(fx).add(p[i]);
            return s;
        },
        deriv(p) { p = P(p); return trim(p.slice(1).map((c, i) => c.mul(F(i + 1)))); },
        integ(p) { p = P(p); return [ZERO()].concat(p.map((c, i) => c.div(F(i + 1)))); },
        compose(p, q) { p = P(p); q = P(q); let r = []; for (let i = p.length - 1; i >= 0; i--) r = poly.add(poly.mul(r, q), [p[i]]); return r; },
        // Integer coefficients with no common factor: { coeffs: BigInt[], scale } with p = scale * coeffs.
        toInt(p) {
            p = P(p);
            if (!p.length) return { coeffs: [], scale: ZERO() };
            let l = 1n;
            for (const c of p) l = l / gcd2(l, c.d) * c.d;
            let ints = p.map((c) => c.s * c.n * (l / c.d)), g = 0n;
            for (const c of ints) g = gcd2(g, c);
            ints = ints.map((c) => c / g);
            return { coeffs: ints, scale: new Fraction(g, l) };
        },
        // [[factor, multiplicity], ...] with square-free, pairwise coprime monic factors (Yun).
        squarefree(p) {
            p = poly.monic(P(p));
            const res = [];
            if (p.length <= 1) return res;
            let g = poly.gcd(p, poly.deriv(p)), w = poly.divmod(p, g)[0], c = g, i = 1;
            while (w.length > 1) {
                const y = poly.gcd(w, c), z = poly.divmod(w, y)[0];
                if (z.length > 1) res.push([z, i]);
                w = y; c = poly.divmod(c, y)[0]; i++;
            }
            return res;
        },
        // All distinct rational roots, sorted.
        rationalRoots(p) {
            let { coeffs } = poly.toInt(p);
            const roots = [];
            let zero = 0;
            while (coeffs.length && coeffs[0] === 0n) { coeffs = coeffs.slice(1); zero++; }
            if (zero) roots.push(ZERO());
            if (coeffs.length > 1) {
                const ps = nt.divisors(coeffs[0]), qs = nt.divisors(coeffs[coeffs.length - 1]);
                if (ps.length * qs.length > 400000) throw new RangeError('too many rational root candidates; use poly.realRoots or poly.roots');
                const fp = coeffs.map((c) => new Fraction(c, 1n)), seen = new Set();
                for (const a of ps) for (const b of qs) {
                    if (gcd2(a, b) !== 1n) continue;
                    for (const s of [1n, -1n]) {
                        const key = (s * a) + '/' + b;
                        if (seen.has(key)) continue;
                        seen.add(key);
                        const r = new Fraction(s * a, b);
                        if (isZero(poly.eval(fp, r))) roots.push(r);
                    }
                }
            }
            return roots.sort((x, y) => x.compare(y));
        },
        sturm(p) {
            p = P(p);
            const seq = [p, poly.deriv(p)];
            while (seq[seq.length - 1].length > 1) { const r = poly.divmod(seq[seq.length - 2], seq[seq.length - 1])[1]; if (!r.length) break; seq.push(poly.neg(r)); }
            return seq.filter((q) => q.length);
        },
        // Number of distinct real roots in (a, b]; the defaults count all of them.
        countRealRoots(p, a, b) {
            p = P(p);
            if (!p.length) throw new RangeError('the zero polynomial has every number as a root');
            const seq = poly.sturm(p);
            const changes = (x) => {
                let last = 0, n = 0;
                for (const q of seq) {
                    let s;
                    if (x === Infinity || x === -Infinity) { const lead = q[q.length - 1]; s = Number(lead.s) * (x < 0 && (q.length - 1) % 2 ? -1 : 1); } else { const v = poly.eval(q, x); s = isZero(v) ? 0 : Number(v.s); }
                    if (s !== 0) { if (last !== 0 && s !== last) n++; last = s; }
                }
                return n;
            };
            const lo = a === undefined || a === -Infinity ? -Infinity : F(a), hi = b === undefined || b === Infinity ? Infinity : F(b);
            return changes(lo) - changes(hi);
        },
        // Distinct real roots as numbers, each isolated exactly (Sturm) and then refined.
        realRoots(p) {
            p = P(p);
            if (p.length <= 1) return [];
            const s = poly.divmod(p, poly.gcd(p, poly.deriv(p)))[0];
            const seq = poly.sturm(s);
            const sgn = (q, x) => { const v = poly.eval(q, x); return isZero(v) ? 0 : Number(v.s); };
            const changes = (x) => { let last = 0, n = 0; for (const q of seq) { const t = sgn(q, x); if (t !== 0) { if (last !== 0 && t !== last) n++; last = t; } } return n; };
            let bound = ZERO();
            const lead = s[s.length - 1];
            for (let i = 0; i < s.length - 1; i++) { const r = s[i].div(lead).abs(); if (r.compare(bound) > 0) bound = r; }
            bound = bound.add(ONE());
            const roots = [], ds = poly.deriv(s), two = F(2);
            const refine = (lo, hi) => { // exactly one root in (lo, hi]
                if (sgn(s, hi) === 0) return hi.valueOf();
                for (let i = 0; i < 40; i++) {
                    const mid = lo.add(hi).div(two), t = sgn(s, mid);
                    if (t === 0) return mid.valueOf();
                    if (t === sgn(s, hi)) hi = mid; else lo = mid;
                }
                const a = lo.valueOf(), b = hi.valueOf();
                let x = (a + b) / 2;
                for (let i = 0; i < 8; i++) { const d = poly.eval(ds, x); if (d === 0) break; const nx = x - poly.eval(s, x) / d; if (!(nx >= a && nx <= b)) break; x = nx; }
                return x;
            };
            const isolate = (lo, hi, clo, chi) => {
                const n = clo - chi;
                if (n === 0) return;
                if (n === 1) { roots.push(refine(lo, hi)); return; }
                const mid = lo.add(hi).div(two), cm = changes(mid);
                isolate(lo, mid, clo, cm);
                isolate(mid, hi, cm, chi);
            };
            const lo = bound.neg();
            isolate(lo, bound, changes(lo), changes(bound));
            return roots.sort((x, y) => x - y);
        },
        // All complex roots with multiplicity (numeric, Durand-Kerner then Newton). Real ones come back as numbers.
        roots(p) {
            p = P(p);
            const n = p.length - 1;
            if (n < 1) return [];
            const c = p.map((x) => x.valueOf() / p[n].valueOf());
            const ev = (zr, zi) => { let r = 1, i = 0; for (let k = n - 1; k >= 0; k--) { const t = r * zr - i * zi + c[k]; i = r * zi + i * zr; r = t; } return [r, i]; };
            let radius = 0;
            for (let k = 0; k < n; k++) radius = Math.max(radius, Math.pow(Math.abs(c[k]), 1 / (n - k)));
            radius = radius * 1.2 + 1e-3;
            const zr = [], zi = [];
            for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n + 0.4; zr.push(radius * Math.cos(a)); zi.push(radius * Math.sin(a)); }
            for (let it = 0; it < 2000; it++) {
                let move = 0;
                for (let k = 0; k < n; k++) {
                    const [fr, fi] = ev(zr[k], zi[k]);
                    let dr = 1, di = 0;
                    for (let j = 0; j < n; j++) { if (j === k) continue; const ar = zr[k] - zr[j], ai = zi[k] - zi[j]; const t = dr * ar - di * ai; di = dr * ai + di * ar; dr = t; }
                    const den = dr * dr + di * di;
                    if (den === 0) continue;
                    const qr = (fr * dr + fi * di) / den, qi = (fi * dr - fr * di) / den;
                    zr[k] -= qr; zi[k] -= qi;
                    move = Math.max(move, Math.abs(qr) + Math.abs(qi));
                }
                if (move < 1e-15 * radius) break;
            }
            const res = [];
            for (let k = 0; k < n; k++) {
                const scale = Math.max(1, Math.hypot(zr[k], zi[k]));
                res.push(Math.abs(zi[k]) < 1e-9 * scale ? zr[k] : math.complex(zr[k], zi[k]));
            }
            const re = (z) => (typeof z === 'number' ? z : z.re), im = (z) => (typeof z === 'number' ? 0 : z.im);
            return res.sort((a, b) => re(a) - re(b) || im(a) - im(b));
        },
        // The polynomial through the points (exact).
        interpolate(xs, ys) {
            const X = xs.map(F), Y = ys.map(F);
            let r = [];
            for (let i = 0; i < X.length; i++) {
                let term = [Y[i]];
                for (let j = 0; j < X.length; j++) { if (j === i) continue; const d = X[i].sub(X[j]); if (isZero(d)) throw new RangeError('interpolation points must have different x values'); term = poly.scale(poly.mul(term, [X[j].neg(), ONE()]), d.inverse()); }
                r = poly.add(r, term);
            }
            return r;
        },
        toString(p, v) {
            p = P(p); v = v || 'x';
            if (!p.length) return '0';
            const parts = [];
            for (let i = p.length - 1; i >= 0; i--) {
                const c = p[i];
                if (isZero(c)) continue;
                const a = c.abs(), one = a.n === 1n && a.d === 1n;
                const coef = a.d === 1n ? a.n.toString() : '(' + a.toFraction() + ')';
                const body = i === 0 ? coef : (one ? '' : coef + ' ') + v + (i > 1 ? '^' + i : '');
                parts.push((c.s < 0n ? (parts.length ? '- ' : '-') : (parts.length ? '+ ' : '')) + body);
            }
            return parts.join(' ');
        },
    };

    // ---------- numerics ----------
    const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.586087235467691130294144838258730, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0];
    const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
    const WG = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327];
    const real = (v) => { if (typeof v === 'number') return v; if (typeof v === 'bigint') return Number(v); if (isFrac(v)) return v.valueOf(); if (isDec(v)) return v.toNumber(); if (isCx(v)) return Math.abs(v.im) <= 1e-12 * Math.max(1, Math.abs(v.re)) ? v.re : NaN; if (typeof v === 'boolean') return v ? 1 : 0; return NaN; };
    const asFn = (f, name) => { if (typeof f === 'function') return f; if (typeof f === 'string') return fn(f); throw new TypeError((name || 'f') + ' must be a function or an expression string'); };
    function gk15(f, a, b) {
        const c = (a + b) / 2, h = (b - a) / 2;
        const fc = f(c);
        let k = WGK[7] * fc, g = WG[3] * fc, bad = Number.isFinite(fc) ? 0 : 1;
        for (let i = 0; i < 7; i++) {
            const dx = h * XGK[i];
            let f1 = f(c - dx), f2 = f(c + dx);
            if (!Number.isFinite(f1)) { f1 = 0; bad++; }
            if (!Number.isFinite(f2)) { f2 = 0; bad++; }
            k += WGK[i] * (f1 + f2);
            if (i % 2 === 1) g += WG[(i - 1) / 2] * (f1 + f2);
        }
        return { a, b, value: k * h, error: Math.abs((k - g) * h), bad };
    }
    const num = {
        // Adaptive Gauss-Kronrod. Limits may be infinite. Returns { value, error, evals, ok }.
        quad(f, a, b, opts) {
            f = asFn(f); opts = opts || {};
            a = real(a); b = real(b);
            if (Number.isNaN(a) || Number.isNaN(b)) throw new RangeError('integration limits must be real numbers');
            if (a === b) return { value: 0, error: 0, evals: 0, ok: true };
            if (a > b) { const r = num.quad(f, b, a, opts); r.value = -r.value; return r; }
            const rtol = opts.tol || 1e-10, atol = opts.abstol || 1e-13, maxN = opts.maxIntervals || 2000;
            const raw = (x) => real(f(x));
            let g = raw, lo = a, hi = b;
            if (a === -Infinity && b === Infinity) { g = (t) => { const u = 1 - t * t; return raw(t / u) * (1 + t * t) / (u * u); }; lo = -1; hi = 1; }
            else if (b === Infinity) { g = (t) => { const u = 1 - t; return raw(a + t / u) / (u * u); }; lo = 0; hi = 1; }
            else if (a === -Infinity) { g = (t) => { const u = 1 - t; return raw(b - t / u) / (u * u); }; lo = 0; hi = 1; }
            const parts = [];
            const first = opts.pieces || 4;
            for (let i = 0; i < first; i++) parts.push(gk15(g, lo + (hi - lo) * i / first, lo + (hi - lo) * (i + 1) / first));
            let evals = 15 * first;
            for (;;) {
                let total = 0, err = 0, worst = 0;
                for (let i = 0; i < parts.length; i++) { total += parts[i].value; err += parts[i].error; if (parts[i].error > parts[worst].error) worst = i; }
                if (err <= Math.max(atol, rtol * Math.abs(total)) || parts.length >= maxN) {
                    const bad = parts.reduce((s, p) => s + p.bad, 0);
                    return { value: total, error: err, evals, ok: err <= Math.max(atol, rtol * Math.abs(total)) * 10 && bad === 0 && Number.isFinite(total) };
                }
                const p = parts[worst], m = (p.a + p.b) / 2;
                if (!(m > p.a && m < p.b)) { p.error = 0; continue; }
                parts[worst] = gk15(g, p.a, m);
                parts.push(gk15(g, m, p.b));
                evals += 30;
            }
        },
        integrate(f, a, b, opts) { return num.quad(f, a, b, opts).value; },
        // Double-exponential rule: good when the integrand blows up at an endpoint.
        tanhSinh(f, a, b, opts) {
            f = asFn(f); a = real(a); b = real(b);
            const tol = (opts && opts.tol) || 1e-12, c = (a + b) / 2, d = (b - a) / 2;
            const term = (t) => {
                const u = Math.PI / 2 * Math.sinh(t), ch = Math.cosh(u);
                const x = Math.tanh(u), w = Math.PI / 2 * Math.cosh(t) / (ch * ch);
                if (w === 0 || !Number.isFinite(w)) return 0;
                // 1 - |x| is computed without cancellation so points near the ends stay distinct.
                const e = 1 / (Math.exp(2 * Math.abs(u)) + 1) * 2;
                const off = d * (1 - e);
                const x1 = x >= 0 ? c + off : c - off;
                const v = real(f(x1 === a || x1 === b ? (x >= 0 ? b - d * e : a + d * e) : x1));
                return Number.isFinite(v) ? v * w : 0;
            };
            let h = 1, sum = term(0), prev = Infinity, value = sum * d;
            for (let i = 1; i <= 6; i++) sum += term(i) + term(-i);
            value = sum * h * d;
            for (let level = 1; level <= 12; level++) {
                h /= 2;
                let extra = 0;
                const n = Math.round(6.5 / h);
                for (let i = 1; i <= n; i += 2) extra += term(i * h) + term(-i * h);
                sum += extra;
                prev = value;
                value = sum * h * d;
                if (level > 2 && Math.abs(value - prev) <= tol * Math.max(1, Math.abs(value))) break;
            }
            return value;
        },
        // Brent's method on a bracket [a, b] where f changes sign.
        root(f, a, b, opts) {
            f = asFn(f);
            const g = (x) => real(f(x));
            const tol = (opts && opts.tol) || 1e-15;
            let fa = g(a), fb = g(b);
            if (fa === 0) return a;
            if (fb === 0) return b;
            if (!(fa * fb < 0)) throw new RangeError('root: f(' + a + ') = ' + fa + ' and f(' + b + ') = ' + fb + ' do not have opposite signs. Use num.roots to scan an interval.');
            let c = a, fc = fa, d = b - a, e = d;
            for (let i = 0; i < 200; i++) {
                if (fb * fc > 0) { c = a; fc = fa; d = e = b - a; }
                if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
                const tol1 = 2 * Number.EPSILON * Math.abs(b) + tol / 2, xm = (c - b) / 2;
                if (Math.abs(xm) <= tol1 || fb === 0) return b;
                if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
                    const s = fb / fa;
                    let p, q;
                    if (a === c) { p = 2 * xm * s; q = 1 - s; } else { const qq = fa / fc, r = fb / fc; p = s * (2 * xm * qq * (qq - r) - (b - a) * (r - 1)); q = (qq - 1) * (r - 1) * (s - 1); }
                    if (p > 0) q = -q;
                    p = Math.abs(p);
                    if (2 * p < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; }
                } else { d = xm; e = d; }
                a = b; fa = fb;
                b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
                fb = g(b);
            }
            return b;
        },
        newton(f, x0, opts) {
            f = asFn(f); opts = opts || {};
            const g = (x) => real(f(x));
            const df = opts.df ? (x) => real(asFn(opts.df)(x)) : (x) => num.deriv(g, x);
            let x = real(x0);
            for (let i = 0; i < (opts.maxIter || 100); i++) {
                const fx = g(x), d = df(x);
                if (fx === 0) return x;
                if (!Number.isFinite(d) || d === 0) throw new RangeError('newton: zero or undefined derivative at x = ' + x);
                const nx = x - fx / d;
                if (Math.abs(nx - x) <= (opts.tol || 1e-14) * Math.max(1, Math.abs(nx))) return nx;
                x = nx;
            }
            throw new RangeError('newton did not converge from x0 = ' + x0);
        },
        // Every root in [a, b] found by scanning for sign changes (plus touching roots at local minima of |f|).
        roots(f, a, b, opts) {
            f = asFn(f); opts = opts || {};
            const g = (x) => real(f(x));
            const n = opts.samples || 2000, found = [];
            const push = (x) => { if (Number.isFinite(x) && !found.some((y) => Math.abs(y - x) <= 1e-9 * Math.max(1, Math.abs(x)))) found.push(x); };
            let x0 = a, f0 = g(a), xm = null, fm = null;
            if (f0 === 0) push(a);
            for (let i = 1; i <= n; i++) {
                const x1 = a + (b - a) * i / n, f1 = g(x1);
                if (f1 === 0) push(x1);
                else if (Number.isFinite(f0) && Number.isFinite(f1) && f0 * f1 < 0) {
                    const r = num.root(g, x0, x1);
                    // A sign change across a pole is not a root.
                    if (Math.abs(g(r)) <= 1e-6 * Math.max(1, Math.abs(f0), Math.abs(f1))) push(r);
                } else if (xm !== null && Number.isFinite(f0) && Number.isFinite(f1) && Number.isFinite(fm) && Math.abs(f0) < Math.abs(fm) && Math.abs(f0) < Math.abs(f1) && f0 * fm > 0 && f0 * f1 > 0) {
                    const m = num.minimize((x) => Math.abs(g(x)), xm, x1);
                    if (m.value <= 1e-10 * Math.max(1, Math.abs(fm), Math.abs(f1))) push(m.x);
                }
                xm = x0; fm = f0; x0 = x1; f0 = f1;
            }
            return found.sort((x, y) => x - y);
        },
        // First or second derivative by Richardson extrapolation of central differences.
        deriv(f, x, opts) {
            f = asFn(f);
            const g = (t) => real(f(t));
            const order = typeof opts === 'number' ? opts : (opts && opts.order) || 1;
            if (order !== 1 && order !== 2) throw new RangeError('deriv supports order 1 and 2; differentiate symbolically with math.derivative for higher orders');
            x = real(x);
            let h = (opts && opts.h) || 0.05 * Math.max(1, Math.abs(x));
            const fx = order === 2 ? g(x) : 0;
            const D = (hh) => (order === 1 ? (g(x + hh) - g(x - hh)) / (2 * hh) : (g(x + hh) - 2 * fx + g(x - hh)) / (hh * hh));
            const N = 10, con = 1.4, con2 = con * con, T = [];
            let best = NaN, err = Infinity;
            for (let i = 0; i < N; i++) {
                T.push([D(h)]);
                let fac = con2;
                for (let j = 1; j <= i; j++) {
                    T[i].push((T[i][j - 1] * fac - T[i - 1][j - 1]) / (fac - 1));
                    fac *= con2;
                    const e = Math.max(Math.abs(T[i][j] - T[i][j - 1]), Math.abs(T[i][j] - T[i - 1][j - 1]));
                    if (e <= err) { err = e; best = T[i][j]; }
                }
                if (i === 0) best = T[0][0];
                if (i > 0 && Math.abs(T[i][i] - T[i - 1][i - 1]) >= 2 * err) break;
                h /= con;
            }
            return best;
        },
        // Adaptive Dormand-Prince 5(4). f(t, y) with y a number or an array. Returns { t, y, final, steps }.
        ode(f, span, y0, opts) {
            opts = opts || {};
            const scalar = !Array.isArray(y0);
            const n = scalar ? 1 : y0.length;
            const F1 = scalar ? (t, y) => [real(f(t, y[0]))] : (t, y) => { const d = f(t, y); if (!Array.isArray(d) || d.length !== n) throw new RangeError('ode: f(t, y) must return an array with ' + n + ' entries'); return d.map(real); };
            let t = real(span[0]);
            const t1 = real(span[1]), dir = t1 >= t ? 1 : -1;
            const rtol = opts.rtol || opts.tol || 1e-9, atol = opts.atol || 1e-12, maxSteps = opts.maxSteps || 200000;
            let y = scalar ? [real(y0)] : y0.map(real);
            const stops = [];
            if (opts.points > 0) for (let i = 1; i <= opts.points; i++) stops.push(t + (t1 - t) * i / opts.points);
            const ts = [t], ys = [scalar ? y[0] : y.slice()];
            let h = (opts.h0 || Math.abs(t1 - t) / 100 || 1e-3) * dir, steps = 0, k1 = F1(t, y), si = 0;
            const comb = (cs, ks, hh) => y.map((v, i) => { let s = v; for (let j = 0; j < cs.length; j++) s += hh * cs[j] * ks[j][i]; return s; });
            while ((t1 - t) * dir > 0) {
                if (++steps > maxSteps) throw new RangeError('ode: more than ' + maxSteps + ' steps; the problem may be stiff or blow up near t = ' + t);
                const target = stops.length ? stops[si] : t1;
                let hh = h, hit = false;
                if ((t + hh - target) * dir >= 0 || Math.abs(target - t - hh) < 1e-12 * Math.abs(hh)) { hh = target - t; hit = true; }
                const k2 = F1(t + hh / 5, comb([1 / 5], [k1], hh));
                const k3 = F1(t + 3 * hh / 10, comb([3 / 40, 9 / 40], [k1, k2], hh));
                const k4 = F1(t + 4 * hh / 5, comb([44 / 45, -56 / 15, 32 / 9], [k1, k2, k3], hh));
                const k5 = F1(t + 8 * hh / 9, comb([19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [k1, k2, k3, k4], hh));
                const k6 = F1(t + hh, comb([9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [k1, k2, k3, k4, k5], hh));
                const yn = comb([35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84], [k1, k2, k3, k4, k5, k6], hh);
                const k7 = F1(t + hh, yn);
                let err = 0;
                for (let i = 0; i < n; i++) {
                    const e = hh * (71 / 57600 * k1[i] - 71 / 16695 * k3[i] + 71 / 1920 * k4[i] - 17253 / 339200 * k5[i] + 22 / 525 * k6[i] - 1 / 40 * k7[i]);
                    const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(yn[i]));
                    err = Math.max(err, Math.abs(e) / sc);
                }
                if (!Number.isFinite(err)) throw new RangeError('ode: the solution became infinite or undefined near t = ' + t);
                if (err <= 1) {
                    t = hit ? target : t + hh; y = yn; k1 = k7;
                    if (hit && stops.length) si = Math.min(si + 1, stops.length - 1);
                    if (!stops.length || hit) { ts.push(t); ys.push(scalar ? y[0] : y.slice()); }
                    if (!hit || err > 0) h = hh * Math.min(5, Math.max(0.2, 0.9 * Math.pow(Math.max(err, 1e-10), -0.2)));
                } else h = hh * Math.max(0.1, 0.9 * Math.pow(err, -0.25));
                if (Math.abs(h) < 1e-14 * Math.max(1, Math.abs(t))) throw new RangeError('ode: step size became too small near t = ' + t + ' (singularity or stiff problem)');
            }
            return { t: ts, y: ys, final: scalar ? y[0] : y.slice(), steps };
        },
        // Minimum of f on [a, b] (Brent). Returns { x, value }.
        minimize(f, a, b, opts) {
            f = asFn(f);
            const g = (x) => real(f(x)), tol = (opts && opts.tol) || 1e-10, CG = 0.3819660112501051;
            let x = a + CG * (b - a), w = x, v = x, fx = g(x), fw = fx, fv = fx, d = 0, e = 0;
            for (let i = 0; i < 200; i++) {
                const xm = (a + b) / 2, tol1 = tol * Math.abs(x) + 1e-12, tol2 = 2 * tol1;
                if (Math.abs(x - xm) <= tol2 - (b - a) / 2) break;
                let golden = true;
                if (Math.abs(e) > tol1) {
                    const r = (x - w) * (fx - fv);
                    let q = (x - v) * (fx - fw), p = (x - v) * q - (x - w) * r;
                    q = 2 * (q - r);
                    if (q > 0) p = -p;
                    q = Math.abs(q);
                    const et = e;
                    e = d;
                    if (!(Math.abs(p) >= Math.abs(q * et / 2) || p <= q * (a - x) || p >= q * (b - x))) {
                        d = p / q;
                        const u = x + d;
                        if (u - a < tol2 || b - u < tol2) d = xm - x >= 0 ? tol1 : -tol1;
                        golden = false;
                    }
                }
                if (golden) { e = x >= xm ? a - x : b - x; d = CG * e; }
                const u = Math.abs(d) >= tol1 ? x + d : x + (d >= 0 ? tol1 : -tol1), fu = g(u);
                if (fu <= fx) { if (u >= x) a = x; else b = x; v = w; fv = fw; w = x; fw = fx; x = u; fx = fu; } else {
                    if (u < x) a = u; else b = u;
                    if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu; } else if (fu <= fv || v === x || v === w) { v = u; fv = fu; }
                }
            }
            return { x, value: fx };
        },
        // Minimum of f(array) from a starting point (Nelder-Mead). Returns { x, value, iterations }.
        nelderMead(f, x0, opts) {
            opts = opts || {};
            const n = x0.length, g = (p) => { const v = real(f(p)); return Number.isNaN(v) ? Infinity : v; };
            let S = [x0.slice()];
            for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += (opts.step || (p[i] !== 0 ? 0.05 * Math.abs(p[i]) : 0.00025) * 5); S.push(p); }
            let V = S.map(g), it = 0;
            const maxIter = opts.maxIter || 400 * n, tol = opts.tol || 1e-12;
            for (; it < maxIter; it++) {
                const idx = V.map((_, i) => i).sort((a, b) => V[a] - V[b]);
                S = idx.map((i) => S[i]); V = idx.map((i) => V[i]);
                let size = 0;
                for (let i = 1; i <= n; i++) for (let j = 0; j < n; j++) size = Math.max(size, Math.abs(S[i][j] - S[0][j]) / Math.max(1, Math.abs(S[0][j])));
                if (Math.abs(V[n] - V[0]) <= tol * Math.max(1, Math.abs(V[0])) && size <= Math.sqrt(tol)) break;
                const c = Array.from({ length: n }, (_, j) => { let s = 0; for (let i = 0; i < n; i++) s += S[i][j]; return s / n; });
                const at = (k) => c.map((cj, j) => cj + k * (S[n][j] - cj));
                const xr = at(-1), fr = g(xr);
                if (fr < V[0]) { const xe = at(-2), fe = g(xe); if (fe < fr) { S[n] = xe; V[n] = fe; } else { S[n] = xr; V[n] = fr; } }
                else if (fr < V[n - 1]) { S[n] = xr; V[n] = fr; }
                else {
                    const xc = fr < V[n] ? at(-0.5) : at(0.5), fcv = g(xc);
                    if (fcv < Math.min(fr, V[n])) { S[n] = xc; V[n] = fcv; }
                    else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); V[i] = g(S[i]); }
                }
            }
            const b = V.indexOf(Math.min.apply(null, V));
            return { x: S[b], value: V[b], iterations: it };
        },
        // Compensated sum of f(k) for k = a..b (integers), or of an array.
        sum(f, a, b) {
            let s = 0, c = 0;
            const addv = (v) => { const t = s + v; c += Math.abs(s) >= Math.abs(v) ? (s - t) + v : (v - t) + s; s = t; };
            if (Array.isArray(f)) { for (const v of f) addv(real(v)); return s + c; }
            f = asFn(f);
            if (!(b - a <= 1e9)) throw new RangeError('sum: too many terms; sum a finite range or use num.wynn on partial sums');
            for (let k = a; k <= b; k++) addv(real(f(k)));
            return s + c;
        },
        // Wynn's epsilon algorithm: extrapolates the limit of a sequence. Returns { value, error }.
        wynn(seq) {
            const s = seq.map(real), n = s.length;
            if (n < 3) return { value: s[n - 1], error: Infinity };
            let prev = new Array(n + 1).fill(0), cur = s.slice(), best = s[n - 1], err = Math.abs(s[n - 1] - s[n - 2]);
            for (let k = 1; k < n; k++) {
                const next = [];
                for (let j = 0; j < n - k; j++) {
                    const d = cur[j + 1] - cur[j];
                    if (d === 0 || !Number.isFinite(d)) { if (k % 2 === 1) return { value: cur[j + 1], error: 0 }; next.push(Infinity); continue; }
                    next.push(prev[j + 1] + 1 / d);
                }
                if (k % 2 === 0) {
                    const last = next[next.length - 1], before = next.length > 1 ? next[next.length - 2] : cur[cur.length - 1];
                    const e = Math.abs(last - before);
                    if (Number.isFinite(last) && e <= err) { err = e; best = last; }
                }
                prev = cur; cur = next;
            }
            return { value: best, error: err };
        },
        // Limit of f at x0 (may be +-Infinity). side "+" or "-" for one side; NaN when the sides disagree.
        limit(f, x0, side) {
            f = asFn(f);
            const g = (x) => real(f(x));
            const one = (sgn) => {
                const seq = [];
                for (let k = 1; k <= 16; k++) {
                    const x = Number.isFinite(x0) ? x0 + sgn * Math.max(1, Math.abs(x0)) * Math.pow(2, -k - 1) : sgn * Math.pow(2, k + 1);
                    const v = g(x);
                    if (Number.isFinite(v)) seq.push(v);
                }
                if (seq.length < 4) return { value: NaN, error: Infinity };
                const last = seq[seq.length - 1];
                let growing = seq.length >= 8;
                for (let k = seq.length - 6; growing && k < seq.length; k++) growing = Math.abs(seq[k]) >= 1.3 * Math.abs(seq[k - 1]) && seq[k] * last > 0;
                if (growing) return { value: last > 0 ? Infinity : -Infinity, error: 0 };
                return num.wynn(seq);
            };
            if (x0 === Infinity) return one(1).value;
            if (x0 === -Infinity) return one(-1).value;
            if (side === '+' || side === 'right') return one(1).value;
            if (side === '-' || side === 'left') return one(-1).value;
            const L = one(-1), R = one(1);
            if (L.value === R.value) return L.value;
            const tol = 1e-6 * Math.max(1, Math.abs(L.value), Math.abs(R.value)) + 10 * (L.error + R.error);
            return Math.abs(L.value - R.value) <= tol ? (L.error <= R.error ? L.value : R.value) : NaN;
        },
        linspace(a, b, n) { n = n || 100; return Array.from({ length: n }, (_, i) => (n === 1 ? a : a + (b - a) * i / (n - 1))); },
        // Least squares: the x minimising |A x - b| (Householder QR).
        lstsq(A, b) {
            const m = A.length, n = A[0].length;
            const R = A.map((r) => r.map(real)), y = b.map(real);
            for (let k = 0; k < n; k++) {
                let norm = 0;
                for (let i = k; i < m; i++) norm += R[i][k] * R[i][k];
                norm = Math.sqrt(norm);
                if (norm === 0) throw new RangeError('lstsq: the columns are linearly dependent');
                const alpha = R[k][k] > 0 ? -norm : norm, v = [];
                for (let i = k; i < m; i++) v.push(R[i][k]);
                v[0] -= alpha;
                let vv = 0;
                for (const t of v) vv += t * t;
                if (vv === 0) continue;
                for (let j = k; j < n; j++) { let s = 0; for (let i = k; i < m; i++) s += v[i - k] * R[i][j]; s = 2 * s / vv; for (let i = k; i < m; i++) R[i][j] -= s * v[i - k]; }
                let s = 0;
                for (let i = k; i < m; i++) s += v[i - k] * y[i];
                s = 2 * s / vv;
                for (let i = k; i < m; i++) y[i] -= s * v[i - k];
            }
            const x = new Array(n).fill(0);
            for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let j = i + 1; j < n; j++) s -= R[i][j] * x[j]; if (Math.abs(R[i][i]) < 1e-14 * Math.abs(R[0][0])) throw new RangeError('lstsq: the columns are (nearly) linearly dependent'); x[i] = s / R[i][i]; }
            return x;
        },
        // Least-squares polynomial of a degree; coefficients lowest power first.
        polyfit(xs, ys, degree) { return num.lstsq(xs.map((x) => Array.from({ length: degree + 1 }, (_, k) => Math.pow(real(x), k))), ys); },
    };

    // ---------- statistics ----------
    const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    function lgamma(x) {
        if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
        x -= 1;
        let a = LG[0];
        const t = x + 7.5;
        for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
    }
    // Regularised lower incomplete gamma P(a, x).
    function gammaP(a, x) {
        if (!(a > 0) || x < 0) return NaN;
        if (x === 0) return 0;
        if (x < a + 1) {
            let sum = 1 / a, term = sum;
            for (let n = 1; n < 2000; n++) { term *= x / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-16) break; }
            return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
        }
        return 1 - gammaQcf(a, x);
    }
    function gammaQcf(a, x) {
        const tiny = 1e-300;
        let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
        for (let i = 1; i < 2000; i++) {
            const an = -i * (i - a);
            b += 2;
            d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
            c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
            d = 1 / d;
            const del = d * c;
            h *= del;
            if (Math.abs(del - 1) < 1e-16) break;
        }
        return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
    }
    const gammaQ = (a, x) => (x < a + 1 ? 1 - gammaP(a, x) : gammaQcf(a, x));
    // Regularised incomplete beta I_x(a, b).
    function betaI(a, b, x) {
        if (!(x >= 0 && x <= 1)) return NaN;
        if (x === 0 || x === 1) return x;
        const front = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
        const cf = (aa, bb, xx) => {
            const tiny = 1e-300;
            let c = 1, d = 1 - (aa + bb) * xx / (aa + 1);
            if (Math.abs(d) < tiny) d = tiny;
            d = 1 / d;
            let h = d;
            for (let m = 1; m < 3000; m++) {
                const m2 = 2 * m;
                let an = m * (bb - m) * xx / ((aa + m2 - 1) * (aa + m2));
                d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny;
                c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny;
                d = 1 / d; h *= d * c;
                an = -(aa + m) * (aa + bb + m) * xx / ((aa + m2) * (aa + m2 + 1));
                d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny;
                c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny;
                d = 1 / d;
                const del = d * c;
                h *= del;
                if (Math.abs(del - 1) < 1e-16) break;
            }
            return h;
        };
        return x < (a + 1) / (a + b + 2) ? front * cf(a, b, x) / a : 1 - front * cf(b, a, 1 - x) / b;
    }
    const erfc = (x) => (x >= 0 ? gammaQ(0.5, x * x) : 2 - gammaQ(0.5, x * x));
    const erf = (x) => (x >= 0 ? gammaP(0.5, x * x) : -gammaP(0.5, x * x));
    const invert = (cdf, p, lo, hi) => { // cdf increasing on [lo, hi]
        if (!(p > 0 && p < 1)) return p === 0 ? lo : p === 1 ? hi : NaN;
        while (cdf(hi) < p && hi < 1e300) hi *= 2;
        while (cdf(lo) > p && lo < 0 && lo > -1e300) lo *= 2;
        for (let i = 0; i < 300 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo), Math.abs(hi)); i++) { const m = (lo + hi) / 2; if (cdf(m) < p) lo = m; else hi = m; }
        return (lo + hi) / 2;
    };
    const nums = (xs) => { const a = Array.from(xs && xs.isMatrix === true ? xs.toArray() : xs, real); if (!a.length) throw new RangeError('no data'); return a; };
    const stats = {
        lgamma, gammaP, gammaQ, betaI, erf, erfc,
        mean(xs) { xs = nums(xs); return num.sum(xs) / xs.length; },
        // Sample variance (n - 1) by default; pass true for the population variance.
        variance(xs, population) { xs = nums(xs); const m = stats.mean(xs); if (xs.length < 2 && !population) throw new RangeError('sample variance needs at least 2 values'); return num.sum(xs.map((x) => (x - m) * (x - m))) / (xs.length - (population ? 0 : 1)); },
        sd(xs, population) { return Math.sqrt(stats.variance(xs, population)); },
        median(xs) { return stats.quantile(xs, 0.5); },
        // Linear interpolation between order statistics (the usual spreadsheet and R default).
        quantile(xs, p) { xs = nums(xs).sort((a, b) => a - b); const h = (xs.length - 1) * p, i = Math.floor(h); return i + 1 < xs.length ? xs[i] + (h - i) * (xs[i + 1] - xs[i]) : xs[i]; },
        cov(xs, ys) { xs = nums(xs); ys = nums(ys); if (xs.length !== ys.length) throw new RangeError('cov: lengths differ'); const mx = stats.mean(xs), my = stats.mean(ys); return num.sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / (xs.length - 1); },
        corr(xs, ys) { return stats.cov(xs, ys) / (stats.sd(xs) * stats.sd(ys)); },
        linreg(xs, ys) {
            xs = nums(xs); ys = nums(ys);
            const n = xs.length, slope = stats.cov(xs, ys) / stats.variance(xs), intercept = stats.mean(ys) - slope * stats.mean(xs), r = stats.corr(xs, ys);
            const sse = num.sum(xs.map((x, i) => { const e = ys[i] - (intercept + slope * x); return e * e; }));
            return { slope, intercept, r, r2: r * r, n, residualSD: n > 2 ? Math.sqrt(sse / (n - 2)) : NaN };
        },
        normal: {
            pdf: (x, mu, sigma) => { mu = mu || 0; sigma = sigma === undefined ? 1 : sigma; const z = (x - mu) / sigma; return Math.exp(-z * z / 2) / (sigma * Math.sqrt(2 * Math.PI)); },
            cdf: (x, mu, sigma) => { mu = mu || 0; sigma = sigma === undefined ? 1 : sigma; return 0.5 * erfc(-(x - mu) / (sigma * Math.SQRT2)); },
            inv: (p, mu, sigma) => {
                mu = mu || 0; sigma = sigma === undefined ? 1 : sigma;
                if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
                const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.3577518672690, -30.66479806614716, 2.506628277459239];
                const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
                const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
                const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
                let x;
                if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
                else if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
                else { const q = p - 0.5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
                for (let i = 0; i < 2; i++) { const e = 0.5 * erfc(-x / Math.SQRT2) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); x -= u / (1 + x * u / 2); }
                return mu + sigma * x;
            },
        },
        t: {
            cdf: (x, df) => { const p = 0.5 * betaI(df / 2, 0.5, df / (df + x * x)); return x >= 0 ? 1 - p : p; },
            inv: (p, df) => invert((x) => stats.t.cdf(x, df), p, -1e3, 1e3),
        },
        chi2: {
            cdf: (x, k) => (x <= 0 ? 0 : gammaP(k / 2, x / 2)),
            inv: (p, k) => invert((x) => stats.chi2.cdf(x, k), p, 0, Math.max(10, 4 * k)),
        },
        f: { cdf: (x, d1, d2) => (x <= 0 ? 0 : betaI(d1 / 2, d2 / 2, d1 * x / (d1 * x + d2))) },
        binomial: {
            pmf: (k, n, p) => (k < 0 || k > n || !Number.isInteger(k) ? 0 : p === 0 ? (k === 0 ? 1 : 0) : p === 1 ? (k === n ? 1 : 0) : Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log(1 - p))),
            cdf: (k, n, p) => { k = Math.floor(k); return k < 0 ? 0 : k >= n ? 1 : 1 - betaI(k + 1, n - k, p); },
        },
        poisson: {
            pmf: (k, lambda) => (k < 0 || !Number.isInteger(k) ? 0 : Math.exp(k * Math.log(lambda) - lambda - lgamma(k + 1))),
            cdf: (k, lambda) => { k = Math.floor(k); return k < 0 ? 0 : gammaQ(k + 1, lambda); },
        },
        exponential: { pdf: (x, rate) => (x < 0 ? 0 : rate * Math.exp(-rate * x)), cdf: (x, rate) => (x < 0 ? 0 : 1 - Math.exp(-rate * x)) },
    };

    // ---------- combinatorics ----------
    const comb = {
        factorial: nt.factorial,
        binomial: nt.binomial,
        multinomial() { const ks = flat(Array.from(arguments)).map(big); let n = 0n, r = 1n; for (const k of ks) { n += k; r *= nt.binomial(n, k); } return r; },
        catalan(n) { n = big(n); return nt.binomial(2n * n, n) / (n + 1n); },
        derangements(n) { n = Number(big(n)); let a = 1n, b = 0n; if (n === 0) return 1n; for (let i = 2; i <= n; i++) { const c = BigInt(i - 1) * (a + b); a = b; b = c; } return b; },
        stirling2(n, k) { n = Number(big(n)); k = Number(big(k)); if (k > n || k < 0) return 0n; let row = [1n]; for (let i = 1; i <= n; i++) { const next = [0n]; for (let j = 1; j <= Math.min(i, k); j++) next.push(BigInt(j) * (row[j] || 0n) + row[j - 1]); row = next; } return row[k] || 0n; },
        stirling1(n, k) { n = Number(big(n)); k = Number(big(k)); if (k > n || k < 0) return 0n; let row = [1n]; for (let i = 1; i <= n; i++) { const next = [0n]; for (let j = 1; j <= Math.min(i, k); j++) next.push(BigInt(i - 1) * (row[j] || 0n) + row[j - 1]); row = next; } return row[k] || 0n; },
        bell(n) { n = Number(big(n)); let row = [1n]; for (let i = 1; i <= n; i++) { const next = [row[row.length - 1]]; for (let j = 0; j < row.length; j++) next.push(next[j] + row[j]); row = next; } return row[0]; },
        // Number of partitions of n (Euler's pentagonal recurrence).
        partitionCount(n) {
            n = Number(big(n));
            const p = [1n];
            for (let i = 1; i <= n; i++) {
                let s = 0n;
                for (let k = 1; ; k++) {
                    const g1 = k * (3 * k - 1) / 2, g2 = k * (3 * k + 1) / 2;
                    if (g1 > i) break;
                    const sign = k % 2 ? 1n : -1n;
                    s += sign * p[i - g1];
                    if (g2 <= i) s += sign * p[i - g2];
                }
                p.push(s);
            }
            return p[n];
        },
        * permutations(items, k) {
            const a = Array.from(items), n = a.length;
            k = k === undefined ? n : k;
            const used = new Array(n).fill(false), cur = [];
            function* rec() { if (cur.length === k) { yield cur.slice(); return; } for (let i = 0; i < n; i++) { if (used[i]) continue; used[i] = true; cur.push(a[i]); yield* rec(); cur.pop(); used[i] = false; } }
            yield* rec();
        },
        * combinations(items, k) {
            const a = Array.from(items), n = a.length, idx = Array.from({ length: k }, (_, i) => i);
            if (k > n || k < 0) return;
            for (;;) {
                yield idx.map((i) => a[i]);
                let i = k - 1;
                while (i >= 0 && idx[i] === n - k + i) i--;
                if (i < 0) return;
                idx[i]++;
                for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
            }
        },
        * subsets(items) { const a = Array.from(items); if (a.length > 30) throw new RangeError('subsets: more than 30 items'); for (let m = 0; m < 2 ** a.length; m++) yield a.filter((_, i) => (m >> i) & 1); },
        * product() {
            const lists = Array.from(arguments).map((l) => Array.from(l));
            if (lists.some((l) => !l.length)) return;
            const idx = lists.map(() => 0);
            for (;;) {
                yield idx.map((i, j) => lists[j][i]);
                let j = lists.length - 1;
                while (j >= 0 && ++idx[j] === lists[j].length) { idx[j] = 0; j--; }
                if (j < 0) return;
            }
        },
        // Integer partitions of n, largest part first.
        * partitions(n, max) {
            max = max === undefined ? n : max;
            if (n === 0) { yield []; return; }
            for (let k = Math.min(n, max); k >= 1; k--) for (const rest of comb.partitions(n - k, k)) yield [k].concat(rest);
        },
    };

    // ---------- expressions in GeoGebra notation ----------
    const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
    function normalize(s) {
        return String(s)
            .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => '^(' + Array.from(m, (c) => SUP[c]).join('') + ')')
            .replace(/π/g, ' pi ').replace(/ℯ/g, ' e ').replace(/[ίι]/g, ' i ').replace(/∞/g, ' Infinity ')
            .replace(/[·×⋅∙]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/√\s*\(/g, 'sqrt(').replace(/√\s*(\d+(?:\.\d+)?|[A-Za-z]\w*)/g, 'sqrt($1)')
            .replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=').replace(/°/g, ' deg').replace(/\*\*/g, '^')
            .replace(/(\d),(\d)/g, '$1,$2');
    }
    let gmathCache = null, hpCache = null;
    function setupGgb(M) {
        const log = M.log, log10 = M.log10, log2 = M.log2;
        M.import({
            ln: (x) => log(x), lg: (x) => log10(x), ld: (x) => log2(x),
            // GeoGebra writes log(b, x) for base b; math.js on its own uses log(x, b).
            log: function (a, b) { return arguments.length > 1 ? log(b, a) : log(a); },
            nroot: (x, n) => M.nthRoot(x, n), sgn: (x) => M.sign(x),
            arcsin: M.asin, arccos: M.acos, arctan: M.atan, arcsinh: M.asinh, arccosh: M.acosh, arctanh: M.atanh, cosec: M.csc, cotan: M.cot,
            nCr: (n, r) => M.combinations(n, r), nPr: (n, r) => M.permutations(n, r),
        }, { override: true });
        return M;
    }
    const gmath = () => gmathCache || (gmathCache = setupGgb(needMath().create({})));
    const hpmath = () => hpCache || (hpCache = setupGgb(needMath().create({ number: 'BigNumber', precision: 50 })));
    // GeoGebra reads x(x+1) as a product; math.js would call a function x.
    function parseG(M, text) {
        return M.parse(normalize(text)).transform((n) => (n.isFunctionNode && n.fn && n.fn.isSymbolNode && n.args.length === 1 && typeof M[n.fn.name] !== 'function'
            ? new M.OperatorNode('*', 'multiply', [n.fn, new M.ParenthesisNode(n.args[0])], true) : n));
    }
    const evalG = (M, text, scope) => parseG(M, text).evaluate(scope || {});
    const CONSTS = new Set(['pi', 'e', 'i', 'Infinity', 'NaN', 'true', 'false', 'null', 'undefined', 'tau', 'phi', 'PI', 'E', 'deg', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT2', 'SQRT1_2']);
    function symbols(node) {
        const names = [];
        node.traverse((n, path) => { if (n.isSymbolNode && path !== 'fn' && !CONSTS.has(n.name) && !names.includes(n.name)) names.push(n.name); });
        return names.sort();
    }
    // fn("x^2 + sin(y)") is a JavaScript function of its variables (alphabetical, or in the order given).
    // GeoGebra notation works: ln, log(b, x), pi and e as symbols, implicit products, superscripts.
    function fn(expr, vars) {
        const M = gmath();
        const text = normalize(expr), node = parseG(M, expr), code = node.compile();
        const names = Array.isArray(vars) ? vars.slice() : typeof vars === 'string' ? [vars] : symbols(node);
        const f = function () {
            const scope = {};
            if (arguments.length === 1 && arguments[0] !== null && typeof arguments[0] === 'object' && !isFrac(arguments[0]) && !isDec(arguments[0]) && !isCx(arguments[0]) && !Array.isArray(arguments[0])) Object.assign(scope, arguments[0]);
            else for (let i = 0; i < names.length; i++) scope[names[i]] = arguments[i];
            return code.evaluate(scope);
        };
        f.vars = names;
        f.expr = text;
        return f;
    }
    // A fresh math.js working with n significant digits (BigNumber): hp(80).evaluate("sqrt(2)").
    function hp(digits) { return setupGgb(needMath().create({ number: 'BigNumber', precision: Math.max(16, Math.min(5000, Math.floor(digits || 50))) })); }

    // ---------- checking a claimed result ----------
    function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const cx = (v) => { // any scalar to [re, im]
        if (typeof v === 'number') return [v, 0];
        if (typeof v === 'bigint') return [Number(v), 0];
        if (typeof v === 'boolean') return [v ? 1 : 0, 0];
        if (isCx(v)) return [v.re, v.im];
        if (isFrac(v)) return [v.valueOf(), 0];
        if (isDec(v)) return [v.toNumber(), 0];
        if (v && v.isMatrix === true) { const a = v.toArray(); if (a.length === 1) return cx(a[0]); }
        return [NaN, NaN];
    };
    const fin = (c) => Number.isFinite(c[0]) && Number.isFinite(c[1]);
    const cabs = (c) => Math.hypot(c[0], c[1]);
    const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const sig = (x) => { const a = Math.abs(x); return a === 0 ? '0' : a < 1e-4 || a >= 1e6 ? x.toExponential(2) : String(Number(x.toPrecision(4))); };
    const isExact = (v) => typeof v === 'bigint' || isFrac(v) || (typeof v === 'number' && Number.isSafeInteger(v));
    // One side of a comparison: { vars, at(scope) -> value, text, exact? }
    function side(x) {
        if (typeof x === 'function') { const m = /^\s*(?:function\s*\w*)?\s*\(?([^)=]*)\)?\s*(?:=>|\{)/.exec(Function.prototype.toString.call(x)); const names = m ? m[1].split(',').map((s) => s.trim().replace(/\s*=.*$/, '')).filter(Boolean) : []; return { vars: names, at: (sc) => x.apply(null, names.map((n) => sc[n])), text: 'f', js: true }; }
        if (typeof x === 'string') {
            if (/^\s*[-+]?\d+\s*(\/\s*[-+]?\d+)?\s*$/.test(x)) return { vars: [], at: () => F(x.replace(/\s+/g, '')).valueOf(), text: x.trim(), exact: F(x.replace(/\s+/g, '')), expr: x };
            const f = fn(x);
            return { vars: f.vars, at: (sc) => f(sc), text: x, expr: x };
        }
        if (x && x.isNode === true) return side(x.toString());
        if (isExact(x)) return { vars: [], at: () => x, text: show(x, 200), exact: x, expr: F(x).toFraction() };
        return { vars: [], at: () => x, text: show(x, 200), expr: isDec(x) ? x.toString() : undefined };
    }
    function points(names, opts, count) {
        const rnd = rng(opts.seed || 20260612), range = opts.range || [-3, 3], per = opts.ranges || {};
        const pts = [];
        for (let i = 0; i < count; i++) {
            const sc = {};
            for (const n of names) { const r = per[n] || range; sc[n] = r[0] + (r[1] - r[0]) * rnd(); if (opts.integer) sc[n] = Math.round(sc[n]); }
            if (opts.where && !opts.where(sc)) continue;
            pts.push(sc);
        }
        return pts;
    }
    const result = (ok, text, extra) => Object.assign({ ok, text }, extra || {});
    const check = {
        // Are two expressions, functions or numbers equal? Exact when both sides are exact numbers,
        // to 40 digits for constants written as text, otherwise numerically at random points.
        equal(a, b, opts) {
            opts = opts || {};
            const A = side(a), B = side(b), tol = opts.tol || 1e-9;
            if (A.exact !== undefined && B.exact !== undefined) { const ok = F(A.exact).equals(F(B.exact)); return result(ok, ok ? 'Checked exactly' : 'Not equal: ' + A.text + ' vs ' + B.text); }
            const names = opts.vars || Array.from(new Set(A.vars.concat(B.vars))).sort();
            if (!names.length) {
                if (A.expr !== undefined && B.expr !== undefined) {
                    try {
                        const H = hpmath(), va = evalG(H, A.expr), vb = evalG(H, B.expr);
                        if (isDec(va) && isDec(vb)) {
                            const d = va.minus(vb).abs(), scale = H.BigNumber.max(va.abs(), vb.abs(), 1);
                            const ok = d.lte(scale.times('1e-40'));
                            return result(ok, ok ? 'Checked to 40 digits' : 'Not equal: the values differ by ' + d.toSignificantDigits(3).toString(), { left: va.toSignificantDigits(30).toString(), right: vb.toSignificantDigits(30).toString() });
                        }
                    } catch (e) { /* fall back to floating point */ }
                }
                const va = cx(A.at({})), vb = cx(B.at({}));
                if (!fin(va) || !fin(vb)) return result(false, 'Could not evaluate both sides to numbers');
                const d = cdist(va, vb), ok = d <= tol * Math.max(1, cabs(va), cabs(vb));
                return result(ok, ok ? 'Checked numerically (difference ' + sig(d) + ')' : 'Not equal: the values differ by ' + sig(d), { left: A.at({}), right: B.at({}) });
            }
            const want = opts.samples || 200;
            let tested = 0, worst = 0, tries = 0;
            for (const sc of points(names, opts, want * 4)) {
                if (tested >= want) break;
                tries++;
                let va, vb;
                try { va = cx(A.at(sc)); vb = cx(B.at(sc)); } catch (e) { continue; }
                if (!fin(va) && !fin(vb)) continue; // outside both domains
                if (!fin(va) || !fin(vb)) return result(false, 'Not equal: only one side is defined at ' + show(sc, 200), { counterexample: sc });
                const d = cdist(va, vb), rel = d / Math.max(1, cabs(va), cabs(vb));
                if (rel > tol) return result(false, 'Not equal at ' + show(sc, 200) + ': ' + sig(va[0]) + (va[1] ? ' + ' + sig(va[1]) + 'i' : '') + ' vs ' + sig(vb[0]) + (vb[1] ? ' + ' + sig(vb[1]) + 'i' : ''), { counterexample: sc });
                worst = Math.max(worst, rel);
                tested++;
            }
            if (tested < Math.min(20, want)) return result(false, 'Could not check: both sides were defined at only ' + tested + ' of ' + tries + ' points. Set opts.range to the domain.');
            return result(true, 'Checked numerically at ' + tested + ' points', { maxError: worst });
        },
        // Do these values make f zero (or the equation "lhs = rhs" true)? Roots may be numbers, text like "sqrt(2)", or {x: 1, y: 2}.
        roots(f, roots, opts) {
            opts = opts || {};
            let g;
            if (typeof f === 'string' && /[^<>=!]=[^=]/.test(f) && !/[<>]/.test(f)) { const i = f.search(/[^<>=!]=[^=]/) + 1; g = side('(' + f.slice(0, i) + ') - (' + f.slice(i + 1) + ')'); } else g = side(f);
            const list = Array.isArray(roots) ? roots : [roots];
            if (!list.length) return result(false, 'No roots were given');
            const tol = opts.tol || 1e-7;
            let sharp = 0;
            for (const r of list) {
                let sc;
                if (r !== null && typeof r === 'object' && !isFrac(r) && !isDec(r) && !isCx(r)) sc = Object.assign({}, r);
                else { if (g.vars.length > 1) return result(false, 'The function has variables ' + g.vars.join(', ') + '; give each root as an object like {x: 1, y: 2}'); sc = {}; sc[g.vars[0] || 'x'] = r; }
                const label = show(r, 120);
                // Exact text roots are tested to 40 digits when the function is text too.
                if (g.expr !== undefined && Object.values(sc).every((v) => typeof v === 'string' || isExact(v) || isDec(v))) {
                    try {
                        const H = hpmath(), hs = {};
                        for (const k of Object.keys(sc)) hs[k] = typeof sc[k] === 'string' ? evalG(H, sc[k]) : isFrac(sc[k]) ? H.evaluate(sc[k].toFraction()) : H.bignumber(typeof sc[k] === 'bigint' ? sc[k].toString() : sc[k]);
                        const code = parseG(H, g.expr).compile();
                        const v = code.evaluate(Object.assign({}, hs));
                        const near = {};
                        for (const k of Object.keys(hs)) near[k] = H.add(hs[k], H.bignumber('1e-10'));
                        const v2 = code.evaluate(near);
                        if (isDec(v) && isDec(v2)) {
                            // Compare against how fast f moves near the point: a true root sits 30 orders below that.
                            const ok = v.abs().lte(v2.abs().times('1e-20').plus('1e-45'));
                            if (!ok) return result(false, 'Not a root: f(' + label + ') = ' + v.toSignificantDigits(4).toString());
                            sharp++;
                            continue;
                        }
                    } catch (e) { /* fall back to floating point */ }
                }
                const ns = {};
                for (const k of Object.keys(sc)) ns[k] = typeof sc[k] === 'string' ? evalG(gmath(), sc[k]) : sc[k];
                let v;
                try { v = cx(g.at(ns)); } catch (e) { return result(false, 'Could not evaluate at ' + label + ': ' + e.message); }
                if (!fin(v)) return result(false, 'The function is not defined at ' + label);
                let scale = 0;
                for (const k of Object.keys(ns)) {
                    const c = cx(ns[k]), h = 1e-3 * Math.max(1, cabs(c));
                    for (const s of [1, -1]) { const p = Object.assign({}, ns); p[k] = c[1] ? math.complex(c[0] + s * h, c[1]) : c[0] + s * h; try { const w = cx(g.at(p)); if (fin(w)) scale = Math.max(scale, cabs(w)); } catch (e) { /* ignore */ } }
                }
                if (cabs(v) > tol * 1e3 * scale + 1e-12) return result(false, 'Not a root: f(' + label + ') = ' + sig(v[0]) + (v[1] ? ' + ' + sig(v[1]) + 'i' : ''));
            }
            return result(true, (list.length === 1 ? 'Checked the solution by substitution' : 'Checked all ' + list.length + ' solutions by substitution') + (sharp === list.length ? ' to 30 digits' : ''));
        },
        // Is df the derivative of f? Compared with a numerical derivative.
        derivative(f, df, opts) {
            opts = Object.assign({ samples: 100, tol: 1e-6 }, opts || {});
            const A = side(f), B = side(df);
            const v = opts.variable || A.vars[0] || B.vars[0] || 'x';
            const names = Array.from(new Set(A.vars.concat(B.vars, [v]))).sort();
            let tested = 0;
            for (const sc of points(names, opts, opts.samples * 4)) {
                if (tested >= opts.samples) break;
                let d, want;
                try { d = num.deriv((t) => { const p = Object.assign({}, sc); p[v] = t; return A.at(p); }, sc[v], { h: 0.01 }); want = real(B.at(sc)); } catch (e) { continue; }
                if (!Number.isFinite(d) || !Number.isFinite(want)) continue;
                if (Math.abs(d - want) > opts.tol * Math.max(1, Math.abs(d), Math.abs(want))) return result(false, 'Not the derivative: at ' + show(sc, 200) + ' the slope is ' + sig(d) + ' but the claim gives ' + sig(want), { counterexample: sc });
                tested++;
            }
            if (tested < 20) return result(false, 'Could not check: too few points where both are defined. Set opts.range to the domain.');
            return result(true, 'Checked the derivative numerically at ' + tested + ' points');
        },
        // Is F an antiderivative of f?
        integral(f, Fx, opts) { const r = check.derivative(Fx, f, opts); return result(r.ok, r.ok ? r.text.replace('the derivative', 'the antiderivative') : r.text.replace('Not the derivative', 'Not an antiderivative'), r.counterexample ? { counterexample: r.counterexample } : {}); },
        // Does the definite integral of f over [a, b] equal value?
        definite(f, a, b, value, opts) {
            const g = side(f), v = g.vars[0] || 'x';
            const lim = (x) => (typeof x === 'string' ? real(evalG(gmath(), x)) : real(x));
            const q = num.quad((t) => { const sc = {}; sc[v] = t; return g.at(sc); }, lim(a), lim(b), { tol: 1e-11 });
            const want = typeof value === 'string' ? real(evalG(gmath(), value)) : real(value);
            const tol = (opts && opts.tol) || 1e-8;
            if (!Number.isFinite(q.value) || !Number.isFinite(want)) return result(false, 'Could not evaluate the integral or the claimed value');
            const ok = Math.abs(q.value - want) <= tol * Math.max(1, Math.abs(want)) + 10 * q.error;
            return result(ok && q.ok, !q.ok ? 'Could not check: the numerical integral did not converge (estimate ' + sig(q.value) + ')' : ok ? 'Checked by numerical integration (' + String(Number(q.value.toPrecision(12))) + ')' : 'Not equal: numerical integration gives ' + String(Number(q.value.toPrecision(12))) + ', the claim is ' + String(Number(want.toPrecision(12))), { numeric: q.value });
        },
        // Do the values satisfy every equation or inequality? check.solves(["x + y = 3", "x - y = 1"], {x: 2, y: 1})
        solves(equations, values, opts) {
            const list = Array.isArray(equations) ? equations : [equations];
            for (const eq of list) {
                const m = /^(.*?)(<=|>=|!=|==|=|<|>)(.*)$/.exec(String(eq).replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!='));
                if (!m) return result(false, 'Not an equation: ' + eq);
                if (m[2] === '=' || m[2] === '==') { const r = check.roots('(' + m[1] + ') - (' + m[3] + ')', values, opts); if (!r.ok) return result(false, 'Fails ' + eq + ': ' + r.text); continue; }
                const ns = {};
                for (const k of Object.keys(values)) ns[k] = typeof values[k] === 'string' ? evalG(gmath(), values[k]) : values[k];
                const l = real(fn(m[1])(ns)), r = real(fn(m[3])(ns));
                const ok = m[2] === '<' ? l < r : m[2] === '>' ? l > r : m[2] === '<=' ? l <= r + 1e-12 : m[2] === '>=' ? l >= r - 1e-12 : Math.abs(l - r) > 1e-9;
                if (!ok) return result(false, 'Fails ' + eq + ': ' + sig(l) + ' vs ' + sig(r));
            }
            return result(true, list.length === 1 ? 'Checked by substitution' : 'Checked all ' + list.length + ' conditions by substitution');
        },
        // Is L the limit of f at x0?
        limit(f, x0, L, opts) {
            const v = num.limit(asFn(f), typeof x0 === 'string' ? real(evalG(gmath(), x0)) : x0, opts && opts.side);
            const want = typeof L === 'string' ? real(evalG(gmath(), L)) : real(L);
            const ok = v === want || Math.abs(v - want) <= ((opts && opts.tol) || 1e-6) * Math.max(1, Math.abs(want));
            return result(ok, ok ? 'Checked the limit numerically (' + sig(v) + ')' : 'Not equal: the numerical limit is ' + sig(v) + ', the claim is ' + sig(want), { numeric: v });
        },
        // Combine several checks into one verdict.
        all() {
            const rs = flat(Array.from(arguments)).map(verdictOf);
            if (!rs.length || rs.some((r) => !r)) throw new TypeError('check.all needs check results or booleans');
            const bad = rs.find((r) => !r.ok);
            return bad ? result(false, bad.text || 'A check failed') : result(true, rs.length === 1 ? rs[0].text : rs.map((r) => r.text).filter(Boolean).filter((t, i, a) => a.indexOf(t) === i).join('; '));
        },
    };
    function verdictOf(v) {
        if (typeof v === 'boolean') return { ok: v, text: '' };
        if (v !== null && typeof v === 'object' && typeof v.ok === 'boolean') return { ok: v.ok, text: typeof v.text === 'string' ? v.text.slice(0, 300) : '' };
        return null;
    }

    // ---------- run control (used by compute-worker.js) ----------
    let state = 'pending', resultText = '', errorText = '', hasResult = false, verdict = null;
    function describe(e) {
        try {
            if (e instanceof Error) {
                let where = '';
                const m = /compute\.js:(\d+)(?::(\d+))?/.exec(String(e.stack || ''));
                if (m) where = ' (line ' + m[1] + ')';
                return (String(e.name || 'Error') + ': ' + String(e.message)).slice(0, 2000) + where;
            }
            return 'Thrown: ' + show(e, 2000);
        } catch (e2) { return 'The code threw an error that could not be read.'; }
    }
    function fail(e) { if (state !== 'pending') return; state = 'error'; errorText = describe(e); }
    function done(v) {
        if (state !== 'pending') return;
        try {
            hasResult = v !== undefined;
            resultText = hasResult ? show(v) : '';
            if (Array.isArray(v) && v.length && v.every((x) => verdictOf(x) && typeof x !== 'boolean')) { const all = check.all(v); verdict = { ok: all.ok, text: all.text }; } else verdict = verdictOf(v);
            state = 'ok';
        } catch (e) { fail(e); }
    }
    function settle(v) {
        if (state !== 'pending') return;
        if (v !== null && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function') { state = 'waiting'; Promise.resolve(v).then((x) => { state = 'pending'; done(x); }, (e) => { state = 'pending'; fail(e); }); } else done(v);
    }
    function report() {
        return JSON.stringify({
            state, hasResult, result: resultText, error: errorText, verdict,
            output: out.join('\n').slice(0, OUT_MAX) + (outCut ? '\n… (output cut)' : ''),
            saved: JSON.stringify(savedDelta),
        });
    }
    Object.defineProperty(G, '__gs', { value: Object.freeze({ settle, fail, report }), writable: false, configurable: false, enumerable: false });

    const define = (name, value) => Object.defineProperty(G, name, { value, writable: true, configurable: true, enumerable: false });
    define('print', print);
    define('console', Object.freeze({ log: print, info: print, warn: print, error: print, debug: print }));
    define('show', (v) => show(v));
    define('saved', saved);
    define('save', save);
    define('nt', nt);
    define('num', num);
    define('stats', stats);
    define('comb', comb);
    define('la', la);
    define('poly', poly);
    define('check', check);
    define('fn', fn);
    define('hp', hp);
    define('Q', F);
    if (math) {
        define('Fraction', math.Fraction);
        define('Decimal', math.BigNumber);
        define('Complex', math.Complex);
    }
    if (MISSING) print('Note: these libraries failed to load: ' + MISSING);
})();
