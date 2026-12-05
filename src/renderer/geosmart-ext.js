// Extension tools and AI-oriented GeoGebra features (page side).
// Each tool: async (input) => ({ ok, result, summary, edited?, image?, error? }).
// The schemas live in src/geosmart/ext-tools.js. See docs/harness-contract.md.
//
// Three ideas run through this file:
// 1. Scratch work. Read tools may create helper objects to let GeoGebra do the
//    maths (roots, fits, proofs, samples). They are deleted before the tool
//    returns and the construction XML is compared, so "read" stays read.
// 2. Real errors. GeoGebra only says true or false to the API. Its real
//    message ("Illegal number of arguments ... Syntax: ...") goes to the
//    console, so commands run with the console watched.
// 3. The user is part of the loop. Listeners keep a log of what the user
//    selects, adds, moves and deletes; the AI can read it, wait for it, and
//    point at objects on the canvas.
(function () {
    'use strict';
    if (window.GeoSmartExt && window.GeoSmartExt.loaded) return;
    const Ext = window.GeoSmartExt = { tools: {}, loaded: true };
    const T = Ext.tools;

    // ---------- small helpers ----------
    const api = () => window.ggbApplet;
    const ready = () => { const g = api(); return !!(g && g.getXML && g.evalCommandGetLabels && g.getAllObjectNames); };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const LANG = (new URLSearchParams(location.search).get('lang') || navigator.language || 'en').replace('_', '-');
    const NB = /^(nb|nn|no)\b/i.test(LANG);
    const TXT = NB ? { skip: 'Hopp over', waiting: 'Venter på deg' } : { skip: 'Skip', waiting: 'Waiting for you' };
    const short = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    const cut = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + ` …[cut ${s.length - n} chars]` : s; };
    const safe = (fn, dflt) => { try { const v = fn(); return v === undefined ? dflt : v; } catch (e) { return dflt; } };
    const num = (v) => (typeof v === 'number' && isFinite(v) ? +v.toPrecision(12) : null);
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    // Numbers inside commands: GeoGebra reads "1e-7" as 1*e-7, so never use exponent form.
    const N = (v) => {
        let s = String(+v);
        if (/e/i.test(s)) { const [m, k] = s.toLowerCase().split('e'); s = `${m}*10^(${+k})`; return `(${s})`; }
        return v < 0 ? `(${s})` : s;
    };
    // Trailing zeros from 13 significant figures: 2.000000000000 -> 2
    const tidy = (s) => String(s).replace(/(\.\d*?[1-9])0{3,}(?!\d)/g, '$1').replace(/\.0{3,}(?!\d)/g, '');
    const OUT_MAX = 14000;
    const MAX_EXPR = 2000;

    class ToolError extends Error {}
    const fail = (m) => { throw new ToolError(m); };
    const bad = (m) => ({ ok: false, error: m, summary: short(m, 78) });

    // Strict input reading. Core checks the schema first; this guards direct calls and nested fields.
    function arg(input, key, type, o) {
        o = o || {};
        const v = input[key];
        if (v === undefined || v === null) {
            if (o.req) fail(`"${key}" is required.`);
            return o.def;
        }
        switch (type) {
            case 'string':
                if (typeof v !== 'string') fail(`"${key}" must be a string.`);
                if (!o.empty && !v.trim()) fail(`"${key}" must not be empty.`);
                if (v.length > (o.max || MAX_EXPR)) fail(`"${key}" is too long (max ${o.max || MAX_EXPR} characters).`);
                return v;
            case 'number':
            case 'int':
                if (typeof v !== 'number' || !isFinite(v)) fail(`"${key}" must be a finite number.`);
                if (type === 'int' && !Number.isInteger(v)) fail(`"${key}" must be a whole number.`);
                if (o.min != null && v < o.min) fail(`"${key}" must be at least ${o.min}.`);
                if (o.max != null && v > o.max) fail(`"${key}" must be at most ${o.max}.`);
                return v;
            case 'bool':
                if (typeof v !== 'boolean') fail(`"${key}" must be true or false.`);
                return v;
            case 'enum':
                if (!o.of.includes(v)) fail(`"${key}" must be one of: ${o.of.join(', ')}.`);
                return v;
            case 'strings':
                if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x.trim())) fail(`"${key}" must be an array of non-empty strings.`);
                if (v.length < (o.min || 0)) fail(`"${key}" needs at least ${o.min} item${o.min === 1 ? '' : 's'}.`);
                if (v.length > (o.max || 100)) fail(`"${key}" has more than ${o.max || 100} items; split the call.`);
                for (const x of v) if (x.length > (o.each || MAX_EXPR)) fail(`An item of "${key}" is longer than ${o.each || MAX_EXPR} characters.`);
                return v;
            case 'object':
                if (typeof v !== 'object' || Array.isArray(v)) fail(`"${key}" must be an object.`);
                return v;
            default: return v;
        }
    }
    function noExtra(input, allowed) {
        for (const k of Object.keys(input)) if (!allowed.includes(k)) fail(`Unknown field "${k}". Allowed: ${allowed.join(', ')}.`);
    }

    // Registers a tool with the shared guards: applet ready, error dialogs off,
    // friendly errors, summary under 80 characters, output under OUT_MAX.
    // Core runs read calls of one step in parallel. Tools that pause (lazy
    // module loading, CAS warm-up) would then interleave and one scratch() could
    // delete the other's helpers, so tool bodies run one at a time. Tools in
    // OWN_LOCK take the lock themselves around their GeoGebra work (wait_for_user
    // must not hold it while it waits for the user).
    let chain = Promise.resolve();
    const exclusive = (fn) => { const p = chain.then(fn, fn); chain = p.then(() => {}, () => {}); return p; };
    const OWN_LOCK = new Set(['wait_for_user']);
    function def(name, fn) {
        T[name] = async (input) => {
            if (!ready()) return bad('GeoGebra is still loading. Try again in a moment.');
            input = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
            try {
                try { api().setErrorDialogsActive(false); } catch (e) { /* ignore */ }
                const r = OWN_LOCK.has(name) ? await fn(input) : await exclusive(() => fn(input));
                if (r && typeof r.summary === 'string') r.summary = short(r.summary, 79);
                if (r && r.ok && r.result !== undefined && typeof r.result !== 'string') {
                    const s = JSON.stringify(r.result);
                    if (s.length > OUT_MAX) r.result = s.slice(0, OUT_MAX) + ` …[cut ${s.length - OUT_MAX} chars: ask for less (offset/limit, fewer items)]`;
                } else if (r && typeof r.result === 'string' && r.result.length > OUT_MAX) r.result = cut(r.result, OUT_MAX);
                return r;
            } catch (e) {
                if (e instanceof ToolError) return bad(e.message);
                return bad(`${name} failed inside GeoGebra: ${short(e && e.message || e, 300)}`);
            }
        };
    }

    // ---------- running commands with real error messages ----------
    function cleanErr(s) {
        return toEnglish(String(s).split(/\n\s+at /)[0].replace(/^(Uncaught )?Error:\s*/, '').replace(/^Class\$S\d+:\s*/, '').replace(/\n{2,}/g, '\n').trim());
    }
    // GeoGebra writes its messages in the user's language (Norwegian for most
    // GeoSmart users), with localized command names in the syntax help, while
    // the API only accepts English names. Translate the message back with the
    // language tables GeoGebra itself has loaded in this page.
    const EN_ERR = { UnknownCommand: 'Unknown command', IllegalArgumentNumber: 'Illegal number of arguments', IllegalArgument: 'Illegal argument', UndefinedVariable: 'Undefined variable' };
    let langMaps = null;
    function maps() {
        if (langMaps) return langMaps;
        const K = window.__GGB__keysVar;
        const code = K && [LANG, LANG.replace('-', '_'), LANG.split('-')[0]].find((c) => K[c] && K[c].command);
        if (!code || /^en/i.test(code)) return (langMaps = { phrases: [], commands: new Map() });
        const menu = K[code].menu || {}, phrases = [], commands = new Map();
        for (const [k, v] of Object.entries(menu)) {
            if (typeof v !== 'string' || !/^Error\./.test(k)) continue;
            const loc = v.trim().replace(/\.$/, '');
            if (loc.length >= 8) phrases.push([loc, EN_ERR[k.slice(6)] || k.slice(6).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/ ([A-Z])(?=[a-z])/g, (m, c) => ' ' + c.toLowerCase())]);
        }
        if (menu.Syntax) phrases.push([menu.Syntax + ':', 'Syntax:']);
        phrases.sort((a, b) => b[0].length - a[0].length);
        for (const [k, v] of Object.entries(K[code].command)) if (!k.includes('.') && typeof v === 'string' && v && v !== k) commands.set(v, k);
        return (langMaps = { phrases, commands, command: menu.Command || '' });
    }
    function toEnglish(msg) {
        const m = safe(maps, null);
        if (!m || !m.phrases.length) return msg;
        for (const [loc, en] of m.phrases) msg = msg.split(loc).join(en);
        if (m.command) msg = msg.replace(new RegExp('(^|\\n)' + m.command + '(?= )', 'g'), '$1Command');
        // localized command names before ( or [, and after "Command "
        msg = msg.replace(/([\p{L}][\p{L}\d]*)(?=\s*[([:])/gu, (w) => m.commands.get(w) || w);
        return msg;
    }
    function watchConsole() {
        const seen = [], orig = {};
        for (const m of ['error', 'warn']) {
            orig[m] = console[m];
            console[m] = function (...a) { try { seen.push([m, a.map((x) => (x && x.message ? x.message : String(x))).join(' ')]); } catch (e) { /* ignore */ } };
        }
        return () => {
            for (const m of Object.keys(orig)) console[m] = orig[m];
            const e = seen.find((x) => x[0] === 'error') || seen.find((x) => /exception|illegal|unknown|undefined|not found|invalid/i.test(x[1]));
            return e ? cleanErr(e[1]) : null;
        };
    }
    // Runs one input-bar command. Returns { labels, error }. Waits for GeoGebra's
    // lazily loaded command modules (scripting, CAS, stats, prover, advanced).
    async function run(cmd) {
        const g = api();
        for (let attempt = 0; ; attempt++) {
            let labels = null, threw = null;
            const stop = watchConsole();
            let logged = null;
            try { labels = g.evalCommandGetLabels(cmd); } catch (e) { threw = String(e && e.message || e); } finally { logged = stop(); }
            if (threw && /not loaded yet/i.test(threw) && attempt < 60) { await sleep(200); continue; }
            // evalCommandGetLabels answers "undefined" when a command is accepted but makes
            // nothing (InflectionPoint(sin(x)), even with "P=" in front): keep real names only.
            const list = labels ? String(labels).split(',').filter((n) => n && n !== 'undefined' && safe(() => g.exists(n), false)) : [];
            for (const t of runTrackers) for (const n of list) t.add(n);
            return { labels: list, error: threw ? cleanErr(threw) : logged };
        }
    }
    const runTrackers = new Set(); // sets that collect the labels run() creates (scratch work)
    // GeoGebra's CAS keeps its arbitrary constants (c_{1} from integrals and ODEs,
    // k_{1} from periodic solutions) as hidden sliders marked arbitraryConstant and
    // refers back to them: delete one and later CAS answers print 1.00000000000000
    // or 0 where the constant belongs. Never delete them, and leave them out when
    // checking whether a call changed the file.
    const isCasConst = (n) => /^[ck]_(\{\d+\}|\d+)$/.test(String(n)) && /arbitraryConstant="true"/.test(safe(() => api().getXML(n), '') || '');
    const CONST_EL = /<element type="numeric" label="([^"]*)">((?:(?!<\/element>)[\s\S])*)<\/element>\s*/g;
    const xmlNoConst = (xml) => String(xml).replace(CONST_EL, (m, label, body) => (/arbitraryConstant="true"/.test(body) ? '' : m));
    // The constants that exist now, added to an older XML (a rollback must not delete them).
    function withConsts(xml) {
        const add = [];
        String(api().getXML()).replace(CONST_EL, (m, label, body) => { if (/arbitraryConstant="true"/.test(body) && !xml.includes(`label="${label}"`)) add.push(m); return m; });
        return add.length ? xml.replace('</construction>', add.join('') + '</construction>') : xml;
    }
    // A command GeoGebra accepts but that makes nothing (InflectionPoint(sin(x))) still leaves
    // its algorithm in the file: <command name="TurningPoint"><input a0="sin(x)"/><output a0=""/></command>.
    const JUNK = /<command name="[^"]*"[^>]*>\s*<input[^>]*\/>\s*<output(?:\s+a\d+="")+\s*\/>\s*<\/command>\s*/g;
    const noJunk = (xml) => String(xml).replace(JUNK, '');
    // Removes such leftovers (one reload, only when there are any). Keeps CAS constants.
    function cleanJunk() {
        const g = api(), x = g.getXML(), y = noJunk(x);
        if (y === x) return false;
        aiDepth++; quiet++;
        try { g.setXML(y); } finally { quiet--; aiDepth--; aiUntil = Date.now() + 80; }
        safe(refreshCache);
        return true;
    }
    function hint(err, cmd) {
        if (!err) return 'GeoGebra accepted this but made nothing, without a message: the result does not exist for these inputs (for example InflectionPoint of a function without inflection points), or the command name, arguments or syntax are wrong. Use English command names; evaluate shows whether a result exists.';
        let e = cut(err, 700);
        if (/unknown command/i.test(e)) e += ' Check the English command name and its capital letters (Circle, Midpoint, Intersect, PerpendicularLine).';
        else if (/undefined\s?variable/i.test(e)) {
            const names = safe(() => api().getAllObjectNames(), []);
            e = 'Undefined variable: the command uses a name that does not exist' + (names.length ? `. Existing names: ${short(names.slice(0, 40).join(', '), 300)}` : ' (the construction is empty)') + '. Create it first or fix the spelling.';
        } else if (/parse|unexpected/i.test(e)) e += ' Syntax error: check brackets, write * between factors, put texts in "double quotes".';
        return e;
    }
    const exists = (n) => safe(() => api().exists(n), false);
    const LABEL = "[A-Za-z\\u00C0-\\u024F\\u0370-\\u03FF\\u0400-\\u04FF][A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u03FF\\u0400-\\u04FF']*(?:_\\{[^}]*\\}|_[A-Za-z0-9]+)?";
    const ASSIGN = new RegExp('^\\s*(' + LABEL + ')\\s*(?:\\([^()=]*\\))?\\s*(?::=|=(?!=)|:(?!=))');
    const assignTarget = (cmd) => { const m = ASSIGN.exec(cmd); return m ? m[1] : null; };
    // Commands that change existing objects or settings: never allowed in scratch work.
    const MUTATING = /(^|[^A-Za-z])(Set[A-Z]\w*|Delete|Rename|Execute|ZoomIn|ZoomOut|Pan|CenterView|StartAnimation|StartRecord|RunClickScript|RunUpdateScript|SelectObjects|ShowAxes|ShowGrid|ShowLabel|ShowLayer|HideLayer|UpdateConstruction|Turtle\w*|PlaySound|ExportImage|Repeat|AttachCopyToView|StartLogging|StopLogging|ParseTo\w+|Button|Checkbox|InputBox|Textfield|CopyFreeObject|FillCells|FillColumn|FillRow|ReadText|ToolImage)\s*[([]/;

    let tmpSeq = 0;
    const tmp = () => { let n; do { n = 'gsxq' + (++tmpSeq); } while (exists(n)); return n; };

    // Scratch work: everything created inside fn is deleted afterwards and
    // nothing is repainted meanwhile.
    // Never call setRounding here (or anywhere in a tool): every call recomputes
    // the whole construction (update scripts run, random numbers change) and,
    // once the CAS or prover has been used, each call costs about five times
    // the last (130 ms, 540 ms, 2.8 s ...) until the page freezes at 100% CPU.
    // That was the wave-1 freeze of export_view and highlight. Full precision
    // comes from getValue, coordinates, getListValue and fullValue() instead.
    async function scratch(fn) {
        const g = api();
        const before = new Set(g.getAllObjectNames()), made = new Set();
        aiDepth++; quiet++;
        runTrackers.add(made);
        safe(() => g.setRepaintingActive(false));
        try {
            return await fn(before);
        } finally {
            runTrackers.delete(made);
            const now = safe(() => g.getAllObjectNames(), []);
            for (let i = now.length - 1; i >= 0; i--) if (!before.has(now[i]) && (made.has(now[i]) || !isCasConst(now[i]))) safe(() => { if (g.exists(now[i])) g.deleteObject(now[i]); });
            safe(() => g.setRepaintingActive(true));
            quiet--; aiDepth--; aiUntil = Date.now() + 80;
        }
    }
    // Scratch work that must leave the construction untouched; says so if it did not.
    // What a read-only call must not change: the objects, their definitions and the
    // values of free objects. View settings, layout and the values of a running
    // animation are left out, so background changes are not blamed on the tool.
    const consPart = (xml) => { const m = /<construction\b[\s\S]*<\/construction>/.exec(String(xml)); return xmlNoConst(m ? m[0] : xml); };
    function consSig() {
        const g = api();
        const moving = safe(() => g.isAnimationRunning(), false);
        const names = safe(() => g.getAllObjectNames(), []).filter((n) => !isCasConst(n)).sort();
        if (names.length > 600) return null; // too big to compare one by one; the XML check decides
        return JSON.stringify(names.map((n) => [n, safe(() => g.getObjectType(n), ''), safe(() => g.getCommandString(n, false), ''),
            !moving && safe(() => g.isIndependent(n), false) ? safe(() => g.getValueString(n, false), '') : '']));
    }
    async function readOnly(fn) {
        const g = api();
        const xml0 = consPart(g.getXML());
        const sig0 = consSig();
        const r = await scratch(fn);
        safe(cleanJunk);
        if (r && r.ok && consPart(g.getXML()) !== xml0 && (sig0 == null || consSig() !== sig0)) {
            r.edited = true;
            r.warning = 'The construction changed during this read-only call (a command had a side effect). Undo covers it.';
        }
        return r;
    }
    // Decimal numbers inside a value text, to 13 significant figures (never in e-notation).
    const fmtNum = (v) => {
        let t = String(+(+v).toPrecision(13));
        if (/e/i.test(t)) { const [m, k] = t.toLowerCase().split('e'); t = `${m}*10^(${+k})`; }
        return t;
    };
    const roundNums = (s) => String(s).replace(/\d+\.\d+(?:E[-+]?\d+)?/g, (m) => fmtNum(m));
    // Value text of an object at full precision. getValueString uses the user's
    // rounding (2 decimals by default); an independent copy's XML keeps every
    // digit. Call inside scratch (it adds and removes one helper object).
    async function fullValue(name, maxLen) {
        const g = api();
        const shown = tidy(safe(() => g.getValueString(name), ''));
        if (!/\d[.,]\d/.test(shown) || shown.length > 20000) return cut(shown, maxLen || 1200);
        const C = tmp();
        const r = await run(`${C}=CopyFreeObject(${name})`);
        if (!r.labels.length || !exists(C)) return cut(shown, maxLen || 1200);
        const xml = safe(() => g.getXML(C), '');
        safe(() => g.deleteObject(C));
        let body = null, m;
        if ((m = /<expression label="[^"]*" exp="([^"]*)"/.exec(xml))) body = unxml(m[1]).replace(new RegExp('^\\s*' + C + '(\\([^)]*\\))?\\s*(:|=)\\s*'), '');
        else if ((m = /<value val="([^"]*)"/.exec(xml))) body = m[1];
        if (body == null || !body.trim()) return cut(shown, maxLen || 1200);
        const head = /^[^=(]*(\([^)]*\))?\s*[:=]\s*/.exec(shown);
        return cut((head && shown.startsWith(name) ? head[0] : '') + roundNums(body), maxLen || 1200);
    }
    // A scratch result for the model: value text (full precision) plus plain numbers where they exist.
    async function readObject(name, maxLen) {
        const g = api();
        const type = safe(() => g.getObjectType(name), '');
        const o = { name, type, value: /^(numeric|angle|boolean|text)$/.test(type) ? cut(tidy(safe(() => g.getValueString(name), '')), maxLen || 1200) : await fullValue(name, maxLen) };
        if (type === 'numeric' || type === 'angle') { o.number = num(safe(() => g.getValue(name))); if (o.number != null) { const deg = type === 'angle' && /°/.test(o.value); o.value = o.value.replace(/^([^=]*=\s*)?[\s\S]*$/, (all, h) => (h || '') + (deg ? fmtNum(o.number * 180 / Math.PI) + '°' : fmtNum(o.number))); } }
        if (type === 'boolean') o.bool = safe(() => g.isDefined(name), false) ? safe(() => g.getValue(name), 0) === 1 : null;
        if (/^point/.test(type)) { o.x = num(g.getXcoord(name)); o.y = num(g.getYcoord(name)); if (type === 'point3d') o.z = num(g.getZcoord(name)); }
        if (!safe(() => g.isDefined(name), true)) o.undefined = true;
        return o;
    }
    // Numbers of a scratch list (full doubles, not rounded strings).
    function listNumbers(label, max) {
        const g = api(), out = [];
        for (let i = 1; i <= max; i++) { const v = g.getListValue(label, i); out.push(typeof v === 'number' && isFinite(v) ? v : null); }
        return out;
    }
    async function listLength(label) {
        const n = tmp();
        const r = await run(`${n}=Length(${label})`);
        return r.labels.length ? Math.round(api().getValue(n)) : 0;
    }
    // Coordinates of a scratch list of points -> [[x, y], ...] (null where undefined).
    async function listPoints(label) {
        const n = await listLength(label);
        if (!n) return [];
        const X = tmp(), Y = tmp(), q = tmp();
        const a = await run(`${X}=Zip(x(${q}),${q},${label})`), b = await run(`${Y}=Zip(y(${q}),${q},${label})`);
        if (!a.labels.length || !b.labels.length) return [];
        const xs = listNumbers(X, n), ys = listNumbers(Y, n);
        return xs.map((x, i) => (x == null || ys[i] == null ? null : [x, ys[i]]));
    }

    // ---------- the construction as data ----------
    function viewProps(view) {
        const v = safe(() => JSON.parse(api().getViewProperties(view || 1)), null);
        if (!v || !(v.width > 0) || !(v.invXscale > 0)) return null;
        return v;
    }
    function bounds(view) {
        const v = viewProps(view);
        if (!v) return null;
        return { xmin: v.xMin, xmax: v.xMin + v.width * v.invXscale, ymin: v.yMin, ymax: v.yMin + v.height * v.invYscale, px: v };
    }
    const r4 = (v) => +(+v).toPrecision(6);
    function brief(n) {
        const g = api();
        const o = { name: n, type: safe(() => g.getObjectType(n), '') };
        const v = safe(() => g.getValueString(n), '');
        if (v) o.value = cut(v, 140);
        const c = safe(() => g.getCommandString(n, false), '');
        if (c) o.def = cut(c, 140);
        if (!safe(() => g.getVisible(n), true)) o.hidden = true;
        if (!safe(() => g.isDefined(n), true)) o.undefined = true;
        return o;
    }
    const TOKEN = new RegExp(LABEL, 'g');
    function parentsOf(n, names) {
        const g = api();
        if (safe(() => g.isIndependent(n), false)) return [];
        const src = safe(() => g.getCommandString(n, false), '') || safe(() => g.getDefinitionString(n), '') || '';
        const out = new Set();
        for (const tok of src.match(TOKEN) || []) {
            const forms = [tok, tok.replace(/_\{(\w)\}$/, '_$1'), tok.replace(/_(\w+)$/, '_{$1}')];
            for (const f of forms) if (f !== n && names.has(f)) { out.add(f); break; }
        }
        return [...out];
    }
    function buildGraph() {
        const all = api().getAllObjectNames();
        const names = new Set(all);
        const parents = new Map(), children = new Map();
        for (const n of all) children.set(n, []);
        for (const n of all) {
            const p = parentsOf(n, names);
            parents.set(n, p);
            for (const x of p) children.get(x).push(n);
        }
        return { all, parents, children };
    }
    function reach(start, edges, maxDepth) {
        const depth = new Map([[start, 0]]);
        let frontier = [start];
        for (let d = 1; d <= maxDepth && frontier.length; d++) {
            const next = [];
            for (const n of frontier) for (const m of edges.get(n) || []) if (!depth.has(m)) { depth.set(m, d); next.push(m); }
            frontier = next;
        }
        depth.delete(start);
        return depth;
    }
    const globRe = (p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
    const TYPE_ALIAS = { number: 'numeric', slider: 'numeric', checkbox: 'boolean', inputbox: 'textfield', input_box: 'textfield', point3d: 'point3d' };
    // Shared filter for find_objects and set_properties.
    function selectObjects(f, graph) {
        const g = api();
        const all = g.getAllObjectNames();
        const types = f.types ? f.types.map((t) => TYPE_ALIAS[t.toLowerCase()] || t.toLowerCase()) : null;
        const re = f.name ? globRe(f.name) : null;
        let under = null;
        if (f.depends_on) {
            if (!all.includes(f.depends_on)) fail(`depends_on: no object named "${f.depends_on}".`);
            under = reach(f.depends_on, (graph || buildGraph()).children, 99);
        }
        const text = f.text ? f.text.toLowerCase() : null;
        return all.filter((n) => {
            if (re && !re.test(n)) return false;
            if (types && !types.includes(String(safe(() => g.getObjectType(n), '')).toLowerCase())) return false;
            if (under && !under.has(n)) return false;
            if (f.visible != null && safe(() => g.getVisible(n), true) !== f.visible) return false;
            if (f.free != null && safe(() => g.isIndependent(n), false) !== f.free) return false;
            if (f.defined != null && safe(() => g.isDefined(n), true) !== f.defined) return false;
            if (text) {
                const hay = [n, safe(() => g.getValueString(n), ''), safe(() => g.getCommandString(n, false), ''), safe(() => g.getCaption(n, false), '')].join(' ').toLowerCase();
                if (!hay.includes(text)) return false;
            }
            return true;
        });
    }
    // The construction protocol is "partial" while the user (or protocol_step) is
    // showing an earlier step: later objects then do not exist for commands.
    function protocolPartial() {
        const g = api();
        const names = safe(() => g.getAllObjectNames(), []);
        return names.length > 0 && names.some((n) => !safe(() => g.exists(n), true));
    }

    def('find_objects', (input) => {
        noExtra(input, ['types', 'name', 'visible', 'free', 'defined', 'depends_on', 'text', 'detail', 'offset', 'limit']);
        const f = {
            types: arg(input, 'types', 'strings', { max: 20, each: 40 }), name: arg(input, 'name', 'string', { max: 80 }),
            visible: arg(input, 'visible', 'bool'), free: arg(input, 'free', 'bool'), defined: arg(input, 'defined', 'bool'),
            depends_on: arg(input, 'depends_on', 'string', { max: 80 }), text: arg(input, 'text', 'string', { max: 120 }),
        };
        const detail = arg(input, 'detail', 'enum', { of: ['names', 'brief', 'full'], def: 'brief' });
        const offset = arg(input, 'offset', 'int', { min: 0, def: 0 });
        const limit = arg(input, 'limit', 'int', { min: 1, max: 200, def: detail === 'names' ? 200 : 50 });
        const g = api();
        const total = g.getAllObjectNames().length;
        const graph = f.depends_on || detail === 'full' ? buildGraph() : null;
        const matched = selectObjects(f, graph);
        const page = matched.slice(offset, offset + limit);
        const objects = page.map((n) => {
            if (detail === 'names') return n;
            const o = brief(n);
            if (detail === 'full') {
                o.color = safe(() => g.getColor(n));
                o.layer = safe(() => g.getLayer(n));
                o.free = safe(() => g.isIndependent(n));
                if (safe(() => g.isFixed(n))) o.fixed = true;
                const cap = safe(() => g.getCaption(n, false), '');
                if (cap) o.caption = cut(cap, 80);
                if (!safe(() => g.getLabelVisible(n), true)) o.label_hidden = true;
                o.parents = graph.parents.get(n) || [];
                o.children = (graph.children.get(n) || []).length;
            }
            return o;
        });
        const result = { total, matched: matched.length, offset, returned: page.length, objects };
        if (offset + page.length < matched.length) result.next_offset = offset + page.length;
        const filtered = Object.values(f).some((v) => v != null);
        if (!filtered && offset === 0) {
            const by = {};
            for (const n of matched) { const t = safe(() => g.getObjectType(n), '?') || '?'; by[t] = (by[t] || 0) + 1; }
            result.by_type = by;
        }
        if (filtered && !matched.length && f.types) result.note = 'No match. Types present: ' + [...new Set(g.getAllObjectNames().map((n) => safe(() => g.getObjectType(n), '')))].filter(Boolean).join(', ');
        return { ok: true, result, summary: `${matched.length} of ${plural(total, 'object')}` + (result.next_offset ? `, showing ${offset + 1} to ${offset + page.length}` : '') };
    });

    def('dependency_graph', (input) => {
        noExtra(input, ['name', 'direction', 'depth', 'limit']);
        const name = arg(input, 'name', 'string', { max: 80 });
        const direction = arg(input, 'direction', 'enum', { of: ['parents', 'children', 'both'], def: 'both' });
        const depth = arg(input, 'depth', 'int', { min: 1, max: 12, def: 3 });
        const limit = arg(input, 'limit', 'int', { min: 1, max: 200, def: 80 });
        const g = api();
        const graph = buildGraph();
        const node = (n, d) => { const o = { name: n, type: safe(() => g.getObjectType(n), ''), depth: d }; const c = safe(() => g.getCommandString(n, false), ''); if (c) o.def = cut(c, 100); return o; };
        if (name) {
            if (!graph.parents.has(name)) fail(`No object named "${name}". Call find_objects to see the names.`);
            const result = { object: brief(name) };
            let cutAny = false;
            for (const [key, edges] of [['parents', graph.parents], ['children', graph.children]]) {
                if (direction !== 'both' && direction !== key) continue;
                const found = [...reach(name, edges, depth)].sort((a, b) => a[1] - b[1]);
                result[key] = found.slice(0, limit).map(([n, d]) => node(n, d));
                if (found.length > limit) { result['more_' + key] = found.length - limit; cutAny = true; }
            }
            result.note = `depth 1 is direct. "parents" are what ${name} is built from; "children" are what breaks or moves if ${name} changes.` + (cutAny ? ' Lists were cut at limit.' : '');
            return { ok: true, result, summary: `${name}: ${(result.parents || []).length} above, ${(result.children || []).length} below` };
        }
        // Overview of the whole construction.
        const level = new Map();
        const lv = (n, guard) => {
            if (level.has(n)) return level.get(n);
            if (guard > 400) return 0;
            level.set(n, 0);
            let m = 0;
            for (const p of graph.parents.get(n) || []) m = Math.max(m, lv(p, guard + 1) + 1);
            level.set(n, m);
            return m;
        };
        let deepest = 0;
        for (const n of graph.all) deepest = Math.max(deepest, lv(n, 0));
        const free = graph.all.filter((n) => !(graph.parents.get(n) || []).length);
        const used = graph.all.map((n) => [n, reach(n, graph.children, 99).size]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 12);
        const result = {
            objects: graph.all.length, free_objects: free.length, dependent_objects: graph.all.length - free.length, longest_chain: deepest,
            free: free.slice(0, limit), more_free: Math.max(0, free.length - limit),
            most_depended_on: used.map(([n, c]) => ({ name: n, type: safe(() => g.getObjectType(n), ''), dependents: c })),
            note: 'Pass "name" for the parents and children of one object.',
        };
        return { ok: true, result, summary: `${plural(graph.all.length, 'object')}, ${free.length} free, chain depth ${deepest}` };
    });

    // ---------- checkpoints and diff ----------
    const checkpoints = new Map(); // name -> { xml, at, sig }
    const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; };
    function signature() {
        const g = api(), sig = new Map();
        for (const n of g.getAllObjectNames()) {
            if (isCasConst(n)) continue;
            sig.set(n, {
                t: safe(() => g.getObjectType(n), ''), d: safe(() => g.getCommandString(n, false), '') || '',
                v: safe(() => g.getValueString(n), '') || '', h: hash(safe(() => g.getXML(n), '') || ''),
            });
        }
        return sig;
    }
    function diffSig(a, b, max) {
        max = max || 40;
        const added = [], removed = [], changed = [];
        for (const [n, s] of b) {
            const o = a.get(n);
            if (!o) { added.push({ name: n, type: s.t, value: cut(s.v, 100) }); continue; }
            if (o.d !== s.d) changed.push({ name: n, what: 'definition', from: cut(o.d || o.v, 90), to: cut(s.d || s.v, 90) });
            else if (o.v !== s.v) changed.push({ name: n, what: 'value', from: cut(o.v, 90), to: cut(s.v, 90) });
            else if (o.h !== s.h) changed.push({ name: n, what: 'style' });
        }
        for (const [n, s] of a) if (!b.has(n)) removed.push({ name: n, type: s.t, value: cut(s.v, 100) });
        const out = { added: added.slice(0, max), removed: removed.slice(0, max), changed: changed.slice(0, max) };
        for (const [k, list] of [['added', added], ['removed', removed], ['changed', changed]]) if (list.length > max) out['more_' + k] = list.length - max;
        out.same = !added.length && !removed.length && !changed.length;
        out.counts = { added: added.length, removed: removed.length, changed: changed.length };
        return out;
    }
    const CP_NAME = /^[\w .@-]{1,40}$/;
    function saveCheckpoint(name) {
        const g = api();
        checkpoints.delete(name);
        checkpoints.set(name, { xml: g.getXML(), at: Date.now(), sig: signature() });
        const own = [...checkpoints.keys()].filter((k) => !k.startsWith('@'));
        while (own.length > 12) checkpoints.delete(own.shift());
    }
    def('checkpoint', (input) => {
        noExtra(input, ['action', 'name', 'against']);
        const action = arg(input, 'action', 'enum', { of: ['save', 'list', 'diff', 'delete'], req: true });
        const name = arg(input, 'name', 'string', { max: 40 });
        const against = arg(input, 'against', 'string', { max: 40 });
        const age = (c) => Math.round((Date.now() - c.at) / 1000);
        const listing = () => [...checkpoints].map(([k, c]) => ({ name: k, objects: c.sig.size, seconds_ago: age(c) }));
        if (action === 'list') return { ok: true, result: { checkpoints: listing(), note: '"@turn_start" is saved automatically when each AI turn begins.' }, summary: plural(checkpoints.size, 'checkpoint') };
        if (action === 'save') {
            if (!name) fail('"name" is required for save.');
            if (!CP_NAME.test(name) || name.startsWith('@')) fail('Checkpoint names use letters, digits, spaces, dots and dashes (max 40) and do not start with @.');
            saveCheckpoint(name);
            return { ok: true, result: { saved: name, objects: checkpoints.get(name).sig.size, note: 'Kept in memory for this GeoGebra window only (max 12, oldest dropped). restore_checkpoint brings it back.' }, summary: `Saved checkpoint ${name}` };
        }
        if (action === 'delete') {
            if (!name || !checkpoints.has(name)) fail(`No checkpoint named "${name}". Saved: ${[...checkpoints.keys()].join(', ') || 'none'}.`);
            checkpoints.delete(name);
            return { ok: true, result: { deleted: name }, summary: `Deleted checkpoint ${name}` };
        }
        const from = name || '@turn_start';
        if (!checkpoints.has(from)) fail(`No checkpoint named "${from}". Saved: ${[...checkpoints.keys()].join(', ') || 'none'}. Save one first.`);
        const to = against && against !== 'current' ? against : null;
        if (to && !checkpoints.has(to)) fail(`No checkpoint named "${to}".`);
        const d = diffSig(checkpoints.get(from).sig, to ? checkpoints.get(to).sig : signature());
        d.from = from; d.to = to || 'current';
        return { ok: true, result: d, summary: d.same ? `No changes since ${from}` : `Since ${from}: +${d.counts.added} -${d.counts.removed} ~${d.counts.changed}` };
    });
    // Whole-file restores go through the panel's set_xml so its "Undo changes" knows about them.
    async function restoreXml(xml) {
        const g = api();
        const GS = window.GeoSmart;
        if (GS && GS.runTool) { const r = await GS.runTool('set_xml', { xml, mode: 'replace' }); if (r && r.ok) return true; }
        if (g.getXML() === xml) return true;
        g.setXML(xml);
        return true;
    }
    def('restore_checkpoint', async (input) => {
        noExtra(input, ['name']);
        const name = arg(input, 'name', 'string', { req: true, max: 40 });
        const c = checkpoints.get(name);
        if (!c) fail(`No checkpoint named "${name}". Saved: ${[...checkpoints.keys()].join(', ') || 'none'}.`);
        const g = api();
        if (g.getXML() === c.xml) return { ok: true, result: `Already identical to checkpoint "${name}"; nothing changed.`, summary: `Nothing to restore (${name})` };
        const d = diffSig(signature(), c.sig, 15);
        await restoreXml(c.xml);
        return { ok: true, edited: true, heavy: true, result: { restored: name, objects: g.getAllObjectNames().length, undone: d.counts, note: 'The whole file (objects, styles, views) is back at the checkpoint. GeoGebra\'s own undo history was reset; the panel\'s "Undo changes" still works.' }, summary: `Restored checkpoint ${name}` };
    });

    // ---------- build: atomic batch with rollback ----------
    def('build', async (input) => {
        noExtra(input, ['commands', 'on_error', 'dry_run']);
        const commands = arg(input, 'commands', 'strings', { req: true, min: 1, max: 80 });
        const onError = arg(input, 'on_error', 'enum', { of: ['rollback', 'stop', 'continue'], def: 'rollback' });
        const dry = arg(input, 'dry_run', 'bool', { def: false });
        const g = api();
        if (protocolPartial()) fail('The construction protocol is showing an earlier step, so later objects are not reachable. Call protocol_step with step "last" first.');
        const xml0 = g.getXML();
        const before = new Set(g.getAllObjectNames()), madeByRun = new Set();
        const results = [];
        let failed = 0, done = 0;
        aiDepth++;
        runTrackers.add(madeByRun);
        try {
            for (const cmd of commands) {
                const prevNames = new Set(g.getAllObjectNames());
                const xmlPrev = g.getXML();
                const target = assignTarget(cmd);
                const r = await run(cmd);
                const nowNames = g.getAllObjectNames();
                const made = nowNames.filter((n) => !prevNames.has(n));
                const lost = [...prevNames].filter((n) => !nowNames.includes(n));
                const changed = made.length > 0 || lost.length > 0 || noJunk(g.getXML()) !== noJunk(xmlPrev);
                const entry = { command: cut(cmd, 160), ok: r.labels.length > 0 || !r.error };
                // evalCommand says true for InflectionPoint(sin(x)) and makes nothing: a defining
                // command that creates, redefines and changes nothing failed. Scripting commands
                // (SetColor, ZoomIn ...) are judged by whether the file changed (note below).
                const scripting = MUTATING.test(cmd);
                if (entry.ok && !scripting && !r.labels.length && !changed) { entry.ok = false; r.error = null; }
                results.push(entry);
                if (!entry.ok) {
                    failed++;
                    entry.error = hint(r.error, cmd);
                    if (onError !== 'continue') break;
                    continue;
                }
                done++;
                if (made.length) { entry.created = made.slice(0, 10).map((n) => { const o = brief(n); delete o.def; return o; }); if (made.length > 10) entry.more_created = made.length - 10; }
                const updated = r.labels.filter((n) => prevNames.has(n));
                if (updated.length) entry.redefined = updated.slice(0, 6).map((n) => ({ name: n, value: cut(safe(() => g.getValueString(n), ''), 120) }));
                else if (target && prevNames.has(target) && changed) entry.redefined = [{ name: target, value: cut(safe(() => g.getValueString(target), ''), 120) }];
                if (lost.length) entry.removed = lost.slice(0, 20);
                const undef = made.filter((n) => !safe(() => g.isDefined(n), true));
                if (undef.length) entry.warning = `${undef.slice(0, 5).join(', ')} ${undef.length === 1 ? 'is' : 'are'} undefined right now (no such point or value for the current inputs).`;
                if (r.error && r.labels.length) entry.warning = (entry.warning ? entry.warning + ' ' : '') + 'GeoGebra also reported: ' + cut(r.error, 200);
                if (!changed) entry.note = 'Ran without error but changed nothing (already in that state).';
            }
        } finally { aiDepth--; aiUntil = Date.now() + 80; runTrackers.delete(madeByRun); }
        const notRun = commands.length - results.length;
        let rolledBack = false;
        if (dry || (failed && onError === 'rollback')) {
            const now = g.getAllObjectNames();
            for (let i = now.length - 1; i >= 0; i--) if (!before.has(now[i]) && (madeByRun.has(now[i]) || !isCasConst(now[i]))) safe(() => { if (g.exists(now[i])) g.deleteObject(now[i]); });
            if (xmlNoConst(g.getXML()) !== xmlNoConst(xml0)) await restoreXml(withConsts(xml0));
            rolledBack = true;
        } else safe(cleanJunk);
        const edited = !rolledBack && done > 0;
        const result = { ok: failed === 0, ran: results.length, succeeded: done, failed, results };
        if (notRun > 0) result.not_run = notRun;
        if (rolledBack) result.rolled_back = dry ? 'dry run: nothing was kept' : 'a command failed, so every change from this call was undone; fix it and send the whole batch again';
        if (failed && onError === 'stop') result.note = `Stopped at the failing command; the ${done} before it were kept.`;
        const firstBad = results.find((x) => !x.ok);
        return {
            ok: failed === 0 || (onError === 'continue' && done > 0),
            edited, partial: failed > 0 && edited,
            result,
            error: failed && !(onError === 'continue' && done > 0) ? JSON.stringify(result).slice(0, 6000) : undefined,
            summary: failed ? `${firstBad ? short(firstBad.command, 34) : 'A command'} failed` + (rolledBack ? ', rolled back' : `, ${done} kept`) : (dry ? `Dry run OK: ${plural(done, 'command')}` : short(commands.join('   '), 78)),
            commands,
        };
    });

    // ---------- evaluate: GeoGebra as a calculator, nothing left behind ----------
    def('evaluate', (input) => readOnly(async (before) => {
        noExtra(input, ['expressions']);
        const exprs = arg(input, 'expressions', 'strings', { req: true, min: 1, max: 25 });
        const results = [];
        let okCount = 0;
        const per = Math.max(300, Math.floor(11000 / exprs.length));
        for (const ex of exprs) {
            const entry = { expression: cut(ex, 120) };
            const target = assignTarget(ex);
            if (MUTATING.test(ex)) { entry.ok = false; entry.error = 'evaluate is read-only: this command would change the construction. Use build (or run_commands) for it.'; results.push(entry); continue; }
            if (target && before.has(target)) { entry.ok = false; entry.error = `"${target}" already exists and evaluate never redefines objects. Pick a new scratch name (for example ${target}_s) or use build.`; results.push(entry); continue; }
            const r = await run(ex);
            if (!r.labels.length) { entry.ok = false; entry.error = hint(r.error, ex); results.push(entry); continue; }
            entry.ok = true; okCount++;
            const vals = [];
            for (const n of r.labels.slice(0, 12)) vals.push(await readObject(n, per));
            if (r.labels.length === 1) { const v = vals[0]; if (!target) delete v.name; Object.assign(entry, v); } else { entry.values = vals; if (r.labels.length > 12) entry.more = r.labels.length - 12; }
            results.push(entry);
        }
        const first = results[0];
        return {
            ok: okCount > 0, result: results, partial: okCount > 0 && okCount < results.length,
            error: okCount ? undefined : JSON.stringify(results).slice(0, 4000),
            summary: results.length === 1 ? short(first.expression, 34) + (first.ok ? ' = ' + short(first.value != null ? first.value : (first.values || []).map((v) => v.value).join('; '), 40) : ' failed') : `${okCount} of ${results.length} evaluated`,
        };
    }));

    // ---------- CAS batch ----------
    let casReady = false;
    async function casEval(expr) {
        const g = api();
        const before = new Set(g.getAllObjectNames());
        let out = '';
        aiDepth++;
        try {
            for (let i = 0; i < 40; i++) {
                try { out = g.evalCommandCAS(expr); } catch (e) { out = /not loaded yet/i.test(String(e && e.message || e)) ? '' : '?'; if (out === '?') break; }
                if ((out !== '?' && out !== '') || casReady) break;
                await sleep(150);
            }
            casReady = casReady || (out !== '?' && out !== '');
            for (const n of g.getAllObjectNames()) if (!before.has(n) && !isCasConst(n)) safe(() => g.deleteObject(n)); // never the CAS constants c_{1}, k_{1}
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        return out == null ? '' : String(out);
    }
    def('cas_batch', async (input) => {
        noExtra(input, ['expressions', 'numeric', 'digits']);
        const exprs = arg(input, 'expressions', 'strings', { req: true, min: 1, max: 30 });
        const numeric = arg(input, 'numeric', 'bool', { def: true });
        const digits = arg(input, 'digits', 'int', { min: 2, max: 60, def: 15 });
        const xml0 = xmlNoConst(api().getXML());
        const results = [];
        const per = Math.max(250, Math.floor(10000 / exprs.length / (numeric ? 2 : 1)));
        let okCount = 0;
        for (let i = 0; i < exprs.length; i++) {
            const entry = { step: i + 1, input: cut(exprs[i], 160) };
            let missing = null;
            const ex = exprs[i].replace(/\$(\d+)/g, (m, k) => { const p = results[+k - 1]; if (!p || !p.ok) { missing = k; return m; } return '(' + p.full + ')'; });
            if (missing) { entry.ok = false; entry.error = `$${missing} refers to a step that does not exist yet or failed.`; results.push(entry); continue; }
            const out = await casEval(ex);
            if (!out || out === '?') { entry.ok = false; entry.error = 'CAS could not evaluate this (undefined, unsupported or a syntax error). CAS syntax: Solve(eq, x), Derivative(f, x), Integral(f, x, a, b), Limit(f, x, a), lists in { }.'; results.push(entry); continue; }
            entry.ok = true; okCount++;
            entry.full = out;
            entry.exact = cut(out, per);
            if (numeric && /[a-zA-Z√π/^]/.test(out) && out.length < 1500) {
                const nu = await casEval(`Numeric(${out}, ${digits})`);
                if (nu && nu !== '?' && nu !== out) entry.numeric = cut(nu, per);
            }
            results.push(entry);
        }
        for (const r of results) delete r.full;
        // new CAS constants (c_{1} ...) are GeoGebra's own bookkeeping, not an edit
        const edited = xmlNoConst(api().getXML()) !== xml0;
        const first = results[0];
        return {
            ok: okCount > 0, result: results, partial: okCount > 0 && okCount < results.length, edited: edited || undefined,
            error: okCount ? undefined : JSON.stringify(results).slice(0, 4000),
            summary: results.length === 1 ? short(first.input, 34) + (first.ok ? ' = ' + short(first.exact, 40) : ' failed') : `${okCount} of ${results.length} CAS steps`,
        };
    });

    // ---------- functions: sampling and analysis ----------
    // Turns "f" or "sin(x)/x" into a scratch function and returns its label.
    async function scratchFunction(spec, vars) {
        const g = api();
        const name = spec.trim();
        let body = name;
        if (exists(name)) {
            const t = safe(() => g.getObjectType(name), '');
            if (!/function|line|parabola/.test(t) && vars === 'x') fail(`"${name}" is a ${t}, not a function of x. Pass a function name or an expression in x.`);
            body = `${name}(${vars})`;
        }
        const F = tmp();
        const r = await run(`${F}(${vars})=${body}`);
        if (!r.labels.length) fail(`Could not read "${short(spec, 80)}" as a function of ${vars}: ${hint(r.error)}`);
        return { F, body };
    }
    def('sample_function', (input) => readOnly(async () => {
        noExtra(input, ['function', 'xmin', 'xmax', 'points', 'xs', 'ymin', 'ymax', 'ypoints']);
        const spec = arg(input, 'function', 'string', { req: true, max: 600 });
        const xsIn = input.xs;
        const twoVar = input.ymin != null || input.ymax != null;
        const g = api();
        if (xsIn != null) {
            if (!Array.isArray(xsIn) || !xsIn.length || xsIn.length > 400 || xsIn.some((v) => typeof v !== 'number' || !isFinite(v))) fail('"xs" must be an array of 1 to 400 finite numbers.');
            if (twoVar) fail('"xs" cannot be combined with ymin/ymax.');
            const { F } = await scratchFunction(spec, 'x');
            const L = tmp(), q = tmp();
            const r = await run(`${L}=Zip(${F}(${q}),${q},{${xsIn.map(N).join(',')}})`);
            if (!r.labels.length) fail('Sampling failed: ' + hint(r.error));
            const ys = listNumbers(L, xsIn.length).map(num);
            return { ok: true, result: { function: spec, x: xsIn, y: ys, undefined_at: ys.filter((v) => v == null).length }, summary: `${short(spec, 40)} at ${plural(xsIn.length, 'point')}` };
        }
        const xmin = arg(input, 'xmin', 'number', { req: true }), xmax = arg(input, 'xmax', 'number', { req: true });
        if (!(xmax > xmin)) fail('"xmax" must be greater than "xmin".');
        if (twoVar) {
            const ymin = arg(input, 'ymin', 'number', { req: true }), ymax = arg(input, 'ymax', 'number', { req: true });
            if (!(ymax > ymin)) fail('"ymax" must be greater than "ymin".');
            const nx = arg(input, 'points', 'int', { min: 2, max: 30, def: 11 }), ny = arg(input, 'ypoints', 'int', { min: 2, max: 30, def: nx });
            const { F } = await scratchFunction(spec, 'x,y');
            const hx = (xmax - xmin) / (nx - 1), hy = (ymax - ymin) / (ny - 1);
            const L = tmp(), i = tmp(), j = tmp();
            const r = await run(`${L}=Flatten(Sequence(Sequence(${F}(${N(xmin)}+${i}*${N(hx)},${N(ymin)}+${j}*${N(hy)}),${i},0,${nx - 1}),${j},0,${ny - 1}))`);
            if (!r.labels.length) fail('Sampling failed: ' + hint(r.error));
            const flat = listNumbers(L, nx * ny).map((v) => (v == null ? null : +v.toPrecision(8)));
            const z = [];
            for (let b = 0; b < ny; b++) z.push(flat.slice(b * nx, (b + 1) * nx));
            const xs = Array.from({ length: nx }, (_, a) => r4(xmin + a * hx)), ys = Array.from({ length: ny }, (_, b) => r4(ymin + b * hy));
            const vals = flat.filter((v) => v != null);
            return { ok: true, result: { function: spec, x: xs, y: ys, z, note: 'z[j][i] is the value at (x[i], y[j]).', min: vals.length ? Math.min(...vals) : null, max: vals.length ? Math.max(...vals) : null, undefined_at: flat.length - vals.length }, summary: `${short(spec, 36)} on a ${nx} by ${ny} grid` };
        }
        const n = arg(input, 'points', 'int', { min: 2, max: 400, def: 41 });
        const { F } = await scratchFunction(spec, 'x');
        const h = (xmax - xmin) / (n - 1);
        const L = tmp(), i = tmp();
        const r = await run(`${L}=Sequence(${F}(${N(xmin)}+${i}*${N(h)}),${i},0,${n - 1})`);
        if (!r.labels.length) fail('Sampling failed: ' + hint(r.error));
        const raw = listNumbers(L, n);
        const xs = Array.from({ length: n }, (_, k) => r4(xmin + k * h));
        const ys = raw.map((v) => (v == null ? null : +v.toPrecision(10)));
        let lo = null, hi = null;
        const signs = [];
        for (let k = 0; k < n; k++) {
            const v = raw[k];
            if (v == null) continue;
            if (lo == null || v < raw[lo]) lo = k;
            if (hi == null || v > raw[hi]) hi = k;
            if (k > 0 && raw[k - 1] != null && ((raw[k - 1] < 0 && v > 0) || (raw[k - 1] > 0 && v < 0)) && signs.length < 20) signs.push([xs[k - 1], xs[k]]);
        }
        const result = { function: spec, x: xs, y: ys, step: r4(h) };
        if (lo != null) { result.min = { x: xs[lo], y: ys[lo] }; result.max = { x: xs[hi], y: ys[hi] }; }
        if (signs.length) result.sign_changes = signs;
        const und = raw.filter((v) => v == null).length;
        if (und) result.undefined_at = und;
        result.note = 'min, max and sign_changes are of the samples only; use analyze_function for exact roots and extrema.';
        return { ok: true, result, summary: `${short(spec, 34)}: ${n} samples on [${r4(xmin)}, ${r4(xmax)}]` };
    }));

    def('analyze_function', (input) => readOnly(async () => {
        noExtra(input, ['function', 'xmin', 'xmax']);
        const spec = arg(input, 'function', 'string', { req: true, max: 600 });
        const vb = bounds(1);
        let a = arg(input, 'xmin', 'number'), b = arg(input, 'xmax', 'number');
        const given = a != null && b != null;
        if (a == null) a = vb ? r4(vb.xmin) : -10;
        if (b == null) b = vb ? r4(vb.xmax) : 10;
        if (!(b > a)) fail('"xmax" must be greater than "xmin".');
        const g = api();
        const { F, body } = await scratchFunction(spec, 'x');
        const out = { function: (await fullValue(F, 600) || spec).replace(F, 'f'), interval: [a, b] };
        const pts = async (cmds) => {
            for (const c of cmds) {
                const L = tmp();
                const r = await run(`${L}={${c}}`);
                if (!r.labels.length || !safe(() => g.isDefined(L), false)) continue;
                const p = (await listPoints(L)).filter(Boolean);
                return { pts: p, cmd: c };
            }
            return null;
        };
        const valueAt = async (label, xs) => {
            if (!xs.length) return [];
            const L = tmp(), q = tmp();
            const r = await run(`${L}=Zip(${label}(${q}),${q},{${xs.map(N).join(',')}})`);
            return r.labels.length ? listNumbers(L, xs.length) : xs.map(() => null);
        };
        const fmt = (p) => ({ x: num(p[0]), y: num(p[1]) });
        // derivatives (symbolic)
        const D1 = tmp(), D2 = tmp();
        const d1 = await run(`${D1}(x)=Derivative(${F})`);
        const d2 = d1.labels.length ? await run(`${D2}(x)=Derivative(${F},2)`) : { labels: [] };
        if (d1.labels.length) out.derivative = (await fullValue(D1, 600)).replace(/^[^=]*=\s*/, '');
        if (d2.labels.length) out.second_derivative = (await fullValue(D2, 600)).replace(/^[^=]*=\s*/, '');
        // roots
        const inI = (q) => q.pts.every((p) => p[0] >= a - 1e-9 && p[0] <= b + 1e-9);
        // Root/Extremum with one argument only suit polynomials; with an interval given, trust only answers inside it.
        let roots = await pts([`Root(${F})`, `Roots(${F},${N(a)},${N(b)})`]);
        if (roots && given && /^Root\(/.test(roots.cmd) && !inI(roots)) roots = await pts([`Roots(${F},${N(a)},${N(b)})`]);
        if (roots) { out.roots = roots.pts.slice(0, 40).map((p) => num(p[0])); out.roots_scope = /^Root\(/.test(roots.cmd) ? 'all real roots (polynomial)' : `found numerically inside [${a}, ${b}] only`; } else out.roots = [];
        // extrema
        let ext = await pts([`Extremum(${F})`, `Extremum(${F},${N(a)},${N(b)})`]);
        if (ext && given && /^Extremum\(\w+\)$/.test(ext.cmd) && !inI(ext)) ext = await pts([`Extremum(${F},${N(a)},${N(b)})`]);
        if (ext && ext.pts.length) {
            const curv = d2.labels.length ? await valueAt(D2, ext.pts.map((p) => p[0])) : [];
            out.extrema = ext.pts.slice(0, 40).map((p, k) => Object.assign(fmt(p), { kind: curv[k] == null ? 'extremum' : curv[k] > 0 ? 'minimum' : curv[k] < 0 ? 'maximum' : 'flat (check)' }));
            out.extrema_scope = /^Extremum\(\w+\)$/.test(ext.cmd) ? 'all (polynomial)' : `inside [${a}, ${b}] only`;
        } else out.extrema = [];
        // inflection points
        let infl = await pts([`InflectionPoint(${F})`]);
        if (!infl && d2.labels.length) {
            const z = await pts([`Roots(${D2},${N(a)},${N(b)})`]);
            if (z) { const ys = await valueAt(F, z.pts.map((p) => p[0])); infl = { pts: z.pts.map((p, k) => [p[0], ys[k]]) }; }
        }
        out.inflection_points = infl ? infl.pts.slice(0, 40).map(fmt) : [];
        // asymptotes, intercept, limits, integral, range
        const AS = tmp();
        const as = await run(`${AS}={Asymptote(${F})}`);
        if (as.labels.length) { const s = (await fullValue(AS, 400)).replace(/^[^=]*=\s*/, ''); if (s && s !== '{}' && s !== '{{}}') out.asymptotes = s; }
        const y0 = (await valueAt(F, [0]))[0];
        out.y_intercept = num(y0);
        const casBody = exists(spec.trim()) ? `${spec.trim()}(x)` : body;
        const lp = await casEval(`Limit(${casBody}, x, infinity)`), lm = await casEval(`Limit(${casBody}, x, -infinity)`);
        if (lp && lp !== '?') out.limit_plus_infinity = cut(lp, 120);
        if (lm && lm !== '?') out.limit_minus_infinity = cut(lm, 120);
        const I = tmp();
        const ir = await run(`${I}=Integral(${F},${N(a)},${N(b)})`);
        if (ir.labels.length && safe(() => g.isDefined(I), false)) out.integral_over_interval = num(g.getValue(I));
        const SN = 201, hh = (b - a) / (SN - 1), SL = tmp(), si = tmp();
        const sr = await run(`${SL}=Sequence(${F}(${N(a)}+${si}*${N(hh)}),${si},0,${SN - 1})`);
        if (sr.labels.length) {
            const v = listNumbers(SL, SN), fin = v.filter((x) => x != null);
            if (fin.length) out.sampled_range = { min: num(Math.min(...fin)), max: num(Math.max(...fin)), undefined_samples: SN - fin.length };
        }
        if (!given) out.note = 'Interval taken from the visible Graphics window; pass xmin and xmax to choose it.';
        return { ok: true, result: out, summary: `${short(spec, 30)}: ${plural(out.roots.length, 'root')}, ${out.extrema.length} extrema` };
    }));

    // ---------- proving ----------
    def('prove', (input) => readOnly(async () => {
        noExtra(input, ['statements']);
        const stmts = arg(input, 'statements', 'strings', { req: true, min: 1, max: 8, each: 400 });
        const g = api();
        const results = [];
        for (const s of stmts) {
            const e = { statement: cut(s, 160) };
            if (MUTATING.test(s) || assignTarget(s)) { e.error = 'A statement is a boolean expression such as AreParallel(a, b) or A == B, with no assignment.'; results.push(e); continue; }
            const B = tmp(), P = tmp(), D = tmp();
            const rb = await run(`${B}=(${s})`);
            if (!rb.labels.length || safe(() => g.getObjectType(B), '') !== 'boolean') {
                e.error = rb.labels.length ? 'This is not a true/false statement. Use ==, AreParallel, ArePerpendicular, AreCollinear, AreConcyclic, AreConcurrent, AreCongruent, AreEqual.' : hint(rb.error);
                results.push(e); continue;
            }
            e.holds_now = safe(() => g.isDefined(B), false) ? g.getValue(B) === 1 : null;
            const rp = await run(`${P}=Prove(${s})`);
            const rd = await run(`${D}=ProveDetails(${s})`);
            const pv = rp.labels.length && safe(() => g.isDefined(P), false) ? g.getValue(P) === 1 : null;
            const det = rd.labels.length ? safe(() => g.getValueString(D), '').replace(/^[^=]*=\s*/, '') : '';
            const dTrue = /^\{\s*true/.test(det), dFalse = /^\{\s*false/.test(det);
            if (pv === true || dTrue) e.proof = 'proved';
            else if (pv === false || dFalse) e.proof = 'not_generally_true';
            else e.proof = 'undecided';
            const conds = (det.match(/"([^"]*)"/g) || []).map((x) => x.slice(1, -1)).filter((x) => x && x !== '...' && x !== '…');
            if (dTrue && conds.length) e.fails_only_if = conds.slice(0, 8).map(toEnglish); // in nb GeoGebra writes ErLike[A,B] for AreEqual[A,B]
            if (e.proof === 'proved') e.meaning = 'True for every position of the free points' + (conds.length ? ', except the degenerate cases in fails_only_if.' : '.');
            else if (e.proof === 'not_generally_true') e.meaning = e.holds_now ? 'True in the current drawing but not in general: it depends on where the free points are.' : 'False in general.';
            else e.meaning = 'GeoGebra\'s prover could not decide (statement not algebraic, too hard, or uses numbers instead of construction steps). holds_now is only a numeric check of the current drawing.';
            results.push(e);
        }
        const proved = results.filter((r) => r.proof === 'proved').length;
        const anyOk = results.some((r) => !r.error);
        return { ok: anyOk, result: results, error: anyOk ? undefined : JSON.stringify(results).slice(0, 3000), partial: anyOk && results.some((r) => r.error), summary: results.length === 1 ? `${short(stmts[0], 50)}: ${results[0].proof || 'error'}` : `${proved} of ${results.length} proved` };
    }));

    // ---------- data: regression ----------
    const MODELS = { linear: (p) => `FitPoly(${p},1)`, exp: (p) => `FitExp(${p})`, log: (p) => `FitLog(${p})`, pow: (p) => `FitPow(${p})`, sin: (p) => `FitSin(${p})`, logistic: (p) => `FitLogistic(${p})`, growth: (p) => `FitGrowth(${p})` };
    for (let d = 2; d <= 6; d++) MODELS['poly' + d] = (p) => `FitPoly(${p},${d})`;
    const CELL = /^([A-Z]{1,2})([1-9]\d{0,3})$/;
    const colNum = (s) => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
    const colName = (n) => { let s = ''; while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; };
    function parseRange(r) {
        const m = /^\s*([A-Z]{1,2}[1-9]\d{0,3})\s*(?::\s*([A-Z]{1,2}[1-9]\d{0,3}))?\s*$/.exec(String(r).toUpperCase());
        if (!m) fail(`"${short(r, 30)}" is not a cell range. Use the form A1:C20.`);
        const a = CELL.exec(m[1]), b = CELL.exec(m[2] || m[1]);
        const c1 = Math.min(colNum(a[1]), colNum(b[1])), c2 = Math.max(colNum(a[1]), colNum(b[1]));
        const r1 = Math.min(+a[2], +b[2]), r2 = Math.max(+a[2], +b[2]);
        return { c1, c2, r1, r2, text: `${colName(c1)}${r1}:${colName(c2)}${r2}` };
    }
    def('fit_data', (input) => readOnly(async () => {
        noExtra(input, ['points', 'list', 'range', 'models']);
        const g = api();
        const models = arg(input, 'models', 'strings', { max: 8, def: ['linear', 'poly2', 'exp', 'log', 'pow'] });
        for (const m of models) if (!MODELS[m]) fail(`Unknown model "${m}". Models: ${Object.keys(MODELS).join(', ')}.`);
        const given = ['points', 'list', 'range'].filter((k) => input[k] != null);
        if (given.length !== 1) fail('Give exactly one of "points" ([[x, y], ...]), "list" (name of a list of points) or "range" (two spreadsheet columns such as A1:B12).');
        let P = tmp(), source;
        if (input.points != null) {
            const p = input.points;
            if (!Array.isArray(p) || p.length < 2 || p.length > 500 || p.some((q) => !Array.isArray(q) || q.length !== 2 || q.some((v) => typeof v !== 'number' || !isFinite(v)))) fail('"points" must be 2 to 500 pairs of finite numbers: [[x, y], ...].');
            const r = await run(`${P}={${p.map((q) => `(${N(q[0])},${N(q[1])})`).join(',')}}`);
            if (!r.labels.length) fail('Could not build the point list: ' + hint(r.error));
            source = `${p.length} points`;
        } else if (input.list != null) {
            const name = arg(input, 'list', 'string', { max: 80 });
            if (!exists(name) || g.getObjectType(name) !== 'list') fail(`"${name}" is not an existing list. Pass the name of a list of points, or use "points".`);
            P = name; source = name;
        } else {
            const R = parseRange(arg(input, 'range', 'string', { max: 20 }));
            if (R.c2 - R.c1 !== 1) fail('"range" must span exactly two columns (x then y), for example A1:B12.');
            const pairs = [];
            for (let row = R.r1; row <= R.r2 && pairs.length < 500; row++) {
                const ca = colName(R.c1) + row, cb = colName(R.c2) + row;
                if (exists(ca) && exists(cb) && g.getObjectType(ca) === 'numeric' && g.getObjectType(cb) === 'numeric') pairs.push([g.getValue(ca), g.getValue(cb)]);
            }
            if (pairs.length < 2) fail(`Fewer than two numeric rows in ${R.text}. Check the range with read_cells.`);
            const r = await run(`${P}={${pairs.map((q) => `(${N(q[0])},${N(q[1])})`).join(',')}}`);
            if (!r.labels.length) fail('Could not build the point list: ' + hint(r.error));
            source = `${R.text} (${pairs.length} rows)`;
        }
        const n = await listLength(P);
        if (n < 2) fail('The data has fewer than two points.');
        const out = { data: source, n, fits: [] };
        const stat = async (key, cmd) => { const L = tmp(); const r = await run(`${L}=${cmd}`); if (r.labels.length && safe(() => g.isDefined(L), false)) out[key] = num(g.getValue(L)); };
        await stat('mean_x', `MeanX(${P})`); await stat('mean_y', `MeanY(${P})`); await stat('correlation', `CorrelationCoefficient(${P})`);
        for (const m of models) {
            const F = tmp();
            const r = await run(`${F}=${MODELS[m](P)}`);
            const e = { model: m };
            if (!r.labels.length || !safe(() => g.isDefined(F), false)) { e.error = r.labels.length ? 'undefined for this data (for example log or pow need positive values)' : hint(r.error); out.fits.push(e); continue; }
            e.formula = (await fullValue(F, 400)).replace(/^[^=]*=\s*/, 'y = ');
            e.command = MODELS[m]('<list>');
            const R2 = tmp(), SE = tmp();
            const a = await run(`${R2}=RSquare(${P},${F})`), b = await run(`${SE}=SumSquaredErrors(${P},${F})`);
            if (a.labels.length && safe(() => g.isDefined(R2), false)) e.r_squared = num(g.getValue(R2));
            if (b.labels.length && safe(() => g.isDefined(SE), false)) e.sum_squared_errors = num(g.getValue(SE));
            out.fits.push(e);
        }
        const good = out.fits.filter((f) => f.r_squared != null).sort((x, y) => y.r_squared - x.r_squared);
        if (good.length) { out.highest_r_squared = good[0].model; out.note = 'More parameters always fit at least as well: prefer the simplest model that fits, and look at the residuals. To draw one, build a list of the points and use its command.'; }
        return { ok: good.length > 0 || out.fits.some((f) => !f.error), result: out, error: out.fits.every((f) => f.error) ? JSON.stringify(out).slice(0, 3000) : undefined, summary: good.length ? `Best R² ${good[0].r_squared.toFixed(4)} (${good[0].model}), n = ${n}` : 'No model fitted' };
    }));

    // ---------- differential equations ----------
    def('solve_ode', (input) => readOnly(async () => {
        noExtra(input, ['derivative', 'x0', 'y0', 'x_end', 'step', 'rows', 'exact']);
        const f = arg(input, 'derivative', 'string', { req: true, max: 400 });
        const x0 = arg(input, 'x0', 'number', { req: true }), y0 = arg(input, 'y0', 'number', { req: true }), xe = arg(input, 'x_end', 'number', { req: true });
        if (xe === x0) fail('"x_end" must differ from "x0".');
        const span = Math.abs(xe - x0);
        const step = arg(input, 'step', 'number', { min: span / 5000, max: span, def: span / 200 });
        const rows = arg(input, 'rows', 'int', { min: 2, max: 120, def: 21 });
        const exact = arg(input, 'exact', 'bool', { def: true });
        if (MUTATING.test(f) || assignTarget(f)) fail('"derivative" is the right-hand side f(x, y) of y\' = f(x, y), for example "-x*y".');
        const g = api();
        const L = tmp();
        const r = await run(`${L}=SolveODE(${f},${N(x0)},${N(y0)},${N(xe)},${N(xe > x0 ? step : -step)})`);
        if (!r.labels.length || !safe(() => g.isDefined(L), false)) fail('GeoGebra could not integrate this: ' + hint(r.error) + ' Write the right-hand side with x and y only, for example "-x*y" or "sin(x) - y".');
        const n = await listLength(L);
        const F = tmp();
        await run(`${F}=First(${L},${n})`);
        const pts = (await listPoints(F)).filter(Boolean);
        if (pts.length < 2) fail('The numeric solution has no points (the solution may blow up at the start).');
        const k = Math.max(1, Math.ceil((pts.length - 1) / (rows - 1)));
        const table = [];
        for (let i = 0; i < pts.length; i += k) table.push([r4(pts[i][0]), +pts[i][1].toPrecision(9)]);
        const last = pts[pts.length - 1];
        if (table[table.length - 1][0] !== r4(last[0])) table.push([r4(last[0]), +last[1].toPrecision(9)]);
        const out = { equation: `y' = ${f}, y(${x0}) = ${y0}`, method: 'GeoGebra SolveODE (numeric)', steps: pts.length - 1, step: r4(step), points: table, end: { x: num(last[0]), y: num(last[1]) } };
        if (Math.abs(last[0] - xe) > Math.abs(step) * 1.5) out.warning = `Integration stopped at x = ${r4(last[0])} before x_end (singularity or overflow).`;
        if (exact) {
            const ex = await casEval(`SolveODE(y'=${f}, (${N(x0)},${N(y0)}))`);
            if (ex && ex !== '?' && !/^\{?\s*\}?$/.test(ex)) out.exact = cut(ex, 500);
        }
        out.to_draw = `SolveODE(${f}, ${x0}, ${y0}, ${xe}, ${r4(step)})`;
        return { ok: true, result: out, summary: `y' = ${short(f, 30)}: y(${r4(last[0])}) ≈ ${+last[1].toPrecision(6)}` };
    }));

    // ---------- spreadsheet and CAS view as tables ----------
    function usedRange() {
        let c1 = Infinity, c2 = 0, r1 = Infinity, r2 = 0;
        for (const n of api().getAllObjectNames()) {
            const m = CELL.exec(n);
            if (!m) continue;
            const c = colNum(m[1]), r = +m[2];
            c1 = Math.min(c1, c); c2 = Math.max(c2, c); r1 = Math.min(r1, r); r2 = Math.max(r2, r);
        }
        return c2 ? { c1, c2, r1, r2, text: `${colName(c1)}${r1}:${colName(c2)}${r2}` } : null;
    }
    def('read_cells', (input) => {
        noExtra(input, ['range', 'formulas']);
        const g = api();
        const formulas = arg(input, 'formulas', 'bool', { def: false });
        const rangeIn = arg(input, 'range', 'string', { max: 20 });
        const R = rangeIn ? parseRange(rangeIn) : usedRange();
        if (!R) return { ok: true, result: { empty: true, note: 'The spreadsheet has no cells. write_cells fills it.' }, summary: 'Spreadsheet is empty' };
        const cols = R.c2 - R.c1 + 1, rowsN = R.r2 - R.r1 + 1;
        if (cols * rowsN > 800) fail(`${R.text} is ${cols * rowsN} cells; read at most 800 per call (for example ${colName(R.c1)}${R.r1}:${colName(R.c2)}${R.r1 + Math.max(1, Math.floor(800 / cols)) - 1}).`);
        const rows = [], defs = {};
        let filled = 0;
        for (let r = R.r1; r <= R.r2; r++) {
            const row = [];
            for (let c = R.c1; c <= R.c2; c++) {
                const n = colName(c) + r;
                if (!exists(n)) { row.push(null); continue; }
                filled++;
                const t = g.getObjectType(n);
                if (t === 'numeric' || t === 'angle') row.push(safe(() => g.isDefined(n), true) ? num(g.getValue(n)) : null);
                else if (t === 'boolean') row.push(g.getValue(n) === 1);
                else if (t === 'text') row.push(cut(safe(() => g.getValueString(n), ''), 200));
                else row.push(cut(safe(() => g.getValueString(n), ''), 200));
                if (formulas && !safe(() => g.isIndependent(n), true)) defs[n] = cut(safe(() => g.getCommandString(n, false), ''), 160);
            }
            rows.push(row);
        }
        const result = { range: R.text, columns: Array.from({ length: cols }, (_, i) => colName(R.c1 + i)), first_row: R.r1, rows, filled };
        if (formulas) result.formulas = defs;
        return { ok: true, result, summary: `${R.text}: ${plural(filled, 'filled cell')}` };
    });
    def('write_cells', async (input) => {
        noExtra(input, ['start', 'rows', 'clear']);
        const start = CELL.exec(String(arg(input, 'start', 'string', { req: true, max: 8 })).toUpperCase().trim());
        if (!start) fail('"start" must be a cell such as A1.');
        const rows = input.rows;
        const clear = arg(input, 'clear', 'bool', { def: false });
        if (!Array.isArray(rows) || !rows.length || rows.length > 200 || rows.some((r) => !Array.isArray(r) || r.length > 50)) fail('"rows" must be an array of 1 to 200 rows, each an array of up to 50 values.');
        const count = rows.reduce((s, r) => s + r.length, 0);
        if (!count || count > 1000) fail('Write between 1 and 1000 cells per call.');
        for (const r of rows) for (const v of r) if (!(v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean')) fail('Cell values must be numbers, strings, true/false or null (skip).');
        const g = api();
        const c0 = colNum(start[1]), r0 = +start[2];
        let written = 0, cleared = 0;
        const errors = [];
        aiDepth++;
        try {
            for (let i = 0; i < rows.length; i++) {
                for (let j = 0; j < rows[i].length; j++) {
                    const v = rows[i][j], cell = colName(c0 + j) + (r0 + i);
                    if (v === null || v === '') { if (clear && exists(cell)) { g.deleteObject(cell); cleared++; } continue; }
                    let rhs;
                    if (typeof v === 'number') { if (!isFinite(v)) { errors.push({ cell, error: 'not a finite number' }); continue; } rhs = N(v); }
                    else if (typeof v === 'boolean') rhs = String(v);
                    else if (v.startsWith('=')) { rhs = v.slice(1); if (MUTATING.test(rhs)) { errors.push({ cell, error: 'formulas cannot contain scripting commands' }); continue; } }
                    else rhs = '"' + v.replace(/"/g, '”') + '"';
                    const r = await run(`${cell}=${rhs}`);
                    if (r.labels.length) written++; else if (errors.length < 20) errors.push({ cell, error: cut(hint(r.error), 200) });
                }
            }
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const end = colName(c0 + Math.max(...rows.map((r) => r.length)) - 1) + (r0 + rows.length - 1);
        const result = { range: `${start[0]}:${end}`, written, cleared, failed: errors.length, errors };
        if (!errors.length) delete result.errors;
        result.note = 'Open the spreadsheet with ggb_api setPerspective("GS") if the user should see it.';
        return { ok: written + cleared > 0, edited: written + cleared > 0, partial: errors.length > 0 && written > 0, result, error: written + cleared ? undefined : JSON.stringify(result).slice(0, 3000), summary: `Wrote ${plural(written, 'cell')} at ${start[0]}` + (errors.length ? `, ${errors.length} failed` : '') };
    });
    const unxml = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
    def('read_cas', (input) => {
        noExtra(input, ['offset', 'limit']);
        const offset = arg(input, 'offset', 'int', { min: 0, def: 0 }), limit = arg(input, 'limit', 'int', { min: 1, max: 100, def: 40 });
        const cells = (api().getXML().match(/<cascell[\s\S]*?<\/cascell>/g) || []).map((c, i) => {
            const inp = /<inputCell>[\s\S]*?<expression value="([^"]*)"/.exec(c), outp = /<outputCell>[\s\S]*?<expression value="([^"]*)"/.exec(c);
            const o = { row: i + 1, input: inp ? cut(unxml(inp[1]).trim(), 300) : '' };
            if (outp) o.output = cut(unxml(outp[1]).trim(), 500);
            if (/<outputCell>[\s\S]*?error="true"/.test(c)) o.error = true;
            return o;
        });
        const page = cells.slice(offset, offset + limit);
        const result = { rows: cells.length, offset, cells: page };
        if (offset + page.length < cells.length) result.next_offset = offset + page.length;
        if (!cells.length) result.note = 'The CAS view has no rows. For calculations use cas_batch; it does not need the CAS view.';
        return { ok: true, result, summary: plural(cells.length, 'CAS row') };
    });

    // ---------- views ----------
    const VIEW_IDS = { 1: 'graphics', 2: 'algebra', 4: 'spreadsheet', 8: 'cas', 16: 'graphics2', 32: 'construction_protocol', 64: 'probability', 70: 'data_analysis', 512: 'graphics3d', 4097: 'properties' };
    function openViews() {
        const xml = safe(() => api().getPerspectiveXML(), '') || '';
        return (xml.match(/<view id="\d+"[^>]*visible="true"/g) || []).map((s) => VIEW_IDS[/id="(\d+)"/.exec(s)[1]] || 'view' + /id="(\d+)"/.exec(s)[1]);
    }
    function protocolSteps() {
        const xml = api().getXML();
        const cons = /<construction[\s\S]*?<\/construction>/.exec(xml);
        if (!cons) return [];
        const steps = [], produced = new Set();
        const re = /<command name="([^"]*)"[^>]*>\s*<input([^>]*)\/>\s*<output([^>]*)\/>|<expression label="([^"]*)"[^>]*exp="([^"]*)"|<element type="([^"]*)" label="([^"]*)"/g;
        let m;
        while ((m = re.exec(cons[0]))) {
            if (m[1] != null) {
                const outs = (m[3].match(/a\d+="([^"]*)"/g) || []).map((s) => unxml(/="([^"]*)"/.exec(s)[1])).filter(Boolean);
                const ins = (m[2].match(/a\d+="([^"]*)"/g) || []).map((s) => unxml(/="([^"]*)"/.exec(s)[1]));
                outs.forEach((o) => produced.add(o));
                steps.push({ names: outs, def: `${m[1]}(${ins.join(', ')})` });
            } else if (m[4] != null) { const l = unxml(m[4]); produced.add(l); steps.push({ names: [l], def: unxml(m[5]) }); }
            else { const l = unxml(m[7]); if (!produced.has(l)) { produced.add(l); steps.push({ names: [l], def: '', type: m[6] }); } }
        }
        return steps;
    }
    function protocolShowing(steps) {
        const g = api();
        let k = 0;
        for (let i = 0; i < steps.length; i++) if (steps[i].names.some((n) => safe(() => g.exists(n), false))) k = i + 1;
        return k;
    }
    def('view_state', () => {
        const g = api();
        const out = { language: LANG, open_views: openViews(), objects: g.getAllObjectNames().length };
        for (const [k, v] of [['graphics', 1], ['graphics2', 2]]) {
            const b = bounds(v);
            if (!b || (v === 2 && !out.open_views.includes('graphics2'))) continue;
            out[k] = { xmin: r4(b.xmin), xmax: r4(b.xmax), ymin: r4(b.ymin), ymax: r4(b.ymax), width_px: Math.round(b.px.width), height_px: Math.round(b.px.height), units_per_px: r4(b.px.invXscale), grid: safe(() => g.getGridVisible(v)) };
        }
        const mode = safe(() => g.getMode(), 0);
        out.tool = { mode, name: safe(() => g.getToolName(mode), '') };
        out.rounding = safe(() => g.getRounding());
        out.animation_running = safe(() => g.isAnimationRunning(), false);
        out.cas_rows = safe(() => g.getCASObjectNumber(), 0);
        const steps = safe(() => protocolSteps(), []);
        const showing = protocolShowing(steps);
        out.construction_protocol = { steps: steps.length, showing };
        if (showing < steps.length) out.construction_protocol.warning = 'An earlier step is showing: later objects are hidden and unreachable until protocol_step goes to "last".';
        out.selection = [...selection].filter(exists);
        const u = usedRange();
        if (u) out.spreadsheet_used_range = u.text;
        out.view_letters = 'A algebra, G graphics, D graphics2, T 3D, C CAS, S spreadsheet, B probability, L construction protocol (ggb_api setPerspective, e.g. "AGS")';
        return { ok: true, result: out, summary: `Views: ${out.open_views.join(', ') || 'none'}` };
    });
    def('construction_protocol', (input) => {
        noExtra(input, ['offset', 'limit']);
        const offset = arg(input, 'offset', 'int', { min: 0, def: 0 }), limit = arg(input, 'limit', 'int', { min: 1, max: 150, def: 60 });
        const g = api();
        const steps = protocolSteps();
        const showing = protocolShowing(steps);
        const page = steps.slice(offset, offset + limit).map((s, i) => {
            const o = { step: offset + i + 1, names: s.names.slice(0, 8), def: cut(s.def || safe(() => g.getValueString(s.names[0]), '') || '', 120) };
            const t = s.type || safe(() => g.getObjectType(s.names[0]), '');
            if (t) o.type = t;
            return o;
        });
        const result = { steps: steps.length, showing, list: page };
        if (offset + page.length < steps.length) result.next_offset = offset + page.length;
        result.note = 'Step k is the k-th construction step in order. protocol_step shows the construction up to a step (for replaying it to the user).';
        return { ok: true, result, summary: `${plural(steps.length, 'step')}, showing ${showing}` };
    });
    def('protocol_step', (input) => {
        noExtra(input, ['step']);
        const g = api();
        const steps = protocolSteps();
        if (!steps.length) fail('The construction is empty: there are no steps.');
        const now = protocolShowing(steps);
        let s = input.step;
        if (typeof s === 'string' && /^\d+$/.test(s.trim())) s = +s;
        let k;
        if (s === 'first') k = 1; else if (s === 'last') k = steps.length; else if (s === 'next') k = Math.min(steps.length, now + 1); else if (s === 'previous') k = Math.max(0, now - 1);
        else if (Number.isInteger(s) && s >= 0 && s <= steps.length) k = s;
        else fail(`"step" must be a whole number from 0 (nothing) to ${steps.length}, or "first", "last", "next", "previous".`);
        aiDepth++;
        try { g.setConstructionStep(k - 1); } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const cur = protocolShowing(protocolSteps());
        const at = steps[k - 1];
        const result = { showing: cur, of: steps.length };
        if (at) result.step = { names: at.names.slice(0, 8), def: cut(at.def || safe(() => g.getValueString(at.names[0]), ''), 120) };
        if (cur < steps.length) result.warning = 'Objects after this step are hidden and commands cannot use them. Go to "last" before building or analysing.';
        return { ok: cur === k, result, error: cur === k ? undefined : `GeoGebra is showing step ${cur}, not ${k}.`, summary: `Showing step ${cur} of ${steps.length}` };
    });

    // ---------- seeing: exports ----------
    const stripPng = (s) => String(s || '').replace(/^data:image\/png;base64,/, '');
    const loadImage = (b64) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image decode failed')); i.src = 'data:image/png;base64,' + b64; });
    let lastView = 1; // last Graphics view the user touched (1, 2 or 'T')
    async function withActiveView(view, fn) {
        if (view === 1 && lastView === 1) return fn();
        const sel = (v) => run(`SetActiveView(${v === 'T' ? '"T"' : v})`);
        await sel(view);
        try { return await fn(); } finally { await sel(lastView); }
    }
    // Where an object is drawn in Graphics 1, in world coordinates, computed in
    // JS from small getValue expressions (x(Point(c, 0.25)), f(1.5),
    // x(Vertex(poly, 2)), x(Corner(text, 1))) and XML, without adding objects
    // and without GeoGebra lists. Returns { kind, pts, closed, unbounded, px, ms }:
    // kind point | path | box | none; px: pts are screen pixels of Graphics 1;
    // unbounded: the samples depend on the visible window (re-sample when it moves).
    const valueOf = (expr) => { const v = safe(() => api().getValue(expr), NaN); return typeof v === 'number' && isFinite(v) ? v : null; };
    const xyOf = (pt) => { const x = valueOf(`x(${pt})`); if (x == null) return null; const y = valueOf(`y(${pt})`); return y == null ? null : [x, y]; };
    const POLY = /^(polygon|triangle|quadrilateral|pentagon|hexagon|polyline|penstroke)$/;
    const UNBOUNDED = /^(line|ray|function|hyperbola|parabola|doubleline|parallellines|intersectinglines|conic|implicitpoly|implicitcurve|curvecartesian|locus)$/;
    function geomOf(name, n) {
        const g = api(), t0 = performance.now();
        const type = String(safe(() => g.getObjectType(name), '')).toLowerCase();
        const out = (o) => Object.assign({ type, pts: [], ms: Math.round(performance.now() - t0) }, o);
        if (!type || /3d|plane|sphere|quadric|surface|net|polyhedron|pyramid|prism|cone|cylinder|cube|tetrahedron/.test(type)) return out({ kind: 'none', reason: '3D only' });
        if (!safe(() => g.isDefined(name), true)) return out({ kind: 'none', reason: 'undefined' });
        const vb = bounds(1);
        if (type === 'point') { const x = safe(() => g.getXcoord(name), NaN), y = safe(() => g.getYcoord(name), NaN); return isFinite(x) && isFinite(y) ? out({ kind: 'point', pts: [[x, y]] }) : out({ kind: 'none', reason: 'undefined' }); }
        const xml = safe(() => g.getXML(name), '') || '';
        if (type === 'line' && vb) {
            const m = /<coords x="([^"]+)" y="([^"]+)" z="([^"]+)"/.exec(xml);
            if (!m) return out({ kind: 'none' });
            const [a, b, c] = [+m[1], +m[2], +m[3]];
            const padX = (vb.xmax - vb.xmin) * 0.1, padY = (vb.ymax - vb.ymin) * 0.1;
            const X0 = vb.xmin - padX, X1 = vb.xmax + padX, Y0 = vb.ymin - padY, Y1 = vb.ymax + padY;
            const hits = [];
            if (Math.abs(b) > 1e-14) for (const x of [X0, X1]) { const y = -(a * x + c) / b; if (y >= Y0 && y <= Y1) hits.push([x, y]); }
            if (Math.abs(a) > 1e-14) for (const y of [Y0, Y1]) { const x = -(b * y + c) / a; if (x >= X0 && x <= X1) hits.push([x, y]); }
            if (hits.length < 2) return out({ kind: 'none', reason: 'outside the visible window' });
            hits.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
            return out({ kind: 'path', pts: [hits[0], hits[hits.length - 1]], unbounded: true });
        }
        if (type === 'segment') { const p = xyOf(`Point(${name},0)`), q = xyOf(`Point(${name},1)`); return p && q ? out({ kind: 'path', pts: [p, q] }) : out({ kind: 'none' }); }
        if (type === 'ray' && vb) {
            const p = xyOf(`Point(${name},0)`), q = xyOf(`Point(${name},0.5)`);
            if (!p || !q || (p[0] === q[0] && p[1] === q[1])) return out({ kind: 'none' });
            const d = Math.hypot(q[0] - p[0], q[1] - p[1]), far = 3 * Math.hypot(vb.xmax - vb.xmin, vb.ymax - vb.ymin) + Math.hypot(p[0] - (vb.xmin + vb.xmax) / 2, p[1] - (vb.ymin + vb.ymax) / 2);
            return out({ kind: 'path', pts: [p, [p[0] + (q[0] - p[0]) / d * far, p[1] + (q[1] - p[1]) / d * far]], unbounded: true });
        }
        if (type === 'vector') {
            const vx = safe(() => g.getXcoord(name), NaN), vy = safe(() => g.getYcoord(name), NaN);
            if (!isFinite(vx) || !isFinite(vy)) return out({ kind: 'none' });
            let st = [0, 0];
            const se = /<startPoint exp="([^"]+)"/.exec(xml), sc = /<startPoint x="([^"]+)" y="([^"]+)" z="([^"]+)"/.exec(xml);
            if (se) st = xyOf(unxml(se[1])) || st; else if (sc && +sc[3]) st = [+sc[1] / +sc[3], +sc[2] / +sc[3]];
            return out({ kind: 'path', pts: [st, [st[0] + vx, st[1] + vy]] });
        }
        if (POLY.test(type)) {
            const pts = []; // getValue cannot read list lengths, so walk the vertices until one is undefined
            for (let i = 1; i <= 400; i++) { const p = xyOf(`Vertex(${name},${i})`); if (!p) break; pts.push(p); }
            if (pts.filter(Boolean).length >= 2) return out({ kind: 'path', pts, closed: type !== 'polyline' && type !== 'penstroke' });
        }
        if (type === 'function' && vb) {
            const m = Math.max(n, 240), pts = [];
            for (let i = 0; i <= m; i++) { const x = vb.xmin + (vb.xmax - vb.xmin) * i / m, y = valueOf(`${name}(${N(x)})`); pts.push(y == null ? null : [x, y]); }
            return pts.some(Boolean) ? out({ kind: 'path', pts, unbounded: true, sampled: true }) : out({ kind: 'none', reason: 'undefined in the visible window' });
        }
        if (/^(text|image|button|textfield|boolean|numeric|angle|list|combobox|dropdown|inputbox)$/.test(type)) {
            if (!safe(() => g.getVisible(name), false)) return out({ kind: 'none', reason: 'not shown in Graphics 1' });
            const cs = [1, 2, 3, 4].map((k) => xyOf(`Corner(${name},${k})`)).filter(Boolean);
            if (cs.length >= 2) return out({ kind: 'box', pts: cs });
            // sliders, checkboxes, buttons and input boxes pinned to the screen: their XML has pixels
            const sl = /<slider [^>]*\bx="([^"]+)" y="([^"]+)"[^>]*>/.exec(xml);
            const abs = /<absoluteScreenLocation x="([^"]+)" y="([^"]+)"/.exec(xml);
            const dim = /<dimensions width="([^"]+)" height="([^"]+)"/.exec(xml);
            if (sl) {
                const w = +(/\bwidth="([^"]+)"/.exec(sl[0]) || [0, 200])[1], horiz = !/horizontal="false"/.test(sl[0]), fixed = /fixed="true"/.test(sl[0]) || /absoluteScreenLocation/.test(xml);
                const x = +sl[1], y = +sl[2];
                if (fixed) return out({ kind: 'box', px: true, pts: horiz ? [[x - 8, y - 14], [x + w + 8, y + 14]] : [[x - 14, y - w - 8], [x + 14, y + 8]] });
                if (vb) { const wx = w * vb.px.invXscale, wy = w * vb.px.invYscale; return out({ kind: 'box', pts: horiz ? [[x, y - 14 * vb.px.invYscale], [x + wx, y + 14 * vb.px.invYscale]] : [[x - 14 * vb.px.invXscale, y], [x + 14 * vb.px.invXscale, y + wy]] }); }
            }
            if (abs) { const x = +abs[1], y = +abs[2], w = dim ? +dim[1] : 40, h = dim ? +dim[2] : 28; return out({ kind: 'box', px: true, pts: [[x - 4, y - 4], [x + Math.max(w, 24) + 4, y + Math.max(h, 20) + 4]] }); }
            return out({ kind: 'none', reason: type === 'numeric' || type === 'angle' ? 'a number not shown as a slider' : type === 'list' ? 'a list (highlight its elements by name)' : 'no position' });
        }
        if ((type === 'circle' || type === 'ellipse')) {
            // exact from the conic matrix: A0 x² + A1 y² + A2 + 2 A3 xy + 2 A4 x + 2 A5 y = 0
            const mm = /<matrix A0="([^"]+)" A1="([^"]+)" A2="([^"]+)" A3="([^"]+)" A4="([^"]+)" A5="([^"]+)"/.exec(xml);
            if (mm) {
                const [A0, A1, A2, A3, A4, A5] = mm.slice(1).map(Number);
                const det = A0 * A1 - A3 * A3;
                if (det > 0) {
                    const cx = (-A4 * A1 + A5 * A3) / det, cy = (-A5 * A0 + A4 * A3) / det, k = A2 + A4 * cx + A5 * cy;
                    const tr = (A0 + A1) / 2, dd = Math.sqrt(Math.max(0, ((A0 - A1) / 2) ** 2 + A3 * A3)), l1 = tr + dd, l2 = tr - dd;
                    const ang = 0.5 * Math.atan2(2 * A3, A0 - A1), ux = Math.cos(ang), uy = Math.sin(ang);
                    if (-k / l1 > 0 && -k / l2 > 0) {
                        const a = Math.sqrt(-k / l1), b = Math.sqrt(-k / l2), m = Math.max(48, n), pts = [];
                        for (let i = 0; i < m; i++) { const t = 2 * Math.PI * i / m, p = a * Math.cos(t), q = b * Math.sin(t); pts.push([cx + p * ux - q * uy, cy + p * uy + q * ux]); }
                        return out({ kind: 'path', pts, closed: true });
                    }
                }
            }
        }
        // conics, arcs, curves, loci, implicit curves: walk the path parameter
        const m = Math.max(24, n), pts = [];
        for (let i = 0; i <= m; i++) pts.push(xyOf(`Point(${name},${N(i / m)})`));
        if (pts.filter(Boolean).length >= 2) return out({ kind: 'path', pts, closed: /^(circle|ellipse)$/.test(type), unbounded: UNBOUNDED.test(type), sampled: true });
        return out({ kind: 'none', reason: 'not a drawn path' });
    }
    def('export_view', async (input) => {
        noExtra(input, ['view', 'objects', 'region', 'padding', 'scale']);
        const view = arg(input, 'view', 'enum', { of: ['graphics', 'graphics2', '3d', 'app'], def: 'graphics' });
        const objects = arg(input, 'objects', 'strings', { max: 20, each: 80 });
        const region = arg(input, 'region', 'object');
        const padding = arg(input, 'padding', 'number', { min: 0, max: 5, def: 0.25 });
        const scaleIn = arg(input, 'scale', 'number', { min: 0.5, max: 4, def: 2 });
        const g = api();
        const open = openViews();
        if (view === 'app') {
            const b64 = await new Promise((res) => { let done = false; try { g.getScreenshotBase64((s) => { done = true; res(stripPng(s)); }); } catch (e) { res(''); } setTimeout(() => { if (!done) res(''); }, 6000); });
            if (!b64) fail('GeoGebra did not return a screenshot. Use look with view "window" instead.');
            return { ok: true, image: b64, result: `Screenshot of every open GeoGebra view as drawn (${open.join(', ')}), without the AI panel.`, summary: 'All open views' };
        }
        if ((objects || region) && view !== 'graphics') fail('"objects" and "region" only work with view "graphics" (Graphics 1). Export the other view whole.');
        if (view === 'graphics2' && !open.includes('graphics2')) fail('Graphics 2 is not open. Open it with ggb_api setPerspective("AGD") first.');
        if (view === '3d' && !open.includes('graphics3d')) fail('The 3D view is not open. Open it with ggb_api setPerspective("AT") or "AGT" first.');
        const v = viewProps(view === 'graphics2' ? 2 : 1);
        if (view !== '3d' && !v) fail('That Graphics view is not visible right now.');
        let box = null, missing = [];
        if (region) {
            for (const k of ['xmin', 'xmax', 'ymin', 'ymax']) if (typeof region[k] !== 'number' || !isFinite(region[k])) fail('"region" needs finite numbers xmin, xmax, ymin, ymax.');
            if (!(region.xmax > region.xmin && region.ymax > region.ymin)) fail('"region": xmax must exceed xmin and ymax must exceed ymin.');
            box = { x0: region.xmin, x1: region.xmax, y0: region.ymin, y1: region.ymax };
        } else if (objects && objects.length) {
            const vb = bounds(1);
            const toWorld = (p) => [v.xMin + p[0] * v.invXscale, v.yMin + (v.height - p[1]) * v.invYscale];
            for (const n of objects) {
                if (!exists(n)) { missing.push(n); continue; }
                const s = geomOf(n, 60);
                for (let p of s.pts) {
                    if (!p || !isFinite(p[0]) || !isFinite(p[1])) continue;
                    if (s.px) p = toWorld(p);
                    if (s.unbounded && vb && (p[0] < vb.xmin || p[0] > vb.xmax || p[1] < vb.ymin || p[1] > vb.ymax)) continue;
                    if (!box) box = { x0: p[0], x1: p[0], y0: p[1], y1: p[1] };
                    else { box.x0 = Math.min(box.x0, p[0]); box.x1 = Math.max(box.x1, p[0]); box.y0 = Math.min(box.y0, p[1]); box.y1 = Math.max(box.y1, p[1]); }
                }
            }
            if (!box) fail(`None of these objects has a position in Graphics 1: ${objects.join(', ')}.` + (missing.length ? ` Not found: ${missing.join(', ')}.` : ''));
            const w = box.x1 - box.x0, h = box.y1 - box.y0;
            const minW = v.invXscale * 60, minH = v.invYscale * 60;
            const px = Math.max(w, minW) * padding + (w < minW ? (minW - w) / 2 : 0), py = Math.max(h, minH) * padding + (h < minH ? (minH - h) / 2 : 0);
            const vis = bounds(1), inside = vis && box.x0 >= vis.xmin && box.x1 <= vis.xmax && box.y0 >= vis.ymin && box.y1 <= vis.ymax;
            box = { x0: box.x0 - px, x1: box.x1 + px, y0: box.y0 - py, y1: box.y1 + py };
            if (inside) box = { x0: Math.max(vis.xmin, box.x0), x1: Math.min(vis.xmax, box.x1), y0: Math.max(vis.ymin, box.y0), y1: Math.min(vis.ymax, box.y1) };
        }
        const W = v ? v.width : 800, H = v ? v.height : 600;
        const scale = Math.max(0.25, Math.min(scaleIn, 4000 / Math.max(W, H)));
        let png = '', shown = null;
        aiDepth++;
        try {
            const vis = bounds(1);
            if (box && vis && box.x0 >= vis.xmin - 1e-9 && box.x1 <= vis.xmax + 1e-9 && box.y0 >= vis.ymin - 1e-9 && box.y1 <= vis.ymax + 1e-9) {
                // Inside the visible window: export the whole view sharper and crop. The user's
                // view is never touched (setCoordSystem would drift its scale by a rounding error).
                const pxW = (box.x1 - box.x0) / v.invXscale, pxH = (box.y1 - box.y0) / v.invYscale;
                const s = Math.max(0.5, Math.min(4, Math.max(scaleIn, 1400 / Math.max(pxW, pxH, 1)), 5000 / Math.max(W, H)));
                const full = await loadImage(stripPng(g.getPNGBase64(s, false, 72)));
                const kx = full.naturalWidth / W, ky = full.naturalHeight / H;
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(pxW * kx)); c.height = Math.max(1, Math.round(pxH * ky));
                c.getContext('2d').drawImage(full, (box.x0 - vis.xmin) / v.invXscale * kx, (vis.ymax - box.y1) / v.invYscale * ky, pxW * kx, pxH * ky, 0, 0, c.width, c.height);
                png = stripPng(c.toDataURL('image/png'));
                shown = { xmin: r4(box.x0), xmax: r4(box.x1), ymin: r4(box.y0), ymax: r4(box.y1) };
            } else if (box) {
                // Outside the visible window: move the view for the picture and back.
                // Keep the user's axis ratio: grow the box to the view's shape.
                const k = v.invXscale / v.invYscale;
                let w = box.x1 - box.x0, h = box.y1 - box.y0;
                if ((w / W) > k * (h / H)) { const h2 = (w / W) / k * H; box.y0 -= (h2 - h) / 2; box.y1 += (h2 - h) / 2; }
                else { const w2 = k * (h / H) * W; box.x0 -= (w2 - w) / 2; box.x1 += (w2 - w) / 2; }
                const b0 = bounds(1);
                try { g.setCoordSystem(box.x0, box.x1, box.y0, box.y1); png = stripPng(g.getPNGBase64(scale, false, 72)); }
                finally { g.setCoordSystem(b0.xmin, b0.xmax, b0.ymin, b0.ymax); }
                shown = { xmin: r4(box.x0), xmax: r4(box.x1), ymin: r4(box.y0), ymax: r4(box.y1) };
            } else {
                png = await withActiveView(view === 'graphics2' ? 2 : view === '3d' ? 'T' : 1, () => stripPng(g.getPNGBase64(view === '3d' ? Math.min(scale, 1.5) : scale, false, 72)));
                if (v && view !== '3d') { const b = bounds(view === 'graphics2' ? 2 : 1); shown = { xmin: r4(b.xmin), xmax: r4(b.xmax), ymin: r4(b.ymin), ymax: r4(b.ymax) }; }
            }
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        if (!png) fail('GeoGebra returned no image for this view.');
        if (png.length > 1500000) { // too heavy for a tool result: shrink in the page
            const img = await loadImage(png);
            const f = Math.sqrt(1100000 / png.length);
            const c = document.createElement('canvas');
            c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            png = stripPng(c.toDataURL('image/png'));
        }
        const what = view === '3d' ? '3D Graphics view' : view === 'graphics2' ? 'Graphics 2' : 'Graphics 1';
        const text = `${what}` + (shown ? ` showing x ${shown.xmin} to ${shown.xmax}, y ${shown.ymin} to ${shown.ymax}` : '') + (box ? ' (zoomed for this picture only; the user\'s view is unchanged)' : '') + (missing.length ? `. Not found: ${missing.join(', ')}` : '') + '.';
        return { ok: true, image: png, result: text, summary: box ? `Zoomed picture${objects ? ' of ' + short(objects.join(', '), 40) : ''}` : what };
    });

    def('filmstrip', async (input) => {
        noExtra(input, ['object', 'values', 'from', 'to', 'frames', 'scale']);
        const name = arg(input, 'object', 'string', { req: true, max: 80 });
        const g = api();
        if (!exists(name)) fail(`No object named "${name}".`);
        const type = g.getObjectType(name);
        if (!(type === 'numeric' || type === 'angle') || !safe(() => g.isIndependent(name), false)) fail(`"${name}" must be a free number or slider (it is a ${type}${safe(() => g.isIndependent(name), false) ? '' : ' that depends on other objects'}).`);
        let values = input.values;
        if (values != null) {
            if (!Array.isArray(values) || values.length < 2 || values.length > 8 || values.some((v) => typeof v !== 'number' || !isFinite(v))) fail('"values" must be 2 to 8 finite numbers.');
        } else {
            const a = arg(input, 'from', 'number', { req: true }), b = arg(input, 'to', 'number', { req: true });
            const n = arg(input, 'frames', 'int', { min: 2, max: 8, def: 4 });
            values = Array.from({ length: n }, (_, i) => +(a + (b - a) * i / (n - 1)).toPrecision(10));
        }
        const v = viewProps(1);
        if (!v) fail('Graphics 1 is not visible.');
        const cols = values.length <= 4 ? values.length : Math.ceil(values.length / 2), rowsN = Math.ceil(values.length / cols);
        const cellW = Math.min(520, Math.floor(1800 / cols));
        const scale = arg(input, 'scale', 'number', { min: 0.2, max: 2, def: Math.min(1, cellW / v.width) });
        const xml0 = g.getXML();
        const old = g.getValue(name);
        const shots = [];
        aiDepth++;
        try {
            for (const val of values) { g.setValue(name, val); shots.push({ val: g.getValue(name), png: stripPng(g.getPNGBase64(scale, false, 72)) }); }
        } finally { g.setValue(name, old); aiDepth--; aiUntil = Date.now() + 80; }
        const imgs = await Promise.all(shots.map((s) => loadImage(s.png)));
        const w = imgs[0].naturalWidth, h = imgs[0].naturalHeight, pad = 6, head = 22;
        const c = document.createElement('canvas');
        c.width = cols * w + (cols + 1) * pad; c.height = rowsN * (h + head) + (rowsN + 1) * pad;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif'; ctx.textBaseline = 'middle';
        imgs.forEach((im, i) => {
            const x = pad + (i % cols) * (w + pad), y = pad + Math.floor(i / cols) * (h + head + pad);
            ctx.fillStyle = '#1a1825'; ctx.fillText(`${name} = ${+shots[i].val.toPrecision(6)}`, x + 2, y + head / 2);
            ctx.drawImage(im, x, y + head);
            ctx.strokeStyle = '#c9c8d0'; ctx.strokeRect(x + 0.5, y + head + 0.5, w - 1, h - 1);
        });
        const edited = g.getXML() !== xml0;
        return { ok: true, image: stripPng(c.toDataURL('image/png')), edited: edited || undefined, result: `Graphics 1 at ${name} = ${shots.map((s) => +s.val.toPrecision(6)).join(', ')} (left to right, top to bottom). ${name} is back at ${+old.toPrecision(10)}.`, summary: `${values.length} frames of ${name}` };
    });

    // ---------- styling in bulk ----------
    const hexRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()); if (!m) return null; const v = parseInt(m[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
    const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '&#10;');
    // Replace, add or remove one child tag of an <element>. GeoGebra resets
    // every style a merged element leaves out, so always send the whole element.
    function setTag(xml, tag, attrs) {
        const re = new RegExp('[ \\t]*<' + tag + '\\b[^>]*/>\\n?');
        const has = re.test(xml);
        if (attrs == null) return has ? xml.replace(re, '') : xml;
        const line = `\t<${tag} ${attrs}/>\n`;
        return has ? xml.replace(re, line) : xml.replace(/<\/element>/, line + '</element>');
    }
    function mergeElement(name, change) {
        const g = api();
        const x0 = g.getXML(name);
        if (!x0) fail(`Could not read the XML of "${name}".`);
        const x1 = change(x0);
        if (x1 === x0) return false;
        g.evalXML(x1);
        return g.getXML(name) !== x0;
    }
    const LABEL_MODES = { name: 0, name_value: 1, value: 2, caption: 3, caption_value: 9 };
    const PROP_KEYS = ['color', 'opacity', 'thickness', 'line_style', 'point_size', 'point_style', 'visible', 'label_visible', 'label_mode', 'caption', 'layer', 'fixed', 'selectable', 'trace', 'auxiliary', 'show_if', 'dynamic_color'];
    def('set_properties', async (input) => {
        noExtra(input, ['names', 'match', 'props']);
        const names = arg(input, 'names', 'strings', { max: 300, each: 80 });
        const match = arg(input, 'match', 'object');
        const p = arg(input, 'props', 'object', { req: true });
        noExtra(p, PROP_KEYS);
        if (!Object.keys(p).length) fail('"props" is empty. Properties: ' + PROP_KEYS.join(', ') + '.');
        const g = api();
        let targets = [];
        const missing = [];
        if (names) for (const n of names) (exists(n) ? targets : missing).push(n);
        if (match) {
            noExtra(match, ['types', 'name', 'visible', 'free', 'depends_on']);
            const f = { types: arg(match, 'types', 'strings', { max: 20, each: 40 }), name: arg(match, 'name', 'string', { max: 80 }), visible: arg(match, 'visible', 'bool'), free: arg(match, 'free', 'bool'), depends_on: arg(match, 'depends_on', 'string', { max: 80 }) };
            if (!Object.values(f).some((x) => x != null)) fail('"match" needs at least one of types, name, visible, free, depends_on.');
            targets = targets.concat(selectObjects(f));
        }
        if (!names && !match) fail('Give "names" (array) or "match" ({ types, name, ... }) to say which objects to change.');
        targets = [...new Set(targets)];
        if (!targets.length) fail('No object matched.' + (missing.length ? ` Not found: ${missing.join(', ')}.` : ''));
        if (targets.length > 300) fail(`${targets.length} objects matched; narrow it to 300 or fewer.`);
        // validate everything before touching anything
        const color = p.color != null ? hexRgb(p.color) : null;
        if (p.color != null && !color) fail('color must be a hex value like "#1E88E5".');
        const rng = (k, lo, hi, int) => { if (p[k] != null && (typeof p[k] !== 'number' || p[k] < lo || p[k] > hi || (int && !Number.isInteger(p[k])))) fail(`${k} must be ${int ? 'a whole number' : 'a number'} from ${lo} to ${hi}.`); };
        rng('opacity', 0, 1); rng('thickness', 1, 13, true); rng('line_style', 0, 4, true); rng('point_size', 1, 9, true); rng('point_style', 0, 10, true); rng('layer', 0, 9, true);
        for (const k of ['visible', 'label_visible', 'fixed', 'selectable', 'trace', 'auxiliary']) if (p[k] != null && typeof p[k] !== 'boolean') fail(`${k} must be true or false.`);
        if (p.label_mode != null && !(p.label_mode in LABEL_MODES)) fail('label_mode must be one of: ' + Object.keys(LABEL_MODES).join(', ') + '.');
        if (p.caption != null && (typeof p.caption !== 'string' || p.caption.length > 300)) fail('caption must be a string of at most 300 characters.');
        if (p.show_if != null && (typeof p.show_if !== 'string' || p.show_if.length > 400 || MUTATING.test(p.show_if))) fail('show_if must be a boolean GeoGebra expression such as "a > 2" or "showProof" (empty string removes the condition).');
        if (p.dynamic_color != null && !(Array.isArray(p.dynamic_color) && (p.dynamic_color.length === 0 || p.dynamic_color.length === 3) && p.dynamic_color.every((x) => typeof x === 'string' && x.length <= 200 && !MUTATING.test(x)))) fail('dynamic_color must be three expressions [red, green, blue], each giving 0 to 1 (for example ["a/10", "0", "1 - a/10"]), or [] to remove it.');
        const failed = [];
        let changed = 0;
        aiDepth++;
        try {
            for (const n of targets) {
                const x0 = g.getXML(n);
                const errs = [];
                const t = (label, fn) => { try { fn(); } catch (e) { errs.push(label); } };
                if (color) t('color', () => g.setColor(n, color[0], color[1], color[2]));
                if (p.opacity != null) t('opacity', () => g.setFilling(n, p.opacity));
                if (p.thickness != null) t('thickness', () => g.setLineThickness(n, p.thickness));
                if (p.line_style != null) t('line_style', () => g.setLineStyle(n, p.line_style));
                if (p.point_size != null) t('point_size', () => g.setPointSize(n, p.point_size));
                if (p.point_style != null) t('point_style', () => g.setPointStyle(n, p.point_style));
                if (p.visible != null) t('visible', () => g.setVisible(n, p.visible));
                if (p.caption != null) t('caption', () => { g.setCaption(n, p.caption); if (p.label_mode == null && p.caption) { g.setLabelStyle(n, 3); g.setLabelVisible(n, true); } });
                if (p.label_mode != null) t('label_mode', () => { g.setLabelStyle(n, LABEL_MODES[p.label_mode]); if (p.label_visible == null) g.setLabelVisible(n, true); });
                if (p.label_visible != null) t('label_visible', () => g.setLabelVisible(n, p.label_visible));
                if (p.layer != null) t('layer', () => g.setLayer(n, p.layer));
                if (p.fixed != null || p.selectable != null) t('fixed', () => g.setFixed(n, p.fixed != null ? p.fixed : safe(() => g.isFixed(n), false), p.selectable != null ? p.selectable : safe(() => g.isSelectionAllowed(n), true)));
                if (p.trace != null) t('trace', () => g.setTrace(n, p.trace));
                if (p.auxiliary != null) t('auxiliary', () => g.setAuxiliary(n, p.auxiliary));
                if (p.show_if != null) {
                    if (p.show_if.trim()) { const r = await run(`SetConditionToShowObject(${n},${p.show_if})`); if (r.error) errs.push('show_if: ' + short(r.error, 80)); else if (!/<condition\b[^>]*showObject=/.test(g.getXML(n))) errs.push('show_if: GeoGebra did not accept the condition'); }
                    else t('show_if', () => mergeElement(n, (x) => x.replace(/[ \t]*<condition\b[^>]*\/>\n?/, '')));
                }
                if (p.dynamic_color != null) {
                    if (p.dynamic_color.length) { const r = await run(`SetDynamicColor(${n},${p.dynamic_color.join(',')})`); if (r.error) errs.push('dynamic_color: ' + short(r.error, 80)); }
                    else t('dynamic_color', () => mergeElement(n, (x) => x.replace(/(<objColor\b[^>]*?)\s+dynamicr="[^"]*"\s+dynamicg="[^"]*"\s+dynamicb="[^"]*"(\s+dynamica="[^"]*")?(\s+colorSpace="[^"]*")?/, '$1')));
                }
                if (g.getXML(n) !== x0) changed++;
                if (errs.length && failed.length < 20) failed.push({ name: n, failed: errs });
            }
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const result = { matched: targets.length, changed, unchanged: targets.length - changed, names: targets.slice(0, 40) };
        if (targets.length > 40) result.more_names = targets.length - 40;
        if (missing.length) result.not_found = missing.slice(0, 20);
        if (failed.length) result.problems = failed;
        return { ok: changed > 0 || !failed.length, edited: changed > 0, partial: failed.length > 0 && changed > 0, result, error: !changed && failed.length ? JSON.stringify(result).slice(0, 3000) : undefined, summary: `Styled ${plural(changed, 'object')}: ${short(Object.keys(p).join(', '), 50)}` };
    });

    // ---------- scripts, controls, texts ----------
    function readScripts(name) {
        const xml = api().getXML(name) || '';
        const out = {};
        for (const lang of ['ggbscript', 'javascript']) {
            const m = new RegExp('<' + lang + '\\b([^>]*)/>').exec(xml);
            if (!m) continue;
            const v = /\bval="([^"]*)"/.exec(m[1]), u = /\bonUpdate="([^"]*)"/.exec(m[1]);
            // a blank script (one space) is how a script is removed: GeoGebra ignores empty ones
            if (v && unxml(v[1]).trim()) out.click = { language: lang, script: unxml(v[1]) };
            if (u && unxml(u[1]).trim()) out.update = { language: lang, script: unxml(u[1]) };
        }
        return out;
    }
    // GeoGebra merges element XML and its reader skips empty script attributes,
    // so neither a dropped tag nor val="" removes a script (the old one stays).
    // A script of one space is accepted and does nothing: that is the removal.
    // (A true removal needs a whole-file setXML: slow on big files, resets
    // selection, re-runs the CAS view. Not worth it for an inert blank.)
    function writeScript(name, on, language, script) {
        const before = readScripts(name);
        const cur = Object.assign({}, before);
        if (script) cur[on] = { language, script }; else delete cur[on];
        return mergeElement(name, (xml) => {
            for (const lang of ['ggbscript', 'javascript']) {
                const attr = (slot) => {
                    if (cur[slot]) return cur[slot].language === lang ? xmlEsc(cur[slot].script) : '';
                    return before[slot] && before[slot].language === lang ? ' ' : '';
                };
                const click = attr('click'), upd = attr('update');
                xml = setTag(xml, lang, click || upd || new RegExp('<' + lang + '\\b').test(xml) ? `val="${click}" onUpdate="${upd}"` : null);
            }
            return xml;
        });
    }
    def('set_script', (input) => {
        noExtra(input, ['name', 'on', 'language', 'script']);
        const name = arg(input, 'name', 'string', { req: true, max: 80 });
        const on = arg(input, 'on', 'enum', { of: ['click', 'update'], req: true });
        const language = arg(input, 'language', 'enum', { of: ['ggbscript', 'javascript'], def: 'ggbscript' });
        const script = arg(input, 'script', 'string', { req: true, empty: true, max: 6000 });
        if (!exists(name)) fail(`No object named "${name}".`);
        if (!script.trim() && !readScripts(name)[on]) return { ok: true, result: { name, scripts: readScripts(name), note: `"${name}" has no ${on} script.` }, summary: `No ${on} script on ${name}` };
        aiDepth++;
        let changed;
        try { changed = writeScript(name, on, language, script.trim()); } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const now = readScripts(name);
        const okNow = script.trim() ? !!(now[on] && now[on].script === script.trim() && now[on].language === language) : !now[on];
        if (!okNow) return bad(`GeoGebra did not keep the ${on} script on "${name}". Scripts now: ${JSON.stringify(now).slice(0, 300)}`);
        return { ok: true, edited: changed, result: { name, scripts: now, note: script.trim() ? (on === 'click' ? 'Runs when the user clicks the object. Test it with run_commands ["RunClickScript(' + name + ')"].' : 'Runs every time the object changes. Avoid scripts that change the object itself (endless loop).') : 'Script removed (GeoGebra keeps an empty script slot that does nothing).' }, summary: script.trim() ? `${on} script on ${name}` : `Removed ${on} script from ${name}` };
    });

    async function placeAbsolute(name, x, y) {
        const r = await run(`SetCoords(${name},${N(Math.round(x))},${N(Math.round(y))})`);
        return !r.error;
    }
    def('add_control', async (input) => {
        noExtra(input, ['kind', 'name', 'caption', 'min', 'max', 'step', 'value', 'linked', 'shows', 'options', 'script', 'x', 'y']);
        const kind = arg(input, 'kind', 'enum', { of: ['slider', 'checkbox', 'button', 'input_box', 'dropdown'], req: true });
        let name = arg(input, 'name', 'string', { max: 40 });
        const caption = arg(input, 'caption', 'string', { max: 120, empty: true });
        const script = arg(input, 'script', 'string', { max: 4000 });
        const x = arg(input, 'x', 'number', { min: 0, max: 4000 }), y = arg(input, 'y', 'number', { min: 0, max: 4000 });
        if ((x == null) !== (y == null)) fail('Give both "x" and "y" (pixels from the top left of Graphics 1), or neither.');
        const g = api();
        if (name) {
            if (!new RegExp('^' + LABEL + '$').test(name)) fail(`"${name}" is not a valid GeoGebra name. Start with a letter; letters, digits and one _subscript.`);
            if (exists(name)) fail(`"${name}" already exists. Choose another name or change the existing object.`);
        }
        if (protocolPartial()) fail('The construction protocol is showing an earlier step. Call protocol_step with step "last" first.');
        const q = (s) => '"' + String(s).replace(/"/g, '”') + '"';
        const pre = name ? name + '=' : '';
        const before = new Set(g.getAllObjectNames());
        let cmd;
        if (kind === 'slider') {
            const min = arg(input, 'min', 'number', { def: -5 }), max = arg(input, 'max', 'number', { def: 5 });
            if (!(max > min)) fail('"max" must be greater than "min".');
            const step = arg(input, 'step', 'number', { min: 1e-9, max: max - min, def: (max - min) / 100 });
            cmd = `${pre}Slider(${N(min)},${N(max)},${N(step)})`;
        } else if (kind === 'checkbox') {
            const shows = arg(input, 'shows', 'strings', { max: 40, each: 80, def: [] });
            for (const s of shows) if (!exists(s)) fail(`shows: no object named "${s}".`);
            cmd = `${pre}Checkbox(${caption ? q(caption) : '""'}${shows.length ? ',{' + shows.join(',') + '}' : ''})`;
        } else if (kind === 'button') {
            cmd = `${pre}Button(${q(caption || 'OK')})`;
        } else if (kind === 'input_box') {
            const linked = arg(input, 'linked', 'string', { max: 80 });
            if (linked && !exists(linked)) fail(`linked: no object named "${linked}".`);
            cmd = `${pre}InputBox(${linked || ''})`;
        } else {
            const options = arg(input, 'options', 'strings', { req: true, min: 1, max: 60, each: 120 });
            cmd = `${pre}{${options.map(q).join(',')}}`;
        }
        aiDepth++;
        let made, notes = [];
        try {
            const r = await run(cmd);
            made = g.getAllObjectNames().filter((n) => !before.has(n));
            if (!r.labels.length || !made.length) return bad(`Could not create the ${kind}: ${hint(r.error)}`);
            name = r.labels[0];
            if (kind === 'slider' && input.value != null) { const v = arg(input, 'value', 'number'); g.setValue(name, v); }
            if (kind === 'checkbox' && input.value != null) g.setValue(name, input.value === true || input.value === 1 ? 1 : 0);
            if (kind === 'dropdown') {
                const okDd = safe(() => mergeElement(name, (xml) => setTag(xml, 'comboBox', 'val="true"')), false);
                if (!okDd || !/<comboBox val="true"/.test(g.getXML(name))) notes.push('GeoGebra did not switch the list to a drop-down; it is a plain list.');
                safe(() => g.setVisible(name, true));
                if (input.value != null && Number.isInteger(input.value)) await run(`SetValue(${name},${input.value})`);
            }
            if (caption && kind !== 'button' && kind !== 'checkbox') { g.setCaption(name, caption); if (kind === 'slider') { g.setLabelStyle(name, 9); } else g.setLabelStyle(name, 3); g.setLabelVisible(name, true); }
            if (x != null) {
                let placed;
                if (kind === 'slider') placed = safe(() => { mergeElement(name, (xml) => xml.replace(/(<slider\b[^>]*?)\sx="[^"]*"\sy="[^"]*"/, `$1 x="${Math.round(x)}" y="${Math.round(y)}"`).replace(/absoluteScreenLocation="false"/, 'absoluteScreenLocation="true"')); return new RegExp(`<slider\\b[^>]*\\sx="${Math.round(x)}"`).test(g.getXML(name)); }, false);
                else placed = await placeAbsolute(name, x, y);
                if (!placed) notes.push('Could not set the position; GeoGebra placed it itself.');
            }
            if (script) {
                const on = kind === 'button' ? 'click' : 'update';
                safe(() => writeScript(name, on, 'ggbscript', script.trim()));
                const s = readScripts(name);
                if (!s[on]) notes.push('The script was not stored; set it with set_script.');
            }
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const result = { created: brief(name), kind };
        if (made.length > 1) result.also_created = made.filter((n) => n !== name).slice(0, 8);
        if (script) result.script_runs_on = kind === 'button' ? 'click' : 'every change of its value';
        if (kind === 'dropdown') result.use = `SelectedIndex(${name}) is the chosen position, SelectedElement(${name}) the chosen text.`;
        if (kind === 'checkbox') result.use = `${name} is a boolean: use it in conditions (set_properties show_if "${name}").`;
        if (notes.length) result.notes = notes;
        return { ok: true, edited: true, result, summary: `Added ${kind.replace('_', ' ')} ${name}` };
    });

    const SIZES = { small: 0.75, normal: 1, large: 1.5, huge: 2.2 };
    def('place_text', async (input) => {
        noExtra(input, ['text', 'latex', 'dynamic', 'name', 'at', 'corner', 'near', 'size', 'bold', 'color', 'background']);
        const text = arg(input, 'text', 'string', { req: true, max: 1500 });
        const latex = arg(input, 'latex', 'bool', { def: false });
        const dynamic = arg(input, 'dynamic', 'bool', { def: false });
        let name = arg(input, 'name', 'string', { max: 40 });
        const at = arg(input, 'at', 'object'), corner = arg(input, 'corner', 'enum', { of: ['top_left', 'top_right', 'bottom_left', 'bottom_right'] }), near = arg(input, 'near', 'string', { max: 80 });
        const size = arg(input, 'size', 'enum', { of: Object.keys(SIZES), def: 'normal' });
        const bold = arg(input, 'bold', 'bool', { def: false });
        const color = input.color != null ? hexRgb(input.color) : null, bg = input.background != null ? hexRgb(input.background) : null;
        if (input.color != null && !color) fail('color must be a hex value like "#1E88E5".');
        if (input.background != null && !bg) fail('background must be a hex value like "#FFF8E1".');
        if ([at, corner, near].filter((v) => v != null).length > 1) fail('Give only one of "at" ({x, y} in graph coordinates), "corner" (pinned to the screen) or "near" (an object name).');
        if (at && (typeof at.x !== 'number' || typeof at.y !== 'number' || !isFinite(at.x) || !isFinite(at.y))) fail('"at" needs finite numbers x and y (graph coordinates).');
        const g = api();
        if (name) {
            if (!new RegExp('^' + LABEL + '$').test(name)) fail(`"${name}" is not a valid GeoGebra name.`);
            if (exists(name)) fail(`"${name}" already exists. Choose another name, or delete it first to replace it.`);
        }
        if (near && !exists(near)) fail(`near: no object named "${near}".`);
        if (dynamic && MUTATING.test(text)) fail('A dynamic text is an expression such as "Area = " + Area(poly1); it cannot contain scripting commands.');
        if (protocolPartial()) fail('The construction protocol is showing an earlier step. Call protocol_step with step "last" first.');
        const v = viewProps(1), vb = bounds(1);
        const body = dynamic ? `(${text})` : '"' + text.replace(/"/g, '”').replace(/\r?\n/g, latex ? ' \\\\ ' : '\\n') + '"';
        let pos;
        if (at) pos = `(${N(at.x)},${N(at.y)})`;
        else if (near) {
            const t = g.getObjectType(near);
            const dx = v ? v.invXscale * 12 : 0.3, dy = v ? v.invYscale * 12 : 0.3;
            if (t === 'point') pos = `${near}+(${N(dx)},${N(dy)})`;
            else {
                let anchor = null;
                { const s = geomOf(near, 40); const p = s.px ? [] : s.pts.filter((q) => q && isFinite(q[0]) && isFinite(q[1]) && (!vb || (q[0] >= vb.xmin && q[0] <= vb.xmax && q[1] >= vb.ymin && q[1] <= vb.ymax))); if (p.length) anchor = p[Math.floor(p.length / 2)]; }
                if (!anchor) fail(`"${near}" has no visible position in Graphics 1 to put a text next to. Use "at" or "corner".`);
                pos = `(${N(r4(anchor[0] + dx))},${N(r4(anchor[1] + dy))})`;
            }
        } else if (!corner && vb) pos = `(${N(r4(vb.xmin + (vb.xmax - vb.xmin) * 0.06))},${N(r4(vb.ymax - (vb.ymax - vb.ymin) * 0.08))})`;
        else pos = '(0,0)';
        const before = new Set(g.getAllObjectNames());
        aiDepth++;
        const notes = [];
        try {
            const r = await run(`${name ? name + '=' : ''}Text(${body},${pos},true,${latex})`);
            const made = g.getAllObjectNames().filter((n) => !before.has(n));
            if (!r.labels.length || !made.length) return bad(`Could not create the text: ${hint(r.error)}` + (latex ? ' In LaTeX texts write commands with one backslash (\\frac{a}{b}).' : ''));
            name = r.labels[0];
            if (color) g.setColor(name, color[0], color[1], color[2]);
            const styled = safe(() => mergeElement(name, (xml) => {
                xml = xml.replace(/<font\b[^>]*\/>/, (f) => f.replace(/sizeM="[^"]*"/, `sizeM="${SIZES[size]}"`).replace(/style="[^"]*"/, `style="${bold ? 1 : 0}"`));
                if (bg) xml = setTag(xml, 'bgColor', `r="${bg[0]}" g="${bg[1]}" b="${bg[2]}" alpha="255"`);
                if (corner && v) {
                    const lines = text.split(/\n|\\\\/).length, len = Math.max(...text.split(/\n|\\\\/).map((s) => s.length));
                    const w = Math.min(v.width * 0.6, (latex ? 9 : 8.5) * len * SIZES[size] + 16), h = (latex ? 34 : 22) * lines * SIZES[size] + 10;
                    const px = /left/.test(corner) ? 16 : Math.max(16, v.width - w - 16), py = /top/.test(corner) ? 16 + h * 0.6 : Math.max(16, v.height - h - 6);
                    xml = xml.replace(/[ \t]*<startPoint\b[^>]*\/>\n?/, '');
                    xml = setTag(xml, 'absoluteScreenLocation', `x="${Math.round(px)}" y="${Math.round(py)}"`);
                }
                return xml;
            }), null);
            if (styled === null) notes.push('Size, background or corner placement could not be applied.');
            if (corner && !/<absoluteScreenLocation/.test(g.getXML(name))) notes.push('Corner pinning was not kept; the text sits at a graph position instead.');
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const result = { created: name, latex, placed: corner ? `pinned ${corner.replace('_', ' ')} of Graphics 1 (stays put when the view moves)` : near ? `next to ${near}` + (g.getObjectType(near) === 'point' ? ' (follows it)' : '') : at ? `at (${at.x}, ${at.y})` : 'top left of the visible window' };
        if (!safe(() => g.isDefined(name), true)) result.warning = 'The text is undefined (a dynamic part has no value).';
        if (notes.length) result.notes = notes;
        return { ok: true, edited: true, result, summary: `Text ${name}: ${short(text, 50)}` };
    });

    // ---------- animation ----------
    const ANIM_MODES = { oscillating: 0, increasing: 1, decreasing: 2, once: 3 };
    function animating() {
        const g = api();
        return g.getAllObjectNames().filter((n) => safe(() => g.isAnimating(n), false));
    }
    def('animate', (input) => {
        noExtra(input, ['action', 'objects', 'speed', 'mode']);
        const action = arg(input, 'action', 'enum', { of: ['start', 'stop', 'status'], req: true });
        const objects = arg(input, 'objects', 'strings', { max: 20, each: 80 });
        const speed = arg(input, 'speed', 'number', { min: 0.01, max: 100 });
        const mode = arg(input, 'mode', 'enum', { of: Object.keys(ANIM_MODES) });
        const g = api();
        const status = () => ({ running: safe(() => g.isAnimationRunning(), false), animating: animating().map((n) => ({ name: n, value: cut(safe(() => g.getValueString(n), ''), 60) })) });
        if (action === 'status') { const s = status(); return { ok: true, result: s, summary: s.running ? `Animating ${s.animating.map((a) => a.name).join(', ')}` : 'Animation is stopped' }; }
        const xml0 = g.getXML();
        if (objects) for (const n of objects) {
            if (!exists(n)) fail(`No object named "${n}".`);
            if (action === 'start' && !(safe(() => g.isIndependent(n), false) || safe(() => g.isMoveable(n), false))) fail(`"${n}" cannot be animated: only sliders (free numbers or angles) and points on a path can.`);
        }
        aiDepth++;
        try {
            if (action === 'start') {
                if (!objects || !objects.length) { if (!animating().length) fail('Nothing is set to animate. Pass "objects": the sliders or points on paths to animate.'); }
                else for (const n of objects) {
                    g.setAnimating(n, true);
                    if (speed != null) g.setAnimationSpeed(n, speed);
                    if (mode) safe(() => mergeElement(n, (xml) => xml.replace(/(<animation\b[^>]*?)\stype="\d+"/, `$1 type="${ANIM_MODES[mode]}"`)));
                }
                g.startAnimation();
            } else if (objects && objects.length) {
                for (const n of objects) g.setAnimating(n, false);
                if (!animating().length) g.stopAnimation();
            } else g.stopAnimation();
        } finally { aiDepth--; aiUntil = Date.now() + 80; }
        const s = status();
        const edited = g.getXML() !== xml0;
        if (action === 'start' && !s.running) return bad('GeoGebra did not start the animation. Check that the objects are sliders or points on paths.');
        return { ok: true, edited, result: Object.assign(s, { note: action === 'start' ? 'Running until stopped. Use filmstrip to see several positions at once.' : 'Stopped.' }), summary: action === 'start' ? `Animating ${short(s.animating.map((a) => a.name).join(', '), 50)}` : 'Animation stopped' };
    });

    // ---------- the user in the loop: activity log ----------
    let aiDepth = 0, aiUntil = 0, waiting = false, quiet = 0; // quiet: scratch work in progress, listeners look away
    const aiBusy = () => !waiting && (aiDepth > 0 || Date.now() < aiUntil);
    const log = [];
    let logSeq = 0, turnEndSeq = 0, turnRunning = false;
    const selection = new Set();
    const valueCache = new Map();
    let endSig = null, turnDiff = null, toolName = '';
    function push(e) {
        e.id = ++logSeq; e.at = Date.now();
        log.push(e);
        if (log.length > 300) log.splice(0, log.length - 300);
        notifyWait(e);
        return e;
    }
    const cacheValue = (n) => { const v = safe(() => api().getValueString(n), ''); valueCache.set(n, v); return v; };
    function refreshCache() {
        valueCache.clear();
        const g = api();
        const names = safe(() => g.getAllObjectNames(), []);
        if (names.length > 4000) return;
        for (const n of names) cacheValue(n);
    }
    const isTmp = (n) => /^gsxq\d+/.test(String(n));
    const L = {
        add(n) {
            if (quiet || isTmp(n)) return;
            const v = cacheValue(n);
            if (aiBusy()) return;
            push({ kind: 'added', name: n, type: safe(() => api().getObjectType(n), ''), value: cut(v, 100) });
        },
        remove(n) {
            if (quiet || isTmp(n)) return;
            const was = valueCache.get(n);
            valueCache.delete(n); selection.delete(n);
            if (aiBusy()) return;
            push({ kind: 'deleted', name: n, was: cut(was || '', 100) });
        },
        update(n) {
            if (quiet || isTmp(n)) return;
            const old = valueCache.get(n);
            const v = cacheValue(n);
            if (aiBusy() || old === v) return;
            const g = api();
            if (!(safe(() => g.isIndependent(n), false) || safe(() => g.isMoveable(n), false))) return;
            const last = log[log.length - 1];
            if (last && last.kind === 'changed' && last.name === n) { last.to = cut(v, 100); last.at = Date.now(); last.steps = (last.steps || 1) + 1; notifyWait(last); return; }
            push({ kind: 'changed', name: n, from: cut(old == null ? '?' : old, 100), to: cut(v, 100) });
        },
        rename(a, b) {
            if (valueCache.has(a)) { valueCache.set(b, valueCache.get(a)); valueCache.delete(a); }
            if (selection.delete(a)) selection.add(b);
            if (!aiBusy()) push({ kind: 'renamed', name: b, from: a });
        },
        clear() {
            valueCache.clear(); selection.clear();
            if (!aiBusy()) push({ kind: 'cleared', note: 'new or opened file: everything was replaced' });
        },
        click(n) { if (!aiBusy()) push({ kind: 'clicked', name: n }); },
        client(ev) {
            let type, target, argument;
            if (Array.isArray(ev)) [type, target, argument] = ev; else if (ev && typeof ev === 'object') { type = ev.type || ev[0]; target = ev.target || ev[1]; argument = ev.argument || ev[2]; }
            if (!type) return;
            if (type === 'select') {
                if (target && !isTmp(target)) {
                    selection.add(target);
                    if (!aiBusy()) { const last = log[log.length - 1]; if (last && last.kind === 'selected' && Date.now() - last.at < 1500) { if (!last.names.includes(target)) last.names.push(target); last.at = Date.now(); notifyWait(last); } else push({ kind: 'selected', names: [target] }); }
                }
            } else if (type === 'deselect') { if (target) selection.delete(target); else selection.clear(); }
            else if (type === 'setMode') { const m = +(argument || target); if (!aiBusy() && isFinite(m)) { const nm = safe(() => api().getToolName(m), '') || 'mode ' + m; if (nm !== toolName) { toolName = nm; push({ kind: 'tool', tool: nm }); } } }
            else if (type === 'undo' || type === 'redo') { if (!aiBusy()) push({ kind: type }); refreshCache(); }
            else if (type === 'dragEnd') { if (!aiBusy()) notifyWait({ kind: 'dragEnd' }); }
            else if (type === 'mouseDown') { const vn = ev && (ev.viewNo || ev.viewNumber); if (vn === 1 || vn === 2) lastView = vn; else if (vn === 512 || vn === 3) lastView = 'T'; }
        },
    };
    let hooked = null;
    function hook(force) {
        const g = api();
        if (!ready()) return false;
        if (hooked === g && !force) return true;
        const pairs = [['AddListener', L.add], ['RemoveListener', L.remove], ['UpdateListener', L.update], ['RenameListener', L.rename], ['ClearListener', L.clear], ['ClickListener', L.click], ['ClientListener', L.client]];
        for (const [k, fn] of pairs) { safe(() => g['unregister' + k](fn)); safe(() => g['register' + k](fn)); }
        if (hooked !== g) { refreshCache(); endSig = safe(() => signature(), null); }
        hooked = g;
        return true;
    }
    // The panel's runTool is the one door every tool call comes through: watch it
    // to know when the AI (not the user) is changing things, and when a turn starts and ends.
    function wrapRunner() {
        const GS = window.GeoSmart;
        if (!GS || typeof GS.runTool !== 'function' || GS.runTool.gsxWrapped) return !!(GS && GS.runTool && GS.runTool.gsxWrapped);
        const orig = GS.runTool;
        const wrapped = async function (name, input) {
            aiDepth++;
            try {
                if (name === '__begin') safe(() => Ext.turnBegin());
                if (name === '__end') safe(() => Ext.cancelWait('ended'));
                return await orig.apply(this, arguments);
            } finally {
                aiDepth = Math.max(0, aiDepth - 1); aiUntil = Date.now() + 80;
                if (name === '__end') safe(() => Ext.turnEnd());
            }
        };
        wrapped.gsxWrapped = true;
        try { GS.runTool = wrapped; } catch (e) { return false; }
        return GS.runTool === wrapped;
    }
    Ext.turnBegin = () => {
        if (!ready()) return;
        hook(true);
        turnRunning = true;
        const g = api();
        if (g.getAllObjectNames().length <= 3000) {
            const sig = signature();
            turnDiff = endSig ? diffSig(endSig, sig, 25) : null;
            checkpoints.delete('@turn_start');
            checkpoints.set('@turn_start', { xml: g.getXML(), at: Date.now(), sig });
        } else turnDiff = null;
    };
    Ext.turnEnd = () => {
        if (!ready()) return;
        turnRunning = false;
        turnEndSeq = logSeq;
        refreshCache();
        endSig = api().getAllObjectNames().length <= 3000 ? safe(() => signature(), null) : null;
        turnDiff = null;
    };
    function activity(limit) {
        const g = api();
        const recent = log.filter((e) => e.id > turnEndSeq);
        const now = Date.now();
        const events = recent.slice(-limit).map((e) => { const o = Object.assign({ seconds_ago: Math.round((now - e.at) / 1000) }, e); delete o.id; delete o.at; return o; });
        const net = turnRunning ? turnDiff : (endSig && g.getAllObjectNames().length <= 3000 ? diffSig(endSig, signature(), 25) : null);
        return { events, older: Math.max(0, recent.length - events.length), net };
    }
    def('user_activity', (input) => {
        noExtra(input, ['limit']);
        const limit = arg(input, 'limit', 'int', { min: 1, max: 100, def: 40 });
        hook();
        const g = api();
        const a = activity(limit);
        const sel = [...selection].filter(exists).slice(0, 30).map((n) => ({ name: n, type: safe(() => g.getObjectType(n), ''), value: cut(safe(() => g.getValueString(n), ''), 100) }));
        const mode = safe(() => g.getMode(), 0);
        const result = { selected: sel, tool: safe(() => g.getToolName(mode), '') || 'mode ' + mode, events: a.events };
        if (a.older) result.older_events = a.older;
        if (a.net && !a.net.same) { delete a.net.same; result.changed_since_last_ai_turn = a.net; } else result.changed_since_last_ai_turn = a.net ? 'nothing' : 'unknown (no earlier AI turn in this window)';
        result.note = 'events: what the user did by hand since the last AI turn ended, oldest first (the AI\'s own edits are left out). "changed" on a point means it was dragged.';
        return { ok: true, result, summary: `${plural(a.events.length, 'user action')}, ${sel.length} selected` };
    });
    // One short paragraph for the <context> block of a new turn (the panel or core
    // may add it): what is selected, what the user changed since the AI's last
    // turn, their last few actions and the active tool. '' when there is nothing.
    const EV_TEXT = {
        added: (e) => `made ${e.name}${e.type ? ' (' + e.type + ')' : ''}`,
        deleted: (e) => `deleted ${e.name}`,
        changed: (e) => `${/^point|vector/.test(safe(() => api().getObjectType(e.name), '')) ? 'moved' : 'changed'} ${e.name} to ${short(String(e.to || '').replace(/^[^=:]*[=:]\s*/, ''), 40)}`,
        renamed: (e) => `renamed ${e.from} to ${e.name}`,
        selected: (e) => `selected ${short((e.names || []).join(', '), 60)}`,
        clicked: (e) => `clicked ${e.name}`,
        undo: () => 'pressed undo', redo: () => 'pressed redo',
        cleared: () => 'opened or started a new file',
    };
    Ext.context = () => {
        if (!ready()) return '';
        hook();
        const g = api();
        const parts = [];
        const sel = [...selection].filter(exists);
        if (sel.length) parts.push('Selected by the user: ' + short(sel.join(', '), 160) + '.');
        const a = activity(12);
        if (a.net && !a.net.same) {
            const c = a.net.counts, bits = [];
            if (c.added) bits.push(`added ${short(a.net.added.map((x) => x.name).join(', '), 100)}`);
            if (c.removed) bits.push(`deleted ${short(a.net.removed.map((x) => x.name).join(', '), 100)}`);
            if (c.changed) bits.push(`changed ${short(a.net.changed.map((x) => x.name).join(', '), 100)}`);
            if (bits.length) parts.push('Since your last turn the user ' + bits.join('; ') + '.');
        }
        const recent = a.events.filter((e) => EV_TEXT[e.kind]).slice(-4);
        if (recent.length) parts.push('Their last actions, oldest first: ' + short(recent.map((e) => EV_TEXT[e.kind](e) + (e.seconds_ago > 1 ? ` (${e.seconds_ago} s ago)` : '')).join('; '), 320) + '. user_activity has the details.');
        const mode = safe(() => g.getMode(), 0);
        if (mode) parts.push('Active tool: ' + (safe(() => g.getToolName(mode), '') || mode) + '.');
        return parts.join(' ');
    };

    // ---------- on-canvas layer: pointing, highlighting, waiting ----------
    // An SVG over Graphics 1. A ticker (every 120 ms, only while something is
    // shown and the page is visible) follows the view and the objects: points
    // every tick, other shapes re-sampled when they change, within a small time
    // budget per tick so a drag never stalls the page.
    let layer = null, svg = null, ticker = null;
    const marks = []; // { name, geo, sig, until, el, hidden }
    let noteEl = null, waitEl = null;
    const SVGNS = 'http://www.w3.org/2000/svg';
    const TICK_MS = 120, TICK_BUDGET_MS = 24;
    function ensureLayer() {
        if (layer && layer.isConnected) return layer;
        layer = document.createElement('div');
        layer.className = 'gsx-layer';
        svg = document.createElementNS(SVGNS, 'svg');
        svg.setAttribute('class', 'gsx-svg');
        layer.append(svg);
        document.body.append(layer);
        return layer;
    }
    const toPx = (v, p) => [(p[0] - v.xMin) / v.invXscale, v.height - (p[1] - v.yMin) / v.invYscale];
    const viewSig = (v) => v ? [v.xMin, v.yMin, v.invXscale, v.invYscale, v.width, v.height].map((x) => +(+x).toPrecision(9)).join() : '';
    // Changes when the shape changes. The value text alone misses moves that keep
    // it (a dragged segment keeps its length, a text its content), so add a probe point.
    function markSig(m, vs) {
        const g = api(), n = m.name, geo = m.geo || {}, type = geo.type || '';
        let sig = safe(() => g.getValueString(n), '');
        if (geo.kind === 'box') sig += '|' + (geo.px ? hash(safe(() => g.getXML(n), '')) : JSON.stringify(xyOf(`Corner(${n},1)`)));
        else if (POLY.test(type)) sig += '|' + JSON.stringify(xyOf(`Vertex(${n},1)`));
        else if (/^(segment|ray|locus|curvecartesian|conicpart|arc|sector)$/.test(type)) sig += '|' + JSON.stringify(xyOf(`Point(${n},0)`));
        else if (type === 'vector') sig += '|' + (/<startPoint[^>]*>/.exec(safe(() => g.getXML(n), '')) || [''])[0];
        return sig + (geo.unbounded ? '|' + vs : '');
    }
    function pathD(v, m) {
        const geo = m.geo;
        if (geo.kind === 'box') {
            const P = geo.pts.map((q) => (geo.px ? q : toPx(v, q)));
            const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
            const x0 = Math.min(...xs) - 6, x1 = Math.max(...xs) + 6, y0 = Math.min(...ys) - 6, y1 = Math.max(...ys) + 6, r = 8;
            return { d: `M${x0 + r} ${y0}H${x1 - r}Q${x1} ${y0} ${x1} ${y0 + r}V${y1 - r}Q${x1} ${y1} ${x1 - r} ${y1}H${x0 + r}Q${x0} ${y1} ${x0} ${y1 - r}V${y0 + r}Q${x0} ${y0} ${x0 + r} ${y0}Z`, mid: [x1, y0] };
        }
        let d = '', pen = false, prev = null;
        const inside = [], jump = Math.max(v.width, v.height) * 0.6;
        for (const q of geo.pts) {
            if (!q || !isFinite(q[0]) || !isFinite(q[1])) { pen = false; prev = null; continue; }
            const p = toPx(v, q);
            if (Math.abs(p[0]) > 20000 || Math.abs(p[1]) > 20000) { pen = false; prev = null; continue; }
            if (geo.sampled && prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > jump) pen = false; // branch change of a hyperbola, pole of a function
            d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
            pen = true; prev = p;
            if (p[0] > 8 && p[0] < v.width - 8 && p[1] > 8 && p[1] < v.height - 8) inside.push(p);
        }
        if (geo.closed && d) d += 'Z';
        return { d: d || 'M0 0', mid: inside.length ? inside[Math.floor(inside.length / 2)] : null };
    }
    function draw() {
        const g = api();
        const now = Date.now();
        for (let i = marks.length - 1; i >= 0; i--) if (marks[i].until < now || !exists(marks[i].name)) { marks[i].el.remove(); marks.splice(i, 1); }
        if (!marks.length && noteEl) { noteEl.remove(); noteEl = null; }
        if (!marks.length && !waitEl) { stopTicker(); if (layer) layer.style.display = 'none'; return; }
        const v = viewProps(1);
        if (!v || !layer) { if (layer) layer.style.display = 'none'; return; }
        layer.style.display = '';
        layer.style.left = v.left + 'px'; layer.style.top = v.top + 'px'; layer.style.width = v.width + 'px'; layer.style.height = v.height + 'px';
        svg.setAttribute('viewBox', `0 0 ${v.width} ${v.height}`);
        const vs = viewSig(v), t0 = performance.now();
        let anchorPx = null, resampled = 0;
        for (const m of marks) {
            if (m.geo.kind === 'point') {
                const x = safe(() => g.getXcoord(m.name), NaN), y = safe(() => g.getYcoord(m.name), NaN);
                if (!isFinite(x) || !isFinite(y)) { m.el.style.display = 'none'; continue; }
                const p = toPx(v, [x, y]);
                m.el.style.display = '';
                for (const c of m.el.querySelectorAll('circle')) { c.setAttribute('cx', p[0].toFixed(1)); c.setAttribute('cy', p[1].toFixed(1)); }
                if (!anchorPx) anchorPx = p;
                continue;
            }
            const sig = markSig(m, vs);
            if (sig !== m.sig) {
                // it moved or the view moved: re-sample within the tick's budget (always at
                // least one shape per tick, so a slow one still catches up), else hide it until then
                if (resampled && performance.now() - t0 + Math.max(2, m.geo.ms) > TICK_BUDGET_MS) { m.el.style.display = 'none'; continue; }
                resampled++;
                const geo = geomOf(m.name, 120);
                m.sig = sig;
                if (geo.kind === 'none') { m.until = 0; continue; }
                m.geo = geo;
                m.d = null;
            }
            if (m.d == null || m.vs !== vs) { const r = pathD(v, m); m.d = r.d; m.mid = r.mid; m.vs = vs; for (const path of m.el.querySelectorAll('path')) path.setAttribute('d', m.d); }
            m.el.style.display = '';
            if (!anchorPx && m.mid) anchorPx = m.mid;
        }
        if (noteEl) {
            const a = anchorPx || [v.width / 2, 40];
            const w = noteEl.offsetWidth || 160, h = noteEl.offsetHeight || 28;
            let x = a[0] + 18, y = a[1] - h - 14;
            if (x + w > v.width - 8) x = a[0] - w - 18;
            if (y < 8) y = a[1] + 18;
            noteEl.style.left = Math.max(8, Math.min(v.width - w - 8, x)) + 'px';
            noteEl.style.top = Math.max(8, Math.min(v.height - h - 8, y)) + 'px';
        }
    }
    function stopTicker() { if (ticker) { clearInterval(ticker); ticker = null; } }
    function startTicker() { ensureLayer(); if (!ticker) ticker = setInterval(() => safe(draw), TICK_MS); safe(draw); }
    // When the window is minimised or on another Space nothing needs drawing: stop the ticker, catch up on return.
    // (The hidden test app starts hidden and never sends this event, so the ticker still runs there.)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stopTicker(); else if (marks.length || waitEl) startTicker(); });
    function clearMarks() { for (const m of marks) m.el.remove(); marks.length = 0; if (noteEl) { noteEl.remove(); noteEl = null; } safe(draw); }
    Ext.clearHighlights = clearMarks;
    def('highlight', async (input) => {
        noExtra(input, ['objects', 'note', 'seconds', 'clear']);
        const clear = arg(input, 'clear', 'bool', { def: false });
        const objects = arg(input, 'objects', 'strings', { max: 8, each: 80, def: [] });
        const note = arg(input, 'note', 'string', { max: 90 });
        const seconds = arg(input, 'seconds', 'number', { min: 1, max: 120, def: 12 });
        if (clear && !objects.length) { clearMarks(); return { ok: true, result: 'Highlights removed.', summary: 'Highlights cleared' }; }
        if (!objects.length) fail('"objects" needs 1 to 8 object names (or pass clear: true to remove highlights).');
        const g = api();
        const missing = objects.filter((n) => !exists(n));
        if (missing.length === objects.length) fail(`No such object: ${missing.join(', ')}. Call find_objects for the names.`);
        if (!viewProps(1)) fail('Graphics 1 is not visible, so there is nothing to point at. Name the objects in your reply instead.');
        clearMarks();
        ensureLayer();
        const shown = [], unplaced = [];
        const vs = viewSig(viewProps(1));
        for (const n of objects) {
            if (!exists(n)) continue;
            const geo = geomOf(n, 120);
            const usable = geo.pts.filter((p) => p && isFinite(p[0]) && isFinite(p[1]));
            if (geo.kind === 'none' || !usable.length || !safe(() => g.getVisible(n), true)) { unplaced.push(geo.reason ? `${n} (${geo.reason})` : `${n} (hidden)`); continue; }
            const el = document.createElementNS(SVGNS, 'g');
            el.setAttribute('class', 'gsx-mark');
            if (geo.kind === 'point') el.innerHTML = '<circle class="gsx-ring" r="13"/><circle class="gsx-pulse" r="13"/>';
            else el.innerHTML = '<path class="gsx-glow"/><path class="gsx-trace"/>';
            svg.append(el);
            const m = { name: n, geo, until: Date.now() + seconds * 1000, el };
            m.sig = markSig(m, vs);
            marks.push(m);
            shown.push(n);
        }
        if (note && shown.length) { noteEl = document.createElement('div'); noteEl.className = 'gsx-note'; noteEl.textContent = note; layer.append(noteEl); }
        startTicker();
        if (!shown.length) return bad(`None of these can be marked in Graphics 1: ${unplaced.join(', ')}.`);
        const result = { highlighted: shown, seconds };
        if (unplaced.length) result.not_drawn = unplaced;
        if (missing.length) result.not_found = missing;
        result.note = 'A glowing outline (a ring for points, a frame for texts and controls) is over these in Graphics 1' + (note ? ', with your note beside it' : '') + '. It follows them when they move, fades by itself and is not part of the construction.';
        return { ok: true, result, summary: `Pointing at ${short(shown.join(', '), 60)}` };
    });

    // ---------- waiting for the user ----------
    let wait = null;
    function notifyWait(e) { if (wait) safe(() => wait.on(e)); }
    Ext.cancelWait = (why) => { if (wait) wait.finish({ happened: false, reason: why || 'cancelled' }); };
    def('wait_for_user', async (input) => {
        noExtra(input, ['message', 'until', 'object', 'type', 'condition', 'timeout_s']);
        const message = arg(input, 'message', 'string', { req: true, max: 140 });
        const until = arg(input, 'until', 'enum', { of: ['create', 'move', 'select', 'click', 'delete', 'condition', 'any'], req: true });
        const object = arg(input, 'object', 'string', { max: 80 });
        const type = arg(input, 'type', 'string', { max: 40 });
        const condition = arg(input, 'condition', 'string', { max: 400 });
        const timeout = arg(input, 'timeout_s', 'number', { min: 3, max: 240, def: 90 });
        if (wait) fail('Already waiting for the user. One wait at a time.');
        if (object && !exists(object)) fail(`No object named "${object}".`);
        if (until === 'condition') {
            if (!condition) fail('until "condition" needs "condition": a boolean GeoGebra expression such as "Distance(A, B) == 5" or "IsDefined(C)".');
            if (MUTATING.test(condition) || assignTarget(condition)) fail('"condition" must be a boolean expression without assignments or scripting commands.');
        }
        if (until === 'move' && !object) fail('until "move" needs "object": the point or slider the user should move.');
        hook();
        const g = api();
        const wantType = type ? (TYPE_ALIAS[type.toLowerCase()] || type.toLowerCase()) : null;
        const test = async () => {
            let v = null;
            await exclusive(() => scratch(async () => { const B = tmp(); const r = await run(`${B}=(${condition})`); if (!r.labels.length) v = { error: hint(r.error) }; else if (g.getObjectType(B) !== 'boolean') v = { error: 'not a true/false expression' }; else v = { value: safe(() => g.isDefined(B), false) && g.getValue(B) === 1 }; }));
            return v;
        };
        if (until === 'condition') {
            const t0 = await test();
            if (t0.error) fail('"condition" does not work: ' + t0.error);
            if (t0.value) return { ok: true, result: { happened: true, already_true: true, note: 'The condition already holds; nothing to wait for.' }, summary: 'Condition already true' };
        }
        const startSeq = logSeq;
        const moveFrom = object ? safe(() => g.getValueString(object), '') : null;
        ensureLayer();
        waitEl = document.createElement('div');
        waitEl.className = 'gsx-wait';
        const dot = document.createElement('span'); dot.className = 'gsx-wait-dot';
        const txt = document.createElement('span'); txt.className = 'gsx-wait-text'; txt.textContent = message;
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'gsx-wait-skip'; btn.textContent = TXT.skip;
        btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); Ext.cancelWait('skipped'); });
        waitEl.append(dot, txt, btn);
        waitEl.setAttribute('role', 'status'); waitEl.setAttribute('aria-label', TXT.waiting);
        layer.append(waitEl);
        startTicker();
        waiting = true;
        const outcome = await new Promise((resolve) => {
            let settle = null, finished = false, checking = false;
            const finish = (o) => { if (finished) return; finished = true; clearTimeout(timer); clearTimeout(settle); resolve(o); };
            const later = (ms, o) => { clearTimeout(settle); settle = setTimeout(() => finish(typeof o === 'function' ? o() : o), ms); };
            const timer = setTimeout(() => finish({ happened: false, reason: 'timeout' }), timeout * 1000);
            const typeOk = (n) => !wantType || String(safe(() => g.getObjectType(n), '')).toLowerCase() === wantType;
            const on = (e) => {
                if (until === 'create' && e.kind === 'added' && typeOk(e.name)) later(600, () => ({ happened: true, created: log.filter((x) => x.id > startSeq && x.kind === 'added' && exists(x.name)).slice(0, 12).map((x) => brief(x.name)) }));
                else if (until === 'move' && e.kind === 'changed' && e.name === object) later(900, () => ({ happened: true, moved: object, from: cut(moveFrom, 100), to: cut(safe(() => g.getValueString(object), ''), 100) }));
                else if (until === 'move' && e.kind === 'dragEnd' && safe(() => g.getValueString(object), '') !== moveFrom) later(120, () => ({ happened: true, moved: object, from: cut(moveFrom, 100), to: cut(safe(() => g.getValueString(object), ''), 100) }));
                else if (until === 'select' && e.kind === 'selected' && (!object || e.names.includes(object)) && e.names.some(typeOk)) later(500, () => ({ happened: true, selected: [...selection].filter(exists).slice(0, 12).map((n) => brief(n)) }));
                else if (until === 'click' && (e.kind === 'clicked' || e.kind === 'selected') && (!object || e.name === object || (e.names || []).includes(object))) later(150, () => ({ happened: true, clicked: e.name || (e.names || [])[0] }));
                else if (until === 'delete' && e.kind === 'deleted' && (!object || e.name === object)) later(400, () => ({ happened: true, deleted: log.filter((x) => x.id > startSeq && x.kind === 'deleted').map((x) => x.name).slice(0, 20) }));
                else if (until === 'any' && ['added', 'deleted', 'changed', 'selected', 'renamed', 'undo', 'redo'].includes(e.kind)) later(1200, { happened: true });
                else if (until === 'condition' && ['added', 'deleted', 'changed', 'renamed', 'undo', 'redo', 'dragEnd'].includes(e.kind)) {
                    clearTimeout(settle);
                    settle = setTimeout(async () => { if (checking || finished) return; checking = true; const t = await test(); checking = false; if (t && t.value) finish({ happened: true, condition: condition }); }, 250);
                }
            };
            wait = { on, finish };
        });
        wait = null; waiting = false; aiUntil = Date.now() + 80;
        if (waitEl) { waitEl.remove(); waitEl = null; }
        draw();
        const now = Date.now();
        outcome.events = log.filter((e) => e.id > startSeq).slice(-15).map((e) => { const o = Object.assign({}, e); delete o.id; o.seconds_ago = Math.round((now - o.at) / 1000); delete o.at; return o; });
        if (!outcome.happened) outcome.note = outcome.reason === 'timeout' ? `The user did not do it within ${timeout} s. Ask them in your reply instead of waiting again.` : outcome.reason === 'skipped' ? 'The user pressed Skip. Carry on without it or ask what they would like.' : 'The wait was cancelled.';
        return { ok: true, result: outcome, summary: outcome.happened ? `User: ${until === 'any' ? 'did something' : until + (object ? ' ' + object : '')}` : `Wait ended: ${outcome.reason}` };
    });

    // ---------- boot ----------
    (async function boot() {
        for (let i = 0; i < 1200; i++) {
            const a = ready() && hook();
            const b = wrapRunner();
            if (a && b) break;
            await sleep(250);
        }
        const host = window.geosmartHost;
        if (host && host.onMenu) safe(() => host.onMenu((action) => { if (action === 'stop') Ext.cancelWait('stopped'); }));
        if (host && host.onEvent) safe(() => host.onEvent((ev) => { if (ev && (ev.type === 'stopped' || ev.type === 'error')) Ext.cancelWait('stopped'); }));
    })();
})();
