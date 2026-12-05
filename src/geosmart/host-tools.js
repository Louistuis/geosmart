// GeoSmart host tools: run in the main process, never forwarded to the page.
// compute (sandboxed JavaScript), playbook, update_plan, ask_user,
// present_result, verify. Also gives every tool its contract `kind` and a
// short human `label`.
'use strict';
const compute = require('./compute.js');
// Maths playbooks (src/geosmart/playbooks, PLAYBOOKS lane): [{ id, title, when }] plus load(id).
let PLAYBOOKS = [];
try { PLAYBOOKS = require('./playbooks'); } catch (e) { console.error('GeoSmart playbooks', e); }
const PLAYBOOK_IDS = PLAYBOOKS.map((p) => p.id);

const TOOLS = [
    {
        name: 'compute',
        description: 'Run JavaScript in a locked sandbox for exact and high-precision maths (no page, no files, no network). The last expression (or `return x`) is the result; print() also shows values; top-level await works. Preloaded: BigInt; math (math.js: evaluate, simplify, derivative, fractions, bignumbers, complex, matrices); Q(a,b) exact rationals; nt (gcd, modpow, modinv, isPrime, factor, divisors, phi, crt, sqrtMod, primitiveRoot, cf, pell, ...); la (exact matrix, det, inverse, rref, rank, nullspace, solve, charpoly); poly (parse, mul, divmod, gcd, squarefree, rationalRoots, sturm, realRoots, roots, interpolate); num (quad, integrate, tanhSinh, root, newton, roots, deriv, ode, minimize, sum, limit, lstsq, polyfit); stats; comb; hp (arbitrary precision); fn("x^2+1") makes a function from a GeoGebra-style expression; check (equal, roots, derivative, integral, definite, solves, limit, all) returns a verdict that is shown to the user as a self-check. save(name, value) keeps a value for later compute calls (read it back with saved.name). Default limit 20 s, "seconds" up to 120.',
        input_schema: { type: 'object', properties: { code: { type: 'string' }, seconds: { type: 'number', description: 'Time limit, 1 to 120 (default 20)' } }, required: ['code'], additionalProperties: false },
    },
    {
        name: 'playbook',
        description: 'Load one GeoSmart playbook: short, tested GeoGebra rules and recipes for one area (exact command syntax, pitfalls, what each command returns). Load the matching playbook before writing GeoGebra commands or CAS input for that kind of task; the list of ids and when to use each is in the system prompt.',
        input_schema: { type: 'object', properties: { id: { type: 'string', enum: PLAYBOOK_IDS } }, required: ['id'], additionalProperties: false },
    },
    {
        name: 'update_plan',
        description: 'Show the user your plan for a multi-step task as a short checklist, and update it as you go (send the whole list each time). Use for work with 3 or more steps; skip it for quick answers.',
        input_schema: {
            type: 'object',
            properties: { items: { type: 'array', maxItems: 12, items: { type: 'object', properties: { text: { type: 'string' }, status: { type: 'string', enum: ['pending', 'active', 'done'] } }, required: ['text', 'status'], additionalProperties: false } } },
            required: ['items'], additionalProperties: false,
        },
    },
    {
        name: 'ask_user',
        description: 'Ask the user one short question and wait for the answer. Only when the request is truly ambiguous and a wrong guess would waste real work; otherwise choose a sensible default and say so. Give 2 to 5 options when you can.',
        input_schema: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', maxItems: 6, items: { type: 'string' } }, allowText: { type: 'boolean', description: 'Let the user type a free answer (default true)' } }, required: ['question'], additionalProperties: false },
    },
    {
        name: 'present_result',
        description: 'Pin the final, checked answer as a card: a short title and the result in Markdown with LaTeX. Call once per task, after verifying, for answers worth keeping (a solution, a proof outline, a key value). Your reply text can then stay brief.',
        input_schema: { type: 'object', properties: { title: { type: 'string' }, markdown: { type: 'string' } }, required: ['title', 'markdown'], additionalProperties: false },
    },
    {
        name: 'verify',
        description: 'Report the outcome of an independent self-check you did another way (for example the CAS answer re-checked numerically or exactly with compute). ok false when the check failed. A check.* result from compute is reported automatically; do not repeat it here.',
        input_schema: { type: 'object', properties: { ok: { type: 'boolean' }, text: { type: 'string', description: 'Under 100 characters, e.g. "Checked numerically at 200 points"' } }, required: ['ok', 'text'], additionalProperties: false },
    },
];
// No playbooks bundled: offer no playbook tool rather than one that always fails.
if (!PLAYBOOK_IDS.length) TOOLS.splice(TOOLS.findIndex((t) => t.name === 'playbook'), 1);
const NAMES = new Set(TOOLS.map((t) => t.name));
// For the system prompt: one line per playbook.
function playbookList() {
    return PLAYBOOKS.map((p) => `- ${p.id}: ${p.when}`).join('\n');
}

const EDIT = new Set(['run_commands', 'style_object', 'ggb_api', 'set_xml', 'delete_objects', 'set_view']);
// export_view and filmstrip return pictures like look. highlight only draws an
// overlay (nothing to undo) and wait_for_user waits on the canvas: both read,
// so the panel lists them as steps (the ask kind would hide the step).
const KIND = { compute: 'compute', verify: 'compute', update_plan: 'plan', present_result: 'plan', ask_user: 'ask', look: 'look', export_view: 'look', filmstrip: 'look' };
// kind for any tool. Extension edit tools are passed in editNames.
function kindOf(name, editNames) {
    if (KIND[name]) return KIND[name];
    if (EDIT.has(name) || (editNames && editNames.has(name))) return 'edit';
    return 'read';
}

// The panel's language comes from the page URL (app://html/classic.html?&lang=nb_NO);
// labels follow the same rule so steps and panel agree.
function langOf(url) {
    let lang = '';
    try { lang = new URL(String(url)).searchParams.get('lang') || ''; } catch (e) { /* no URL */ }
    return /^(nb|nn|no)\b/i.test(lang.replace('_', '-')) ? 'nb' : 'en';
}

const cut = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const first = (x) => (Array.isArray(x) ? x[0] : x);
const more = (x, en) => (Array.isArray(x) && x.length > 1 ? (en ? ` and ${x.length - 1} more` : ` og ${x.length - 1} til`) : '');
const names = (x, n) => cut(Array.isArray(x) ? x.join(', ') : x, n || 40);
const PB_NB = { syntax: 'kommandospråket', cas: 'CAS', calculus: 'analyse', geometry: 'geometri', 'vectors-3d': 'vektorer og 3D', 'linear-algebra': 'lineær algebra', 'probability-statistics': 'sannsynlighet og statistikk', 'functions-modelling': 'funksjoner og modellering', odes: 'differensiallikninger', scripting: 'skripting og interaktivitet', presentation: 'presentasjon', norway: 'R1, R2, S1, S2' };
const VIEW = { en: { graphics: 'the graphics view', graphics2: 'the second graphics view', '3d': 'the 3D view', window: 'the whole window', app: 'every open view' }, nb: { graphics: 'grafikkfeltet', graphics2: 'grafikkfelt 2', '3d': '3D-grafikkfeltet', window: 'hele vinduet', app: 'alle åpne felt' } };
const CONTROL_NB = { slider: 'en glider', checkbox: 'en avkrysningsboks', button: 'en knapp', input_box: 'et inndatafelt', dropdown: 'en nedtrekksliste' };
const LABELS = {
    en: {
        compute: () => 'Computing in the sandbox',
        playbook: (i) => { const p = PLAYBOOKS.find((x) => x.id === i.id); return p ? 'Reading the playbook: ' + cut(p.title.split(':')[0], 50) : 'Reading a playbook'; },
        update_plan: () => 'Updating the plan',
        ask_user: () => 'Asking you a question',
        present_result: (i) => i.title ? 'Presenting: ' + cut(i.title, 50) : 'Presenting the result',
        verify: (i) => i.text ? (i.ok ? 'Checked: ' : 'Check failed: ') + cut(i.text, 50) : 'Reporting a self-check',
        get_construction: () => 'Reading the construction',
        inspect_object: (i) => 'Inspecting ' + cut(i.name, 30),
        cas: (i) => 'CAS: ' + cut(i.expression, 50),
        look: (i) => 'Looking at ' + (VIEW.en[i.view] || VIEW.en.graphics),
        get_xml: (i) => i.name ? 'Reading the XML of ' + cut(i.name, 30) : 'Reading the file XML',
        list_api: () => 'Listing the GeoGebra API',
        run_commands: (i) => Array.isArray(i.commands) && i.commands.length ? 'Running ' + cut(i.commands[0], 40) + more(i.commands, true) : 'Running commands',
        style_object: (i) => 'Styling ' + names(i.name || i.names),
        ggb_api: (i) => 'Calling ' + cut(i.method, 40),
        set_xml: () => 'Changing the XML',
        delete_objects: () => 'Deleting objects',
        set_view: () => 'Changing the view',
        // Extension tools (src/geosmart/ext-tools.js)
        find_objects: () => 'Finding objects',
        dependency_graph: (i) => i.name ? 'Tracing what depends on ' + cut(i.name, 30) : 'Tracing dependencies',
        checkpoint: (i) => ({ save: 'Saving a checkpoint', list: 'Listing checkpoints', diff: 'Comparing with the checkpoint', delete: 'Deleting a checkpoint' })[i.action] || 'Checkpoint',
        evaluate: (i) => 'Evaluating ' + cut(first(i.expressions), 40) + more(i.expressions, true),
        cas_batch: (i) => 'CAS: ' + cut(first(i.expressions), 40) + more(i.expressions, true),
        sample_function: (i) => 'Sampling ' + cut(i.function, 40),
        analyze_function: (i) => 'Analysing ' + cut(i.function, 40),
        prove: (i) => 'Proving ' + cut(first(i.statements), 40) + more(i.statements, true),
        fit_data: () => 'Fitting a model to the data',
        solve_ode: (i) => 'Solving ' + cut(i.derivative, 40),
        read_cells: (i) => i.range ? 'Reading cells ' + cut(i.range, 20) : 'Reading the spreadsheet',
        read_cas: () => 'Reading the CAS view',
        view_state: () => 'Checking which views are open',
        construction_protocol: () => 'Reading the construction protocol',
        user_activity: () => 'Checking what you did',
        export_view: (i) => i.objects && i.objects.length ? 'Taking a closer picture of ' + names(i.objects) : 'Taking a sharp picture of ' + (VIEW.en[i.view] || VIEW.en.graphics),
        filmstrip: (i) => 'Trying ' + cut(i.object, 30) + ' at several values',
        highlight: (i) => i.objects && i.objects.length ? 'Pointing at ' + names(i.objects) : i.clear ? 'Clearing the highlight' : 'Highlighting objects',
        wait_for_user: (i) => i.message ? 'Waiting for you: ' + cut(i.message, 50) : 'Waiting for you',
        build: (i) => Array.isArray(i.commands) && i.commands.length ? 'Building ' + cut(i.commands[0], 40) + more(i.commands, true) : 'Building',
        restore_checkpoint: (i) => 'Restoring the checkpoint ' + cut(i.name, 30),
        set_properties: (i) => i.names ? 'Setting properties of ' + names(i.names) : 'Setting properties',
        add_control: (i) => 'Adding ' + ({ slider: 'a slider', checkbox: 'a checkbox', button: 'a button', input_box: 'an input box', dropdown: 'a dropdown' }[i.kind] || 'a control'),
        place_text: () => 'Placing a text',
        set_script: (i) => `Setting the ${i.on === 'update' ? 'update' : 'click'} script of ${cut(i.name, 30)}`,
        animate: (i) => ({ start: 'Starting the animation', stop: 'Stopping the animation', status: 'Checking the animation' })[i.action] || 'Animating',
        write_cells: (i) => 'Writing cells from ' + cut(i.start, 10),
        protocol_step: (i) => 'Showing construction step ' + cut(i.step, 10),
    },
    nb: {
        compute: () => 'Regner i sandkassen',
        playbook: (i) => 'Slår opp i veiledningen: ' + (PB_NB[i.id] || cut(i.id, 30)),
        update_plan: () => 'Oppdaterer planen',
        ask_user: () => 'Spør deg',
        present_result: (i) => i.title ? 'Viser resultatet: ' + cut(i.title, 50) : 'Viser resultatet',
        verify: (i) => i.text ? (i.ok ? 'Sjekket: ' : 'Sjekken feilet: ') + cut(i.text, 50) : 'Melder en egenkontroll',
        get_construction: () => 'Leser konstruksjonen',
        inspect_object: (i) => 'Undersøker ' + cut(i.name, 30),
        cas: (i) => 'CAS: ' + cut(i.expression, 50),
        look: (i) => 'Ser på ' + (VIEW.nb[i.view] || VIEW.nb.graphics),
        get_xml: (i) => i.name ? 'Leser XML-en til ' + cut(i.name, 30) : 'Leser XML-en til filen',
        list_api: () => 'Lister opp GeoGebra-API-et',
        run_commands: (i) => Array.isArray(i.commands) && i.commands.length ? 'Kjører ' + cut(i.commands[0], 40) + more(i.commands, false) : 'Kjører kommandoer',
        style_object: (i) => 'Endrer utseendet til ' + names(i.name || i.names),
        ggb_api: (i) => 'Kaller ' + cut(i.method, 40),
        set_xml: () => 'Endrer XML-en',
        delete_objects: () => 'Sletter objekter',
        set_view: () => 'Endrer utsnittet',
        find_objects: () => 'Finner objekter',
        dependency_graph: (i) => i.name ? 'Ser hva som avhenger av ' + cut(i.name, 30) : 'Ser på avhengighetene',
        checkpoint: (i) => ({ save: 'Lagrer et sjekkpunkt', list: 'Lister opp sjekkpunkter', diff: 'Sammenligner med sjekkpunktet', delete: 'Sletter et sjekkpunkt' })[i.action] || 'Sjekkpunkt',
        evaluate: (i) => 'Regner ut ' + cut(first(i.expressions), 40) + more(i.expressions, false),
        cas_batch: (i) => 'CAS: ' + cut(first(i.expressions), 40) + more(i.expressions, false),
        sample_function: (i) => 'Lager verditabell for ' + cut(i.function, 40),
        analyze_function: (i) => 'Drøfter ' + cut(i.function, 40),
        prove: (i) => 'Beviser ' + cut(first(i.statements), 40) + more(i.statements, false),
        fit_data: () => 'Tilpasser en modell til dataene',
        solve_ode: (i) => 'Løser ' + cut(i.derivative, 40),
        read_cells: (i) => i.range ? 'Leser cellene ' + cut(i.range, 20) : 'Leser regnearket',
        read_cas: () => 'Leser CAS-feltet',
        view_state: () => 'Sjekker hvilke felt som er åpne',
        construction_protocol: () => 'Leser konstruksjonsprotokollen',
        user_activity: () => 'Ser hva du har gjort',
        export_view: (i) => i.objects && i.objects.length ? 'Tar et nærbilde av ' + names(i.objects) : 'Tar et skarpt bilde av ' + (VIEW.nb[i.view] || VIEW.nb.graphics),
        filmstrip: (i) => 'Prøver ' + cut(i.object, 30) + ' med flere verdier',
        highlight: (i) => i.objects && i.objects.length ? 'Peker på ' + names(i.objects) : i.clear ? 'Fjerner markeringen' : 'Markerer objekter',
        wait_for_user: (i) => i.message ? 'Venter på deg: ' + cut(i.message, 50) : 'Venter på deg',
        build: (i) => Array.isArray(i.commands) && i.commands.length ? 'Bygger ' + cut(i.commands[0], 40) + more(i.commands, false) : 'Bygger',
        restore_checkpoint: (i) => 'Går tilbake til sjekkpunktet ' + cut(i.name, 30),
        set_properties: (i) => i.names ? 'Endrer egenskapene til ' + names(i.names) : 'Endrer egenskaper',
        add_control: (i) => 'Legger til ' + (CONTROL_NB[i.kind] || 'en kontroll'),
        place_text: () => 'Plasserer en tekst',
        set_script: (i) => `Setter ${i.on === 'update' ? 'oppdateringsskriptet' : 'klikkskriptet'} til ${cut(i.name, 30)}`,
        animate: (i) => ({ start: 'Starter animasjonen', stop: 'Stopper animasjonen', status: 'Sjekker animasjonen' })[i.action] || 'Animerer',
        write_cells: (i) => 'Skriver celler fra ' + cut(i.start, 10),
        protocol_step: (i) => 'Viser konstruksjonssteg ' + cut(i.step, 10),
    },
};
function labelOf(name, input, lang) {
    const f = (LABELS[lang] || LABELS.en)[name] || LABELS.en[name];
    // Without input (capabilities) a label must not end in "CAS: " or "of ".
    try { if (f) return String(f(input && typeof input === 'object' ? input : {})).replace(/\s+/g, ' ').replace(/[\s:]+$/, '').replace(/ (of|on|at|from|av|på|til|for|fra)$/, '').trim(); } catch (e) { /* fall through */ }
    return cut(String(name).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), 60);
}

// Checks nested input the flat validator in main-geosmart.js cannot.
function checkInput(name, input) {
    if (name === 'update_plan') {
        if (!input.items.every((x) => x && typeof x === 'object' && typeof x.text === 'string' && ['pending', 'active', 'done'].includes(x.status))) return 'each item needs "text" and "status" (pending, active or done)';
    }
    if (name === 'compute' && !String(input.code).trim()) return '"code" is empty';
    return null;
}

// ctx: { emit(type, data), signal, saved: Map, ask({question, options, allowText}) -> Promise<value|null>, plan: {items} }
// Returns a page-tool style result { ok, result, summary, error? }.
async function run(name, input, ctx) {
    const bad = checkInput(name, input);
    if (bad) return { ok: false, error: 'Invalid input: ' + bad };
    switch (name) {
        case 'compute': {
            const r = await compute.run({ code: input.code, seconds: input.seconds, saved: ctx.saved, signal: ctx.signal });
            if (r.verdict) ctx.emit('verify', { ok: r.verdict.ok, text: r.verdict.text });
            const text = compute.format(r);
            const summary = r.ok ? cut(r.verdict ? r.verdict.text : (r.hasResult ? r.result : r.output) || 'done', 78) : cut(r.error, 78);
            return r.ok ? { ok: true, result: text, summary } : { ok: false, error: text.replace(/^Error: /, ''), summary };
        }
        case 'playbook': {
            const p = PLAYBOOKS.find((x) => x.id === input.id);
            const text = p && PLAYBOOKS.load ? PLAYBOOKS.load(input.id) : null;
            if (!text) return { ok: false, error: `No playbook "${input.id}". Ids: ${PLAYBOOK_IDS.join(', ')}.`, summary: 'Not found' };
            return { ok: true, result: text, summary: cut(p.title.split(':')[0], 78) };
        }
        case 'update_plan': {
            const items = input.items.map((x, i) => ({ id: 'p' + (i + 1), text: cut(x.text, 120), status: x.status }));
            ctx.emit('plan', { items });
            const done = items.filter((x) => x.status === 'done').length;
            return { ok: true, result: 'Plan shown to the user.', summary: `${done} of ${items.length} done` };
        }
        case 'ask_user': {
            const options = Array.isArray(input.options) ? input.options.map((o) => cut(o, 80)).filter(Boolean) : [];
            const value = await ctx.ask({ question: cut(input.question, 400), options: options.length ? options : undefined, allowText: input.allowText !== false || !options.length });
            if (value == null || value === '') return { ok: true, result: 'The user dismissed the question. Continue with a sensible default and say which one you chose.', summary: 'No answer' };
            return { ok: true, result: 'The user answered: ' + String(value).slice(0, 2000), summary: cut(value, 78) };
        }
        case 'present_result': {
            ctx.emit('result', { id: 'r' + Date.now().toString(36), title: cut(input.title, 100), markdown: String(input.markdown).slice(0, 20000) });
            return { ok: true, result: 'Shown to the user as a pinned card. Do not repeat it in full; a one-line reply is enough.', summary: cut(input.title, 78) };
        }
        case 'verify': {
            ctx.emit('verify', { ok: !!input.ok, text: cut(input.text, 140) });
            return { ok: true, result: 'Reported.', summary: cut(input.text, 78) };
        }
    }
    return { ok: false, error: 'unknown host tool ' + name };
}

module.exports = { TOOLS, NAMES, run, kindOf, labelOf, langOf, LABELS, playbookList, PLAYBOOK_IDS, ready: compute.ready };
