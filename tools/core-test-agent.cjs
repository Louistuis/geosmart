// Runs the real agent loop (runAgent + Anthropic provider) against the mock
// API, with Electron stubbed and the page faked. No GeoGebra needed.
//   node tools/core-test-agent.cjs [port]
'use strict';
const Module = require('module');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = process.argv[2] || '8791';
const handlers = {};
const mem = new Map();
class Store { get(k) { return mem.get(k); } set(k, v) { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) mem.set(a, b); else mem.set(k, v); } delete(k) { mem.delete(k); } }
const electron = {
    app: { commandLine: { appendSwitch() {} }, getVersion: () => '6.0-test', getPath: () => '/tmp', on() {}, whenReady: () => new Promise(() => {}), dock: { hide() {} } },
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    Menu: {}, shell: { openExternal() {} }, BrowserWindow: { fromWebContents: () => null }, safeStorage: {},
};
const load = Module._load;
Module._load = function (req, parent, ...rest) {
    if (req === 'electron') return electron;
    if (req === 'electron-store') return Store;
    const inApp = path.join(ROOT, 'src', 'geosmart', 'vendor');
    if (typeof req === 'string' && req.startsWith(inApp)) req = path.join(ROOT, 'vendor') + req.slice(inApp.length);
    return load.call(this, req, parent, ...rest);
};
Object.assign(process.env, { GEOSMART_HEADLESS: '1', GEOSMART_MEMORY_SECRETS: '1', GEOSMART_TEST_KEY: 'sk-ant-test-0000000000000000', GEOSMART_BASE_URL: 'http://127.0.0.1:' + PORT });
const G = require(path.join(ROOT, 'src/geosmart/main-geosmart.js'));
G.attach({ webContents: { setBackgroundThrottling() {}, on() {}, setWindowOpenHandler() {} } });

const events = [];
const pageCalls = [];
const FRAME = { url: 'app://html/classic.html?&lang=en_US', parent: null };
const wc = {
    id: 1, isDestroyed: () => false, once() {},
    send: (ch, ev) => { if (ch !== 'geosmart:event') return; events.push(ev); if (ev.type === 'ask-user') setTimeout(() => Promise.resolve(handlers['geosmart:answer']({ sender: wc, senderFrame: FRAME }, ev.id, 'Radians')).then((r) => events.push({ type: 'answered', ok: r })), 50); },
    executeJavaScript: async (code) => { pageCalls.push(code.slice(0, 80)); return { ok: true, result: 'page ok', summary: 'ok' }; },
};
const e = { sender: wc, senderFrame: FRAME };
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('FAIL', n, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const mock = spawn(process.execPath, [path.join(ROOT, 'tools/mock-api.mjs'), PORT, '/dev/null', 'full'], { stdio: 'ignore' });
(async () => {
    await new Promise((r) => setTimeout(r, 600));
    const caps = await handlers['geosmart:capabilities'](e);
    ok('capabilities lists host tools with kinds', ['playbook:read', 'compute:compute', 'update_plan:plan', 'ask_user:ask', 'present_result:plan', 'verify:compute', 'look:look', 'run_commands:edit', 'cas:read'].every((x) => caps.tools.some((t) => t.name + ':' + t.kind === x)), caps.tools.map((t) => t.name + ':' + t.kind));
    const capsNb = await handlers['geosmart:capabilities']({ sender: wc, senderFrame: { url: 'app://html/classic.html?&lang=nb_NO', parent: null } });
    ok('capabilities from a Norwegian page have Norwegian labels', capsNb.tools.find((t) => t.name === 'get_construction').label === 'Leser konstruksjonen' && capsNb.tools.find((t) => t.name === 'highlight').label === 'Markerer objekter', capsNb.tools.slice(0, 5));
    ok('capabilities version and compute', caps.version === '6.0-test' && caps.compute.ok && caps.compute.math, caps);
    // The system prompt names only tools that exist (or their fields), lists every playbook, has no em dashes.
    const sys = G._test.system;
    const all = G._test.toolList(true);
    const names = new Set(all.map((t) => t.name));
    const schemaText = JSON.stringify(all) + require('fs').readFileSync(path.join(ROOT, 'src/geosmart/ext-tools.js'), 'utf8');
    const stray = [...new Set(sys.match(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g))].filter((id) => !names.has(id) && !schemaText.includes(id));
    ok('prompt names no tool that does not exist', stray.length === 0, stray);
    const HOSTT = require(path.join(ROOT, 'src/geosmart/host-tools.js'));
    const editNames = new Set(require(path.join(ROOT, 'src/geosmart/ext-tools.js')).edit.map((t) => t.name));
    ok('the four returning extension tools are offered with their kinds', ['export_view:look', 'filmstrip:look', 'highlight:read', 'wait_for_user:read'].every((x) => { const [n, k] = x.split(':'); return names.has(n) && HOSTT.kindOf(n, editNames) === k; }), [...names]);
    ok('every offered tool has its own label in English and Norwegian', all.every((t) => HOSTT.LABELS.en[t.name] && HOSTT.LABELS.nb[t.name]), all.filter((t) => !HOSTT.LABELS.en[t.name] || !HOSTT.LABELS.nb[t.name]).map((t) => t.name));
    ok('no em dashes in any label', ['en', 'nb'].every((l) => all.every((t) => !/\u2014/.test(HOSTT.labelOf(t.name, {}, l)))));
    const PB = require(path.join(ROOT, 'src/geosmart/playbooks'));
    ok('prompt lists every playbook id', PB.length === 12 && PB.every((p) => sys.includes(`- ${p.id}: `)), PB.map((p) => p.id));
    ok('playbook tool offered with all ids, edits on or off', [true, false].every((on) => { const t = G._test.toolList(on).find((x) => x.name === 'playbook'); return t && t.input_schema.properties.id.enum.length === 12; }));
    ok('prompt has no em dashes', !/\u2014/.test(sys));
    await handlers['geosmart:setSettings'](e, { provider: 'anthropic', allowEdits: true });
    handlers['geosmart:ask'](e, { text: 'GS3 host', context: null });
    const t0 = Date.now();
    while (!events.some((x) => ['done', 'error', 'stopped'].includes(x.type)) && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
    const types = events.map((x) => x.type);
    const by = (t) => events.filter((x) => x.type === t);
    ok('run finished', types.includes('done'), events.filter((x) => !['text', 'thinking'].includes(x.type)));
    const starts = by('tool-start');
    ok('tool-start has kind and label', starts.length >= 6 && starts.every((s) => s.kind && s.label), starts);
    const h1 = by('tool-end').find((x) => x.id === 'toolu_h2');
    ok('compute factors 2^64+1 in the app loop', h1 && h1.ok && /274177/.test(h1.summary), h1);
    ok('check verdict became verify', by('verify').some((v) => v.ok === true && /equal|Checked/i.test(v.text)), by('verify'));
    ok('plan event', by('plan').length === 1 && by('plan')[0].items.length === 2, by('plan'));
    ok('ask-user then answer', by('ask-user').length === 1 && by('answered').some((x) => x.ok === true), { ask: by('ask-user'), ans: by('answered') });
    ok('model got the answer', by('tool-end').some((x) => x.id === 'toolu_h4' && x.summary === 'Radians'), by('tool-end'));
    ok('verify tool event', by('verify').some((v) => v.text === 'Checked with compute'), by('verify'));
    ok('result card', by('result').length === 1 && by('result')[0].title === 'Factors', by('result'));
    ok('progress events', by('progress').length >= 4 && by('progress')[0].max === 80, by('progress'));
    ok('host tools never reached the page', !pageCalls.some((c) => /compute|update_plan|ask_user|present_result|"verify"/.test(c)), pageCalls);
    // Stop while waiting on a question.
    events.length = 0;
    const saveSend = wc.send;
    wc.send = (ch, ev) => { if (ev.type === 'ask-user') { events.push(ev); setTimeout(() => handlers['geosmart:stop'](e), 50); return; } saveSend(ch, ev); };
    await handlers['geosmart:newChat'](e);
    handlers['geosmart:ask'](e, { text: 'GS3 host again', context: null });
    const t1 = Date.now();
    while (!events.some((x) => ['done', 'error', 'stopped'].includes(x.type)) && Date.now() - t1 < 20000) await new Promise((r) => setTimeout(r, 100));
    ok('stop during a question ends the run as stopped', events.some((x) => x.type === 'stopped'), events.map((x) => x.type));
    // New chat while a question waits: the run ends as stopped, nothing throws,
    // and the new chat starts from an empty, well-formed history.
    let unhandled = null;
    process.on('unhandledRejection', (r) => { unhandled = r; });
    events.length = 0;
    wc.send = (ch, ev) => { if (ev.type === 'ask-user') { events.push(ev); setTimeout(() => handlers['geosmart:newChat'](e), 50); return; } saveSend(ch, ev); };
    await handlers['geosmart:newChat'](e);
    handlers['geosmart:ask'](e, { text: 'GS3 host third', context: null });
    const t2 = Date.now();
    while (!events.some((x) => ['done', 'error', 'stopped'].includes(x.type)) && Date.now() - t2 < 20000) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 200));
    ok('new chat during a question: stopped, nothing thrown', events.some((x) => x.type === 'stopped') && !unhandled, { types: events.map((x) => x.type), unhandled: String(unhandled) });
    wc.send = saveSend;
    events.length = 0;
    handlers['geosmart:ask'](e, { text: 'draw g', context: null });
    const t3 = Date.now();
    while (!events.some((x) => ['done', 'error', 'stopped'].includes(x.type)) && Date.now() - t3 < 20000) await new Promise((r) => setTimeout(r, 50));
    ok('the next chat runs normally', events.some((x) => x.type === 'done') && !unhandled, events.filter((x) => !['text', 'thinking'].includes(x.type)));
    console.log(`${pass} passed, ${fail} failed`);
    mock.kill();
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.log('CRASH', err); mock.kill(); process.exit(1); });
