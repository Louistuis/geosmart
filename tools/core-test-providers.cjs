// Runs the real agent loop against the mock API for all four providers
// (Claude, OpenAI, ChatGPT plan, Gemini) with Electron stubbed and the page
// faked: host tools, parallel page reads, playbooks, a long run (history
// compaction), transient errors (retry with notices) and Stop during a retry.
//   node tools/core-test-providers.cjs [port] [provider ...]
'use strict';
const Module = require('module');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = /^\d+$/.test(process.argv[2] || '') ? process.argv[2] : '8797';
const ONLY = process.argv.slice(2).filter((a) => !/^\d+$/.test(a));
const LOG = path.join(os.tmpdir(), `gs-mock-${process.pid}.log`);
const handlers = {};
const mem = new Map();
class Store { get(k) { const v = mem.get(k); return v === undefined ? v : JSON.parse(v); } set(k, v) { mem.set(k, JSON.stringify(v)); } delete(k) { mem.delete(k); } }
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
const base = 'http://127.0.0.1:' + PORT;
Object.assign(process.env, {
    GEOSMART_HEADLESS: '1', GEOSMART_MEMORY_SECRETS: '1',
    GEOSMART_TEST_KEY: 'sk-ant-test-0000000000000000', GEOSMART_TEST_KEY_OPENAI: 'sk-test-openai-000000000000', GEOSMART_TEST_KEY_GEMINI: 'gm-test-key-000000000000000',
    GEOSMART_BASE_URL: base, GEOSMART_OPENAI_BASE_URL: base + '/v1', GEOSMART_GEMINI_BASE_URL: base + '/v1beta', GEOSMART_CHATGPT_AUTH_URL: base,
});
const G = require(path.join(ROOT, 'src/geosmart/main-geosmart.js'));
G.attach({ webContents: { setBackgroundThrottling() {}, on() {}, setWindowOpenHandler() {} } });

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FRAME = { url: 'app://html/classic.html?&lang=en_US', parent: null };
let events = [];
let inFlight = 0, maxInFlight = 0;
const wc = {
    id: 1, isDestroyed: () => false, once() {},
    send: (ch, ev) => {
        if (ch !== 'geosmart:event') return;
        events.push(ev);
        if (ev.type === 'ask-user') setTimeout(() => handlers['geosmart:answer']({ sender: wc, senderFrame: FRAME }, ev.id, 'Radians'), 30);
    },
    // A fake page that, like the real one, runs its tools one at a time
    // (a promise chain), each after a random delay.
    executeJavaScript: (code) => {
        const m = /runTool\("([^"]+)", (.*)\) :/.exec(code);
        const name = m ? m[1] : '?';
        const input = m ? JSON.parse(m[2]) : {};
        if (name.startsWith('__')) return Promise.resolve({ ok: true });
        const run = pageQueue.then(() => pageTool(name, input));
        pageQueue = run.catch(() => {});
        return run;
    },
};
let pageQueue = Promise.resolve();
async function pageTool(name, input) {
    {
        inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
        inFlight--;
        if (name === 'look') return { ok: true, image: PNG, result: 'Graphics view 1', summary: 'graphics' };
        if (name === 'cas') return { ok: true, result: 'cas:' + input.expression, summary: 'cas:' + input.expression };
        if (name === 'inspect_object') return { ok: true, result: 'object ' + input.name, summary: 'object ' + input.name };
        return { ok: true, result: name + ' ok', summary: 'ok' };
    }
}
const e = { sender: wc, senderFrame: FRAME };
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('FAIL', n, d === undefined ? '' : JSON.stringify(d).slice(0, 900)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const by = (t) => events.filter((x) => x.type === t);
const finalText = () => events.filter((x) => x.type === 'text').map((x) => x.text).join('');
async function ask(text, ms, images) {
    events = [];
    await handlers['geosmart:newChat'](e);
    await handlers['geosmart:ask'](e, { text, context: null, images });
    const t0 = Date.now();
    while (!events.some((x) => ['done', 'error', 'stopped'].includes(x.type)) && Date.now() - t0 < (ms || 20000)) await sleep(25);
    return events.find((x) => ['done', 'error', 'stopped'].includes(x.type)) || { type: 'timeout' };
}
const logLines = () => fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch (err) { return {}; } });

const mock = spawn(process.execPath, [path.join(ROOT, 'tools/mock-api.mjs'), PORT, LOG], { stdio: 'ignore' });
(async () => {
    await sleep(600);
    const providers = ['anthropic', 'openai', 'chatgpt', 'gemini'].filter((p) => !ONLY.length || ONLY.includes(p));
    for (const pid of providers) {
        const P = (x) => `[${pid}] ${x}`;
        await handlers['geosmart:setSettings'](e, { provider: pid, allowEdits: true });
        if (pid === 'chatgpt') {
            const mode = (m) => fetch(base + '/__oauth?mode=' + m);
            const NB = { sender: wc, senderFrame: { url: 'app://html/classic.html?&lang=nb_NO', parent: null } };
            let r;
            // ChatGPT refuses the plan: access_denied comes back.
            await mode('deny');
            r = await handlers['geosmart:chatgptSignIn'](e);
            ok(P('sign-in: refused plan explains Free plans'), r.ok === false && /Free plans cannot/.test(r.message) && !r.cancelled, r);
            r = await handlers['geosmart:chatgptSignIn'](NB);
            ok(P('sign-in: refused plan in Norwegian'), r.ok === false && /gratisplanen/.test(r.message), r);
            // The page never redirects (the blocked consent page): Cancel ends it at once.
            await mode('hang');
            let t0 = Date.now();
            const pending = handlers['geosmart:chatgptSignIn'](e);
            await sleep(300);
            const c = await handlers['geosmart:chatgptCancel'](e);
            r = await pending;
            ok(P('sign-in: Cancel ends a waiting sign-in'), c === true && r.ok === false && r.cancelled === true && /cancelled/i.test(r.message) && Date.now() - t0 < 2000, { c, r, ms: Date.now() - t0 });
            ok(P('sign-in: Cancel with nothing waiting is a no-op'), (await handlers['geosmart:chatgptCancel'](e)) === false);
            process.env.GEOSMART_SIGNIN_TIMEOUT_MS = '400';
            r = await handlers['geosmart:chatgptSignIn'](e);
            delete process.env.GEOSMART_SIGNIN_TIMEOUT_MS;
            ok(P('sign-in: timeout explains the likely cause'), r.ok === false && /timed out/.test(r.message) && /Free plans/.test(r.message), r);
            // invalid_grant on the first exchange: authorize again with the issued client id.
            await mode('grant-once');
            fs.writeFileSync(LOG, '');
            r = await handlers['geosmart:chatgptSignIn'](e);
            const auths = logLines().filter((x) => x.authorize).map((x) => x.authorize.client_id);
            ok(P('sign-in: invalid_grant retries once with the issued client id'), r.ok === true && JSON.stringify(auths) === '["dynamic_agent_client","oaiapp_test"]', { r, auths });
            await handlers['geosmart:chatgptSignOut'](e);
            await mode('grant-never');
            fs.writeFileSync(LOG, '');
            r = await handlers['geosmart:chatgptSignIn'](e);
            const auths2 = logLines().filter((x) => x.authorize).length;
            ok(P('sign-in: invalid_grant twice stops with a clear message'), r.ok === false && /refused the sign-in/.test(r.message) && auths2 === 2, { r, auths2 });
            // Tokens without the plan scope: not signed in for inference.
            await mode('noscope');
            r = await handlers['geosmart:chatgptSignIn'](e);
            const av = (await handlers['geosmart:getSettings'](e)).providers.chatgpt.available;
            ok(P('sign-in: missing plan scope is refused and not stored as signed in'), r.ok === false && /did not allow GeoSmart to use your plan/.test(r.message) && av.ok === false, { r, av });
            await mode('');
            r = await handlers['geosmart:chatgptSignIn'](e);
            ok(P('mock sign-in'), r && r.ok, r);
        }

        // Host tools end to end.
        let end = await ask('GS3 host');
        ok(P('host: run done'), end.type === 'done', events.filter((x) => !['text', 'thinking'].includes(x.type)));
        const ends = by('tool-end');
        ok(P('host: compute factored 2^64+1'), ends.some((x) => /h2$/.test(x.id) && x.ok && /274177/.test(x.summary)), ends);
        ok(P('host: check verdict sent verify'), by('verify').some((v) => v.ok === true && v.text !== 'Checked with compute'), by('verify'));
        ok(P('host: plan event'), by('plan').length === 1 && by('plan')[0].items.length === 2, by('plan'));
        ok(P('host: ask_user answered through answer()'), by('ask-user').length === 1 && ends.some((x) => /h4$/.test(x.id) && x.summary === 'Radians'), { ask: by('ask-user'), ends });
        ok(P('host: verify tool'), by('verify').some((v) => v.text === 'Checked with compute'), by('verify'));
        ok(P('host: result card'), by('result').length === 1 && by('result')[0].title === 'Factors', by('result'));
        ok(P('host: kinds'), ['compute', 'plan', 'ask'].every((k) => by('tool-start').some((x) => x.kind === k)), by('tool-start').map((x) => x.kind));
        ok(P('host: final text'), /^Done\. Results: Reported\./.test(finalText()), finalText());

        // A slow compute and four page reads in one step.
        maxInFlight = 0;
        end = await ask('GS3 parallel');
        ok(P('parallel: run done'), end.type === 'done', events.filter((x) => !['text', 'thinking'].includes(x.type)));
        const want = { p2: 'cas:Factor(x^2-1)', p3: 'cas:Expand((x+2)^2)', p4: 'object f', p5: 'cas:Solve(3x=12)' };
        const pe = by('tool-end');
        ok(P('parallel: each result belongs to its own call'), Object.entries(want).every(([k, v]) => pe.some((x) => x.id.endsWith(k) && x.summary === v)) && pe.some((x) => x.id.endsWith('p1') && x.summary === 'slow done'), pe);
        ok(P('parallel: the page ran its tools one at a time'), maxInFlight === 1, maxInFlight);
        const order = pe.map((x) => x.id.replace(/^.*_/, ''));
        ok(P('parallel: page reads did not wait for the slow compute'), order.indexOf('p1') === order.length - 1, order);
        ok(P('parallel: model got results in call order'), Object.entries(want).every(([k, v]) => new RegExp(k + '=' + v.replace(/[()^+]/g, '\\$&')).test(finalText())) && /p1=slow done \| \S*p2=/.test(finalText()), finalText());

        // A pasted image, with and without words.
        fs.writeFileSync(LOG, '');
        end = await ask('GS3 playbook', 20000, [{ mime: 'image/png', data: PNG }, { mime: 'image/svg+xml', data: PNG }]);
        ok(P('image: run with an attached image is done'), end.type === 'done', events.filter((x) => !['text', 'thinking'].includes(x.type)));
        const sent = fs.readFileSync(LOG, 'utf8');
        const marker = { anthropic: '"type":"image"', openai: 'input_image+input_text', chatgpt: 'input_image+input_text', gemini: 'user:inlineData,text' }[pid];
        ok(P('image: the provider request carried one image (the SVG dropped)'), sent.includes(marker) && !sent.includes('input_image+input_image') && !sent.includes('inlineData,inlineData') && !/svg/.test(sent), sent.slice(0, 600));
        if (pid === 'openai' || pid === 'chatgpt') {
            ok(P('model: Astra means GPT-6.3 Astra'), sent.includes('"openai":"gpt-6.3-astra"'), sent.slice(0, 300));
            await handlers['geosmart:setSettings'](e, { models: { [pid]: 'astra62' } });
            fs.writeFileSync(LOG, '');
            const e62 = await ask('GS3 playbook');
            ok(P('model: GPT-6.2 Astra can still be picked'), e62.type === 'done' && fs.readFileSync(LOG, 'utf8').includes('"openai":"gpt-6.2-astra"'), e62);
            await handlers['geosmart:setSettings'](e, { models: { [pid]: 'astra' } });
            const caps = (await handlers['geosmart:getSettings'](e)).providers[pid].models;
            ok(P('model: picker lists 6.3 first'), JSON.stringify(Object.values(caps)) === '["GPT-6.3 Astra","GPT-6.2 Astra","GPT-6.2 Sol"]', caps);
        }
        end = await ask('', 20000, [{ mime: 'image/png', data: PNG }]);
        ok(P('image only: still runs'), end.type === 'done' || end.type === 'error' && !/Nothing to send/.test(end.message), end);
        end = await ask('   ', 5000, []);
        ok(P('empty: refused'), end.type === 'error' && /Nothing to send/.test(end.message), end);

        // Playbooks.
        end = await ask('GS3 playbook');
        const pb = by('tool-end');
        ok(P('playbook: two loaded'), end.type === 'done' && pb.length === 2 && pb.every((x) => x.ok) && pb[0].summary === 'CAS' && /Norwegian/.test(pb[1].summary), pb);
        ok(P('playbook: text reached the model'), /# CAS: solving/.test(finalText()) && /# Norw/i.test(finalText()), finalText());
        ok(P('playbook: label'), by('tool-start').some((x) => x.name === 'playbook' && x.label === 'Reading the playbook: CAS' && x.kind === 'read'), by('tool-start'));

        // Long run: 10 steps, each a screenshot and a 20 000 character result.
        fs.writeFileSync(LOG, '');
        end = await ask('GS3 long', 40000);
        ok(P('long: run done'), end.type === 'done', events.filter((x) => !['text', 'thinking'].includes(x.type)));
        const st = /STATS images=(\d+) max=(\d+) trimmed=(\d+) pairs=(\S+)/.exec(finalText()) || [];
        ok(P('long: final request has 2 images, pairs intact, old results trimmed'), st[1] === '2' && st[4] === 'ok' && +st[3] === 8 && +st[2] === 20000, finalText());
        const reqs = logLines().filter((x) => x.scenario === 'long');
        ok(P('long: 11 requests, every one kept <= 6 images and every call paired'), reqs.length === 11 && reqs.every((x) => x.images <= 6 && x.pairs === 'ok'), reqs.map((x) => [x.images, x.pairs]));
        // Compaction epochs: old content changes only twice, both times down to 2 images.
        const epochs = reqs.map((x, i) => (x.cache && x.cache.changedAt != null ? i : -1)).filter((i) => i >= 0);
        ok(P('long: old content changed in only 2 of 11 requests'), epochs.join() === '6,10' && epochs.every((i) => reqs[i].images === 2), { epochs, images: reqs.map((x) => x.images) });
        const c = reqs.map((x) => x.cache);
        const sum = (f) => c.reduce((a, x) => a + f(x), 0);
        const u = end.usage || {};
        if (pid === 'anthropic') {
            ok(P('cache: every request after the first reads the cache'), c.slice(1).every((x) => x.read > 0), c);
            ok(P('cache: between epochs a step reads everything the step before wrote'), c.every((x, i) => i === 0 || epochs.includes(i) || x.read >= c[i - 1].read + c[i - 1].write), c.map((x) => [x.read, x.write]));
            ok(P('cache: 4 breakpoints once the conversation has history'), c.slice(1).every((x) => x.bps === 4) && c[0].bps === 3, c.map((x) => x.bps));
            ok(P('usage: input, cache read and cache write match what was billed'), u.cacheRead === sum((x) => x.read) && u.cacheWrite === sum((x) => x.write) && u.input === sum((x) => x.input), { u, read: sum((x) => x.read), write: sum((x) => x.write), input: sum((x) => x.input) });
            console.log(`   [${pid}] 10-step run: read ${sum((x) => x.read)}, written ${sum((x) => x.write)}, uncached ${sum((x) => x.input)} tokens`);
        } else {
            const slack = pid === 'gemini' ? 0 : 128;
            ok(P('cache: between epochs a step reuses the whole previous request'), c.every((x, i) => i === 0 || epochs.includes(i) || x.cached >= c[i - 1].total - slack), c.map((x) => [x.cached, x.total]));
            ok(P('usage: cached input counted once'), u.cacheRead === sum((x) => x.cached) && u.input === sum((x) => x.total - x.cached) && !u.cacheWrite, { u, cached: sum((x) => x.cached), total: sum((x) => x.total) });
            console.log(`   [${pid}] 10-step run: cached ${sum((x) => x.cached)} of ${sum((x) => x.total)} input tokens`);
        }

        // Passing errors: fails twice, then works.
        end = await ask('GS3 flaky', 30000);
        const notes = by('notice').filter((x) => x.kind === 'retry');
        ok(P('flaky: run done after retries'), end.type === 'done' && /Results: 42/.test(finalText()), { end, text: finalText(), notes });
        ok(P('flaky: two retry notices'), notes.length === 2 && notes[0].attempt === 1 && notes[1].attempt === 2 && notes.every((n) => n.max === 5 && n.seconds >= 1 && /Trying again in \d+ s \(\d of 5\)\./.test(n.message) && !/—/.test(n.message)), notes);

        // Stop while waiting to retry.
        events = [];
        await handlers['geosmart:newChat'](e);
        await handlers['geosmart:ask'](e, { text: 'GS3 down', context: null });
        const t0 = Date.now();
        while (!by('notice').length && Date.now() - t0 < 5000) await sleep(10);
        const t1 = Date.now();
        await handlers['geosmart:stop'](e);
        while (!events.some((x) => ['done', 'error', 'stopped'].includes(x.type)) && Date.now() - t1 < 3000) await sleep(5);
        ok(P('down: Stop during the retry wait is instant'), by('stopped').length === 1 && Date.now() - t1 < 300, { ms: Date.now() - t1, ev: events.map((x) => x.type) });
    }
    console.log(`${pass} passed, ${fail} failed`);
    mock.kill();
    try { fs.unlinkSync(LOG); } catch (err) { /* gone */ }
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.log('CRASH', err); mock.kill(); process.exit(1); });
