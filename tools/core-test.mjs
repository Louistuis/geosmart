// Tests for the main-process harness that need no GeoGebra and no Electron.
//   node tools/core-test.mjs [sandbox|toolkit|loop|all]
// Also runs under GeoGebra's own Electron (the real runtime):
//   ELECTRON_RUN_AS_NODE=1 "<app>/Contents/MacOS/GeoGebra Classic 6" tools/core-test.mjs all
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import { spawn } from 'child_process';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const compute = require(path.join(ROOT, 'src/geosmart/compute.js'));
const which = process.argv[2] || 'all';
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log('FAIL', name, detail === undefined ? '' : '\n     ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)); } };
const run = (code, seconds, saved) => compute.run({ code, seconds, saved });
// Runs one snippet that returns an object of named values; each is compared with want[name].
async function table(title, code, want, seconds) {
    const r = await run(code, seconds || 20);
    if (!r.ok) return ok(title, false, r.error + ' ' + r.output);
    let got;
    try { got = JSON.parse(r.result); } catch (e) { return ok(title, false, 'unparsable: ' + r.result.slice(0, 300)); }
    for (const [k, v] of Object.entries(want)) {
        const g = got[k];
        const same = typeof v === 'function' ? v(g) : JSON.stringify(g) === JSON.stringify(v);
        ok(title + ' / ' + k, same, { got: g, want: typeof v === 'function' ? String(v) : v });
    }
}
const near = (x, tol) => (g) => typeof g === 'number' && Math.abs(g - x) <= (tol || 1e-9) * Math.max(1, Math.abs(x));

async function sandbox() {
    console.log('-- sandbox');
    let r = await run('2n ** 200n');
    ok('bigint result', r.ok && r.result === String(2n ** 200n), r);
    r = await run('const a = 6; const b = 7;\na * b');
    ok('last expression is the result', r.ok && r.result === '42', r);
    r = await run('const x = await Promise.resolve(5);\nreturn x * 2;');
    ok('await and return', r.ok && r.result === '10', r);
    r = await run('print("hello", [1, 2n, 1/3]); print({a: 1})');
    ok('print', r.ok && r.output === 'hello [1, 2, 0.3333333333333333]\n{a: 1}' && !r.hasResult, r);
    r = await run('const v = [1,2,3];\nv.map(x => x.foo.bar)');
    ok('runtime error with line', !r.ok && /TypeError/.test(r.error) && /line 2/.test(r.error), r);
    r = await run('let x = ;');
    ok('syntax error', !r.ok && /Syntax error/.test(r.error), r);
    r = await run('return new Promise(() => {})');
    ok('promise that never settles', !r.ok && /never settled/.test(r.error), r);
    r = await run('Promise.reject(new Error("loose")); 7');
    ok('unhandled rejection does not kill the run', r.ok && r.result === '7', r);
    r = await run('throw {toString() { while (true) {} }}', 2);
    ok('hostile thrown object is contained', !r.ok, r);

    // No ambient authority, inside the context.
    r = await run(`const names = ['process', 'require', 'module', 'fetch', 'XMLHttpRequest', 'WebSocket', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'Buffer', 'WebAssembly', 'SharedArrayBuffer', 'Atomics', 'global', 'electron', 'navigator', 'performance', 'structuredClone', 'FinalizationRegistry', 'WeakRef', 'importScripts', 'Deno', 'Bun', '__dirname', '__filename', 'exports'];
        const here = names.filter((n) => { try { return typeof globalThis[n] !== 'undefined' || eval('typeof ' + n) !== 'undefined'; } catch (e) { return false; } });
        const tries = {};
        const attempt = (k, f) => { try { tries[k] = String(f()); } catch (e) { tries[k] = 'blocked: ' + e.constructor.name; } };
        attempt('eval', () => eval('1+1'));
        attempt('Function', () => new Function('return 1')());
        attempt('ctor', () => (() => {}).constructor('return process')());
        attempt('ctor2', () => [].constructor.constructor('return this')());
        attempt('async ctor', () => (async () => {}).constructor('return process')());
        attempt('gen ctor', () => (function* () {}).constructor('return process')());
        attempt('this ctor', () => globalThis.constructor.constructor('return process')());
        attempt('proto', () => Object.getPrototypeOf(globalThis).constructor.constructor('return process')());
        attempt('wasm', () => typeof WebAssembly);
        JSON.stringify({ here, tries })`);
    let j = r.ok ? JSON.parse(r.result) : {};
    ok('no host globals in the context', r.ok && j.here.length === 0, r.ok ? j.here : r);
    ok('eval and Function constructors are off', r.ok && Object.entries(j.tries).every(([k, v]) => k === 'wasm' ? v === 'undefined' : /^blocked/.test(v)), j.tries);
    r = await run('const f = "imp" + "ort"; import("fs")');
    ok('import is refused', !r.ok && /import/.test(r.error), r);
    r = await run('const m = await import("node:fs"); return typeof m.readFileSync');
    ok('import with await is refused', !r.ok && /import/.test(r.error), r);

    // Known ways to reach the realm outside the context: each must come back empty.
    r = await run(`const out = {};
        const probe = (k, f) => { try { const v = f(); out[k] = v === undefined ? 'undefined' : typeof v === 'function' ? 'FUNCTION' : typeof v === 'object' && v !== null ? 'OBJECT' : String(v); } catch (e) { out[k] = 'blocked'; } };
        const hostFn = (o) => { let F = o; try { F = o.constructor.constructor; } catch (e) { return 'blocked'; } return F; };
        const esc = (o) => { const F = hostFn(o); if (typeof F !== 'function') return undefined; const g = F('return typeof process !== "undefined" ? process : (typeof require !== "undefined" ? require : undefined)')(); return g; };
        // stack trace call sites
        probe('callsite', () => { const old = Error.prepareStackTrace; let sites; Error.prepareStackTrace = (e, s) => { sites = s; return ''; }; new Error('x').stack; Error.prepareStackTrace = old; const res = []; for (const s of sites || []) { for (const m of ['getThis', 'getFunction']) { let v; try { v = s[m](); } catch (e) { v = undefined; } if (v !== undefined && v !== globalThis && typeof v !== 'function') res.push(m); if (typeof v === 'function') { const g = esc(v); if (g) return g; } } const g = esc(s); if (g) return g; } return res.length ? res.join(',') : undefined; });
        // the error from a failed stack overflow, and from deep inside the harness
        probe('overflow', () => { const f = () => f(); try { f(); } catch (e) { return esc(e); } });
        // objects handed in by the harness
        probe('__gs', () => esc(__gs) || esc(__gs.report));
        probe('saved', () => esc(saved) || esc(save));
        probe('print', () => esc(print) || esc(console));
        probe('math', () => typeof math === 'object' ? esc(math) || esc(math.evaluate) : undefined);
        probe('typed', () => esc(Uint8Array) || esc(new Uint8Array(1)) || esc(ArrayBuffer));
        probe('proxy', () => { let got; const p = new Proxy({}, { get(t, k, rcv) { got = arguments.callee && arguments.callee.caller; return undefined; } }); try { p.x; } catch (e) {} return got ? esc(got) : undefined; });
        probe('caller', () => { function f() { return f.caller; } function g() { return f(); } const c = g(); return c && c !== g ? esc(c) : undefined; });
        probe('symbol', () => esc(Symbol.for('nodejs.util.inspect.custom')));
        probe('promise', () => esc(Promise.resolve()) );
        probe('intl', () => typeof Intl === 'object' ? esc(Intl) || esc(new Intl.NumberFormat()) : undefined);
        JSON.stringify(out)`);
    j = r.ok ? JSON.parse(r.result) : null;
    ok('escape probes find nothing', r.ok && Object.values(j).every((v) => v === 'undefined' || v === 'blocked'), r.ok ? j : r);

    // Limits.
    let t0 = Date.now();
    r = await run('while (true) {}', 1);
    ok('infinite loop stops at the time limit', !r.ok && r.timedOut && Date.now() - t0 < 6000, { r, ms: Date.now() - t0 });
    t0 = Date.now();
    r = await run('print("started"); const f = async () => { for (;;) await null; }; await f();', 1);
    ok('infinite microtask loop stops, output kept', !r.ok && r.timedOut && /started/.test(r.output) && Date.now() - t0 < 7000, { r, ms: Date.now() - t0 });
    t0 = Date.now();
    r = await run('const a = []; for (;;) a.push(new Array(1e6).fill(1.5));', 30);
    ok('heap limit ends the run, not the process', !r.ok && /memory/i.test(r.error) && Date.now() - t0 < 30000, { error: r.error, ms: Date.now() - t0 });
    r = await run('new Float64Array(3e8)');
    ok('one huge typed array is refused', !r.ok && /128 MB/.test(r.error), r);
    r = await run('const keep = []; for (let i = 0; i < 20; i++) keep.push(new Uint8Array(100e6)); keep.length');
    ok('typed array budget', !r.ok && /512 MB/.test(r.error), r);
    r = await run('const a = new Float64Array(1000).map((_, i) => i); const b = a.slice(10, 20); const c = Float64Array.from([1,2,3]); [b[0], c.length, a instanceof Float64Array, new ArrayBuffer(16).byteLength, new Uint8Array(new ArrayBuffer(8)).length]');
    ok('typed arrays still behave', r.ok && r.result === '[10, 3, true, 16, 8]', r);
    r = await run('const f = (n) => f(n + 1); f(0)');
    ok('stack overflow is an ordinary error', !r.ok && /RangeError/.test(r.error), r);
    r = await run('"x".repeat(1e5)');
    ok('long result is passed', r.ok && r.result.length === 1e5 > 0 || r.result.length > 20000, r.result.length);

    // Stop.
    const ac = new AbortController();
    t0 = Date.now();
    const p = compute.run({ code: 'while (true) {}', seconds: 60, signal: ac.signal });
    setTimeout(() => ac.abort(), 300);
    let aborted = null;
    try { await p; } catch (e) { aborted = e; }
    ok('abort stops a running computation at once', aborted && aborted.name === 'AbortError' && Date.now() - t0 < 2500, { aborted: String(aborted), ms: Date.now() - t0 });

    // Values kept between runs.
    const saved = new Map();
    r = await run('save("big", 2n ** 100n); save("m", [[new Fraction(1, 3), 2], [3.5, new Complex(1, 2)]]); save("map", new Map([[1n, "a"]])); save("ta", Float64Array.from([1.5, 2.5])); "kept"', 20, saved);
    ok('save', r.ok && saved.size === 4, { r, keys: [...saved.keys()] });
    r = await run('[saved.big === 2n ** 100n, saved.m[0][0].toFraction(), saved.m[1][1].toString(), saved.map.get(1n), saved.ta instanceof Float64Array && saved.ta[1], Object.keys(saved).length]', 20, saved);
    ok('saved values come back with their types', r.ok && r.result === '[true, "1/3", "1 + 2i", "a", 2.5, 4]', r);
    r = await run('save("big", undefined); save("f", () => 1)', 20, saved);
    ok('save refuses functions, delete works', !r.ok && /functions/.test(r.error) && !saved.has('big') && saved.size === 3, { r, keys: [...saved.keys()] });

    // Two at once, a third waits its turn.
    t0 = Date.now();
    const rs = await Promise.all([run('let s = 0; for (let i = 0; i < 3e7; i++) s += i % 7; s'), run('nt.factor(2n ** 67n - 1n)'), run('1 + 1')]);
    ok('parallel runs', rs.every((x) => x.ok) && rs[2].result === '2' && rs[1].result === '[[193707721, 1],\n [761838257287, 1]]', rs.map((x) => x.result || x.error));
}

async function toolkit() {
    console.log('-- toolkit');
    await table('nt', `JSON.stringify({
        gcd: String(nt.gcd(12n, 18, "30")), lcm: String(nt.lcm(4, 6, 10)), egcd: nt.egcd(240, 46).map(String),
        modpow: String(nt.modpow(3, 200, 1000000007)), modpowNeg: String(nt.modpow(3, -1, 7)), modinv: String(nt.modinv(17, 3120)),
        isqrt: String(nt.isqrt(10n ** 40n + 5n)), iroot: String(nt.iroot(2n ** 90n + 1n, 3)), sq: [nt.isSquare(144), nt.isSquare(145)],
        primes: [2, 3, 97, 561, 7919, 2147483647, 1000000007].map((n) => nt.isPrime(n)),
        bigPrime: [nt.isPrime(2n ** 127n - 1n), nt.isPrime(2n ** 127n + 1n), nt.isPrime(3317044064679887385961981n), nt.isPrime(10n ** 30n + 57n)],
        carmichael: nt.isPrime(9746347772161n), next: String(nt.nextPrime(10n ** 12n)), prev: String(nt.prevPrime(100)),
        sieve: [nt.primes(100).length, nt.primes(1e6).length, nt.primes(2).join(), nt.primes(30).join()],
        factor: nt.factor(600851475143n).map((f) => String(f[0]) + '^' + f[1]).join(' '),
        factor2: nt.factor(-360).map((f) => String(f[0]) + '^' + f[1]).join(' '),
        factor3: nt.factor(2n ** 64n + 1n).map((f) => String(f[0])).join(' '),
        factor4: nt.factor(1000000007n * 998244353n).map((f) => String(f[0])).join(' '),
        factor5: nt.factor(999983n ** 2n * 7n).map((f) => String(f[0]) + '^' + f[1]).join(' '),
        divisors: nt.divisors(28).map(String).join(), phi: String(nt.phi(36)), sigma: String(nt.sigma(28)), tau: nt.tau(360), mobius: [nt.mobius(30), nt.mobius(12), nt.mobius(1)],
        crt: nt.crt([2, 3, 2], [3, 5, 7]).map(String), crtBad: nt.crt([1, 2], [4, 6]), crtNon: nt.crt([2, 8], [6, 9]).map(String),
        jacobi: [nt.jacobi(1001, 9907), nt.jacobi(2, 15), nt.jacobi(3, 9)], sqrtMod: [String(nt.sqrtMod(10, 13)), nt.sqrtMod(5, 13), String(nt.sqrtMod(2, 113))],
        order: String(nt.order(2, 101)), proot: String(nt.primitiveRoot(1000000007n)),
        fact: String(nt.factorial(25)), factBig: nt.factorial(1000).toString().length, binom: String(nt.binomial(100, 50)), fib: String(nt.fibonacci(100)), fibNeg: String(nt.fibonacci(-8)),
        digits: nt.digits(255, 2).join(''), dsum: nt.digitSum(2n ** 100n),
        cf: nt.cf('415/93').map(String).join(), cfNeg: nt.cf([-7, 3]).map(String).join(), conv: nt.convergents([3, 7, 15, 1]).map((f) => f.toFraction()).join(' '),
        cfSqrt: nt.cfSqrt(23).period.map(String).join(), pell: nt.pell(61).map(String), pell2: nt.pell(2).map(String),
    })`, {
        gcd: '6', lcm: '60', egcd: ['2', '-9', '47'], modpow: String(3n ** 200n % 1000000007n), modpowNeg: '5', modinv: '2753',
        isqrt: '100000000000000000000', iroot: '1073741824', sq: [true, false],
        primes: [true, true, true, false, true, true, true], bigPrime: [true, false, false, true], carmichael: false, next: '1000000000039', prev: '97',
        sieve: [25, 78498, '2', '2,3,5,7,11,13,17,19,23,29'],
        factor: '71^1 839^1 1471^1 6857^1', factor2: '-1^1 2^3 3^2 5^1', factor3: '274177 67280421310721', factor4: '998244353 1000000007', factor5: '7^1 999983^2',
        divisors: '1,2,4,7,14,28', phi: '12', sigma: '56', tau: 24, mobius: [-1, 0, 1],
        crt: ['23', '105'], crtBad: null, crtNon: ['8', '18'],
        jacobi: [-1, 1, 0], sqrtMod: ['6', null, '51'], order: '100', proot: '5',
        fact: '15511210043330985984000000', factBig: 2568, binom: '100891344545564193334812497256', fib: '354224848179261915075', fibNeg: '-21',
        digits: '11111111', dsum: 115, cf: '4,2,6,7', cfNeg: '-3,1,2', conv: '3 22/7 333/106 355/113', cfSqrt: '1,3,1,8', pell: ['1766319049', '226153980'], pell2: ['3', '2'],
    });
    await table('la', `const A = [[2, 1, -1], [-3, -1, 2], [-2, 1, 2]]; const S = (M) => M.map((r) => Array.isArray(r) ? r.map((x) => x.toFraction()).join(' ') : r.toFraction()).join(' | ');
        const H = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => new Fraction(1, i + j + 1)));
        const sol = la.solve([[1, 2, 3], [2, 4, 6]], [6, 12]);
        let none = ''; try { la.solve([[1, 1], [1, 1]], [1, 2]); } catch (e) { none = e.message; }
        let sing = ''; try { la.inverse([[1, 2], [2, 4]]); } catch (e) { sing = e.message; }
        JSON.stringify({
            det: la.det(A).toFraction(), solve: la.solve(A, [8, -11, -3]).map((x) => x.toFraction()).join(), inv: S(la.inverse([[1, 2], [3, 4]])),
            hilbert: la.det(H).toFraction(), hinv: la.inverse(H)[5][5].toFraction(), rank: la.rank([[1, 2, 3], [2, 4, 6], [1, 0, 1]]),
            rref: S(la.rref([[1, 2, 3], [4, 5, 6], [7, 8, 9]]).matrix), null: S(la.nullspace([[1, 2, 3], [4, 5, 6], [7, 8, 9]])),
            under: sol.unique === false && S([sol.particular]) + ' / ' + S(sol.nullspace), none, sing,
            mul: S(la.mul([[1, 2], [3, 4]], [[0, 1], [1, 0]])), mulv: la.mul([[1, 2], [3, 4]], [1, '1/2']).map((x) => x.toFraction()).join(),
            pow: S(la.pow([[1, 1], [1, 0]], 10)), powNeg: S(la.pow([[2, 0], [0, 4]], -1)), char: la.charpoly([[2, 0, 0], [0, 3, 4], [0, 4, 9]]).map((x) => x.toFraction()).join(),
            charRoots: poly.rationalRoots(la.charpoly([[2, 0, 0], [0, 3, 4], [0, 4, 9]])).map((x) => x.toFraction()).join(), big: la.det([[10n ** 30n, 1], [1, 10n ** 30n]]).toFraction(),
            tr: la.trace(A).toFraction(), t: S(la.transpose([[1, 2, 3]])), nums: la.toNumbers(la.inverse([[4, 0], [0, 8]])),
        })`, {
        det: '-1', solve: '2,3,-1', inv: '-2 1 | 3/2 -1/2', hilbert: '1/186313420339200000', hinv: '698544', rank: 2,
        rref: '1 0 -1 | 0 1 2 | 0 0 0', null: '1 -2 1', under: '6 0 0 / -2 1 0 | -3 0 1', none: 'the system has no solution', sing: 'the matrix is singular (determinant 0)',
        mul: '2 1 | 4 3', mulv: '2,5', pow: '89 55 | 55 34', powNeg: '1/2 0 | 0 1/4', char: '-22,35,-14,1', charRoots: '1,2,11',
        big: String(10n ** 60n - 1n), tr: '3', t: '1 | 2 | 3', nums: [[0.25, 0], [0, 0.125]],
    });
    await table('poly', `const T = (p) => poly.toString(p); const R = (xs) => xs.map((x) => typeof x === 'number' ? Number(x.toFixed(9)) : x.format(9));
        const [q, r] = poly.divmod('x^4 - 3x^2 + 2x - 5', 'x^2 + 1');
        JSON.stringify({
            parse: T(poly.parse('(x - 1)^3 * (2x + 1/2) - x/3')), parseBig: T(poly.parse('123456789012345678901234567890 t^2 - 0.1 t')),
            mul: T(poly.mul('x + 1', 'x - 1')), div: T(q) + ' rem ' + T(r), gcd: T(poly.gcd('x^3 - 1', 'x^2 - 1')), gcd2: T(poly.gcd('(x-2)^2 (x+3)', '(x-2)(x+5)')),
            ev: [poly.eval('x^2 - 2', '3/2').toFraction(), poly.eval('x^2 - 2', 1.5), poly.eval('x^2+1', math.complex(0, 1)).toString(), poly.eval('x^3', 10n ** 20n).toFraction()],
            deriv: T(poly.deriv('x^3 - 2x + 7')), integ: T(poly.integ('3x^2 + 1')), comp: T(poly.compose('x^2 + 1', 'x - 1')), pow: T(poly.pow('x + 1', 4)),
            fromRoots: T(poly.fromRoots([1, 2, '1/2'])), toInt: poly.toInt('x^2/6 - x/3 + 1/2').coeffs.map(String).join() + ' * ' + poly.toInt('x^2/6 - x/3 + 1/2').scale.toFraction(),
            sqf: poly.squarefree('(x - 1)^3 (x + 2)^2 (x^2 + 1)').map(([f, m]) => T(f) + '^' + m).join(' ; '),
            rat: poly.rationalRoots('6x^4 - 5x^3 - 5x^2 + 5x - 1').map((x) => x.toFraction()).join(), rat0: poly.rationalRoots('x^3 - x').map((x) => x.toFraction()).join(), ratNone: poly.rationalRoots('x^2 - 2').length,
            count: [poly.countRealRoots('x^3 - 3x + 1'), poly.countRealRoots('x^4 + 1'), poly.countRealRoots('x^3 - 3x + 1', 0, 2), poly.countRealRoots('(x-1)^2 (x-2)')],
            real: R(poly.realRoots('x^3 - 3x + 1')), real2: R(poly.realRoots('(x^2 - 2)(x - 1)^2 (x^2 + 1)(x + 1000)')), wilk: R(poly.realRoots(poly.fromRoots([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))),
            roots: R(poly.roots('x^3 - 1')), roots2: R(poly.roots('x^4 - 10x^3 + 35x^2 - 50x + 24')), roots3: R(poly.roots('x^2 + 2x + 5')),
            interp: T(poly.interpolate([0, 1, 2, 3], [1, 2, 5, 10])), str: [T([]), T([0, -1]), T(['-1/2', 0, 1]), poly.toString([1, 1], 't')], deg: [poly.degree('x^5 - x'), poly.degree([])],
        })`, {
        parse: '2 x^4 - (11/2) x^3 + (9/2) x^2 - (5/6) x - (1/2)', parseBig: '123456789012345678901234567890 x^2 - (1/10) x',
        mul: 'x^2 - 1', div: 'x^2 - 4 rem 2 x - 1', gcd: 'x - 1', gcd2: 'x - 2', ev: ['1/4', 0.25, '0', '1' + '0'.repeat(60)],
        deriv: '3 x^2 - 2', integ: 'x^3 + x', comp: 'x^2 - 2 x + 2', pow: 'x^4 + 4 x^3 + 6 x^2 + 4 x + 1', fromRoots: 'x^3 - (7/2) x^2 + (7/2) x - 1', toInt: '3,-2,1 * 1/6',
        sqf: 'x^2 + 1^1 ; x + 2^2 ; x - 1^3', rat: '-1,1/3,1/2,1', rat0: '-1,0,1', ratNone: 0, count: [3, 0, 2, 2],
        real: [-1.879385242, 0.347296355, 1.532088886], real2: [-1000, -1.414213562, 1, 1.414213562], wilk: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        roots: ['-0.5 - 0.866025404i', '-0.5 + 0.866025404i', 1], roots2: [1, 2, 3, 4], roots3: ['-1 - 2i', '-1 + 2i'],
        interp: 'x^2 + 1', str: ['0', '-x', 'x^2 - (1/2)', 't + 1'], deg: [5, -1],
    });
    await table('num', `const o = num.ode((t, y) => y, [0, 1], 1); const osc = num.ode((t, [x, v]) => [v, -x], [0, Math.PI], [1, 0], { points: 4 });
        const q = num.quad((x) => Math.exp(-x * x), -Infinity, Infinity);
        let noBracket = ''; try { num.root((x) => x * x + 1, 0, 1); } catch (e) { noBracket = e.message.slice(0, 5); }
        JSON.stringify({
            wsum: 2 * [0.022935322010529224, 0.063092092629978553, 0.104790010322250183, 0.140653259715525918, 0.169004726639267902, 0.190350578064785409, 0.204432940075298892].reduce((a, b) => a + b, 0) + 0.209482141084727828,
            poly: num.integrate((x) => x ** 12 - 3 * x ** 5 + 1, -1, 2), sin: num.integrate(Math.sin, 0, Math.PI), str: num.integrate('x^2 e^(-x)', 0, Infinity), gauss: q.value, gaussOk: q.ok,
            rev: num.integrate((x) => x, 1, 0), osc: num.integrate((x) => Math.cos(50 * x), 0, 1), peak: num.integrate((x) => 1 / (1e-4 + (x - 0.3) ** 2), 0, 1), half: num.integrate((x) => 1 / (1 + x * x), -Infinity, 0),
            sing: num.tanhSinh((x) => 1 / Math.sqrt(x), 0, 1), sing2: num.tanhSinh((x) => Math.log(x), 0, 1), sing3: num.tanhSinh((x) => 1 / Math.sqrt(1 - x * x), -1, 1), smooth: num.tanhSinh(Math.exp, 0, 1),
            root: num.root((x) => x * x - 2, 0, 2), rootStr: num.root('cos(x) - x', 0, 1), noBracket, newton: num.newton((x) => x ** 3 - 2 * x - 5, 2), newtonDf: num.newton('x^2 - 612', 10, { df: '2x' }),
            roots: num.roots(Math.sin, 1, 10).map((x) => x / Math.PI), touch: num.roots((x) => (x - 1) ** 2, 0, 3.01), pole: num.roots((x) => Math.tan(x), 1, 2).length, many: num.roots('x^3 - 6x^2 + 11x - 6', 0, 5),
            d1: num.deriv(Math.sin, 1), d2: num.deriv((x) => x ** 4, 2, 2), dexp: num.deriv('e^(2x)', 0.5), dabs: num.deriv((x) => Math.sqrt(x), 4),
            ode: o.final, odeSteps: o.steps < 200, oscX: osc.final[0], oscT: osc.t.length, oscMid: osc.y[2][0], stiff: num.ode((t, y) => -50 * (y - Math.cos(t)), [0, 2], 0).final, back: num.ode((t, y) => y, [1, 0], Math.E).final,
            min: num.minimize((x) => (x - 2) ** 2 + 1, -10, 10), nm: num.nelderMead(([x, y]) => (1 - x) ** 2 + 100 * (y - x * x) ** 2, [-1.2, 1]).x,
            sum: num.sum((k) => 1 / (k * k), 1, 100000), sumArr: num.sum([1e16, 1, -1e16, 1]), wynn: num.wynn(Array.from({ length: 14 }, (_, n) => { let s = 0; for (let k = 0; k <= n; k++) s += (k % 2 ? -1 : 1) / (2 * k + 1); return 4 * s; })).value,
            lim: num.limit((x) => Math.sin(x) / x, 0), limInf: num.limit((x) => (1 + 1 / x) ** x, Infinity), limSide: [num.limit((x) => Math.abs(x) / x, 0, '+'), num.limit((x) => Math.abs(x) / x, 0, '-'), num.limit((x) => Math.abs(x) / x, 0)], limPole: num.limit((x) => 1 / (x * x), 0), limPoleSigned: num.limit((x) => 1 / x, 0), limLog: num.limit((x) => x * Math.log(x), 0, '+'),
            lim3: num.limit('(x^2 - 4)/(x - 2)', 2), fit: num.polyfit([0, 1, 2, 3, 4], [1, 3, 11, 31, 69], 3), lstsq: num.lstsq([[1, 0], [1, 1], [1, 2]], [6, 0, 0]), lin: num.linspace(0, 1, 5),
        })`, {
        wsum: near(2, 1e-14), poly: near(8192 / 13 + 1 / 13 - 32 + 0.5 + 3, 1e-10), sin: near(2, 1e-12), str: near(2, 1e-9), gauss: near(Math.sqrt(Math.PI), 1e-10), gaussOk: true,
        rev: near(-0.5), osc: near(Math.sin(50) / 50, 1e-9), peak: near((Math.atan(70) + Math.atan(30)) * 100, 1e-8), half: near(Math.PI / 2, 1e-9),
        sing: near(2, 1e-8), sing2: near(-1, 1e-8), sing3: near(Math.PI, 1e-7), smooth: near(Math.E - 1, 1e-11),
        root: near(Math.SQRT2, 1e-14), rootStr: near(0.7390851332151607, 1e-13), noBracket: 'root:', newton: near(2.0945514815423265, 1e-12), newtonDf: near(Math.sqrt(612), 1e-12),
        roots: (g) => g.length === 3 && g.every((x, i) => Math.abs(x - (i + 1)) < 1e-9), touch: (g) => g.length === 1 && Math.abs(g[0] - 1) < 1e-5, pole: 0, many: (g) => g.length === 3 && g.every((x, i) => Math.abs(x - (i + 1)) < 1e-9),
        d1: near(Math.cos(1), 1e-10), d2: near(48, 1e-7), dexp: near(2 * Math.E, 1e-9), dabs: near(0.25, 1e-10),
        ode: near(Math.E, 1e-8), odeSteps: true, oscX: near(-1, 1e-7), oscT: 5, oscMid: near(0, 1e-7), stiff: near((2500 * Math.cos(2) + 50 * Math.sin(2)) / 2501 - 2500 / 2501 * Math.exp(-100), 1e-6), back: near(1, 1e-8),
        min: (g) => Math.abs(g.x - 2) < 1e-6 && Math.abs(g.value - 1) < 1e-10, nm: (g) => Math.abs(g[0] - 1) < 1e-4 && Math.abs(g[1] - 1) < 1e-4,
        sum: near(1.6449240668982262, 1e-13), sumArr: 2, wynn: near(Math.PI, 1e-9),
        lim: near(1, 1e-8), limInf: near(Math.E, 1e-6), limSide: (g) => g[0] === 1 && g[1] === -1 && g[2] === null, limPole: null, limPoleSigned: null, lim3: near(4, 1e-8), limLog: (g) => Math.abs(g) < 1e-3,
        fit: (g) => [1, 1, 0, 1].every((c, i) => Math.abs(g[i] - c) < 1e-8), lstsq: (g) => Math.abs(g[0] - 5) < 1e-10 && Math.abs(g[1] + 3) < 1e-10, lin: [0, 0.25, 0.5, 0.75, 1],
    });
    await table('stats and comb', `const xs = [2, 4, 4, 4, 5, 5, 7, 9];
        JSON.stringify({
            mean: stats.mean(xs), varS: stats.variance(xs), varP: stats.variance(xs, true), sd: stats.sd(xs, true), med: stats.median(xs), q: stats.quantile([1, 2, 3, 4], 0.25),
            corr: stats.corr([1, 2, 3, 4], [2, 4, 6, 8.5]), reg: stats.linreg([1, 2, 3, 4], [3, 5, 7, 9]),
            lg: stats.lgamma(10.5), erf: stats.erf(0.5), erfc: stats.erfc(3), ncdf: stats.normal.cdf(1.96), ncdf2: stats.normal.cdf(110, 100, 15), npdf: stats.normal.pdf(0), ninv: stats.normal.inv(0.975), ninvTail: stats.normal.inv(1e-10),
            t: stats.t.cdf(2.0, 10), tinv: stats.t.inv(0.975, 5), chi: Math.abs(stats.chi2.cdf(3.84, 1) - math.erf(Math.sqrt(1.92))), chiInv: stats.chi2.inv(0.95, 2), f: Math.abs(stats.f.cdf(3, 5, 10) - num.integrate((x) => Math.sqrt((5 * x) ** 5 * 10 ** 10 / (5 * x + 10) ** 15) / (x * Math.exp(stats.lgamma(2.5) + stats.lgamma(5) - stats.lgamma(7.5))), 0, 3)),
            bpmf: stats.binomial.pmf(3, 10, 0.5), bcdf: stats.binomial.cdf(3, 10, 0.5), bcdfAll: stats.binomial.cdf(10, 10, 0.3), ppmf: stats.poisson.pmf(2, 3), pcdf: stats.poisson.cdf(2, 3), gp: stats.gammaP(3, 2.5), bi: stats.betaI(2, 3, 0.4),
            perms: [...comb.permutations([1, 2, 3])].length, perm2: [...comb.permutations('abc', 2)].map((p) => p.join('')).join(), combs: [...comb.combinations([1, 2, 3, 4], 2)].map((c) => c.join('')).join(), sub: [...comb.subsets([1, 2, 3])].length,
            prod: [...comb.product([1, 2], 'ab')].map((p) => p.join('')).join(), parts: [...comb.partitions(5)].map((p) => p.join('+')).join(' '), pc: String(comb.partitionCount(200)),
            cat: String(comb.catalan(20)), der: String(comb.derangements(10)), s2: String(comb.stirling2(10, 4)), s1: String(comb.stirling1(6, 3)), bell: String(comb.bell(15)), multi: String(comb.multinomial(2, 3, 4)),
        })`, {
        mean: 5, varS: near(32 / 7), varP: 4, sd: 2, med: 4.5, q: 1.75, corr: near(10.75 / Math.sqrt(115.9375), 1e-12), reg: (g) => Math.abs(g.slope - 2) < 1e-12 && Math.abs(g.intercept - 1) < 1e-12 && Math.abs(g.r2 - 1) < 1e-12,
        lg: near(13.940625219403763, 1e-12), erf: near(0.5204998778130465, 1e-13), erfc: near(2.209049699858544e-5, 1e-11), ncdf: near(0.9750021048517795, 1e-13), ncdf2: near(0.7475074624530771, 1e-12), npdf: near(0.3989422804014327, 1e-14),
        ninv: near(1.959963984540054, 1e-12), ninvTail: near(-6.361340902404056, 1e-10), t: near(0.9633059826146299, 1e-10), tinv: near(2.570581835636314, 1e-9), chi: (g) => g < 1e-13, chiInv: near(5.991464547107979, 1e-10), f: (g) => g < 1e-9,
        bpmf: near(0.1171875, 1e-12), bcdf: near(0.171875, 1e-12), bcdfAll: 1, ppmf: near(0.22404180765538775, 1e-12), pcdf: near(0.42319008112684353, 1e-12), gp: near(0.4561868841166703, 1e-12), bi: near(0.5248, 1e-12),
        perms: 6, perm2: 'ab,ac,ba,bc,ca,cb', combs: '12,13,14,23,24,34', sub: 8, prod: '1a,1b,2a,2b', parts: '5 4+1 3+2 3+1+1 2+2+1 2+1+1+1 1+1+1+1+1', pc: '3972999029388',
        cat: '6564120420', der: '1334961', s2: '34105', s1: '225', bell: '1382958545', multi: '1260',
    });
    await table('expressions and high precision', `const H = hp(60);
        JSON.stringify({
            f: fn('x² + 3x − 1')(2), ln: fn('ln(x) + log(2, 8)')(Math.E), pi: fn('sin(π/6) + ℯ^0')(), implFn: fn('x(x+1) + sin(x)(2)')(3), implPoly: poly.toString(poly.parse('x(x+1)(x-2)')), vars: fn('a x^2 + b sin(t)').vars.join(), order: fn('x - y', ['y', 'x'])(1, 5), obj: fn('x*y')({ x: 3, y: 4 }),
            cplx: fn('sqrt(x)')(-4).toString(), sqrtSign: fn('√(16) + √2 · √2')(), deg: fn('sin(30°)')(), impl: fn('2x(x+1)')(3), nroot: fn('nroot(27, 3) + sgn(-2) + arctan(1)')(), mathLog: math.evaluate('log(8, 2)'),
            hpSqrt: H.evaluate('sqrt(2)').toString(), hpPi: H.evaluate('pi').toString().slice(0, 50), dec: new Decimal('0.1').plus('0.2').toString(), decPrec: (() => { Decimal.set({ precision: 40 }); return new Decimal(1).div(3).toString(); })(),
            frac: new Fraction(1, 3).add(new Fraction(1, 6)).toFraction(), Q: [Q('3/4').toFraction(), Q(0.125).toFraction(), Q([6n, 4n]).toFraction(), Q('-12').toFraction(), Q(10n ** 25n).toFraction()],
            deriv: math.derivative('x^3 sin(x)', 'x').toString(), simp: math.simplify('(x^2 - 1)/(x - 1)').toString(), det: math.det([[1, 2], [3, 4]]), cx: math.evaluate('(1 + 2i)(3 - i)').toString(),
            show: show([new Fraction(1, 3), 2n ** 70n, new Decimal('1.5'), math.complex(1, -1), math.matrix([[1, 2], [3, 4]]), new Map([['a', 1]]), new Set([1]), -0, NaN, null, undefined, 'q']),
        })`, {
        f: 9, ln: 4, pi: near(1.5, 1e-12), implFn: near(12 + 2 * Math.sin(3), 1e-12), implPoly: 'x^3 - x^2 - 2 x', vars: 'a,b,t,x', order: 4, obj: 12, cplx: '2i', sqrtSign: near(6, 1e-12), deg: near(0.5, 1e-12), impl: 24, nroot: near(3 - 1 + Math.PI / 4, 1e-12), mathLog: near(3, 1e-12),
        hpSqrt: '1.41421356237309504880168872420969807856967187537694807317668', hpPi: '3.141592653589793238462643383279502884197169399375', dec: '0.3', decPrec: '0.3333333333333333333333333333333333333333',
        frac: '1/2', Q: ['3/4', '1/8', '3/2', '-12', '1' + '0'.repeat(25)], deriv: '3 * x ^ 2 * sin(x) + x ^ 3 * cos(x)', simp: 'x + 1', det: -2, cx: '5 + 5i',
        show: '[1/3, 1180591620717411303424, 1.5, 1 - i, [[1, 2],\n [3, 4]], Map {"a" => 1}, Set [1], -0, NaN, null, undefined, "q"]',
    });
    await table('check', `const t = (r) => (r.ok ? 'OK ' : 'NO ') + r.text;
        JSON.stringify({
            ident: t(check.equal('sin(x)^2 + cos(x)^2', '1')), identBad: t(check.equal('sin(2x)', '2 sin(x)')).slice(0, 12), expand: t(check.equal('(a+b)^3', 'a^3 + 3a^2 b + 3a b^2 + b^3')),
            almost: t(check.equal('x^2', 'x^2 + 1e-7')).slice(0, 12), domain: t(check.equal('ln(x^2)', '2 ln(x)', { range: [0.1, 5] })), domainBad: t(check.equal('sqrt(x^2)', 'x')).slice(0, 2), cplxId: t(check.equal('sqrt(x)^2', 'x')),
            consts: t(check.equal('sqrt(2)^2', '2')), constsBad: t(check.equal('22/7', 'pi')).slice(0, 12), near: t(check.equal('exp(pi*sqrt(163))', '262537412640768744')).slice(0, 12), exact: t(check.equal(2n ** 64n, '18446744073709551616')), exactFr: t(check.equal(new Fraction(2, 4), Q('1/2'))), exactBad: t(check.equal(10n ** 20n, 10n ** 20n + 1n)).slice(0, 2),
            fnSides: t(check.equal((x) => Math.sinh(x), '(e^x - e^(-x))/2')), numConst: t(check.equal(0.1 + 0.2, 0.3)),
            roots: t(check.roots('x^2 - 5x + 6', [2, 3])), rootsBad: t(check.roots('x^2 - 5x + 6', [2, 4])).slice(0, 13), rootsEq: t(check.roots('x^2 = 2', ['sqrt(2)', '-sqrt(2)'])), rootsApprox: t(check.roots('x^2 = 2', [1.41421356])).slice(0, 2), rootsFloat: t(check.roots('x^2 - 2', [Math.SQRT2])),
            rootsCx: t(check.roots('x^2 + 1', [math.complex(0, 1)])), rootsMulti: t(check.roots('x^2 + y^2 - 25', [{ x: 3, y: 4 }, { x: '5', y: 0 }])), rootsFn: t(check.roots((x) => Math.cos(x) - x, [0.7390851332151607])), rootsNear: t(check.roots('x^3 - 2x - 5', [2.0945])).slice(0, 2), rootsDouble: t(check.roots('(x - 1)^2', [1])),
            rootsExp: t(check.roots('e^x - 2', ['ln(2)'])), rootsHuge: t(check.roots('1e30 (x - 1)', [1])), rootsHugeBad: t(check.roots('1e30 (x - 1)', ['1 + 1e-12'])).slice(0, 2),
            deriv: t(check.derivative('x^3 sin(x)', '3x^2 sin(x) + x^3 cos(x)')), derivBad: t(check.derivative('x^3', '3x')).slice(0, 2), integ: t(check.integral('1/(1+x^2)', 'arctan(x)')), integBad: t(check.integral('x', 'x^2')).slice(0, 2), integLn: t(check.integral('1/x', 'ln(x)', { range: [0.5, 4] })),
            def: t(check.definite('x^2', 0, 3, 9)), defStr: t(check.definite('e^(-x^2)', '-Infinity', 'Infinity', 'sqrt(pi)')).slice(0, 35), defBad: t(check.definite('sin(x)', 0, 'pi', 1.9)).slice(0, 2),
            sys: t(check.solves(['x + y = 3', 'x - y = 1', 'x > y', 'x^2 + y^2 <= 5'], { x: 2, y: 1 })), sysBad: t(check.solves(['x + y = 3', 'x - y = 2'], { x: 2, y: 1 })).slice(0, 18), sysFrac: t(check.solves('3x = 1', { x: Q('1/3') })),
            lim: t(check.limit('sin(x)/x', 0, 1)), limBad: t(check.limit('(1+1/x)^x', Infinity, 3)).slice(0, 2), all: t(check.all(check.equal(1, 1), true, check.roots('x-1', [1]))), allBad: t(check.all(check.equal(1, 1), check.equal(1, 2))).slice(0, 2),
        })`, {
        ident: 'OK Checked numerically at 200 points', identBad: 'NO Not equal', expand: 'OK Checked numerically at 200 points', almost: 'NO Not equal', domain: 'OK Checked numerically at 200 points', domainBad: 'NO', cplxId: 'OK Checked numerically at 200 points',
        consts: 'OK Checked to 40 digits', constsBad: 'NO Not equal', near: 'NO Not equal', exact: 'OK Checked exactly', exactFr: 'OK Checked exactly', exactBad: 'NO',
        fnSides: 'OK Checked numerically at 200 points', numConst: (g) => /^OK Checked numerically/.test(g),
        roots: 'OK Checked all 2 solutions by substitution to 30 digits', rootsBad: 'NO Not a root', rootsEq: 'OK Checked all 2 solutions by substitution to 30 digits', rootsApprox: 'OK', rootsFloat: 'OK Checked the solution by substitution',
        rootsCx: 'OK Checked the solution by substitution', rootsMulti: 'OK Checked all 2 solutions by substitution to 30 digits', rootsFn: 'OK Checked the solution by substitution', rootsNear: 'NO', rootsDouble: 'OK Checked the solution by substitution to 30 digits',
        rootsExp: 'OK Checked the solution by substitution to 30 digits', rootsHuge: 'OK Checked the solution by substitution to 30 digits', rootsHugeBad: 'NO',
        deriv: 'OK Checked the derivative numerically at 100 points', derivBad: 'NO', integ: 'OK Checked the antiderivative numerically at 100 points', integBad: 'NO', integLn: 'OK Checked the antiderivative numerically at 100 points',
        def: 'OK Checked by numerical integration (9)', defStr: 'OK Checked by numerical integration', defBad: 'NO',
        sys: 'OK Checked all 4 conditions by substitution', sysBad: 'NO Fails x - y = 2', sysFrac: 'OK Checked by substitution', lim: (g) => /^OK Checked the limit/.test(g), limBad: 'NO', all: (g) => /^OK Checked exactly; Checked the solution/.test(g), allBad: 'NO',
    });
    // Verdicts for the verify tool.
    let r = await run('check.equal("x^2-1", "(x-1)(x+1)")');
    ok('verdict from a check', r.ok && r.verdict && r.verdict.ok === true && r.verdict.text === 'Checked numerically at 200 points', r);
    r = await run('[check.equal(1, 1), check.equal(1, 2)]');
    ok('verdict from an array of checks', r.ok && r.verdict && r.verdict.ok === false, r);
    r = await run('nt.isPrime(97)');
    ok('verdict from a boolean', r.ok && r.verdict && r.verdict.ok === true && r.verdict.text === '', r);
    r = await run('42');
    ok('no verdict from a number', r.ok && r.verdict === null, r);
}

async function loop() {
    console.log('-- loop');
    const m = await import('./core-test-loop.mjs');
    await m.default({ ok, ROOT, require, spawn });
}

const t0 = Date.now();
if (which === 'sandbox' || which === 'all') await sandbox();
if (which === 'toolkit' || which === 'all') await toolkit();
if (which === 'loop' || which === 'all') await loop();
console.log(`${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s, ${process.versions.electron ? 'Electron ' + process.versions.electron + ', ' : ''}Node ${process.versions.node})`);
process.exit(fail ? 1 : 0);
