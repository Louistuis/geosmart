// Proves the playbook recipes in the real app.
//
//   node tools/playbook-check.js [--port 9344] [--only id,id] [--file extra.md] [--fill] [--dump out.tsv]
//   node tools/playbook-check.js --names     with the app started in Norwegian (LANG=nb_NO.UTF-8): checks every
//                                            "Løs = Solve" pair in norway.md against GeoGebra's own translation
//
// Start the hidden test app first (README, Development) with GEOSMART_DEBUG_PORT.
// The script reads every fenced block in src/geosmart/playbooks/*.md:
//
//   ```ggb        each line goes through ggbApplet.evalCommand (the run_commands tool)
//   ```cas        each line goes through ggbApplet.evalCommandCAS (the cas tool)
//   ```api        each line is method(json, args) called on ggbApplet (the ggb_api tool)
//                 in any block a line starting with "ggb: " is set-up run through evalCommand
//                 (in trap blocks set-up lines must succeed like normal lines)
//                 "wait: 1500" in any block pauses that long (ms, at most 5000) and is not counted
//   ```ggb-trap   every line must FAIL (rejected, or the result is undefined)
//   ```cas-trap   every line must return ? or nothing
//
// A line is "command  → note". The note is free text, except:
//   "= text"   the result must equal text (spaces ignored). ggb: value strings of the
//              objects the line created, joined with "; ". cas / api: the returned value.
//   "="        placeholder: --fill writes the real result into the file
//   "(silent)" anywhere: the command changes nothing GeoGebra can report (evalCommand
//              false, same XML), so it is counted as unverified instead of failed
// Every block runs on a fresh construction.
//
// The same file is the page-side runner: `node tools/cdp.mjs 9344 @tools/playbook-check.js`
// installs window.__playbookCheck in the page (this script does that by itself).
(function () {
    'use strict';
    const IN_PAGE = typeof window !== 'undefined' && typeof document !== 'undefined';

    // ---------- page side ----------
    function installPageRunner() {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const g = () => window.ggbApplet;
        const str = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (e) { return String(v); } };
        let warmed = false;

        async function init() {
            for (let i = 0; i < 100 && !(g() && typeof g().evalCommand === 'function'); i++) await sleep(200);
            if (!g()) return 'no ggbApplet';
            try { g().setErrorDialogsActive(false); } catch (e) { /* ignore */ }
            // Scripting commands load lazily: Pan(0,0) until it stops throwing.
            for (let i = 0; i < 40; i++) {
                try { g().evalCommand('Pan(0,0)'); break; }
                catch (e) { if (!/not loaded yet/i.test(String(e && e.message || e))) break; await sleep(250); }
            }
            // The CAS loads lazily too.
            let cas = '';
            for (let i = 0; i < 80; i++) { try { cas = g().evalCommandCAS('1+1'); } catch (e) { cas = ''; } if (cas === '2') break; await sleep(250); }
            warmed = true;
            return 'ready, cas ' + (cas === '2' ? 'ok' : 'NOT READY (' + cas + ')') + ', ' + g().getAllObjectNames().length + ' objects';
        }

        async function ggb(cmd) {
            const a = g();
            const before = new Set(a.getAllObjectNames());
            let xml0 = ''; try { xml0 = a.getXML(); } catch (e) { /* ignore */ }
            let ok = false, err = '';
            for (let attempt = 0; attempt < 12; attempt++) {
                try { ok = a.evalCommand(cmd) === true; err = ''; break; }
                catch (e) {
                    ok = false; err = String(e && e.message || e);
                    if (!/not loaded yet/i.test(err)) break;
                    await sleep(250);
                }
            }
            let changed = false;
            try { changed = a.getXML() !== xml0; } catch (e) { /* ignore */ }
            // View commands (ZoomIn(2, P), SetViewDirection, 3D ZoomIn) animate: look again a moment later.
            if (!ok && !changed && !err && /^\s*(ZoomIn|ZoomOut|SetViewDirection|Pan|CenterView)\(/.test(cmd)) {
                await sleep(1200); try { changed = a.getXML() !== xml0; } catch (e) { /* ignore */ }
            }
            const made = a.getAllObjectNames().filter((n) => !before.has(n));
            const values = made.slice(0, 8).map((n) => { try { return a.getValueString(n); } catch (e) { return n; } });
            const undef = made.filter((n) => { try { return !a.isDefined(n); } catch (e) { return false; } });
            // evalCommand answers true only for definitions. True with nothing made and no existing
            // label redefined did nothing (InflectionPoint(sin(x)) leaves only an empty command in
            // the XML): count it as no effect. False is success when the construction changed
            // (scripting commands such as SetColor).
            const label = (/^\s*([^\s=:(),]+)\s*(?:\([^)]*\))?\s*(?::|=(?!=))/.exec(cmd) || [])[1];
            const redefined = !!label && made.length === 0 && (() => { try { return a.exists(label); } catch (e) { return false; } })();
            return { ok: ok ? made.length > 0 || redefined : changed, out: values.join('; '), created: made.length, undef: undef.length, err: err.slice(0, 160) };
        }

        async function cas(expr) {
            const a = g();
            const before = new Set(a.getAllObjectNames());
            let out = '', err = '';
            try { out = a.evalCommandCAS(expr); } catch (e) { err = String(e && e.message || e).slice(0, 160); }
            // Like the cas tool: drop helper objects the CAS left behind, but keep its hidden
            // constants (c_{1}, c_{2} from integrals and ODEs, k_{1} from trig equations).
            // Deleting them makes every later CAS answer in the same construction print
            // 1.00000000000000 or 0.00000000000000 where c_{1} or k_{1} belongs.
            for (const n of a.getAllObjectNames()) {
                if (before.has(n) || /^[ck]_\{?\d+\}?$/.test(n)) continue;
                try { a.deleteObject(n); } catch (e) { /* ignore */ }
            }
            out = out == null ? '' : String(out);
            return { ok: out !== '' && out !== '?', out, err };
        }

        async function api(line) {
            const a = g();
            const m = /^([A-Za-z0-9_]+)\((.*)\)$/.exec(line.trim());
            if (!m) return { ok: false, out: '', err: 'not method(args)' };
            if (typeof a[m[1]] !== 'function') return { ok: false, out: '', err: 'no such method' };
            let args;
            try { args = JSON.parse('[' + m[2] + ']'); } catch (e) { return { ok: false, out: '', err: 'arguments are not JSON' }; }
            try {
                let out = a[m[1]](...args);
                if (out && typeof out.then === 'function') out = await out;
                let s = out === undefined ? '' : str(out);
                if (s.length > 300) s = s.slice(0, 300) + '…';
                return { ok: true, out: s, err: '' };
            } catch (e) { return { ok: false, out: '', err: String(e && e.message || e).slice(0, 160) }; }
        }

        // block: { lines: [{ ch: 'ggb' | 'cas' | 'api', cmd }] }
        async function runBlock(block) {
            if (!warmed) await init();
            const a = g();
            try { a.newConstruction(); } catch (e) { for (const n of a.getAllObjectNames()) { try { a.deleteObject(n); } catch (e2) { /* ignore */ } } }
            await sleep(250); // let the new construction settle (views update after it)
            try { a.setErrorDialogsActive(false); } catch (e) { /* ignore */ }
            const out = [];
            for (const l of block.lines) {
                const t0 = Date.now();
                let r;
                try { r = l.ch === 'wait' ? (await sleep(Math.min(5000, +l.cmd || 0)), { ok: true, out: '' }) : l.ch === 'cas' ? await cas(l.cmd) : l.ch === 'api' ? await api(l.cmd) : await ggb(l.cmd); }
                catch (e) { r = { ok: false, out: '', err: String(e && e.message || e).slice(0, 160) }; }
                r.ms = Date.now() - t0;
                out.push(r);
            }
            return out;
        }

        // Norwegian (or other) command names. Run with the app in that language
        // (LANG=nb_NO.UTF-8). pairs: [[local, english]]; samples: { english: [kind, line] };
        // notNames: local names that must not exist. A pair is confirmed by GeoGebra's own
        // command table in the page (__GGB__keysVar[lang].command), by the name GeoGebra shows
        // for an object made with the English command (getCommandString(name, true)), or by
        // the cas tool giving the same answer for both names.
        async function names(pairs, samples, notNames) {
            if (!warmed) await init();
            const a = g();
            const lang = (/[?&]lang=([a-z]+)/i.exec(location.search) || [])[1] || 'nb';
            const table = ((window.__GGB__keysVar || {})[lang] || {}).command || {};
            const INTERNAL = { TaylorPolynomial: 'TaylorSeries', InflectionPoint: 'TurningPoint', FitLine: 'FitLineY', BinomialCoefficient: 'Binomial', PerpendicularLine: 'OrthogonalLine' };
            const setup = ['f(x) = x^3 - 3x', 'g(x) = x', 'h(x) = 1 / (x - 1)', 'pts = {(1, 2.1), (2, 3.9), (3, 6.2), (4, 7.8), (5, 10.1), (6, 11), (7, 11.5)}',
                'A = (1, 0, 0)', 'B = (0, 1, 0)', 'C = (0, 0, 1)', 'P = (1, 2)', 'Q = (4, 6)', 'R = (0, 3)', 'data = {2, 4, 4, 5, 7, 9, 11}'];
            const fresh = async () => { a.newConstruction(); for (const l of setup) await ggb(l); };
            const swap = (line, en, local) => line.replace(new RegExp('\\b' + en + '\\(', 'g'), local + '(');
            const out = [];
            for (const [local, en] of pairs) {
                const s = samples[en];
                const r = { local, en, ok: false, by: [], why: '' };
                const t = table[INTERNAL[en] || en] || '';
                if (t === local) r.by.push('table');
                if (s && s[0] === 'ggb') {
                    await fresh();
                    const before = new Set(a.getAllObjectNames());
                    await ggb('t1 = ' + s[1]);
                    const made = a.getAllObjectNames().filter((n) => !before.has(n));
                    const n = made.find((x) => /^t1/.test(x)) || made[0];
                    let shown = '';
                    try { shown = n ? a.getCommandString(n, true) : ''; } catch (e) { /* ignore */ }
                    const m = /^([^\s(]+)\(/.exec(shown);
                    if (m && m[1] === local) r.by.push('shown');
                    // run_commands (evalCommand) must reject the local name when it differs
                    if (local !== en) { await fresh(); r.rejected = !(await ggb('t2 = ' + swap(s[1], en, local))).ok; }
                    if (!r.by.length) r.why = 'table ' + (t || '-') + ', shown ' + (m ? m[1] : '-');
                } else if (s) {
                    const want = (await cas(s[1])).out;
                    const got = (await cas(swap(s[1], en, local))).out;
                    if (got !== '' && got !== '?' && got === want) r.by.push('cas');
                    if (!r.by.length) r.why = 'table ' + (t || '-') + ', cas ' + got.slice(0, 30);
                } else if (!r.by.length) r.why = 'table ' + (t || '-') + ', no sample';
                r.ok = r.by.length > 0;
                out.push(r);
            }
            const values = new Set(Object.values(table));
            for (const w of notNames) out.push({ local: w, en: '(none)', ok: Object.keys(table).length > 0 && !values.has(w), by: ['not in table'], why: values.has(w) ? 'it IS a GeoGebra name' : 'no table' });
            return { lang, tableSize: Object.keys(table).length, rows: out };
        }

        window.__playbookCheck = { init, runBlock, ggb, cas, api, names };
        return 'playbook-check: page runner installed';
    }

    if (IN_PAGE) return installPageRunner();

    // ---------- node side ----------
    const fs = require('fs');
    const path = require('path');
    const ROOT = path.join(__dirname, '..');
    const DIR = path.join(ROOT, 'src', 'geosmart', 'playbooks');
    const KINDS = { ggb: ['ggb', false], cas: ['cas', false], api: ['api', false], 'ggb-trap': ['ggb', true], 'cas-trap': ['cas', true] };

    function parseArgs(argv) {
        const o = { port: 9344, only: null, files: [], fill: false, dump: null, list: false };
        for (let i = 0; i < argv.length; i++) {
            const a = argv[i];
            if (a === '--port') o.port = +argv[++i];
            else if (a === '--only') o.only = argv[++i].split(',');
            else if (a === '--file') o.files.push(path.resolve(argv[++i]));
            else if (a === '--fill') o.fill = true;
            else if (a === '--dump') o.dump = path.resolve(argv[++i]);
            else if (a === '--list') o.list = true;
            else if (a === '--names') o.names = true;
            else if (/^\d+$/.test(a)) o.port = +a;
        }
        return o;
    }

    // -> [{ file, kind, trap, lines: [{ n, ch, cmd, note, raw }] }]
    function parseFile(file) {
        const text = fs.readFileSync(file, 'utf8').split('\n');
        const blocks = [];
        let cur = null;
        text.forEach((raw, i) => {
            const fence = /^```\s*([a-z-]*)\s*$/.exec(raw);
            if (fence) {
                if (cur) { if (cur.lines.length) blocks.push(cur); cur = null; }
                else if (KINDS[fence[1]]) cur = { file, kind: KINDS[fence[1]][0], trap: KINDS[fence[1]][1], lines: [] };
                else cur = { file, kind: null, lines: [] };
                return;
            }
            if (!cur || !cur.kind || !raw.trim()) return;
            const cut = raw.search(/\s+→/);
            let cmd = (cut < 0 ? raw : raw.slice(0, cut)).trim();
            const note = cut < 0 ? '' : raw.slice(cut).replace(/^\s+→\s*/, '').trim();
            let ch = cur.kind, setup = false;
            if (/^ggb:\s/.test(cmd)) { ch = 'ggb'; setup = true; cmd = cmd.replace(/^ggb:\s+/, ''); }
            else if (/^wait:\s*\d+$/.test(cmd)) { ch = 'wait'; cmd = cmd.replace(/^wait:\s*/, ''); }
            cur.lines.push({ n: i + 1, ch, cmd, note, cut, setup });
        });
        return blocks.filter((b) => b.kind);
    }

    const norm = (s) => String(s).replace(/\s+/g, '');
    function judge(block, line, r) {
        const silent = /\(silent\)/.test(line.note);
        const setup = line.setup;
        if (r.timeout) return { status: 'FAIL', why: 'timeout' };
        if (block.trap && !setup) {
            const failed = !r.ok || r.undef > 0 || /^\?$|= \?$|^\{\?\}$/.test(r.out.trim()) || /(^|; )[^;]*= \?($|;)/.test(r.out);
            return failed ? { status: 'TRAP', why: '' } : { status: 'FAIL', why: 'expected to fail, got: ' + (r.out || 'ok') };
        }
        if (!r.ok) {
            if (silent && !r.err) return { status: 'SILENT', why: '' };
            return { status: 'FAIL', why: r.err || (line.ch === 'cas' ? 'CAS returned ' + (r.out || 'nothing') : 'no effect') };
        }
        if (r.undef > 0) return { status: 'FAIL', why: 'undefined result: ' + r.out };
        if (/^=\s*\S/.test(line.note)) {
            const want = line.note.replace(/^=\s*/, '');
            if (norm(want) !== norm(r.out)) return { status: 'FAIL', why: 'got: ' + r.out };
        } else if (/^=\??$/.test(line.note)) return { status: 'PASS', why: '', fill: r.out };
        return { status: 'PASS', why: '' };
    }

    async function connect(port) {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        const t = targets.find((x) => x.type === 'page' && /html\//.test(x.url)) || targets.find((x) => x.type === 'page');
        if (!t) throw new Error('no page target on port ' + port);
        const ws = new WebSocket(t.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cannot open the DevTools socket')); });
        let id = 0; const pending = new Map();
        ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
        const evaluate = (expression, ms) => new Promise((resolve) => {
            const i = ++id;
            const timer = setTimeout(() => { pending.delete(i); resolve({ timeout: true }); }, ms);
            pending.set(i, (d) => {
                clearTimeout(timer);
                if (d.error || (d.result && d.result.exceptionDetails)) resolve({ error: JSON.stringify(d.error || d.result.exceptionDetails).slice(0, 400) });
                else resolve({ value: d.result.result.value });
            });
            ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
        });
        return { evaluate, close: () => ws.close() };
    }

    // English command -> a sample that makes an object (ggb) or a CAS answer (cas), for --names.
    const NAME_SAMPLES = {
        Solve: ['ggb', 'Solve(x^2 = 4)'], NSolve: ['ggb', 'NSolve(x^2 = 2)'], Solutions: ['ggb', 'Solutions(x^2 = 4)'], NSolutions: ['cas', 'NSolutions(cos(x) = x, x = 1)'],
        CSolve: ['cas', 'CSolve(x^2 + 1 = 0)'], Factor: ['ggb', 'Factor(x^2 - 1)'], Expand: ['ggb', 'Expand((x + 1)^2)'], Simplify: ['ggb', 'Simplify(x + x)'],
        Substitute: ['cas', 'Substitute(x^2 + y, x, 3)'], Assume: ['cas', 'Assume(x > 0, Simplify(sqrt(x^2)))'], Numeric: ['cas', 'Numeric(pi, 5)'],
        PartialFractions: ['cas', 'PartialFractions(1 / (x^2 - 1))'], CompleteSquare: ['ggb', 'CompleteSquare(x^2 - 2x)'], If: ['ggb', 'If(1 < 2, 5, 6)'],
        Sequence: ['ggb', 'Sequence(k, k, 1, 3)'], Sum: ['ggb', 'Sum({1, 2, 3})'], Derivative: ['ggb', 'Derivative(f)'], Integral: ['ggb', 'Integral(f, 0, 1)'],
        IntegralBetween: ['ggb', 'IntegralBetween(f, g, 0, 1)'], Limit: ['ggb', 'Limit(sin(x) / x, 0)'], LimitAbove: ['cas', 'LimitAbove(1 / x, 0)'], LimitBelow: ['cas', 'LimitBelow(1 / x, 0)'],
        TaylorPolynomial: ['ggb', 'TaylorPolynomial(sin(x), 0, 3)'], ImplicitDerivative: ['cas', 'ImplicitDerivative(x^2 + y^2 - 25)'], SolveODE: ['ggb', 'SolveODE(x y, (0, 1))'],
        SlopeField: ['ggb', 'SlopeField(x y)'], Extremum: ['ggb', 'Extremum(f)'], InflectionPoint: ['ggb', 'InflectionPoint(f)'], Root: ['ggb', 'Root(f)'], Roots: ['ggb', 'Roots(f, -3, 3)'],
        Intersect: ['ggb', 'Intersect(f, g)'], Asymptote: ['ggb', 'Asymptote(h)'], Tangent: ['ggb', 'Tangent(1, f)'], Max: ['ggb', 'Max(f, -2, 0)'], Min: ['ggb', 'Min(f, 0, 2)'],
        FitLine: ['ggb', 'FitLine(pts)'], FitPoly: ['ggb', 'FitPoly(pts, 2)'], FitGrowth: ['ggb', 'FitGrowth(pts)'], FitExp: ['ggb', 'FitExp(pts)'], FitPow: ['ggb', 'FitPow(pts)'],
        FitLog: ['ggb', 'FitLog(pts)'], FitLogistic: ['ggb', 'FitLogistic(pts)'], FitSin: ['ggb', 'FitSin(pts)'], RSquare: ['ggb', 'RSquare(pts, FitLine(pts))'],
        BinomialDist: ['ggb', 'BinomialDist(10, 0.5, 3, false)'], Normal: ['ggb', 'Normal(0, 1, 1)'], InverseNormal: ['ggb', 'InverseNormal(0, 1, 0.9)'], InverseBinomial: ['ggb', 'InverseBinomial(10, 0.5, 0.9)'],
        HyperGeometric: ['ggb', 'HyperGeometric(20, 6, 5, 2, false)'], Poisson: ['ggb', 'Poisson(3, 2, false)'], BinomialCoefficient: ['cas', 'BinomialCoefficient(5, 2)'],
        Mean: ['ggb', 'Mean(data)'], Median: ['ggb', 'Median(data)'], SD: ['ggb', 'SD(data)'], SampleSD: ['ggb', 'SampleSD(data)'], ZMeanTest: ['ggb', 'ZMeanTest(52, 8, 40, 50, ">")'],
        ZProportionTest: ['ggb', 'ZProportionTest(0.56, 200, 0.5, ">")'], ZMeanEstimate: ['ggb', 'ZMeanEstimate(52, 8, 40, 0.95)'], ZProportionEstimate: ['ggb', 'ZProportionEstimate(0.56, 200, 0.95)'],
        TTest: ['ggb', 'TTest(data, 5, "≠")'], Vector: ['ggb', 'Vector(A, B)'], Cross: ['cas', 'Cross((1, 2, 3), (4, 5, 6))'], Dot: ['ggb', 'Dot(Vector(A), Vector(B))'],
        Line: ['ggb', 'Line(A, B)'], PerpendicularLine: ['ggb', 'PerpendicularLine(P, Line(Q, R))'], Plane: ['ggb', 'Plane(A, B, C)'], Sphere: ['ggb', 'Sphere(A, 2)'],
        Distance: ['ggb', 'Distance(P, Q)'], Angle: ['ggb', 'Angle(P, R, Q)'], Midpoint: ['ggb', 'Midpoint(P, Q)'], Circle: ['ggb', 'Circle(P, 2)'], Polygon: ['ggb', 'Polygon(P, Q, R)'],
        Point: ['ggb', 'Point(Circle(P, 2))'], Length: ['ggb', 'Length(Vector(P))'], Eigenvalues: ['cas', 'Eigenvalues({{2, 1}, {1, 2}})'],
        Slider: ['ggb', 'Slider(0, 5, 1)'], Function: ['ggb', 'Function(f, 0, 2)'], Checkbox: ['ggb', 'Checkbox()'], Button: ['ggb', 'Button("Ok")'],
    };
    // "- Topic: Løs = Solve, NLøs = NSolve, ..." lines under "## Norwegian command names" in norway.md,
    // and "- Not GeoGebra names: a, b." for names that must not exist.
    function namePairs() {
        const text = fs.readFileSync(path.join(DIR, 'norway.md'), 'utf8');
        const sec = (/## Norwegian command names\n([\s\S]*?)\n## /.exec(text) || [])[1] || '';
        const pairs = [], not = [];
        for (const line of sec.split('\n').filter((l) => l.startsWith('- '))) {
            if (/^- Not GeoGebra names:/.test(line)) { not.push(...line.replace(/^- Not GeoGebra names:/, '').replace(/\.$/, '').split(',').map((w) => w.trim()).filter(Boolean)); continue; }
            for (const m of line.matchAll(/([^\s,=:()]+) = ([A-Za-z]+)/g)) pairs.push([m[1], m[2]]);
        }
        return { pairs, not };
    }

    async function checkNames(page) {
        const { pairs, not } = namePairs();
        const res = await page.evaluate(`window.__playbookCheck.names(${JSON.stringify(pairs)}, ${JSON.stringify(NAME_SAMPLES)}, ${JSON.stringify(not)})`, 30000 + 1500 * pairs.length);
        if (!res.value) throw new Error('names check failed: ' + JSON.stringify(res).slice(0, 300));
        const rows = res.value.rows;
        console.log(`language ${res.value.lang}, GeoGebra command table: ${res.value.tableSize} entries`);
        let bad = 0;
        for (const r of rows) {
            if (!r.ok) bad++;
            if (!r.ok || r.rejected === false) console.log(`${r.ok ? 'ok  ' : 'BAD '} ${r.local} = ${r.en}: ${r.why}${r.rejected === false ? ' (run_commands ACCEPTED the local name)' : ''}`);
        }
        const count = (k) => rows.filter((r) => r.by.includes(k)).length;
        const tested = rows.filter((r) => r.rejected !== undefined);
        console.log(`\n${rows.length} names: ${rows.length - bad} confirmed, ${bad} wrong (by GeoGebra's command table ${count('table')}, by the shown definition ${count('shown')}, by the cas tool ${count('cas')}, absent as they should be ${count('not in table')})`);
        console.log(`run_commands rejected ${tested.filter((r) => r.rejected).length} of ${tested.length} Norwegian names it was given`);
        process.exitCode = bad ? 1 : 0;
    }

    async function main() {
        const opt = parseArgs(process.argv.slice(2));
        let files = fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(DIR, f));
        if (opt.only) files = files.filter((f) => opt.only.includes(path.basename(f, '.md')));
        files = files.concat(opt.files);
        const blocks = files.flatMap(parseFile);
        const total = blocks.reduce((n, b) => n + b.lines.filter((l) => l.ch !== 'wait').length, 0);
        if (opt.list) { console.log(`${files.length} files, ${blocks.length} blocks, ${total} commands`); return; }

        const page = await connect(opt.port);
        const inst = await page.evaluate(fs.readFileSync(__filename, 'utf8'), 10000);
        if (inst.value !== 'playbook-check: page runner installed') throw new Error('could not install the page runner: ' + JSON.stringify(inst));
        const ready = await page.evaluate('window.__playbookCheck.init()', 60000);
        console.log('app: ' + (ready.value || JSON.stringify(ready)));
        if (opt.names) { await checkNames(page); page.close(); return; }

        const rows = []; const count = { PASS: 0, FAIL: 0, TRAP: 0, SILENT: 0 };
        const fills = new Map(); // file -> [{ n, text }]
        let dead = 0;
        for (const b of blocks) {
            let res;
            if (dead >= 2) res = { timeout: true };
            else res = await page.evaluate(`window.__playbookCheck.runBlock(${JSON.stringify({ lines: b.lines.map((l) => ({ ch: l.ch, cmd: l.cmd })) })})`, 15000 + 2500 * b.lines.length + b.lines.reduce((n, l) => n + (l.ch === 'wait' ? Math.min(5000, +l.cmd || 0) : 0), 0));
            if (res.timeout) dead++; else dead = 0;
            b.lines.forEach((l, i) => {
                if (l.ch === 'wait') return;
                const r = res.value ? res.value[i] : { ok: false, out: '', undef: 0, timeout: !!res.timeout, err: res.error || '' };
                const j = judge(b, l, r);
                count[j.status]++;
                rows.push({ file: path.basename(b.file), n: l.n, ch: l.ch + (b.trap ? '-trap' : ''), cmd: l.cmd, status: j.status, why: j.why, out: r.out || '', ms: r.ms || 0 });
                if (j.fill !== undefined) { if (!fills.has(b.file)) fills.set(b.file, []); fills.get(b.file).push({ n: l.n, cut: l.cut, text: j.fill }); }
            });
        }
        page.close();

        if (opt.dump) fs.writeFileSync(opt.dump, rows.map((r) => [r.file + ':' + r.n, r.ch, r.status, r.ms + 'ms', r.cmd, r.out, r.why].join('\t')).join('\n') + '\n');
        if (opt.fill) {
            let filled = 0;
            for (const [file, list] of fills) {
                const text = fs.readFileSync(file, 'utf8').split('\n');
                for (const f of list) {
                    if (!f.text || f.text.length > 110 || /\n/.test(f.text)) continue;
                    text[f.n - 1] = text[f.n - 1].slice(0, f.cut) + '  → = ' + f.text;
                    filled++;
                }
                fs.writeFileSync(file, text.join('\n'));
            }
            console.log(`filled ${filled} placeholders`);
        }

        const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
        const bad = rows.filter((r) => r.status === 'FAIL');
        if (bad.length) {
            console.log('\nFAILURES');
            for (const r of bad) console.log(`${(r.file + ':' + r.n).padEnd(30)} ${r.ch.padEnd(8)} ${cut(r.cmd, 70).padEnd(70)}  ${cut(r.why, 90)}`);
        }
        const quiet = rows.filter((r) => r.status === 'SILENT');
        if (quiet.length) {
            console.log('\nUNVERIFIED (silent commands: evalCommand false and no XML change)');
            for (const r of quiet) console.log(`${(r.file + ':' + r.n).padEnd(30)} ${cut(r.cmd, 90)}`);
        }
        const open = [...fills.values()].flat().length;
        console.log(`\n${total} commands in ${blocks.length} blocks: ${count.PASS} passed, ${count.TRAP} traps confirmed, ${count.SILENT} unverified, ${count.FAIL} failed` + (open && !opt.fill ? `, ${open} placeholders not filled` : ''));
        process.exitCode = count.FAIL ? 1 : 0;
    }

    main().catch((e) => { console.error('playbook-check: ' + (e && e.message || e)); process.exit(2); });
})();
