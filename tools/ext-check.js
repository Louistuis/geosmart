// Regression check for the extension tools (src/renderer/geosmart-ext.js).
// Run against the hidden test app:   node tools/cdp.mjs <port> @tools/ext-check.js
// The first call starts the run in the page; repeat the same command until it
// prints the table (cdp.mjs gives up after 15 s, the run takes about 40 s).
// Set window.__gsxSkip = '<regex>' first to skip checks by name; localStorage.gsxLast names the check that ran last (survives a hang).
// It replaces the construction in the test app. Never run it in a real session.
(async () => {
    const W = window;
    const waitDone = async () => { for (let i = 0; i < 40 && !W.__gsxCheck.done; i++) await new Promise((r) => setTimeout(r, 100)); return W.__gsxCheck.done ? W.__gsxCheck.report : 'RUNNING ' + W.__gsxCheck.rows.length + ' checks so far, run the same command again'; };
    if (W.__gsxCheck && W.__gsxCheck.done) { const r = W.__gsxCheck.report; W.__gsxCheck = null; return r; }
    if (W.__gsxCheck) return waitDone();
    const S = W.__gsxCheck = { rows: [], done: false, report: '' };
    const g = W.ggbApplet, run = (n, i) => W.GeoSmart.runTool(n, i), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const must = (c, m) => { if (!c) throw new Error(m); };
    const J = (v) => JSON.stringify(v).slice(0, 260);
    // The construction without GeoGebra's CAS constants (c_{1}, k_{1}: a whole-file reload drops their
    // arbitraryConstant flag, so match them by name) and without the view, which a reload may round.
    const consNorm = (x) => ((/<construction[\s\S]*<\/construction>/.exec(x) || [x])[0]).replace(/<element type="numeric" label="[ck]_(\{\d+\}|\d+)">[\s\S]*?<\/element>\s*/g, '');
    // Set window.__gsxSkip = '<regex>' to skip checks by name.
    const skip = W.__gsxSkip ? new RegExp(W.__gsxSkip) : null;
    const t = async (name, fn) => { if (skip && skip.test(name)) { S.rows.push(['SKIP', name, '', 0]); return; } try { localStorage.setItem('gsxLast', name); } catch (e) {} const t0 = Date.now(); try { const d = await fn(); S.rows.push(['PASS', name, d || '', Date.now() - t0]); } catch (e) { S.rows.push(['FAIL', name, String(e && e.message || e).slice(0, 300), Date.now() - t0]); } };
    // setRounding recomputes the whole construction and, once the CAS has run, gets about five times
    // slower with every call until the page freezes (the wave-1 freeze). No tool may call it.
    const origRound = g.setRounding; let roundCalls = 0;
    g.setRounding = function () { roundCalls++; return origRound.apply(this, arguments); };
    (async () => {
        g.setErrorDialogsActive(false);
        g.newConstruction();
        // a freshly started app may still be laying out its window: wait until Graphics 1 stops changing
        for (let i = 0, last = ''; i < 20; i++) { await sleep(200); const now = g.getViewProperties(1); if (now === last) break; last = now; }
        await t('build: batch with scripting command', async () => {
            const r = await run('build', { commands: ['A=(0,0)', 'B=(4,0)', 'C=(1,3)', 'M=Midpoint(A,B)', 'c=Circle(M,C)', 'f(x)=x^3-3x+1', 'a=Slider(0,5,0.5)', 'tri=Polygon(A,B,C)', 'SetColor(c,"#E53935")', 'M1=Midpoint(A,C)', 'M2=Midpoint(B,C)', 'l1=Line(M1,M2)', 'l2=Line(A,B)'] });
            must(r.ok && r.edited && r.result.failed === 0, J(r)); must(g.exists('l2') && g.getColor('c') === '#E53935', 'objects or colour missing');
            return r.result.succeeded + ' commands';
        });
        await t('build: rollback with real error text', async () => {
            const x0 = g.getXML();
            const r = await run('build', { commands: ['P=(9,9)', 'Circle(P)', 'Q=(1,1)'] });
            must(!r.ok && !r.edited, 'should fail: ' + J(r)); must(!g.exists('P') && !g.exists('Q'), 'P or Q left behind');
            must(/Syntax|Illegal/i.test(r.error), 'no syntax help: ' + r.error.slice(0, 200)); must(g.getXML() === x0, 'XML differs after rollback');
            return r.summary;
        });
        await t('build: dry_run keeps nothing', async () => { const x0 = g.getXML(); const r = await run('build', { commands: ['Q=(7,7)', 'Segment(A,Q)'], dry_run: true }); must(r.ok && !r.edited && !g.exists('Q') && g.getXML() === x0, J(r)); return r.summary; });
        await t('build: stop keeps earlier commands, unknown command hint', async () => { const r = await run('build', { commands: ['K=(2,-2)', 'Frobnicate(K)'], on_error: 'stop' }); must(!r.ok && g.exists('K') && /Unknown command/i.test(r.error), J(r)); g.deleteObject('K'); return 'ok'; });
        await t('build: accepted but made nothing is a failure', async () => {
            const x0 = consNorm(g.getXML());
            const r = await run('build', { commands: ['Q9=(1,1)', 'InflectionPoint(sin(x))'] }), p = await run('build', { commands: ['IP=InflectionPoint(sin(x))'] });
            must(!r.ok && /made nothing/.test(JSON.parse(r.error).results[1].error) && !g.exists('Q9'), 'line not failed: ' + r.error.slice(-300));
            must(!p.ok && !g.exists('IP'), 'assigned line not failed: ' + J(p.result));
            must(consNorm(g.getXML()) === x0, 'rollback left changes: ' + J(consNorm(g.getXML()).length - x0.length));
            const e = await run('evaluate', { expressions: ['InflectionPoint(sin(x))', 'Root(f, 0, 1)'] });
            must(e.ok && !e.result[0].ok && /made nothing/.test(e.result[0].error) && e.result[1].ok && !e.edited && consNorm(g.getXML()) === x0, J(e.result) + ' edited ' + e.edited);
            const sc = await run('build', { commands: ['SetColor(A, "#000000")', 'SetColor(A, "#000000")'] });
            must(sc.ok && /changed nothing/.test(sc.result.results[1].note || ''), 'scripting no-op ' + J(sc.result));
            const k = await run('build', { commands: ['Q8=(2,1)', 'InflectionPoint(sin(x))', 'Q7=(3,1)'], on_error: 'continue' });
            must(k.ok && k.result.failed === 1 && g.exists('Q8') && g.exists('Q7') && !/<output a0=""\/>/.test(g.getXML()), 'continue: ' + J(k.result) + ' leftover algorithm: ' + /<output a0=""\/>/.test(g.getXML()));
            const cs = await run('cas_batch', { expressions: ["SolveODE(y'=2y)"] }); must(/c_\{?\d/.test(cs.result[0].exact), 'constant lost after the reloads: ' + cs.result[0].exact);
            g.deleteObject('Q8'); g.deleteObject('Q7');
            await run('build', { commands: ['SetColor(A, "#1565C0")'] });
            return 'rolled back; evaluate says made nothing; repeated SetColor only noted';
        });
        await t('input validation is strict', async () => {
            const a = await run('build', {}), b = await run('find_objects', { limit: 999 }), c = await run('evaluate', { expressions: [] }), d = await run('highlight', { objects: ['nope'] }), e = await run('build', { commands: ['A=(1,1)'], bogus: 1 });
            must(!a.ok && !b.ok && !c.ok && !d.ok && !e.ok, J([a, b, c, d, e])); must(/required/.test(a.error) && /at most 200/.test(b.error) && /Unknown field/.test(e.error), J([a.error, b.error, e.error]));
            return 'ok';
        });
        const xmlRead0 = g.getXML();
        await t('find_objects: filters and paging', async () => {
            const p = await run('find_objects', { types: ['point'] }), d = await run('find_objects', { depends_on: 'A', detail: 'names' }), pg = await run('find_objects', { limit: 2 }), tx = await run('find_objects', { text: 'midpoint', detail: 'full' });
            must(p.ok && p.result.matched === 6, 'points ' + J(p.result)); must(d.result.objects.includes('M') && d.result.objects.includes('c') && !d.result.objects.includes('B'), J(d.result));
            must(pg.result.returned === 2 && pg.result.next_offset === 2 && pg.result.by_type, J(pg.result)); must(tx.result.matched === 3 && tx.result.objects[0].parents.length === 2, J(tx.result));
            return p.summary;
        });
        await t('dependency_graph: one object and overview', async () => {
            const r = await run('dependency_graph', { name: 'M' }), o = await run('dependency_graph', {});
            must(r.ok && r.result.parents.map((x) => x.name).sort().join() === 'A,B' && r.result.children.some((x) => x.name === 'c'), J(r.result)); must(o.ok && o.result.free_objects >= 5 && o.result.longest_chain >= 2, J(o.result));
            return r.summary + ' | ' + o.summary;
        });
        await t('evaluate: values, scratch names, refusals', async () => {
            const r = await run('evaluate', { expressions: ['Distance(A,B)', 'Area(tri)', 'r={Root(f)}', 'Length(r)', 'Integral(f,0,2)', 'SetValue(a,3)', 'A=(2,2)', 'Frobnicate(1)'] });
            const v = r.result;
            must(r.ok && v[0].number === 4 && v[1].number === 6 && v[3].number === 3 && Math.abs(v[4].number) < 1e-9, J(v)); must(!v[5].ok && !v[6].ok && !v[7].ok && /read-only/.test(v[5].error) && /already exists/.test(v[6].error), J(v.slice(5)));
            must(!g.exists('r') && !r.edited, 'scratch left behind or edited');
            return v[2].value.slice(0, 60);
        });
        await t('cas_batch: chained steps, exact and numeric', async () => {
            const r = await run('cas_batch', { expressions: ['Derivative(x^3*sin(x), x)', 'Solve(x^2-2=0, x)', 'Substitute($1, x, pi)', 'Integral(sin(x)^2, x)'] });
            must(r.ok && /sqrt\(2\)/.test(r.result[1].exact) && /1\.41421356/.test(r.result[1].numeric || ''), J(r.result)); must(r.result[2].ok && r.result[3].ok && !r.edited, J(r.result.slice(2)));
            // GeoGebra's CAS constants (c_{1}, k_{1}) must survive: deleting them makes later answers print 1.000... in their place
            const o = await run('cas_batch', { expressions: ["SolveODE(y'=2y)", "SolveODE(y'=2y)", 'Integral(x, x)', 'Solve(sin(x)=0, x)'] }), o2 = await run('cas_batch', { expressions: ["SolveODE(y'=2y)"] });
            const all = o.result.concat(o2.result);
            must(o.ok && o2.ok && all.every((x) => x.ok && /[ck]_\{?\d/.test(x.exact) && !/[01]\.0{5}/.test(x.exact)) && !o.edited && !o2.edited, J(all.map((x) => x.exact)));
            return r.result[2].exact + ' ~ ' + r.result[2].numeric + ' | ' + o2.result[0].exact;
        });
        await t('sample_function: grid, xs and two variables', async () => {
            const r = await run('sample_function', { function: 'f', xmin: -2, xmax: 2, points: 5 }), x = await run('sample_function', { function: 'sin(x)/x', xs: [0, 1e-7, 1] }), z = await run('sample_function', { function: 'x^2-y^2', xmin: 0, xmax: 2, ymin: 0, ymax: 1, points: 3, ypoints: 2 });
            must(r.ok && r.result.y.join() === '-1,3,1,-1,3' && r.result.sign_changes.length === 3, J(r.result)); must(x.ok && x.result.y[0] === null && Math.abs(x.result.y[1] - 1) < 1e-9, J(x.result)); must(z.ok && J(z.result.z) === '[[0,1,4],[-1,0,3]]', J(z.result));
            return r.summary;
        });
        await t('analyze_function: polynomial and non-polynomial', async () => {
            const r = await run('analyze_function', { function: 'f' }), s = await run('analyze_function', { function: 'sin(x)*exp(-x/5)', xmin: 0, xmax: 10 });
            const o = r.result;
            must(r.ok && o.roots.length === 3 && o.extrema.length === 2 && o.extrema[0].kind === 'maximum' && o.extrema[1].kind === 'minimum' && o.inflection_points.length === 1 && o.y_intercept === 1, J(o));
            must(s.ok && s.result.roots.length === 4 && s.result.extrema.length === 3 && !r.edited && !s.edited, J(s.result));
            return o.derivative + ' | ' + s.summary;
        });
        await t('prove: theorem, non-theorem, bad input', async () => {
            const r = await run('prove', { statements: ['AreParallel(l1,l2)', 'ArePerpendicular(l1,l2)', 'A=(1,1)'] });
            must(r.ok && r.result[0].proof === 'proved' && r.result[0].holds_now === true && r.result[1].proof === 'not_generally_true' && r.result[2].error, J(r.result));
            must(!r.result[0].fails_only_if || r.result[0].fails_only_if.every((c) => /^(Are|[A-Z]\w*\[)/.test(c) && !/ErLike/.test(c)), 'conditions not in English: ' + J(r.result[0].fails_only_if));
            return r.summary + (r.result[0].fails_only_if ? ' unless ' + r.result[0].fails_only_if.join(';') : '');
        });
        await t('fit_data: inline points and models', async () => {
            const r = await run('fit_data', { points: [[1, 2.1], [2, 3.9], [3, 6.2], [4, 7.8], [5, 10.1]], models: ['linear', 'poly2', 'exp', 'bogus'].slice(0, 3) });
            const lin = r.result.fits[0];
            must(r.ok && r.result.n === 5 && lin.r_squared > 0.99 && /1\.99/.test(lin.formula) && r.result.correlation > 0.99, J(r.result)); const b = await run('fit_data', { points: [[1, 1], [2, 2]], models: ['bogus'] }); must(!b.ok && /Unknown model/.test(b.error), J(b));
            return lin.formula;
        });
        await t('solve_ode: numeric against exact', async () => {
            const r = await run('solve_ode', { derivative: '-x*y', x0: 0, y0: 1, x_end: 2, rows: 5 });
            must(r.ok && Math.abs(r.result.end.y - Math.exp(-2)) < 2e-3 && r.result.points.length >= 5 && /ℯ|exp|e\^/.test(r.result.exact || ''), J(r.result));
            return r.summary + ' | ' + r.result.exact;
        });
        await t('view_state, read_cas, construction_protocol', async () => {
            const v = await run('view_state', {}), c = await run('read_cas', {}), p = await run('construction_protocol', { limit: 3 });
            must(v.ok && v.result.open_views.includes('graphics') && v.result.graphics.width_px > 100 && v.result.construction_protocol.steps === v.result.construction_protocol.showing, J(v.result)); must(c.ok && p.ok && p.result.list.length === 3 && p.result.next_offset === 3 && p.result.list[0].names[0] === 'A', J(p.result));
            return v.summary + ' | ' + p.summary;
        });
        await t('no slowdown: 40 scratch calls after the CAS ran', async () => {
            const times = [];
            for (let i = 0; i < 40; i++) { const t0 = performance.now(); const r = await run('evaluate', { expressions: ['Distance(A,B)', 'Area(tri)', 'Root(f, 0, 1)'] }); times.push(performance.now() - t0); must(r.ok, J(r)); }
            const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, first = avg(times.slice(0, 10)), last = avg(times.slice(-10));
            must(last < Math.max(40, first * 3) && roundCalls === 0, `first 10: ${first.toFixed(1)} ms, last 10: ${last.toFixed(1)} ms, setRounding calls: ${roundCalls}`);
            return `first 10 ${first.toFixed(1)} ms, last 10 ${last.toFixed(1)} ms per call`;
        });
        await t('export_view: whole, objects, region, app', async () => {
            const b0 = g.getViewProperties(1);
            const a = await run('export_view', {}), o = await run('export_view', { objects: ['C', 'c'] }), rg = await run('export_view', { region: { xmin: 0, xmax: 1, ymin: 0, ymax: 1 }, scale: 1 }), ap = await run('export_view', { view: 'app' }), bad = await run('export_view', { view: '3d' });
            must(a.ok && a.image.length > 2000 && o.ok && o.image.length > 2000 && rg.ok && ap.ok && ap.image.length > 2000, J([a.error, o.error, rg.error, ap.error])); must(g.getViewProperties(1) === b0, 'view moved'); must(!bad.ok && /not open/.test(bad.error), J(bad));
            W.__gsxImg = o.image;
            return o.result.slice(0, 90);
        });
        await t('filmstrip: frames and slider restored', async () => {
            const a0 = g.getValue('a'); g.setValue('a', 1.5);
            try {
                const r = await run('filmstrip', { object: 'a', from: 0, to: 5, frames: 3 }); must(r.ok && r.image.length > 2000 && g.getValue('a') === 1.5 && !r.edited, J(r.error || r.result)); W.__gsxFilm = r.image;
                const b = await run('filmstrip', { object: 'M', values: [1, 2] }); must(!b.ok, 'dependent point accepted');
                return r.summary;
            } finally { g.setValue('a', a0); }
        });
        const xmlDiff = (a, b) => { const la = a.split('\n'), lb = b.split('\n'), o = []; for (let k = 0; k < Math.max(la.length, lb.length) && o.length < 3; k++) if (la[k] !== lb[k]) o.push(k + ': ' + (la[k] || '').trim().slice(0, 90) + ' => ' + (lb[k] || '').trim().slice(0, 90)); return o.join(' | '); };
        // the construction only: the window may still settle by a rounding error (export_view checks the view itself)
        const cons = consNorm;
        await t('read tools left the construction untouched', async () => { must(cons(g.getXML()) === cons(xmlRead0), 'XML changed by read tools: ' + xmlDiff(cons(xmlRead0), cons(g.getXML()))); must(!g.getAllObjectNames().some((n) => /^gsxq/.test(n)), 'scratch objects left'); return g.getAllObjectNames().length + ' objects'; });
        await t('checkpoint: save, diff, restore', async () => {
            const s = await run('checkpoint', { action: 'save', name: 'cp1' }); await run('build', { commands: ['Z=(5,5)', 'SetColor(A,"#00FF00")'] }); g.setCoords('C', 2, 3);
            const d = await run('checkpoint', { action: 'diff', name: 'cp1' });
            must(s.ok && d.ok && d.result.added[0].name === 'Z' && d.result.changed.some((x) => x.name === 'A' && x.what === 'style') && d.result.changed.some((x) => x.name === 'C' && /value|definition/.test(x.what)), J(d.result));
            const r = await run('restore_checkpoint', { name: 'cp1' }); must(r.ok && r.edited && !g.exists('Z') && g.getXcoord('C') === 1, J(r)); const n = await run('restore_checkpoint', { name: 'nope' }); must(!n.ok, 'missing checkpoint accepted');
            return d.summary;
        });
        await t('write_cells and read_cells', async () => {
            const w = await run('write_cells', { start: 'A1', rows: [[1, 2], [3, '=A1+B1'], ['hi', null], [true, '=Frob(']] }), r = await run('read_cells', { range: 'A1:B4', formulas: true });
            must(w.ok && w.result.written === 6 && w.result.failed === 1, J(w.result)); must(r.ok && J(r.result.rows) === '[[1,2],[3,3],["hi",null],[true,null]]' && r.result.formulas.B2, J(r.result));
            const big = await run('read_cells', { range: 'A1:Z100' }); must(!big.ok && /800/.test(big.error), J(big));
            return r.summary;
        });
        await t('set_properties: bulk, match, show_if, dynamic_color', async () => {
            const r = await run('set_properties', { names: ['A', 'B', 'nope'], props: { color: '#1E88E5', point_size: 7, layer: 2, label_mode: 'name_value' } }), m = await run('set_properties', { match: { types: ['line'] }, props: { thickness: 7, line_style: 1 } });
            must(r.ok && r.result.changed === 2 && r.result.not_found[0] === 'nope' && g.getColor('A') === '#1E88E5' && g.getLayer('B') === 2 && g.getPointSize('A') === 7, J(r.result)); must(m.ok && m.result.changed === 2 && g.getLineThickness('l1') === 7, J(m.result));
            const s = await run('set_properties', { names: ['c'], props: { show_if: 'a > 2', dynamic_color: ['a/5', '0', '1-a/5'] } });
            g.setValue('a', 1); const hid = g.getVisible('c'); g.setValue('a', 3); const vis = g.getVisible('c');
            must(s.ok && /<condition showObject=/.test(g.getXML('c')) && /dynamicr=/.test(g.getXML('c')), J(s.result) + g.getXML('c').slice(0, 300));
            const u = await run('set_properties', { names: ['c'], props: { show_if: '', dynamic_color: [] } }); must(u.ok && !/<condition/.test(g.getXML('c')) && !/dynamicr=/.test(g.getXML('c')), 'not cleared: ' + g.getXML('c').slice(0, 400));
            const b = await run('set_properties', { names: ['A'], props: { thickness: 99 } }); must(!b.ok, 'bad thickness accepted');
            return `hidden at a=1: ${!hid}, shown at a=3: ${vis}`;
        });
        await t('set_script: click, update, readback, remove', async () => {
            const r = await run('set_script', { name: 'A', on: 'click', script: 'SetValue(a, 4)\nSetValue(a, a + 0.5)' }); await run('run_commands', { commands: ['RunClickScript(A)'] }); await sleep(150);
            must(r.ok && g.getValue('a') === 4.5, 'a=' + g.getValue('a') + ' ' + J(r));
            const j = await run('set_script', { name: 'B', on: 'update', language: 'javascript', script: 'ggbApplet.setValue("a", 2)' }); g.setCoords('B', 4, 0.5); await sleep(200);
            must(j.ok && g.getValue('a') === 2 && j.result.scripts.update.language === 'javascript', 'a=' + g.getValue('a') + J(j));
            const d = await run('set_script', { name: 'B', on: 'update', script: '' }); g.setValue('a', 3); g.setCoords('B', 4, 0.25); await sleep(200);
            must(d.ok && d.edited && !d.result.scripts.update && g.getValue('a') === 3 && r.result.scripts.click, 'update script not removed: a=' + g.getValue('a') + ' ' + J(d));
            const c = await run('set_script', { name: 'A', on: 'click', script: ' ' }); g.setValue('a', 1); await run('run_commands', { commands: ['RunClickScript(A)'] }); await sleep(150);
            must(c.ok && !c.result.scripts.click && g.getValue('a') === 1, 'click script not removed: a=' + g.getValue('a') + ' ' + J(c));
            const n = await run('set_script', { name: 'A', on: 'click', script: '' }); must(n.ok && !n.edited, 'removing a missing script ' + J(n));
            g.setCoords('B', 4, 0);
            return 'set, ran, removed (update and click)';
        });
        await t('add_control: slider, checkbox, button, input box, dropdown', async () => {
            const s = await run('add_control', { kind: 'slider', name: 'k', min: 0, max: 10, step: 1, value: 3, caption: 'speed', x: 40, y: 200 }), c = await run('add_control', { kind: 'checkbox', name: 'showC', caption: 'Circle', shows: ['c'], value: 0 }), b = await run('add_control', { kind: 'button', name: 'reset', caption: 'Reset', script: 'SetValue(k, 0)', x: 40, y: 260 }), i = await run('add_control', { kind: 'input_box', name: 'ib', linked: 'k', caption: 'k =' }), d = await run('add_control', { kind: 'dropdown', name: 'dd', options: ['red', 'green'], x: 40, y: 320 });
            must(s.ok && c.ok && b.ok && i.ok && d.ok, J([s.error, c.error, b.error, i.error, d.error])); must(g.getValue('k') === 3 && /x="40" y="200"/.test(g.getXML('k')), 'slider ' + g.getXML('k').slice(0, 300)); must(g.getVisible('c') === false, 'checkbox did not hide c');
            await run('run_commands', { commands: ['RunClickScript(reset)'] }); await sleep(150); must(g.getValue('k') === 0, 'button script k=' + g.getValue('k'));
            const notes = [s, c, b, i, d].map((r) => (r.result.notes || []).join(';')).filter(Boolean); g.setValue('showC', 1);
            const dup = await run('add_control', { kind: 'slider', name: 'k' }); must(!dup.ok && /already exists/.test(dup.error), 'duplicate accepted');
            return notes.length ? 'NOTES: ' + notes.join(' | ') : 'all placed';
        });
        await t('place_text: latex corner, near, dynamic', async () => {
            const a = await run('place_text', { text: '\\frac{a}{b} = x^{2}', latex: true, corner: 'top_right', size: 'large', background: '#FFF8E1', name: 'tx1' }), n = await run('place_text', { text: 'vertex', near: 'C', name: 'tx2' }), d = await run('place_text', { text: '"Area = " + Area(tri)', dynamic: true, at: { x: -3, y: -2 }, name: 'tx3' }), cv = await run('place_text', { text: 'on the circle', near: 'c' });
            must(a.ok && n.ok && d.ok && cv.ok, J([a.error, n.error, d.error, cv.error])); must(/<absoluteScreenLocation/.test(g.getXML('tx1')) && /isLaTeX val="true"/.test(g.getXML('tx1')) && /sizeM="1.5"/.test(g.getXML('tx1')), g.getXML('tx1').slice(0, 500)); must(/Area = \d/.test(g.getValueString('tx3')), g.getValueString('tx3'));
            const notes = [a, n, d, cv].map((r) => (r.result.notes || []).join(';')).filter(Boolean);
            return notes.length ? 'NOTES: ' + notes.join(' | ') : 'ok';
        });
        await t('animate: start, status, stop', async () => {
            const s = await run('animate', { action: 'start', objects: ['a'], speed: 3, mode: 'increasing' }); const v0 = g.getValue('a'); await sleep(700); const st = await run('animate', { action: 'status' }); const e = await run('animate', { action: 'stop' });
            must(s.ok && st.result.running && st.result.animating[0].name === 'a' && e.ok && !g.isAnimationRunning(), J([s, st.result, e.result])); const moved = g.getValue('a') !== v0; await run('animate', { action: 'stop', objects: ['a'] }); const b = await run('animate', { action: 'start', objects: ['M'] }); must(!b.ok, 'dependent point animated');
            return 'value moved: ' + moved;
        });
        await t('protocol_step: partial, guard, back to last', async () => {
            const n = (await run('construction_protocol', {})).result.steps; const r = await run('protocol_step', { step: '2' }); const vs = await run('view_state', {}); const blocked = await run('build', { commands: ['Y=(1,1)'] }); const l = await run('protocol_step', { step: 'last' });
            must(r.ok && r.result.showing === 2 && vs.result.construction_protocol.showing === 2 && !blocked.ok && /protocol_step/.test(blocked.error) && l.ok && l.result.showing === n && g.exists('l2'), J([r.result, blocked.error, l.result]));
            return `2 of ${n}, then last`;
        });
        await t('user_activity: sees the user, not the AI', async () => {
            await run('__end', { edited: false }); await sleep(200);
            g.evalCommand('U=(2,2)'); g.setCoords('U', 3, 3); g.setCoords('U', 3.5, 3); g.evalCommand('SelectObjects(U, A)'); await sleep(150);
            await run('build', { commands: ['AI1=(8,8)'] }); await sleep(150);
            const r = await run('user_activity', {}); const ev = r.result.events; const ctx = W.GeoSmartExt.context();
            must(r.ok && ev.some((e) => e.kind === 'added' && e.name === 'U') && ev.some((e) => e.kind === 'changed' && e.name === 'U' && /3\.5/.test(e.to)) && !ev.some((e) => e.name === 'AI1'), J(ev)); must(r.result.selected.some((s) => s.name === 'U'), 'selection ' + J(r.result.selected)); must(r.result.changed_since_last_ai_turn.added.some((x) => x.name === 'U'), J(r.result.changed_since_last_ai_turn));
            must(/Selected by the user: U/.test(ctx) && /moved U to \(3\.5, 3\)/.test(ctx) && ctx.length < 900 && !/AI1 \(/.test(ctx.split('last actions')[1] || ''), 'context: ' + ctx);
            g.evalCommand('SelectObjects()');
            return ev.length + ' events | context: ' + ctx.slice(0, 400);
        });
        await t('highlight: marks on canvas, note, follows moves, clear', async () => {
            const t0 = performance.now(); const r = await run('highlight', { objects: ['c', 'A', 'f', 'tri', 'a', 'tx2', 'l1'], note: 'the circle', seconds: 30 }); const ms = performance.now() - t0; await sleep(300);
            const marks = document.querySelectorAll('.gsx-mark'), trace = () => (marks[0].querySelector('.gsx-trace') || { getAttribute: () => '' }).getAttribute('d') || '', note = document.querySelector('.gsx-note');
            const d0 = trace();
            must(r.ok && marks.length >= 6 && d0.length > 200 && note && note.textContent === 'the circle' && ms < 1500, J(r.result) + ' marks ' + marks.length + ' d ' + d0.length + ' ms ' + Math.round(ms)); must(!r.edited, 'highlight edited');
            if (W.geosmartHost && W.geosmartHost.testShot) await W.geosmartHost.testShot('ext-highlight');
            g.setCoords('C', 1.6, 3.4); await sleep(450); const d1 = trace(); g.setCoords('C', 1, 3); await sleep(300);
            must(d1 && d1 !== d0 && marks[0].style.display !== 'none', 'outline did not follow the move');
            const c = await run('highlight', { clear: true }); must(c.ok && !document.querySelector('.gsx-mark'), 'not cleared');
            return `${marks.length} marks in ${Math.round(ms)} ms, followed a move; not drawn: ${(r.result.not_drawn || []).join(',') || 'none'}`;
        });
        await t('wait_for_user: create, move, condition, timeout, skip', async () => {
            const w1 = run('wait_for_user', { message: 'Make a point', until: 'create', type: 'point', timeout_s: 8 }); await sleep(300); const chip = !!document.querySelector('.gsx-wait'); if (W.geosmartHost && W.geosmartHost.testShot) await W.geosmartHost.testShot('ext-wait'); g.evalCommand('W1=(1,1)'); const r1 = await w1;
            must(chip && r1.ok && r1.result.happened && r1.result.created.some((o) => o.name === 'W1') && !document.querySelector('.gsx-wait'), J(r1.result));
            const w2 = run('wait_for_user', { message: 'Drag W1', until: 'move', object: 'W1', timeout_s: 8 }); await sleep(200); g.setCoords('W1', 2, 2); const r2 = await w2; must(r2.result.happened && /\(2, 2\)/.test(r2.result.to), J(r2.result));
            const w3 = run('wait_for_user', { message: 'Move W1 to x = 5', until: 'condition', condition: 'x(W1) == 5', timeout_s: 8 }); await sleep(200); g.setCoords('W1', 4, 2); await sleep(400); g.setCoords('W1', 5, 2); const r3 = await w3; must(r3.result.happened && r3.result.condition, J(r3.result));
            const r4 = await run('wait_for_user', { message: 'Nothing', until: 'any', timeout_s: 3 }); must(r4.ok && !r4.result.happened && r4.result.reason === 'timeout', J(r4.result));
            const w5 = run('wait_for_user', { message: 'Skip me', until: 'select', timeout_s: 8 }); await sleep(200); document.querySelector('.gsx-wait-skip').click(); const r5 = await w5; must(!r5.result.happened && r5.result.reason === 'skipped', J(r5.result));
            const bad = await run('wait_for_user', { message: 'x', until: 'move' }); must(!bad.ok, 'move without object accepted'); must(!g.getAllObjectNames().some((n) => /^gsxq/.test(n)), 'scratch left');
            return 'ok';
        });
        await t('no tool called setRounding', async () => { must(roundCalls === 0, roundCalls + ' calls'); return 'rounding ' + g.getRounding(); });
        g.setRounding = origRound;
        const pass = S.rows.filter((r) => r[0] === 'PASS').length; try { localStorage.setItem('gsxLast', 'DONE'); } catch (e) {}
        S.report = S.rows.map((r) => `${r[0]}  ${r[1]}  (${r[3]} ms)${r[2] ? '\n      ' + r[2] : ''}`).join('\n') + `\n\n${pass} of ${S.rows.length} passed`;
        S.done = true;
    })();
    return waitDone();
})()
