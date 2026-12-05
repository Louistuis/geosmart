// GeoSmart eval runner (UNRUN DRAFT: written from the code it drives, never executed against the app).
// Drives a hidden GeoSmart test app over the DevTools protocol, asks each task, scores it with check.mjs.
// node tools/eval/run.mjs --port 9334 [--ids a,b] [--area geometry] [--level 1-3] [--repeat 1] [--timeout 300] [--out dir]
// It never reads keys: the app uses whatever provider the person configured (or the mock API in test mode).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]] : acc), []));
const port = Number(args.port ?? 9334);
const repeat = Number(args.repeat ?? 1);
const timeoutMs = Number(args.timeout ?? 300) * 1000;
const outDir = args.out ?? join(here, 'results');
const [lmin, lmax] = String(args.level ?? '1-5').split('-').map(Number);

let tasks = JSON.parse(readFileSync(join(here, 'tasks.json'), 'utf8'));
if (args.ids) { const want = new Set(String(args.ids).split(',')); tasks = tasks.filter((t) => want.has(t.id)); }
if (args.area) tasks = tasks.filter((t) => t.area === args.area);
tasks = tasks.filter((t) => t.level >= lmin && t.level <= (lmax || lmin));

// ---------- CDP ----------
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find((x) => x.type === 'page' && /html\//.test(x.url)) || targets.find((x) => x.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let seq = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
async function evaluate(expression) {
  const i = ++seq;
  const res = await new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 500));
  return res.result?.result?.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One extra listener on the host bridge records events (a second listener; the panel keeps its own).
await evaluate(`(() => { if (!window.__gsEval) { window.__gsEval = { events: [] }; window.geosmartHost.onEvent((ev) => window.__gsEval.events.push(ev)); } return true; })()`);

async function runOne(task) {
  // new chat (button labelled "New chat" / "Ny samtale") and an empty construction
  await evaluate(`(() => { const b = [...document.querySelectorAll('button.gs-icon-btn')].find((x) => /^(New chat|Ny samtale)$/.test(x.getAttribute('aria-label'))); if (b) b.click(); ggbApplet.newConstruction(); window.__gsEval.events.length = 0; return !!b; })()`);
  await sleep(500);
  const started = Date.now();
  await evaluate(`(window.GeoSmart.ask(${JSON.stringify(task.prompt)}, null), true)`);
  let end = null;
  while (Date.now() - started < timeoutMs) {
    await sleep(1500);
    end = await evaluate(`(() => { const e = window.__gsEval.events.find((x) => ['done', 'stopped', 'error'].includes(x.type)); return e ? e.type : null; })()`);
    if (end) break;
  }
  if (!end) await evaluate(`(() => { const b = document.querySelector('button[aria-label="Stop"]'); if (b) b.click(); return true; })()`);
  const got = await evaluate(`(() => {
    const ev = window.__gsEval.events; const res = ev.filter((x) => x.type === 'result').pop();
    const turns = window.GeoSmart._test.turns; const last = turns[turns.length - 1];
    return { pinned: res ? res.markdown : null, last: last ? (last.raw || (last.bot ? window.GeoSmart._test.plainText(last.bot) : '')) : '', tools: ev.filter((x) => x.type === 'tool-start').length };
  })()`);
  const text = got.pinned ?? got.last ?? '';
  let pageResult;
  if (task.check.type === 'object') { try { pageResult = await evaluate(task.check.js); } catch (e) { pageResult = false; } }
  const verdict = check(task, text, { pageResult });
  return { id: task.id, area: task.area, level: task.level, end: end ?? 'timeout', seconds: Math.round((Date.now() - started) / 1000), pinned: got.pinned !== null, tools: got.tools, pass: verdict.pass, got: verdict.got, detail: verdict.detail, answer: text.slice(-2000) };
}

const results = [];
for (let r = 0; r < repeat; r++) {
  for (const t of tasks) {
    let res;
    try { res = await runOne(t); } catch (e) { res = { id: t.id, area: t.area, level: t.level, pass: false, error: String(e.message ?? e) }; }
    res.round = r + 1;
    results.push(res);
    console.log(`${res.pass ? 'PASS' : 'FAIL'} ${t.id} (${res.end ?? 'error'}, ${res.seconds ?? '?'} s)`);
  }
}
ws.close();

// ---------- report ----------
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
writeFileSync(join(outDir, `results-${stamp}.json`), JSON.stringify({ port, repeat, results }, null, 1));
const table = (key) => {
  const g = {};
  for (const r of results) { const k = r[key]; g[k] ??= [0, 0]; g[k][1]++; if (r.pass) g[k][0]++; }
  return Object.entries(g).sort().map(([k, [p, n]]) => `| ${k} | ${p}/${n} | ${Math.round((100 * p) / n)}% |`).join('\n');
};
const pass = results.filter((r) => r.pass).length;
const md = `# GeoSmart eval ${stamp}\n\nTotal: ${pass}/${results.length}\n\n| Area | Pass | % |\n|---|---|---|\n${table('area')}\n\n| Level | Pass | % |\n|---|---|---|\n${table('level')}\n`;
writeFileSync(join(outDir, `results-${stamp}.md`), md);
console.log(md);
