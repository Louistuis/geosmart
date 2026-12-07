// Discreet AI layer for GeoGebra Classic 6 (main process side).
// Holds the API key (macOS Keychain), settings, the per-window conversation
// and the Claude agent loop. Tools run in the renderer against ggbApplet.
'use strict';

const { app, ipcMain, Menu, shell, BrowserWindow, safeStorage } = require('electron');
const { execFile, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const headless = process.env.GEOSMART_HEADLESS === '1';
// GeoSmart's own version, written by the patcher (app.getVersion() is GeoGebra's).
const GEOSMART_VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'version.json'), 'utf8')).version; } catch (e) { return 'dev'; } })();
// Test switches (debug port, test keys, mock servers, storage overrides) only
// count in a headless test run; anywhere else they are removed before any
// provider reads them, so a stray environment cannot redirect keys or open a port.
const TEST_ENV = /^GEOSMART_(DEBUG_PORT|TEST_KEY\w*|TEST_STORE|\w*BASE_URL|CHATGPT_AUTH_URL|FORCE_SAFESTORAGE|MEMORY_SECRETS|SHOT_DIR)$/;
if (!headless) for (const k of Object.keys(process.env)) if (TEST_ENV.test(k)) delete process.env[k];
if (process.env.GEOSMART_DEBUG_PORT) {
    app.commandLine.appendSwitch('remote-debugging-port', process.env.GEOSMART_DEBUG_PORT);
}

// ---------- providers ----------
const PROVIDERS = { anthropic: require('./providers/anthropic.js') };
for (const id of ['openai', 'chatgpt', 'gemini']) {
    try { const m = require(`./providers/${id}.js`); PROVIDERS[id] = m.provider || m; } catch (e) { console.error('GeoSmart provider', id, e); }
}
const ALL_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const DEFAULTS = { provider: 'anthropic', model: 'opus', models: {}, effort: 'medium', showThinking: true, allowEdits: true, theme: 'auto' };
const MAX_STEPS = 80; // long, hard runs; the panel sees each step as `progress`
// Tools that live in the page-side extension file (see docs/harness-contract.md).
let EXT = { read: [], edit: [], prompt: '' };
try { EXT = Object.assign(EXT, require('./ext-tools.js')); } catch (e) { console.error('GeoSmart ext tools', e); }
const HOST = require('./host-tools.js');
const GUARD = require('./guard.js');
const HISTORY = require('./history.js');
const RETRY = require('./retry.js');
function retryMessage(name, r) {
    const what = { rate: `${name} is limiting requests`, busy: `${name} is overloaded`, server: `${name} had a server error`, network: `Lost the connection to ${name}` }[r.why] || `${name} did not answer`;
    return `${what}. Trying again in ${r.seconds} s (${r.attempt} of ${r.max}).`;
}

// ---------- settings ----------
let store = null;
function settingsStore() {
    if (!store) {
        const Config = require('electron-store');
        // Hidden test runs get their own file so they never change the real settings.
        store = new Config({ name: headless ? (process.env.GEOSMART_TEST_STORE || 'geosmart-test') : 'geosmart' });
    }
    return store;
}
function getSettings() {
    const s = Object.assign({}, DEFAULTS, settingsStore().get('settings') || {});
    if (!PROVIDERS[s.provider]) s.provider = DEFAULTS.provider;
    s.models = Object.assign({}, s.models || {});
    s.models.anthropic = s.model; // the Claude choice predates providers
    for (const [id, P] of Object.entries(PROVIDERS)) if (!P.models[s.models[id]]) s.models[id] = P.defaultModel;
    s.model = s.models.anthropic;
    if (!ALL_EFFORTS.includes(s.effort)) s.effort = DEFAULTS.effort;
    return s;
}
// The settings one provider sees: its own model, effort clamped to what it has.
function providerSettings(st) {
    const P = PROVIDERS[st.provider];
    // Each provider maps GeoSmart's five effort steps onto its own scale.
    const effort = P.effortMap ? P.effortMap[st.effort] : st.effort;
    return Object.assign({}, st, { model: st.models[st.provider], effort });
}
function setSettings(partial) {
    const cur = getSettings();
    const next = Object.assign({}, cur, { models: Object.assign({}, cur.models) });
    partial = partial || {};
    if (PROVIDERS[partial.provider]) next.provider = partial.provider;
    if (partial.models && typeof partial.models === 'object') {
        for (const [id, m] of Object.entries(partial.models)) if (PROVIDERS[id] && PROVIDERS[id].models[m]) next.models[id] = m;
    }
    if (PROVIDERS.anthropic.models[partial.model]) next.models.anthropic = partial.model;
    next.model = next.models.anthropic;
    if (ALL_EFFORTS.includes(partial.effort)) next.effort = partial.effort;
    if (typeof partial.showThinking === 'boolean') next.showThinking = partial.showThinking;
    if (typeof partial.allowEdits === 'boolean') next.allowEdits = partial.allowEdits;
    if (['auto', 'light', 'dark'].includes(partial.theme)) next.theme = partial.theme;
    settingsStore().set('settings', next);
    return next;
}

// ---------- API key in the macOS Keychain ----------
// Stored through /usr/bin/security so the item's access list trusts that
// Apple-signed tool, not this ad-hoc signed app: re-patching never
// triggers a Keychain prompt. The key goes in over stdin, never argv.
const KC_SERVICE = 'GeoGebra AI';
// One secret per provider. The Claude key keeps its original account name.
const KEY_SLOTS = {
    anthropic: { account: 'anthropic-api-key', enc: 'apiKeyEnc', label: 'Claude API key', re: /^[A-Za-z0-9_\-]{20,400}$/ },
    openai: { account: 'openai-api-key', enc: 'apiKeyEnc_openai', label: 'OpenAI API key', re: /^[A-Za-z0-9_\-]{20,400}$/ },
    gemini: { account: 'gemini-api-key', enc: 'apiKeyEnc_gemini', label: 'Gemini API key', re: /^[A-Za-z0-9_\-]{20,400}$/ },
    chatgpt: { account: 'chatgpt-session', enc: 'chatgptEnc', label: 'ChatGPT sign-in', re: /^[A-Za-z0-9+/=]{8,12000}$/ },
};
const cachedKeys = {};

function keychainRead(slot) {
    return new Promise((resolve) => {
        execFile('/usr/bin/security', ['find-generic-password', '-s', KC_SERVICE, '-a', slot.account, '-w'],
            (err, stdout) => resolve(err ? null : String(stdout).trim() || null));
    });
}
function keychainWrite(slot, key) {
    return new Promise((resolve, reject) => {
        if (!slot.re.test(key)) return reject(new Error('That does not look like an API key.'));
        const p = spawn('/usr/bin/security', ['-i'], { stdio: ['pipe', 'ignore', 'pipe'] });
        let errText = '';
        p.stderr.on('data', (d) => { errText += d; });
        p.on('close', (code) => (code === 0 && !errText.trim()) ? resolve() : reject(new Error('Keychain write failed: ' + errText.trim())));
        p.stdin.write(`add-generic-password -U -s "${KC_SERVICE}" -a "${slot.account}" -l "GeoGebra AI: ${slot.label}" -w "${key}"\n`);
        p.stdin.end();
    });
}
function keychainDelete(slot) {
    return new Promise((resolve) => {
        execFile('/usr/bin/security', ['delete-generic-password', '-s', KC_SERVICE, '-a', slot.account], () => resolve());
    });
}
// Windows (and anything not macOS): Electron safeStorage, which uses DPAPI on
// Windows, tied to the signed-in user. The encrypted blob lives in settings.
const useKeychain = process.platform === 'darwin' && !process.env.GEOSMART_FORCE_SAFESTORAGE;
function safeRead(slot) {
    const blob = settingsStore().get(slot.enc);
    if (!blob || !safeStorage.isEncryptionAvailable()) return null;
    try { return safeStorage.decryptString(Buffer.from(blob, 'base64')); } catch (e) { return null; }
}
function safeWrite(slot, key) {
    if (!slot.re.test(key)) throw new Error('That does not look like an API key.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this system.');
    settingsStore().set(slot.enc, safeStorage.encryptString(key).toString('base64'));
}
// Headless tests keep secrets in memory, never in the real Keychain.
const memSecrets = headless && process.env.GEOSMART_MEMORY_SECRETS === '1' ? new Map() : null;
function storeKey(provider, key) {
    if (memSecrets) { memSecrets.set(provider, key); cachedKeys[provider] = key; return Promise.resolve(); }
    const slot = KEY_SLOTS[provider];
    if (!slot) return Promise.reject(new Error('This provider has no key.'));
    return (useKeychain ? keychainWrite(slot, key) : Promise.resolve().then(() => safeWrite(slot, key))).then(() => { cachedKeys[provider] = key; });
}
function deleteKey(provider) {
    const slot = KEY_SLOTS[provider];
    delete cachedKeys[provider];
    if (memSecrets) { memSecrets.delete(provider); return Promise.resolve(); }
    if (!slot) return Promise.resolve();
    return useKeychain ? keychainDelete(slot) : Promise.resolve(settingsStore().delete(slot.enc));
}
async function getKey(provider) {
    provider = provider || 'anthropic';
    const slot = KEY_SLOTS[provider];
    if (!slot) return null;
    const env = process.env['GEOSMART_TEST_KEY' + (provider === 'anthropic' ? '' : '_' + provider.toUpperCase())];
    if (env) return env;
    if (cachedKeys[provider]) return cachedKeys[provider];
    if (memSecrets) return memSecrets.get(provider) || null;
    cachedKeys[provider] = useKeychain ? await keychainRead(slot) : safeRead(slot);
    return cachedKeys[provider];
}

if (PROVIDERS.chatgpt) {
    PROVIDERS.chatgpt.configure({
        readSecret: () => getKey('chatgpt'),
        writeSecret: (v) => storeKey('chatgpt', v),
        deleteSecret: () => deleteKey('chatgpt'),
        // Headless tests follow the mock sign-in page with fetch, no browser window.
        openExternal: (url) => (headless && process.env.GEOSMART_CHATGPT_AUTH_URL ? fetch(url).then(() => {}) : shell.openExternal(url)),
        // A stable, opaque id for this install (OpenAI asks for one; not personal).
        hostId: () => {
            let id = settingsStore().get('hostId');
            if (!id) { id = 'urn:uuid:' + require('crypto').randomUUID(); settingsStore().set('hostId', id); }
            return id;
        },
    });
}

// ---------- tools (executed in the renderer) ----------
const READ_TOOLS = [
    {
        name: 'get_construction',
        description: 'List every object in the current GeoGebra construction with its name, type, definition, value, visibility and colour, plus the visible graphics window bounds and the selected objects. Call this first whenever you need to know what is on the canvas.',
        input_schema: { type: 'object', properties: {}, additionalProperties: false },
    },
    {
        name: 'inspect_object',
        description: 'Full detail for one object: type, command, definition, value string, numeric value, coordinates, colour, style, layer, caption, dependencies (XML).',
        input_schema: { type: 'object', properties: { name: { type: 'string', description: 'Object label, e.g. "f" or "A"' } }, required: ['name'], additionalProperties: false },
    },
    {
        name: 'cas',
        description: 'Evaluate an expression with GeoGebra\'s CAS (Giac) and return the exact result. Use for solving, simplifying, factoring, derivatives, integrals, limits and checking algebra. Examples: "Solve(x^2-5x+6=0)", "Factor(x^3-1)", "Integral(sin(x)^2,x)", "Limit((1+1/n)^n,n,infinity)".',
        input_schema: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'], additionalProperties: false },
    },
    {
        name: 'look',
        description: 'See what the user sees. view "graphics" (default) exports Graphics view 1, "graphics2" Graphics view 2, "3d" the 3D view, "window" a screenshot of the whole GeoGebra window (all open views: Algebra, CAS, Spreadsheet, 3D, dialogs). Use after drawing something non-trivial, and "window" whenever the result lives outside Graphics view 1.',
        input_schema: { type: 'object', properties: { view: { type: 'string', enum: ['graphics', 'graphics2', '3d', 'window'] } }, additionalProperties: false },
    },
    {
        name: 'get_xml',
        description: 'Read GeoGebra\'s XML: the whole file (construction, every object\'s style, views, perspective, grid, axes, CAS cells, spreadsheet, scripts and conditions) or one object\'s <element> by name. Use it to learn exact style attributes before set_xml, or for settings no command exposes.',
        input_schema: { type: 'object', properties: { name: { type: 'string', description: 'Object label; omit for the whole file' } }, additionalProperties: false },
    },
    {
        name: 'list_api',
        description: 'List every method of the live ggbApplet JavaScript API in this GeoGebra version (for ggb_api).',
        input_schema: { type: 'object', properties: {}, additionalProperties: false },
    },
];
const EDIT_TOOLS = [
    {
        name: 'run_commands',
        description: 'Run GeoGebra input-bar commands in order, exactly as a user would type them into the Input bar (English command names). Each returns the labels it created, or an error. Examples: "f(x)=x^2-4", "A=(1,2)", "Circle(A,3)", "Tangent(A,f)", "Intersect(f,g)", "a=Slider(-5,5,0.1)", "SetColor(f,\\"#1565C0\\")", "ZoomIn(-10,-6,10,6)". Prefer named objects so later steps can refer to them.',
        input_schema: {
            type: 'object',
            properties: { commands: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 60 } },
            required: ['commands'],
            additionalProperties: false,
        },
    },
    {
        name: 'style_object',
        description: 'Change how an object looks. Every field is optional.',
        input_schema: {
            type: 'object',
            properties: {
                name: { type: 'string' },
                color: { type: 'string', description: 'Hex colour like "#E53935"' },
                thickness: { type: 'integer', minimum: 1, maximum: 13 },
                line_style: { type: 'integer', minimum: 0, maximum: 4, description: '0 full, 1 dashed long, 2 dashed short, 3 dotted, 4 dash-dot' },
                point_size: { type: 'integer', minimum: 1, maximum: 9 },
                filling: { type: 'number', minimum: 0, maximum: 1 },
                visible: { type: 'boolean' },
                label_visible: { type: 'boolean' },
                caption: { type: 'string' },
                fixed: { type: 'boolean' },
            },
            required: ['name'],
            additionalProperties: false,
        },
    },
    {
        name: 'ggb_api',
        description: 'Call any method of GeoGebra\'s JavaScript API (ggbApplet) with JSON arguments and get its return value. This reaches everything the app can do: setValue, setCoords, setAnimating/startAnimation/stopAnimation, setTrace, setLayer, setLabelStyle, setPointStyle, setLineStyle, setDecoration, setFixed, setAuxiliary, renameObject, setVisible(name, visible, view), setPerspective("AGCS..."), setGridVisible, setAxesVisible, setAxisLabels, setAxisSteps, setAxisUnits, setGraphicsOptions(view, {gridType, gridColor, bgColor, axesColor, rightAngleStyle...}), setCoordSystem (4 args 2D, 6 args 3D), setRounding("4"), setMode(toolNumber), showAlgebraInput, setAlgebraOptions({sortBy}), setClickScript/setUpdateScript(name, ggbScript), setListValue, setTextValue, setColor(name,r,g,b), setFilling, setUndoPoint, undo, redo, evalLaTeX, getValue, getValueString, getCommandString, getObjectType, getAllObjectNames(type), exportSVG, exportPDF, getGraphicsOptions. Call list_api to see every method.',
        input_schema: {
            type: 'object',
            properties: {
                method: { type: 'string', description: 'ggbApplet method name, e.g. "setPerspective"' },
                args: { type: 'array', description: 'Arguments in order, as JSON values', items: {} },
            },
            required: ['method'],
            additionalProperties: false,
        },
    },
    {
        name: 'set_xml',
        description: 'Write GeoGebra XML. mode "merge" (evalXML) adds or updates the given <element>/<command> nodes and keeps everything else: use it for style details commands cannot set (conditional visibility <condition showObject="..."/>, dynamic colours, label offsets, tooltips, fonts, decorations). mode "replace" (setXML) swaps in a complete geogebra.xml document, replacing the whole construction and view settings: only when the user asked for a full rebuild. Always start from get_xml output.',
        input_schema: {
            type: 'object',
            properties: { xml: { type: 'string' }, mode: { type: 'string', enum: ['merge', 'replace'] } },
            required: ['xml', 'mode'],
            additionalProperties: false,
        },
    },
    {
        name: 'delete_objects',
        description: 'Delete objects by name (dependent objects are deleted too).',
        input_schema: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' }, minItems: 1 } }, required: ['names'], additionalProperties: false },
    },
    {
        name: 'set_view',
        description: 'Set the visible area of the graphics view.',
        input_schema: {
            type: 'object',
            properties: { xmin: { type: 'number' }, xmax: { type: 'number' }, ymin: { type: 'number' }, ymax: { type: 'number' } },
            required: ['xmin', 'xmax', 'ymin', 'ymax'],
            additionalProperties: false,
        },
    },
];

function validateInput(tool, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return 'input must be an object';
    const schema = tool.input_schema;
    for (const req of schema.required || []) {
        if (!(req in input)) return `missing field "${req}"`;
    }
    for (const [k, v] of Object.entries(input)) {
        const spec = schema.properties[k];
        if (!spec) return `unknown field "${k}"`;
        if (spec.type === 'string' && typeof v !== 'string') return `"${k}" must be a string`;
        if ((spec.type === 'number' || spec.type === 'integer') && typeof v !== 'number') return `"${k}" must be a number`;
        if (spec.type === 'boolean' && typeof v !== 'boolean') return `"${k}" must be true or false`;
        if (spec.type === 'array') {
            if (!Array.isArray(v)) return `"${k}" must be an array`;
            if (spec.items && spec.items.type === 'string' && v.some((x) => typeof x !== 'string')) return `"${k}" must be an array of strings`;
            if (spec.maxItems && v.length > spec.maxItems) return `"${k}" has more than ${spec.maxItems} items`;
        }
        if (spec.enum && !spec.enum.includes(v)) return `"${k}" must be one of ${spec.enum.join(', ')}`;
    }
    return null;
}

const PLAYBOOK_LIST = HOST.playbookList();
const PLAYBOOK_PROMPT = PLAYBOOK_LIST ? `
Playbooks (load with the playbook tool; each once per conversation is enough):
${PLAYBOOK_LIST}
` : '';
const SYSTEM_PROMPT = `You are GeoSmart, a strong mathematician working inside GeoGebra Classic 6 on the user's computer. You have full control of their live GeoGebra (every view, object, style, setting and script) and a sandbox for exact and high-precision computation.

How to work:
- The user's message may start with a <context> block (what they selected or right-clicked, recent changes, the construction). Use it; call get_construction when you need more.
- Syntax: before you write GeoGebra commands or CAS input for a kind of task, load the matching playbook (list at the end). They hold tested syntax and the pitfalls that cost retries.
- Plan: for tasks with 3 or more steps, call update_plan first and keep it current. Skip it for quick answers.
- Compute: never do arithmetic or algebra in your head. Use cas for symbolic work (solve, factor, integrate, limits) and compute for anything exact, big, numeric or iterative (BigInt, number theory, exact matrices, polynomials, quadrature, ODEs, statistics, search). Put independent reads and computations in the same step: one step instead of several, and compute calls run in parallel.
- Construct: when asked to draw, build, change or fix something, just do it. Use clear colours, sensible names and a view that frames the result. For anything non-trivial, call look once at the end (view "3d" for the 3D view, "window" when the result is in the CAS, Spreadsheet or Algebra view; export_view to check small details).
- Verify: check every important answer a second, independent way before you state it. compute's check.equal, check.roots, check.solves, check.integral and check.limit report to the user by themselves; for any other check (substitution, numeric sampling) call verify with the outcome. If two methods disagree, find out why before answering.
- Present: for a solved problem, call present_result once with the checked answer, then reply briefly. Show the key steps a student needs, not every keystroke.
- Ask only when a wrong guess would waste real work (ask_user); otherwise pick a sensible default and say which.
- Never delete or overwrite objects the user did not ask you to change. If something fails, read the error and try a corrected form once or twice, then tell the user.
- If edits are off you can read, compute and explain but not change the construction: give the commands the user could type in a \`\`\`ggb block.
- In long runs, older screenshots and long old tool results are shortened. Call the tool again when you need them.

Which tool:
- run_commands: Input-bar commands, English names. Covers almost everything: objects, sliders, lists, sequences, 3D, spreadsheet cells and scripting commands.
- style_object: colour, thickness, line style, point size, filling, caption, label, fixed.
- ggb_api: any ggbApplet method (exact values, animation, traces, layers, perspective, axes, grid, graphics options, rounding, tools, export). Call list_api if unsure a method exists.
- get_xml / set_xml (merge): settings no command or API reaches, such as label offsets, tooltips and fonts. Read the object's XML first and send back a complete <element>.
- set_xml (replace) only when the user wants the whole file rebuilt. "Undo changes" still restores their work.

GeoGebra cheat sheet:
- Syntax: use * for multiplication when ambiguous. Colours are strings: SetColor(f,"#1E88E5"). Texts with LaTeX: Text("\\frac{a}{b}", (1,2), true, true) or FormulaText(f). Dynamic text: Text("Area: " + poly1).
- Views (SetPerspective or ggb_api setPerspective): A Algebra, G Graphics, D Graphics 2, T 3D Graphics, C CAS, S Spreadsheet, B Probability, L Construction Protocol. Example SetPerspective("AGC"). SetActiveView(1|2|"T"), ShowAxes, ShowGrid, ZoomIn(xmin,ymin,xmax,ymax), CenterView, SetAxesRatio, SetViewDirection for 3D.
- 3D: z=..., Sphere, Plane, Pyramid, Prism, Cone, Cylinder, Surface((u,v,f(u,v)),u,a,b,v,c,d), Curve with three coordinates, Intersect on solids. Open the 3D view first (SetPerspective with T).
- CAS view rows and spreadsheet cells: create cells with run_commands like A1=5, B1=A1^2, FillColumn, FillRow, FillCells, CellRange; use the cas tool for working the maths out.
- Interaction: Slider(min,max,step), Checkbox, Button("Label"), InputBox(obj), SetValue, StartAnimation(a,true), SetTrace(P,true), Locus, Execute({"cmd1","cmd2"}), SetDynamicColor(obj,r,g,b), SetConditionToShowObject(obj,cond), SetLayer, SetFixed, SetLabelMode, SetCaption, SetDecoration, SetLineStyle, SetPointStyle, SetTooltipMode, SetSpinSpeed, SelectObjects, Rename, CopyFreeObject, UpdateConstruction, Turtle.
- Scripts: set_script, or ggb_api setClickScript(name, "SetValue(a, a+1)") and setUpdateScript.
${PLAYBOOK_PROMPT}
Language: answer in the language the user writes in (Norwegian Bokmål if they write Norwegian).

Style for replies: short, friendly, plain language. Use Markdown: headings only for long answers, **bold** for key results, tables for values or comparisons, numbered lists for steps, \`code\` for a single command, and a \`\`\`ggb block (one command per line) when you suggest commands the user may want to run themselves: it gets a "Run in GeoGebra" button. Write maths in LaTeX between $...$ (inline) or $$...$$ (display); \\begin{aligned}...\\end{aligned} inside $$ for multi-line working. \\R, \\N, \\Z, \\Q, \\C are defined. Do not use em dashes.`;

// The whole prompt: core rules, then the extension tools' own section.
const SYSTEM = SYSTEM_PROMPT + (EXT.prompt ? '\n\n' + EXT.prompt : '');

// ---------- per-window agent state ----------
const sessions = new Map(); // webContents.id -> { messages, abort, running }

function session(wc) {
    let s = sessions.get(wc.id);
    if (!s) {
        s = { messages: [], turns: [], extra: {}, provider: null, abort: null, running: false, saved: new Map(), asks: new Map() };
        sessions.set(wc.id, s);
        wc.once('destroyed', () => sessions.delete(wc.id));
    }
    return s;
}

function send(wc, runId, type, data) {
    if (!wc.isDestroyed()) wc.send('geosmart:event', Object.assign({ runId, type }, data || {}));
}

async function runToolInRenderer(wc, name, input) {
    const code = `window.GeoSmart ? window.GeoSmart.runTool(${JSON.stringify(name)}, ${JSON.stringify(input)}) : {ok:false,error:"AI layer not loaded"}`;
    try {
        return await wc.executeJavaScript(code, true);
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
}

async function captureWindow(wc) {
    try {
        const win = BrowserWindow.fromWebContents(wc);
        let img = await wc.capturePage(undefined, { stayHidden: true });
        const { width } = img.getSize();
        if (width > 1400) img = img.resize({ width: 1400, quality: 'good' });
        return { ok: true, image: img.toPNG().toString('base64'), result: 'Screenshot of the whole GeoGebra window' + (win ? ` (${win.getTitle()})` : '') + '. The AI panel on the right is yours.', summary: 'whole window' };
    } catch (e) {
        return { ok: false, error: 'Could not capture the window: ' + (e && e.message || e) };
    }
}

function friendlyError(P, e) {
    const m = P && P.friendlyError ? P.friendlyError(e) : null;
    if (m) return m;
    if (e && e.name === 'AbortError') return 'Stopped.';
    return String(e && e.message || e);
}

// Runs one tool call for any provider; shows it in the panel.
async function execTool(wc, runId, tools, call, state) {
    const def = tools.find((x) => x.name === call.name);
    const problem = def ? validateInput(def, call.input || {}) : `unknown tool "${call.name}"`;
    const editNames = new Set(EXT.edit.map((t) => t.name));
    send(wc, runId, 'tool-start', { id: call.id, name: call.name, input: call.input || {}, kind: HOST.kindOf(call.name, editNames), label: HOST.labelOf(call.name, call.input, session(wc).lang) });
    if (problem) {
        send(wc, runId, 'tool-end', { id: call.id, ok: false, summary: problem });
        return { id: call.id, name: call.name, ok: false, text: 'Invalid input: ' + problem };
    }
    let r;
    if (HOST.NAMES.has(call.name)) {
        try { r = await HOST.run(call.name, call.input || {}, state.host); } catch (e) { if (e && e.name === 'AbortError') throw e; r = { ok: false, error: String(e && e.message || e) }; }
    } else if (call.name === 'look' && call.input && call.input.view === 'window') r = await captureWindow(wc);
    else r = await runToolInRenderer(wc, call.name, call.input || {});
    if (r && r.edited) state.edited = true;
    send(wc, runId, 'tool-end', { id: call.id, ok: !!(r && r.ok), partial: !!(r && r.partial), summary: r && (r.summary != null ? r.summary : r.error) || '' });
    const text = r && r.ok ? (r.image ? (r.result || 'Screenshot.') : (typeof r.result === 'string' ? r.result : JSON.stringify(r.result))) : ('Error: ' + (r && r.error || 'failed'));
    return { id: call.id, name: call.name, ok: !!(r && r.ok), text: String(text).slice(0, 60000), image: r && r.ok && r.image ? r.image : null };
}

// The tools the model gets: host tools (main process) always, page edit tools
// only when edits are allowed.
function toolList(allowEdits) {
    return allowEdits ? READ_TOOLS.concat(HOST.TOOLS, EXT.read, EDIT_TOOLS, EXT.edit) : READ_TOOLS.concat(HOST.TOOLS, EXT.read);
}

// Runs one step's calls. When every call only reads or computes, all are
// started at once: host tools (compute, playbook) and window screenshots run
// in parallel, while the page queues its own tools and runs them one at a
// time (GeoGebra is single-threaded; see Extension notes). Nothing here relies
// on page tools overlapping, and results go back in call order. Any edit,
// question or plan change keeps the whole step in order.
const PARALLEL_KINDS = new Set(['read', 'compute', 'look']);
async function runCalls(wc, runId, tools, calls, state) {
    const editNames = new Set(EXT.edit.map((t) => t.name));
    if (calls.length > 1 && calls.every((c) => PARALLEL_KINDS.has(HOST.kindOf(c.name, editNames)) && c.name !== 'verify')) {
        return Promise.all(calls.map((c) => execTool(wc, runId, tools, c, state)));
    }
    const results = [];
    for (const call of calls) results.push(await execTool(wc, runId, tools, call, state));
    return results;
}

// ask_user: shows the question and waits for geosmartHost.answer(id, value).
let askCounter = 0;
function askUser(s, emit, signal, q) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) { const e = new Error('Stopped.'); e.name = 'AbortError'; return reject(e); }
        const id = 'ask' + (++askCounter);
        const onAbort = () => { s.asks.delete(id); const e = new Error('Stopped.'); e.name = 'AbortError'; reject(e); };
        s.asks.set(id, (value) => { signal.removeEventListener('abort', onAbort); s.asks.delete(id); resolve(value); });
        signal.addEventListener('abort', onAbort, { once: true });
        emit('ask-user', Object.assign({ id, question: q.question, allowText: !!q.allowText }, q.options ? { options: q.options } : {}));
    });
}

// The caller (the ask handler) has already set s.running; every way out of
// here clears it.
async function runAgent(wc, runId, userText, context, images) {
    images = images || [];
    const s = session(wc);
    s.running = true;
    const controller = new AbortController();
    s.abort = controller;
    const all = getSettings();
    const P = PROVIDERS[all.provider];
    const settings = providerSettings(all);
    let key = null;
    try {
        key = P.needsKey ? await getKey(P.id) : null;
        if (P.needsKey && !key) { send(wc, runId, 'needs-key', { provider: P.name }); s.running = false; s.abort = null; return; }
        if (!P.needsKey && P.available && !(await P.available()).ok) { send(wc, runId, 'needs-key', { provider: P.name, signIn: true }); s.running = false; s.abort = null; return; }
    } catch (e) { send(wc, runId, 'error', { message: friendlyError(P, e) }); s.running = false; s.abort = null; return; }
    if (controller.signal.aborted) { send(wc, runId, 'stopped', { edited: false }); s.running = false; s.abort = null; return; }
    if (s.provider !== P.id) { s.messages = []; s.turns = []; s.extra = {}; s.provider = P.id; s.cacheKey = null; }
    if (!s.cacheKey) s.cacheKey = 'geosmart-' + require('crypto').randomUUID(); // opaque, one per conversation

    const tools = toolList(settings.allowEdits);
    const startLen = s.messages.length;
    const turn = { runId, start: startLen, extra: Object.assign({}, s.extra) };
    const convo = s.messages; // New chat during the run replaces it
    s.turns.push(turn);
    send(wc, runId, 'start', { model: P.modelLabel(settings), effort: settings.effort, provider: P.name });
    // input: uncached input tokens; cacheRead and cacheWrite: input read from
    // or written to the provider's prompt cache. All input = the three summed.
    const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    const emit = (type, data) => send(wc, runId, type, data);
    const state = { edited: false, host: { emit, signal: controller.signal, saved: s.saved, ask: (q) => askUser(s, emit, controller.signal, q) } };
    try {
        await runToolInRenderer(wc, '__begin', {});
        let calls = 0;
        if (P.runTurn) {
            // Providers that run their own agent loop (Codex) call back into our tools.
            await P.runTurn({ text: userText, context, images, settings, tools, system: SYSTEM, hist: s.messages, extra: s.extra, signal: controller.signal, emit, usage,
                runTool: (call) => { emit('progress', { step: ++calls, max: 0 }); return execTool(wc, runId, tools, call, state); } });
        } else {
            P.pushUser(s.messages, userText, context, images);
            const format = HISTORY.formatOf(P.id);
            for (let step = 0; step < MAX_STEPS; step++) {
                emit('progress', { step: step + 1, max: MAX_STEPS });
                if (format) HISTORY.compact(format, s.messages);
                // A step that fails on a passing API error is retried; the panel
                // hears about it as a notice (kind "retry").
                let streamed = false;
                const stepEmit = (type, data) => { streamed = true; emit(type, data); };
                const out = await RETRY.withRetry(() => {
                    streamed = false;
                    return P.step({ key, settings, tools, system: SYSTEM, hist: s.messages, extra: s.extra, signal: controller.signal, emit: stepEmit, usage, cacheKey: s.cacheKey });
                }, {
                    signal: controller.signal,
                    onRetry: (r) => emit('notice', { kind: 'retry', message: retryMessage(P.name, r), provider: P.name, why: r.why, attempt: r.attempt, max: r.max, seconds: r.seconds, discardPartial: streamed }),
                });
                if (out.stop === 'refusal') { emit('notice', { message: `${P.name} declined this request.` }); break; }
                if (out.stop === 'continue') continue;
                if (!out.calls.length) break;
                if (out.stop === 'cut') { // never run a tool whose input may be cut off
                    P.pushResults(s.messages, out.calls.map((c) => ({ id: c.id, name: c.name, ok: false, text: 'Output was cut off (max tokens). Retry with a shorter step.' })), s.extra);
                    continue;
                }
                const results = await runCalls(wc, runId, tools, out.calls, state);
                P.pushResults(s.messages, results, s.extra);
            }
        }
        send(wc, runId, 'done', { usage, edited: state.edited });
    } catch (e) {
        const aborted = controller.signal.aborted;
        // Roll the whole turn back so the history stays well formed (every
        // tool call answered). The next turn's <context> block shows the canvas.
        // After New chat the conversation is a new one: leave it alone.
        if (s.messages === convo) {
            convo.length = startLen;
            s.extra = Object.assign({}, turn.extra);
            const i = s.turns.indexOf(turn);
            if (i >= 0) s.turns.length = i + 1;
        }
        if (aborted) send(wc, runId, 'stopped', { edited: state.edited });
        else send(wc, runId, 'error', { message: friendlyError(P, e), edited: state.edited });
    } finally {
        // Only this run's own claim: a new run may already hold the session.
        if (s.abort === controller) { s.running = false; s.abort = null; }
        await runToolInRenderer(wc, '__end', { edited: state.edited });
    }
}

// ---------- IPC ----------
// Every geosmart:* channel answers only GeoGebra's own page in the top frame
// (guard.trustedFrame). Changing a key, the provider, edits or the ChatGPT
// sign-in also needs the panel to have reported its settings view open with
// settingsOpen(true); until a window first reports either way, it is allowed.
const openLimit = GUARD.makeLimiter(3, 4000);
function openLink(url) {
    const u = GUARD.httpsUrl(url);
    if (!u || !openLimit()) return false;
    shell.openExternal(u);
    return true;
}
function settingsLocked(wc) { return session(wc).settingsOpen === false; }
const LOCKED = 'Open AI Settings to change this.';
let wired = false;
function wireIpc() {
    if (wired) return;
    wired = true;
    const handle = (name, fn) => ipcMain.handle('geosmart:' + name, (e, ...args) => {
        if (!GUARD.trustedFrame(e && e.senderFrame)) {
            console.warn('GeoSmart: refused', name, 'from', GUARD.frameUrl(e));
            throw new Error('GeoSmart: not allowed from this page.');
        }
        return fn(e, ...args);
    });
    handle('settingsOpen', (e, open) => { session(e.sender).settingsOpen = !!open; return true; });
    handle('getSettings', async () => {
        const st = getSettings();
        const providers = {};
        for (const [id, P] of Object.entries(PROVIDERS)) {
            const key = P.needsKey ? await getKey(id) : null;
            providers[id] = {
                name: P.name, needsKey: !!P.needsKey, hasKey: !!key, keyHint: key ? '…' + key.slice(-4) : '',
                keyUrl: P.keyUrl || '', keyPlaceholder: P.keyHint || '', note: P.note || '', manageUrl: P.manageUrl || '', signIn: !!P.signIn,
                models: Object.fromEntries(Object.entries(P.models).map(([k, v]) => [k, v.label])), efforts: P.efforts,
                available: P.available ? await P.available() : { ok: true },
            };
        }
        const cur = providers[st.provider];
        return Object.assign(st, {
            providers,
            hasKey: cur.needsKey ? cur.hasKey : !!cur.available.ok,
            keyHint: cur.keyHint,
            modelLabel: PROVIDERS[st.provider].modelLabel(providerSettings(st)),
            providerName: cur.name,
            effortShown: providerSettings(st).effort,
            efforts: ALL_EFFORTS,
            version: GEOSMART_VERSION,
            keyStore: useKeychain ? 'macOS Keychain' : (process.platform === 'win32' ? 'Windows (encrypted for your user account)' : 'encrypted local storage'),
        });
    });
    handle('setSettings', (e, partial) => {
        const refused = settingsLocked(e.sender) ? GUARD.gatedChanges(partial, getSettings()) : [];
        if (!refused.length) return setSettings(partial);
        const rest = Object.assign({}, partial);
        for (const k of refused) delete rest[k];
        return Object.assign({}, setSettings(rest), { refused, message: LOCKED }); // a copy: never stored
    });
    handle('setKey', async (e, provider, key) => {
        if (settingsLocked(e.sender)) throw new Error(LOCKED);
        if (!KEY_SLOTS[provider] || provider === 'chatgpt') throw new Error('This provider has no key.');
        key = String(key || '').trim();
        await storeKey(provider, key);
        return { ok: true, keyHint: '…' + key.slice(-4) };
    });
    handle('clearKey', async (e, provider) => {
        if (settingsLocked(e.sender)) return { ok: false, message: LOCKED };
        if (!KEY_SLOTS[provider] || provider === 'chatgpt') return { ok: false, message: 'This provider has no key.' };
        await deleteKey(provider);
        return { ok: true };
    });
    handle('testKey', async (_e, provider, candidate) => {
        const P = PROVIDERS[provider];
        if (!P) return { ok: false, message: 'Unknown provider.' };
        const key = P.needsKey ? (String(candidate || '').trim() || await getKey(provider)) : null;
        if (P.needsKey && !key) return { ok: false, message: 'No key saved yet.' };
        try {
            return { ok: true, message: await P.testKey(key, providerSettings(Object.assign(getSettings(), { provider }))) };
        } catch (e) {
            return { ok: false, message: friendlyError(P, e) };
        }
    });
    handle('chatgptSignIn', async (e) => {
        if (settingsLocked(e.sender)) return { ok: false, message: LOCKED };
        if (!PROVIDERS.chatgpt) return { ok: false, message: 'ChatGPT is not available.' };
        try { return await PROVIDERS.chatgpt.signIn(HOST.langOf(e.senderFrame.url)); } catch (err) { return { ok: false, cancelled: err && err.code === 'cancelled', message: err && err.userFacing ? err.message : friendlyError(PROVIDERS.chatgpt, err) }; }
    });
    // Stops a sign-in that waits for the browser. Harmless, so not behind the settings gate.
    handle('chatgptCancel', () => (PROVIDERS.chatgpt ? PROVIDERS.chatgpt.cancelSignIn() : false));
    handle('chatgptSignOut', (e) => {
        if (settingsLocked(e.sender)) return { ok: false, message: LOCKED };
        return PROVIDERS.chatgpt ? PROVIDERS.chatgpt.signOut() : { ok: true };
    });
    handle('ask', (e, payload) => {
        const runId = String(Date.now()) + Math.random().toString(36).slice(2, 7);
        const s = session(e.sender);
        s.lang = HOST.langOf(e.senderFrame.url); // step labels follow the panel's language
        // Checked and claimed here, before any await, so two quick asks can
        // never both start a run.
        if (s.running) { send(e.sender, runId, 'error', { message: 'The AI is already working on something. Stop it first.', busy: true }); return runId; }
        const images = GUARD.userImages(payload && payload.images);
        let text = String(payload && payload.text || '');
        if (!text.trim() && !images.length) { send(e.sender, runId, 'error', { message: 'Nothing to send.' }); return runId; }
        if (!text.trim()) text = images.length > 1 ? 'Look at the attached images.' : 'Look at the attached image.';
        s.running = true;
        runAgent(e.sender, runId, text, payload && payload.context ? String(payload.context) : '', images);
        return runId;
    });
    handle('stop', (e) => { const s = session(e.sender); if (s.abort) s.abort.abort(); return true; });
    handle('newChat', (e) => { const s = session(e.sender); if (s.abort) s.abort.abort(); s.messages = []; s.turns = []; s.extra = {}; s.saved = new Map(); s.cacheKey = null; return true; });
    handle('answer', (e, id, value) => {
        const fn = session(e.sender).asks.get(String(id));
        if (!fn) return false;
        fn(value == null ? null : String(value).slice(0, 4000));
        return true;
    });
    handle('capabilities', async (e) => {
        const lang = HOST.langOf(e.senderFrame.url);
        const editNames = new Set(EXT.edit.map((t) => t.name));
        const ready = await HOST.ready();
        return {
            version: GEOSMART_VERSION,
            compute: ready,
            tools: toolList(getSettings().allowEdits).map((t) => ({ name: t.name, kind: HOST.kindOf(t.name, editNames), label: HOST.labelOf(t.name, {}, lang) })),
        };
    });
    // Editing or retrying an earlier question: forget it and every later turn.
    handle('truncate', (e, runIds) => {
        const s = session(e.sender);
        if (s.running || !Array.isArray(runIds)) return false;
        const idx = s.turns.findIndex((t) => runIds.includes(t.runId));
        if (idx < 0) return true;
        s.messages.length = Math.min(s.messages.length, s.turns[idx].start);
        s.extra = Object.assign({}, s.turns[idx].extra);
        s.turns.length = idx;
        return true;
    });
    handle('openExternal', (_e, url) => openLink(url));
    if (headless && process.env.GEOSMART_SHOT_DIR) {
        handle('shot', async (e, name) => {
            const win = BrowserWindow.fromWebContents(e.sender);
            const img = await win.webContents.capturePage(undefined, { stayHidden: true });
            const file = path.join(process.env.GEOSMART_SHOT_DIR, String(name).replace(/[^a-z0-9_-]/gi, '_') + '.png');
            fs.writeFileSync(file, img.toPNG());
            return file;
        });
        handle('quit', () => setTimeout(() => app.exit(0), 50));
    }
}

// The GeoGebra window only ever shows GeoGebra's own local pages (app: or file:). A link or
// script that tries to load a web page there (or open one in a new window)
// goes to the user's browser instead when it is https, and nowhere otherwise.
function guardNavigation(wc) {
    const local = (url) => /^(app|file):/i.test(String(url)); // GeoGebra's page is app://, its files file://
    const outside = (url) => { openLink(String(url)); };
    wc.on('will-navigate', (e, url) => { if (!local(url)) { e.preventDefault(); outside(url); } });
    wc.setWindowOpenHandler(({ url }) => { if (local(url)) return { action: 'allow' }; outside(url); return { action: 'deny' }; });
}

function attach(win) {
    wireIpc();
    try { guardNavigation(win.webContents); } catch (e) { console.error('GeoSmart navigation guard', e); }
    if (headless) {
        if (app.dock) app.dock.hide();
        win.webContents.setBackgroundThrottling(false);
    }
}

function menuSend(action) {
    return () => {
        const w = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
        if (w) w.webContents.send('geosmart:menu', action);
    };
}

// GeoGebra's own two menus, unchanged, plus a small "AI" menu.
function buildMenu() {
    return Menu.buildFromTemplate([
        { label: 'GeoGebra', submenu: [
            { label: 'AI Settings…', accelerator: 'CmdOrCtrl+,', click: menuSend('settings') },
            { type: 'separator' },
            { role: 'quit' },
        ] },
        { label: 'Edit', submenu: [{ role: 'copy' }, { role: 'cut' }, { role: 'paste' }] },
        {
            label: 'AI',
            submenu: [
                { label: 'Ask AI…', accelerator: 'CmdOrCtrl+K', click: menuSend('ask') },
                { label: 'Show or Hide AI Panel', accelerator: 'CmdOrCtrl+J', click: menuSend('toggle') },
                { label: 'New Chat', accelerator: 'Shift+CmdOrCtrl+K', click: menuSend('new') },
                { type: 'separator' },
                { label: 'Explain My Construction', click: menuSend('explain-all') },
                { label: 'Check My Work', click: menuSend('check') },
                { type: 'separator' },
                { label: 'Stop', accelerator: 'CmdOrCtrl+.', click: menuSend('stop') },
                { type: 'separator' },
                { label: 'AI Settings…', click: menuSend('settings') },
            ],
        },
    ]);
}

module.exports = { headless, attach, buildMenu, guardNavigation, _test: { system: SYSTEM, toolList } };
