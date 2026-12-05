// Host tool tests (no Electron): compute through the host layer, plan,
// ask_user, present_result, verify events, kinds and labels, Stop.
//   node tools/core-test.mjs loop
import path from 'path';

export default async function ({ ok, ROOT, require }) {
    const HOST = require(path.join(ROOT, 'src/geosmart/host-tools.js'));
    const events = [];
    const ctx = (over) => Object.assign({ emit: (type, data) => events.push({ type, ...data }), signal: new AbortController().signal, saved: new Map(), ask: async () => 'B' }, over || {});
    const last = (type) => events.filter((e) => e.type === type).pop();

    // kinds and labels
    const edits = new Set(['ext_edit']);
    ok('kind compute', HOST.kindOf('compute') === 'compute');
    ok('kind plan', HOST.kindOf('update_plan') === 'plan' && HOST.kindOf('present_result') === 'plan');
    ok('kind ask', HOST.kindOf('ask_user') === 'ask');
    ok('kind look', HOST.kindOf('look') === 'look');
    ok('kind edit', HOST.kindOf('run_commands') === 'edit' && HOST.kindOf('ext_edit', edits) === 'edit');
    ok('kind read', HOST.kindOf('cas') === 'read' && HOST.kindOf('ext_read', edits) === 'read');
    ok('label cas', HOST.labelOf('cas', { expression: 'Solve(x^2=4)' }) === 'CAS: Solve(x^2=4)', HOST.labelOf('cas', { expression: 'Solve(x^2=4)' }));
    ok('label unknown tool', HOST.labelOf('find_thing', {}) === 'Find thing', HOST.labelOf('find_thing', {}));
    ok('label survives bad input', typeof HOST.labelOf('run_commands', null) === 'string');
    ok('every host tool has a schema', HOST.TOOLS.every((t) => t.name && t.description && t.input_schema && t.input_schema.type === 'object'));
    ok('no em dashes in descriptions', !HOST.TOOLS.some((t) => /—/.test(t.description)));

    // compute through the host layer
    let c = ctx();
    let r = await HOST.run('compute', { code: '2n ** 64n' }, c);
    ok('compute result', r.ok && r.result === '18446744073709551616', r);
    r = await HOST.run('compute', { code: 'save("k", 41n); 1' }, c);
    r = await HOST.run('compute', { code: 'saved.k + 1n' }, c);
    ok('saved values persist between calls', r.ok && r.result === '42', r);
    r = await HOST.run('compute', { code: 'null.x' }, c);
    ok('compute error text, no double prefix', !r.ok && /TypeError/.test(r.error) && !/^Error: /.test(r.error), r);
    r = await HOST.run('compute', { code: '   ' }, c);
    ok('empty code refused', !r.ok && /empty/.test(r.error), r);
    events.length = 0;
    r = await HOST.run('compute', { code: 'check.equal("(x+1)^2", "x^2+2x+1")' }, c);
    const v = last('verify');
    ok('check verdict becomes a verify event', r.ok && v && v.ok === true && typeof v.text === 'string' && v.text.length > 0, { r, events });

    // Stop during compute is instant and is an AbortError.
    const ac = new AbortController();
    const t0 = Date.now();
    const p = HOST.run('compute', { code: 'while (true) {}', seconds: 30 }, ctx({ signal: ac.signal }));
    setTimeout(() => ac.abort(), 300);
    let aborted = null;
    try { await p; } catch (e) { aborted = e; }
    ok('stop aborts compute fast', aborted && aborted.name === 'AbortError' && Date.now() - t0 < 2500, { aborted: String(aborted), ms: Date.now() - t0 });

    // plan
    events.length = 0;
    r = await HOST.run('update_plan', { items: [{ text: 'Solve', status: 'done' }, { text: 'Draw', status: 'active' }, { text: 'Check', status: 'pending' }] }, ctx());
    const plan = last('plan');
    ok('plan event', r.ok && plan && plan.items.length === 3 && plan.items[0].id === 'p1' && plan.items[1].status === 'active', { r, plan });
    ok('plan summary', r.summary === '1 of 3 done', r.summary);
    r = await HOST.run('update_plan', { items: [{ text: 'x', status: 'maybe' }] }, ctx());
    ok('bad plan status refused', !r.ok, r);

    // ask_user
    let asked = null;
    r = await HOST.run('ask_user', { question: 'Degrees or radians?', options: ['Degrees', 'Radians'] }, ctx({ ask: async (q) => { asked = q; return 'Radians'; } }));
    ok('ask passes question and options', asked && asked.question === 'Degrees or radians?' && asked.options.length === 2 && asked.allowText === true, asked);
    ok('ask answer reaches the model', r.ok && /Radians/.test(r.result), r);
    r = await HOST.run('ask_user', { question: 'Which?', options: ['A'], allowText: false }, ctx({ ask: async (q) => { asked = q; return null; } }));
    ok('dismissed ask', r.ok && /dismissed/.test(r.result) && asked.allowText === false, { r, asked });
    r = await HOST.run('ask_user', { question: 'Free?', allowText: false }, ctx({ ask: async (q) => { asked = q; return 'x'; } }));
    ok('no options forces allowText', asked.allowText === true && asked.options === undefined, asked);

    // result and verify
    events.length = 0;
    r = await HOST.run('present_result', { title: 'Roots', markdown: '$x = \\pm 2$' }, ctx());
    const res = last('result');
    ok('result event', r.ok && res && res.title === 'Roots' && res.markdown === '$x = \\pm 2$' && typeof res.id === 'string', res);
    r = await HOST.run('verify', { ok: false, text: 'CAS and numeric value differ at x=3' }, ctx());
    const ver = last('verify');
    ok('verify event', r.ok && ver && ver.ok === false && /differ/.test(ver.text), ver);

    const ready = await HOST.ready();
    ok('capabilities: compute ready with math.js', ready.ok && ready.math, ready);
}
