// GeoSmart eval runner: drives a hidden GeoSmart test app over the DevTools protocol, asks each task, scores it.
//   node tools/eval/run.mjs --port 9345 [--ids a,b] [--area geometry] [--level 4-5] [--repeat 1] [--timeout 300] [--out dir]
//   node tools/eval/run.mjs --port 9345 --selftest      build the canned constructions and test the page checks
//   node tools/eval/run.mjs --list [--level 4-5]        show which tasks would run
//   --price 4,20,0.2   USD per million tokens (input, output, cached input) to put a cost in the report
//   --resume results/results-<time>.json   continue that run: tasks already scored are skipped (errors are retried)
//   --provider anthropic|openai|gemini|chatgpt --model opus|sonnet|astra|astra62|sol|carbon|neon|hydrogen --effort low..max
//                      set these in the app it drives before the run (settings only, never keys)
// It never reads keys: the app answers with whatever provider the person set up in it (or the mock in test mode).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './check.mjs';
import { connect, pageCheck, sleep } from './page.mjs';
import { FIXTURES } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  const k = argv[i].slice(2), v = argv[i + 1];
  if (v !== undefined && !v.startsWith('--')) { args[k] = v; i++; } else args[k] = true;
}
const port = Number(args.port ?? 9345);
const repeat = Number(args.repeat ?? 1);
const timeoutMs = Number(args.timeout ?? 300) * 1000;
const outDir = args.out ?? join(here, 'results');
const [lmin, lmax] = String(args.level ?? '1-5').split('-').map(Number);
const price = args.price ? String(args.price).split(',').map(Number) : null;
if (price && (price.length !== 3 || price.some((x) => !Number.isFinite(x)))) { console.error('--price needs three numbers: input,output,cached (USD per million tokens)'); process.exit(2); }

let tasks = JSON.parse(readFileSync(join(here, 'tasks.json'), 'utf8'));
if (args.ids) { const want = String(args.ids).split(','); const unknown = want.filter((id) => !tasks.some((t) => t.id === id)); if (unknown.length) { console.error(`unknown task ids: ${unknown.join(', ')}`); process.exit(2); } tasks = want.map((id) => tasks.find((t) => t.id === id)); }
if (args.area) tasks = tasks.filter((t) => t.area === args.area);
tasks = tasks.filter((t) => t.level >= lmin && t.level <= (lmax || lmin));
if (args.list) { for (const t of tasks) console.log(`${t.id.padEnd(28)} L${t.level} ${t.area.padEnd(16)} ${t.check.type}`); console.log(`${tasks.length} tasks`); process.exit(0); }
if (!tasks.length) { console.error('no tasks match'); process.exit(2); }

const { evaluate, close } = await connect(port);
const P = (fn, ...a) => evaluate(`(${fn})(${a.map((x) => JSON.stringify(x)).join(',')})`);

// ---------- page steps ----------
async function waitReady() {
  for (let i = 0; i < 120; i++) {
    const ok = await evaluate(`!!(window.GeoSmart && window.GeoSmart._test && window.ggbApplet && window.geosmartHost && document.body.classList.contains('gs-ready'))`).catch(() => false);
    if (ok) return;
    await sleep(500);
  }
  throw new Error('GeoSmart did not get ready in 60 s');
}
// One extra listener on the host bridge records every event (the panel keeps its own).
// Questions from ask_user are dismissed (answered null) so an unattended run never hangs.
const installRecorder = () => evaluate(`(() => {
  if (!window.__gsEval) {
    const s = window.__gsEval = { events: [] };
    window.geosmartHost.onEvent((ev) => {
      s.events.push(ev);
      if (s.events.length > 5000) s.events.splice(0, 1000);
      if (ev.type === 'ask-user') setTimeout(() => window.geosmartHost.answer(ev.id, null), 300);
    });
  }
  return true;
})()`);
// What the app will use. Only names, never keys.
const appInfo = () => evaluate(`window.geosmartHost.getSettings().then((s) => ({ provider: s.providerName, model: s.modelLabel, effort: s.effortShown, version: s.version, hasKey: !!s.hasKey, allowEdits: s.allowEdits }))`);
// New chat the way the user does it: the panel's New chat button resets both the main-process session and
// the panel. GeoSmart.newChat() is used instead if a later panel exports it. Then an empty construction.
async function freshStart() {
  const r = await P(async () => {
    const G = window.GeoSmart;
    if (G._test.busy()) { await window.geosmartHost.stop(); for (let i = 0; i < 100 && G._test.busy(); i++) await new Promise((res) => setTimeout(res, 100)); }
    let how = 'none';
    if (typeof G.newChat === 'function') { await G.newChat(); how = 'api'; }
    else {
      const b = [...document.querySelectorAll('button.gs-icon-btn')].find((x) => /^(New chat|Ny samtale)$/.test(x.getAttribute('aria-label') || ''));
      if (b) { b.click(); how = 'button'; } else { await window.geosmartHost.newChat(); how = 'host'; }
    }
    for (let i = 0; i < 100 && G._test.turns.length; i++) await new Promise((res) => setTimeout(res, 50));
    window.ggbApplet.newConstruction();
    window.__gsEval.events.length = 0;
    return { how, turns: G._test.turns.length, objects: window.ggbApplet.getAllObjectNames().length, busy: G._test.busy() };
  });
  if (r.turns || r.busy || r.objects) throw new Error(`fresh start failed: ${JSON.stringify(r)}`);
  return r.how;
}

async function runOne(task) {
  const how = await freshStart();
  const started = Date.now();
  const runId = await P(async (prompt) => {
    await window.GeoSmart.ask(prompt, null);
    const t = window.GeoSmart._test.turns;
    return t.length && window.GeoSmart._test.busy() ? t[t.length - 1].runId : null;
  }, task.prompt);
  if (!runId) throw new Error('the panel did not start a run (not ready, or still busy)');
  const TERMINAL = ['done', 'stopped', 'error', 'needs-key'];
  let end = null;
  while (Date.now() - started < timeoutMs) {
    await sleep(500);
    end = await P((rid, term) => { const e = window.__gsEval.events.find((x) => x.runId === rid && term.includes(x.type)); return e ? e.type : null; }, runId, TERMINAL);
    if (end) break;
  }
  if (!end) {
    await evaluate('window.geosmartHost.stop()');
    for (let i = 0; i < 30 && !end; i++) { await sleep(500); end = await P((rid, term) => { const e = window.__gsEval.events.find((x) => x.runId === rid && term.includes(x.type)); return e ? e.type : null; }, runId, TERMINAL); }
    end = 'timeout';
  }
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  // The panel handles the same event first; wait until it has finished the turn.
  await P(async () => { for (let i = 0; i < 40 && window.GeoSmart._test.busy(); i++) await new Promise((r) => setTimeout(r, 100)); });
  const got = await P((rid) => {
    const ev = window.__gsEval.events.filter((x) => x.runId === rid);
    const res = ev.filter((x) => x.type === 'result').pop();
    const turn = window.GeoSmart._test.turns.find((t) => t.runId === rid);
    const done = ev.find((x) => x.type === 'done');
    const err = ev.find((x) => x.type === 'error');
    const starts = ev.filter((x) => x.type === 'tool-start');
    return {
      pinned: res ? String(res.markdown) : null, last: turn ? String(turn.raw || '') : '',
      tools: starts.map((x) => x.name), toolFails: ev.filter((x) => x.type === 'tool-end' && !x.ok).length,
      asked: ev.filter((x) => x.type === 'ask-user').length, verified: ev.filter((x) => x.type === 'verify').map((x) => !!x.ok),
      usage: done ? done.usage || null : null, error: err ? String(err.message) : null,
      model: (ev.find((x) => x.type === 'start') || {}).model || null,
    };
  }, runId);
  const text = got.pinned ?? got.last ?? '';
  let page;
  if (task.check.type === 'object') {
    try {
      if (task.check.expect) page = await pageCheck(evaluate, task.check.expect);
      else page = { pass: (await evaluate(task.check.js)) === true, detail: 'custom js' };
    } catch (e) { page = { pass: false, detail: 'page check failed: ' + e.message }; }
  }
  const verdict = check(task, text, { pageResult: page ? page.pass : undefined });
  return {
    id: task.id, area: task.area, level: task.level, pass: verdict.pass && end === 'done', end, seconds,
    scoredFrom: task.check.type === 'object' ? 'page' : got.pinned !== null ? 'pinned' : 'reply',
    got: page ? page.detail : verdict.got, detail: verdict.detail, newChat: how,
    tools: got.tools.length, toolNames: [...new Set(got.tools)], toolFails: got.toolFails, asked: got.asked, verified: got.verified,
    usage: got.usage, error: got.error, model: got.model, answer: text.slice(-1500),
  };
}

// ---------- self-test of the page checks ----------
async function selftest() {
  let bad = 0, n = 0;
  for (const t of tasks.filter((x) => x.check.type === 'object' && x.check.expect)) {
    const fx = FIXTURES[t.id];
    if (!fx) { console.log(`NO FIXTURE ${t.id}`); bad++; continue; }
    for (const [want, list] of [[true, fx.good], [false, fx.wrong]]) {
      for (const cmds of list) {
        n++;
        const built = await P(async (commands) => {
          const G = window.GeoSmart, A = window.ggbApplet;
          if (G._test.busy()) await window.geosmartHost.stop();
          A.newConstruction();
          const r = await G.runTool('run_commands', { commands });
          return { ok: !!(r && r.ok), objects: A.getAllObjectNames().map((x) => `${x}:${A.getObjectType(x)}`).join(' '), error: r && !r.ok ? String(r.error || r.result || '').slice(0, 200) : '' };
        }, cmds);
        const r = await pageCheck(evaluate, t.check.expect);
        const good = r.pass === want;
        if (!good) bad++;
        console.log(`${good ? 'ok ' : 'BAD'} ${t.id} ${want ? 'good' : 'wrong'} [${cmds.join('; ')}] -> ${r.pass ? 'pass' : 'fail'}: ${r.detail}${built.ok ? '' : ' (build: ' + built.error + ')'}\n      objects: ${built.objects}`);
      }
    }
  }
  console.log(`${n - bad}/${n} page-check cases behave as expected`);
  return bad;
}

// ---------- main ----------
await waitReady();
await installRecorder();
if (args.selftest) { const bad = await selftest(); close(); process.exit(bad ? 1 : 0); }
if (args.provider || args.model || args.effort) {
  const want = {};
  if (args.provider) want.provider = String(args.provider);
  if (args.effort) want.effort = String(args.effort);
  if (args.model) want.model = String(args.model);
  const got = await P(async (w) => {
    const H = window.geosmartHost;
    const pid = w.provider || (await H.getSettings()).provider;
    await H.setSettings(Object.assign({}, w.provider ? { provider: w.provider } : {}, w.effort ? { effort: w.effort } : {}, w.model ? { models: { [pid]: w.model } } : {}));
    const s = await H.getSettings();
    return { provider: s.provider, model: s.models[s.provider], effort: s.effort };
  }, want);
  const off = Object.keys(want).filter((k) => want[k] !== got[k]);
  if (off.length) { console.error(`the app did not take ${off.map((k) => `${k}=${want[k]}`).join(', ')} (now ${JSON.stringify(got)})`); close(); process.exit(2); }
}
const app = await appInfo();
console.log(`app: GeoSmart ${app.version}, ${app.provider} ${app.model}, effort ${app.effort}`);
if (!app.hasKey) console.log(`${app.provider} has no key or sign-in in this app. Set it up in GeoSmart Settings first; the runner never handles keys.`);
if (!app.hasKey) { close(); process.exit(2); }
if (!app.allowEdits && tasks.some((t) => t.check.type === 'object')) console.log('Edits are off in this app, so the construction tasks will fail. Turn on "Allow edits" in Settings.');

mkdirSync(outDir, { recursive: true });
const prior = args.resume ? JSON.parse(readFileSync(args.resume, 'utf8')) : null;
const stamp = prior ? String(args.resume).replace(/^.*results-|\.json$/g, '') : new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const jsonPath = prior ? args.resume : join(outDir, `results-${stamp}.json`);
const mdPath = jsonPath.replace(/\.json$/, '.md');
const results = prior ? prior.results.filter((r) => r.end !== 'error') : [];
const done = new Set(results.map((r) => `${r.round}:${r.id}`));
if (prior) console.log(`resuming ${jsonPath}: ${results.length} results kept`);
const meta = { started: prior?.started ?? new Date().toISOString(), port, app, repeat, timeoutSeconds: timeoutMs / 1000, price, filter: { ids: args.ids ?? null, area: args.area ?? null, level: `${lmin}-${lmax || lmin}` } };
const save = () => writeFileSync(jsonPath, JSON.stringify({ ...meta, finished: new Date().toISOString(), results }, null, 1));
function report() {
  const group = (key) => {
    const g = {};
    for (const r of results) { const k = r[key]; g[k] ??= [0, 0]; g[k][1]++; if (r.pass) g[k][0]++; }
    return Object.entries(g).sort(([a], [b]) => (isNaN(a) ? a.localeCompare(b) : a - b)).map(([k, [p, n]]) => `| ${k} | ${p}/${n} | ${Math.round((100 * p) / n)}% |`).join('\n');
  };
  const pass = results.filter((r) => r.pass).length;
  const sum = (f) => results.reduce((s, r) => s + (r.usage ? r.usage[f] || 0 : 0), 0);
  const inp = sum('input'), cached = sum('cacheRead'), out = sum('output');
  const usd = price ? (inp * price[0] + out * price[1] + cached * price[2]) / 1e6 : null;
  const cost = usd === null ? '' : ` Cost about $${usd.toFixed(2)} at $${price.join(' / $')} per million tokens (input / output / cached), $${(usd / Math.max(1, results.length)).toFixed(3)} per task.`;
  const secs = results.reduce((s, r) => s + (r.seconds || 0), 0);
  const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 80);
  const rows = results.map((r) => `| ${r.id} | ${r.level} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.end ?? 'error'} | ${r.seconds ?? ''} | ${r.tools ?? ''} | ${r.scoredFrom ?? ''} | ${esc(r.error ? 'error: ' + r.error : typeof r.got === 'string' ? r.got : JSON.stringify(r.got))} |`).join('\n');
  const md = `# GeoSmart eval ${stamp}\n\n${app.provider} ${app.model}, effort ${app.effort}, GeoSmart ${app.version}. Repeat ${repeat}, timeout ${timeoutMs / 1000} s.\n\n` +
    `**Total: ${pass}/${results.length}** (${results.length ? Math.round((100 * pass) / results.length) : 0}%). Time ${Math.round(secs / 60)} min. Tokens: ${inp} input, ${cached} cached input, ${out} output.${cost}\n\n` +
    `| Area | Pass | % |\n|---|---|---|\n${group('area')}\n\n| Level | Pass | % |\n|---|---|---|\n${group('level')}\n\n` +
    `| Task | Level | Result | End | s | Tools | Scored from | Got |\n|---|---|---|---|---|---|---|---|\n${rows}\n`;
  writeFileSync(mdPath, md);
  return md;
}
let stopping = false;
process.on('SIGINT', () => { if (stopping) process.exit(130); stopping = true; console.log('\nstopping after this task (Ctrl-C again to quit now)'); });

for (let round = 1; round <= repeat && !stopping; round++) {
  for (const t of tasks) {
    if (stopping) break;
    if (done.has(`${round}:${t.id}`)) continue;
    let res;
    try { res = await runOne(t); }
    catch (e) { res = { id: t.id, area: t.area, level: t.level, pass: false, end: 'error', error: String(e.message ?? e) }; }
    res.round = round;
    results.push(res);
    save();
    console.log(`${res.pass ? 'PASS' : 'FAIL'} ${t.id} (${res.end}, ${res.seconds ?? '?'} s, ${res.tools ?? 0} tools${res.scoredFrom ? ', ' + res.scoredFrom : ''})${res.pass ? '' : ' got ' + JSON.stringify(res.error ?? res.got).slice(0, 120)}`);
    if (res.end === 'needs-key') { console.log('The app has no key or sign-in for its provider: set it up in GeoSmart Settings first.'); stopping = true; }
  }
}
if (stopping) await evaluate('window.geosmartHost.stop()').catch(() => {});
close();
save();
console.log('\n' + report());
console.log(`wrote ${jsonPath}\n      ${mdPath}`);
process.exit(0);
