// Proves the IPC guards (audit F-01, F-02) with Electron stubbed:
// sender-frame checks on every geosmart:* channel, the settingsOpen gate,
// one run at a time, and https-only, rate-limited links.
//   node tools/core-test-ipc.cjs
'use strict';
const Module = require('module');
const path = require('path');
const http = require('http');
const ROOT = path.join(__dirname, '..');
const GUARD = require(path.join(ROOT, 'src/geosmart/guard.js'));
const handlers = {};
const opened = [];
const mem = new Map();
// Stores a JSON copy, like electron-store on disk.
class Store { get(k) { const v = mem.get(k); return v === undefined ? v : JSON.parse(v); } set(k, v) { mem.set(k, JSON.stringify(v)); } delete(k) { mem.delete(k); } }
const electron = {
    app: { commandLine: { appendSwitch() {} }, getVersion: () => '6.0-test', getPath: () => '/tmp', on() {}, whenReady: () => new Promise(() => {}), dock: { hide() {} } },
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    Menu: {}, shell: { openExternal: (u) => opened.push(u) }, BrowserWindow: { fromWebContents: () => null }, safeStorage: {},
};
const load = Module._load;
Module._load = function (req, parent, ...rest) {
    if (req === 'electron') return electron;
    if (req === 'electron-store') return Store;
    const inApp = path.join(ROOT, 'src', 'geosmart', 'vendor');
    if (typeof req === 'string' && req.startsWith(inApp)) req = path.join(ROOT, 'vendor') + req.slice(inApp.length);
    return load.call(this, req, parent, ...rest);
};
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('FAIL', n, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A model API that never answers, so a run stays busy until Stop.
const hang = http.createServer(() => { /* never respond */ });

(async () => {
    await new Promise((r) => hang.listen(0, '127.0.0.1', r));
    Object.assign(process.env, { GEOSMART_HEADLESS: '1', GEOSMART_MEMORY_SECRETS: '1', GEOSMART_TEST_KEY: 'sk-ant-test-0000000000000000', GEOSMART_BASE_URL: 'http://127.0.0.1:' + hang.address().port, GEOSMART_SHOT_DIR: require('os').tmpdir() });
    delete process.env.GEOSMART_TEST_KEY_GEMINI;
    const G = require(path.join(ROOT, 'src/geosmart/main-geosmart.js'));
    G.attach({ webContents: { setBackgroundThrottling() {}, on() {}, setWindowOpenHandler() {} } });

    // ---- trustedFrame
    const F = (url, parent) => ({ url, parent: parent || null });
    for (const u of ['app://html/classic.html?&lang=nb_NO', 'app://html/graphing.html?', 'app://html/notes-bycs.html', 'app://html/classic.html#x'])
        ok('trusted: ' + u, GUARD.trustedFrame(F(u)));
    for (const u of ['https://evil.example/', 'http://127.0.0.1:8791/away', 'file:///Applications/GeoGebra.app/html/classic.html', 'app://evil/classic.html', 'app://html/sub/classic.html', 'app://html/classic.htm', 'app://html/', 'app://x:y@html/classic.html', 'about:blank', 'data:text/html,hi', 'javascript:1', '', 'app://html/classic.html/../../x'])
        ok('untrusted: ' + u, !GUARD.trustedFrame(F(u)));
    ok('iframe refused', !GUARD.trustedFrame(F('app://html/classic.html', { url: 'app://html/classic.html' })));
    ok('no frame refused', !GUARD.trustedFrame(null) && !GUARD.trustedFrame(undefined));
    ok('frame that throws refused', !GUARD.trustedFrame({ get url() { throw new Error('gone'); }, parent: null }));

    // ---- every channel refuses a foreign sender
    const channels = Object.keys(handlers).filter((c) => c.startsWith('geosmart:'));
    ok('channels registered (shot and quit too)', channels.length === 18 && channels.includes('geosmart:quit') && channels.includes('geosmart:chatgptCancel'), channels);
    const wc = (id) => ({ id, isDestroyed: () => false, once() {}, events: [], send(ch, ev) { if (ch === 'geosmart:event') this.events.push(ev); }, executeJavaScript: async () => ({ ok: true, result: 'ok', summary: 'ok' }) });
    const w1 = wc(1);
    const bad = [{ sender: w1, senderFrame: F('https://evil.example/') }, { sender: w1, senderFrame: null }, { sender: w1 }, { sender: w1, senderFrame: F('app://html/classic.html', {}) }, { sender: w1, senderFrame: F('file:///tmp/x.html') }];
    const warn = console.warn; console.warn = () => {};
    for (const ch of channels) {
        let refused = 0;
        for (const e of bad) { try { await handlers[ch](e, 'anthropic', 'sk-ant-evil-000000000000000000'); } catch (err) { if (/not allowed/.test(err.message)) refused++; } }
        ok('refuses foreign senders: ' + ch, refused === bad.length, refused);
    }
    console.warn = warn;
    ok('nothing opened, nothing stored by foreign senders', opened.length === 0 && !mem.size, { opened, mem: [...mem.keys()] });

    // ---- settingsOpen gate
    const good = (w) => ({ sender: w, senderFrame: F('app://html/classic.html?&lang=nb_NO') });
    const e1 = good(w1);
    const call = (ch, ...a) => handlers['geosmart:' + ch](e1, ...a);
    let r = await call('setKey', 'openai', 'sk-test-openai-000000000000');
    ok('before any report: setKey allowed', r.ok === true, r);
    r = await call('setSettings', { allowEdits: false });
    ok('before any report: allowEdits change allowed', r.allowEdits === false && !r.refused, r);
    await call('settingsOpen', false);
    let threw = null;
    try { await call('setKey', 'openai', 'sk-test-openai-111111111111'); } catch (err) { threw = err.message; }
    ok('closed: setKey refused', /Open AI Settings/.test(threw || ''), threw);
    r = await call('clearKey', 'openai');
    ok('closed: clearKey refused', r.ok === false && /Open AI Settings/.test(r.message), r);
    r = await call('setSettings', { allowEdits: true, theme: 'dark', showThinking: false });
    ok('closed: allowEdits refused, theme and showThinking kept', r.allowEdits === false && r.theme === 'dark' && r.showThinking === false && JSON.stringify(r.refused) === '["allowEdits"]', r);
    r = await call('setSettings', { provider: 'openai' });
    ok('closed: provider change refused', r.provider === 'anthropic' && r.refused.includes('provider'), r);
    r = await call('setSettings', { provider: 'anthropic', models: { anthropic: 'sonnet' }, effort: 'high' });
    ok('closed: model and effort within the same provider allowed', r.model === 'sonnet' && r.effort === 'high' && !r.refused, r);
    r = await call('chatgptSignIn');
    ok('closed: ChatGPT sign-in refused', r.ok === false && /Open AI Settings/.test(r.message), r);
    r = await call('chatgptSignOut');
    ok('closed: ChatGPT sign-out refused', r.ok === false && /Open AI Settings/.test(r.message), r);
    const w2 = wc(2);
    r = await handlers['geosmart:setSettings'](good(w2), { allowEdits: true });
    ok('another window that never reported is not locked', r.allowEdits === true && !r.refused, r);
    await handlers['geosmart:setSettings'](good(w2), { allowEdits: false });
    await call('settingsOpen', true);
    r = await call('setKey', 'gemini', 'gm-test-key-000000000000000');
    ok('open: setKey allowed', r.ok === true && r.keyHint === '…0000', r);
    r = await call('setSettings', { allowEdits: true, provider: 'gemini' });
    ok('open: allowEdits and provider allowed', r.allowEdits === true && r.provider === 'gemini' && !r.refused, r);
    r = await call('clearKey', 'gemini');
    ok('open: clearKey allowed', r.ok === true, r);
    threw = null;
    try { await call('setKey', 'chatgpt', 'eyJmYWtlIjoic2Vzc2lvbiJ9'); } catch (err) { threw = err.message; }
    ok('setKey never writes the ChatGPT session', /no key/.test(threw || ''), threw);
    await call('setSettings', { provider: 'anthropic' });
    await call('settingsOpen', false);

    // ---- one run at a time, claimed before any await
    const id1 = call('ask', { text: 'first' });
    const id2 = call('ask', { text: 'second' });
    const [run1, run2] = await Promise.all([id1, id2]);
    await sleep(300);
    const busy = w1.events.filter((x) => x.runId === run2 && x.type === 'error');
    ok('second ask while running is refused', busy.length === 1 && busy[0].busy === true, w1.events);
    ok('first run started', w1.events.some((x) => x.runId === run1 && x.type === 'start'), w1.events.map((x) => x.type));
    const t0 = Date.now();
    await call('stop');
    for (let i = 0; i < 40 && !w1.events.some((x) => x.runId === run1 && x.type === 'stopped'); i++) await sleep(25);
    ok('Stop ends the hanging run at once', w1.events.some((x) => x.runId === run1 && x.type === 'stopped') && Date.now() - t0 < 1000, { ms: Date.now() - t0, ev: w1.events.map((x) => x.type) });
    // A run that ends early (no key) releases the claim.
    await call('settingsOpen', true);
    await call('setSettings', { provider: 'gemini' });
    const run3 = await call('ask', { text: 'no key' });
    await sleep(100);
    ok('no key: needs-key event', w1.events.some((x) => x.runId === run3 && x.type === 'needs-key'), w1.events.filter((x) => x.runId === run3));
    const run4 = await call('ask', { text: 'again' });
    await sleep(100);
    ok('the claim was released after needs-key', w1.events.some((x) => x.runId === run4 && x.type === 'needs-key') && !w1.events.some((x) => x.runId === run4 && x.busy), w1.events.filter((x) => x.runId === run4));
    await call('setSettings', { provider: 'anthropic' });

    // ---- links
    opened.length = 0;
    ok('http refused', (await call('openExternal', 'http://example.com/')) === false);
    ok('javascript refused', (await call('openExternal', 'javascript:alert(1)')) === false);
    ok('credentials refused', (await call('openExternal', 'https://user:pw@example.com/')) === false);
    ok('non-string refused', (await call('openExternal', { href: 'https://x' })) === false);
    const burst = [];
    for (let i = 0; i < 6; i++) burst.push(await call('openExternal', 'https://example.com/' + i));
    ok('https opens, then the rate limit holds', JSON.stringify(burst) === '[true,true,true,false,false,false]' && opened.length === 3, { burst, opened });
    let t = 0;
    const lim = GUARD.makeLimiter(3, 4000, () => t);
    const seq = [lim(), lim(), lim(), lim()];
    t = 4000; seq.push(lim(), lim());
    t = 20000; seq.push(lim(), lim(), lim(), lim());
    ok('limiter refills one per interval, burst capped', JSON.stringify(seq) === '[true,true,true,false,true,false,true,true,true,false]', seq);
    ok('refused and message never reach the store', !/refused|message/.test(mem.get('settings') || ''), mem.get('settings'));
    ok('gatedChanges ignores unchanged values', GUARD.gatedChanges({ provider: 'anthropic', allowEdits: true }, { provider: 'anthropic', allowEdits: true }).length === 0);

    // Images from the chat composer.
    const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    ok('userImages keeps a clean PNG', JSON.stringify(GUARD.userImages([{ mime: 'image/png', data: PNG1, url: 'x' }])) === JSON.stringify([{ mime: 'image/png', data: PNG1 }]));
    ok('userImages drops bad types, bad base64 and non-objects', GUARD.userImages([{ mime: 'image/svg+xml', data: PNG1 }, { mime: 'text/html', data: PNG1 }, { mime: 'image/png', data: 'not base64!' }, { mime: 'image/png', data: 'abc' }, null, 'x', { mime: 'image/png' }]).length === 0);
    ok('userImages caps the count', GUARD.userImages(Array(10).fill({ mime: 'image/jpeg', data: PNG1 })).length === GUARD.MAX_IMAGES);
    ok('userImages drops images over 5 MB', GUARD.userImages([{ mime: 'image/png', data: 'A'.repeat(Math.ceil(GUARD.MAX_IMAGE_BYTES / 3) * 4 + 4) }]).length === 0);
    ok('userImages ignores a non-array', GUARD.userImages('x').length === 0 && GUARD.userImages(undefined).length === 0);
    const PROV = (n) => require(path.join(ROOT, 'src/geosmart/providers', n));
    const im = [{ mime: 'image/png', data: PNG1 }];
    let hist = [];
    PROV('anthropic.js').pushUser(hist, 'what is this?', 'ctx', im);
    ok('anthropic: image block before the question', JSON.stringify(hist[0].content.map((c) => c.type)) === '["text","image","text"]' && hist[0].content[1].source.media_type === 'image/png' && hist[0].content[1].source.data === PNG1, hist);
    hist = [];
    PROV('openai.js').make({ plan: false }).pushUser(hist, 'what is this?', '', im);
    ok('openai: input_image as a data URL', hist[0].content[0].type === 'input_image' && hist[0].content[0].image_url === 'data:image/png;base64,' + PNG1 && hist[0].content[1].type === 'input_text', hist);
    hist = [];
    PROV('gemini.js').pushUser(hist, 'what is this?', '', im);
    ok('gemini: inlineData part', hist[0].parts[0].inlineData.mimeType === 'image/png' && hist[0].parts[0].inlineData.data === PNG1 && hist[0].parts[1].text === 'what is this?', hist);
    hist = [];
    PROV('anthropic.js').pushUser(hist, 'plain', '');
    ok('no images: unchanged message', JSON.stringify(hist[0].content) === JSON.stringify([{ type: 'text', text: 'plain' }]), hist);

    console.log(`${pass} passed, ${fail} failed`);
    hang.close();
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.log('CRASH', err); process.exit(1); });
