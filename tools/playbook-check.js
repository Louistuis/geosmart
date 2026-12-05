// Proves the playbook recipes in the real app.
//
//   node tools/playbook-check.js [--port 9344] [--only id,id] [--file extra.md] [--fill] [--dump out.tsv]
//
// Start the hidden test app first (README, Development) with GEOSMART_DEBUG_PORT.
// The script reads every fenced block in src/geosmart/playbooks/*.md:
//
//   ```ggb        each line goes through ggbApplet.evalCommand (the run_commands tool)
//   ```cas        each line goes through ggbApplet.evalCommandCAS (the cas tool)
//   ```api        each line is method(json, args) called on ggbApplet (the ggb_api tool)
//                 in cas and api blocks a line starting with "ggb: " is set-up run through evalCommand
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
            if (!ok) { try { changed = a.getXML() !== xml0; } catch (e) { /* ignore */ } }
            const made = a.getAllObjectNames().filter((n) => !before.has(n));
            const values = made.slice(0, 8).map((n) => { try { return a.getValueString(n); } catch (e) { return n; } });
            const undef = made.filter((n) => { try { return !a.isDefined(n); } catch (e) { return false; } });
            return { ok: ok || changed, out: values.join('; '), created: made.length, undef: undef.length, err: err.slice(0, 160) };
        }

        async function cas(expr) {
            const a = g();
            const before = new Set(a.getAllObjectNames());
            let out = '', err = '';
            try { out = a.evalCommandCAS(expr); } catch (e) { err = String(e && e.message || e).slice(0, 160); }
            // Like the cas tool: drop helper objects the CAS left behind.
            for (const n of a.getAllObjectNames()) if (!before.has(n)) { try { a.deleteObject(n); } catch (e) { /* ignore */ } }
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
            try { a.setErrorDialogsActive(false); } catch (e) { /* ignore */ }
            const out = [];
            for (const l of block.lines) {
                const t0 = Date.now();
                let r;
                try { r = l.ch === 'cas' ? await cas(l.cmd) : l.ch === 'api' ? await api(l.cmd) : await ggb(l.cmd); }
                catch (e) { r = { ok: false, out: '', err: String(e && e.message || e).slice(0, 160) }; }
                r.ms = Date.now() - t0;
                out.push(r);
            }
            return out;
        }

        window.__playbookCheck = { init, runBlock, ggb, cas, api };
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
            let ch = cur.kind;
            if (ch !== 'ggb' && /^ggb:\s/.test(cmd)) { ch = 'ggb'; cmd = cmd.replace(/^ggb:\s+/, ''); }
            cur.lines.push({ n: i + 1, ch, cmd, note, cut });
        });
        return blocks.filter((b) => b.kind);
    }

    const norm = (s) => String(s).replace(/\s+/g, '');
    function judge(block, line, r) {
        const silent = /\(silent\)/.test(line.note);
        const setup = block.kind !== 'ggb' && line.ch === 'ggb';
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

    async function main() {
        const opt = parseArgs(process.argv.slice(2));
        let files = fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(DIR, f));
        if (opt.only) files = files.filter((f) => opt.only.includes(path.basename(f, '.md')));
        files = files.concat(opt.files);
        const blocks = files.flatMap(parseFile);
        const total = blocks.reduce((n, b) => n + b.lines.length, 0);
        if (opt.list) { console.log(`${files.length} files, ${blocks.length} blocks, ${total} commands`); return; }

        const page = await connect(opt.port);
        const inst = await page.evaluate(fs.readFileSync(__filename, 'utf8'), 10000);
        if (inst.value !== 'playbook-check: page runner installed') throw new Error('could not install the page runner: ' + JSON.stringify(inst));
        const ready = await page.evaluate('window.__playbookCheck.init()', 60000);
        console.log('app: ' + (ready.value || JSON.stringify(ready)));

        const rows = []; const count = { PASS: 0, FAIL: 0, TRAP: 0, SILENT: 0 };
        const fills = new Map(); // file -> [{ n, text }]
        let dead = 0;
        for (const b of blocks) {
            let res;
            if (dead >= 2) res = { timeout: true };
            else res = await page.evaluate(`window.__playbookCheck.runBlock(${JSON.stringify({ lines: b.lines.map((l) => ({ ch: l.ch, cmd: l.cmd })) })})`, 15000 + 2500 * b.lines.length);
            if (res.timeout) dead++; else dead = 0;
            b.lines.forEach((l, i) => {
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
