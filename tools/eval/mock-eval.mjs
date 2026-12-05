// Eval-only mock of the Anthropic Messages API (SSE). It answers each eval task with its own key,
// so a dry run proves the runner and the scoring path end to end without any real model.
//   node tools/eval/mock-eval.mjs <port> <logfile> [--wrong id,id] [--wrong-every N] [--slow id,id]
//   node tools/eval/mock-eval.mjs --compare <logfile> <results.json>   (did every planted wrong answer fail, and nothing else?)
// Point the hidden app at it with GEOSMART_BASE_URL=http://127.0.0.1:<port> and GEOSMART_TEST_KEY=sk-ant-test-...
// Styles, chosen per task so every path is used:
//   result    compute, then present_result with the answer in \boxed{}, then a short reply (scored from the pinned card)
//   text      one reply that ends with "**Answer:** $...$" (scored from the last reply)
//   construct run_commands with the canned construction from fixtures.mjs, then a short reply (scored on the page)
// A planted wrong answer changes the value (or builds a wrong construction) and is logged as wrong.
import http from 'node:http';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIXTURES } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);

if (argv[0] === '--compare') {
  // Every line of the mock log names a task and whether its answer was planted wrong.
  const planted = new Map();
  for (const line of readFileSync(argv[1], 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    if (e.id && e.step === 0) planted.set(e.id, e.wrong);
  }
  const { results } = JSON.parse(readFileSync(argv[2], 'utf8'));
  let agree = 0, disagree = 0;
  for (const r of results) {
    if (!planted.has(r.id)) { console.log(`NOT ANSWERED BY MOCK ${r.id}`); disagree++; continue; }
    const want = !planted.get(r.id);
    if (r.pass === want) agree++;
    else { disagree++; console.log(`DISAGREE ${r.id}: mock ${want ? 'right' : 'wrong'}, scored ${r.pass ? 'PASS' : 'FAIL'} (got ${JSON.stringify(r.got)}; ${r.detail ?? ''})`); }
  }
  const wrong = [...planted.values()].filter(Boolean).length;
  console.log(`${agree} agree, ${disagree} disagree (${results.length} results, ${wrong} planted wrong)`);
  process.exit(disagree ? 1 : 0);
}

const PORT = Number(argv[0] ?? 8795);
const LOG = argv[1] ?? '/dev/null';
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const WRONG = new Set((opt('--wrong') ?? '').split(',').filter(Boolean));
const WRONG_EVERY = Number(opt('--wrong-every') ?? 0);
const SLOW = new Set((opt('--slow') ?? '').split(',').filter(Boolean)); // these never answer (tests the runner's timeout)
const tasks = JSON.parse(readFileSync(join(here, 'tasks.json'), 'utf8'));
const byPrompt = new Map(tasks.map((t, i) => [t.prompt.trim(), { t, i }]));

// ---------- answers ----------
const RAT = /^(-?)(\d+)\/(\d+)$/;
function tex(v) {
  const s = String(v);
  const m = RAT.exec(s);
  if (m) return `${m[1]}\\frac{${m[2]}}{${m[3]}}`;
  return s.replace(/sqrt\((\d+)\)/g, '\\sqrt{$1}').replace(/\bpi\b/g, '\\pi ').replace(/\*/g, ' \\cdot ');
}
function wrongValue(v, type) {
  const s = String(v);
  const m = RAT.exec(s);
  if (m) return `${m[1]}${BigInt(m[2]) + 1n}/${m[3]}`;
  if (/^-?\d+$/.test(s)) return String(BigInt(s) + 1n);
  if (type === 'numeric') { // change the 8th significant digit, well inside the checked range
    const d = [...s];
    let sig = 0;
    for (let i = 0; i < d.length; i++) {
      if (!/\d/.test(d[i])) continue;
      if (sig || d[i] !== '0') sig++;
      if (sig === 8) { d[i] = String((Number(d[i]) + 3) % 10); break; }
    }
    return d.join('');
  }
  return `2*(${s})`;
}
function answerTeX(t, wrong) {
  const c = t.check;
  if (c.type === 'set' || c.type === 'tuple') {
    const vals = t.answer.map((v, i) => (wrong && i === 0 ? wrongValue(v, c.kind ?? 'exact') : v)).map(tex);
    return c.type === 'set' ? `x \\in \\{${vals.join(', ')}\\}` : `(${vals.join(', ')})`;
  }
  if (c.type === 'expr') return tex(wrong ? `(${t.answer})+x` : t.answer);
  if (c.type === 'numeric') return wrong ? wrongValue(t.answer, 'numeric') : String(t.answer);
  return tex(wrong ? wrongValue(t.answer, c.type) : t.answer);
}

// ---------- SSE ----------
const msgStart = (model) => ({ type: 'message_start', message: { id: 'msg_eval', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1500, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const textBlock = (i, text) => [
  { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } },
  ...text.match(/[\s\S]{1,16}/g).map((x) => ({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: x } })),
  { type: 'content_block_stop', index: i },
];
const toolBlock = (i, id, name, input) => [
  { type: 'content_block_start', index: i, content_block: { type: 'tool_use', id, name, input: {} } },
  { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } },
  { type: 'content_block_stop', index: i },
];
const end = (reason, out) => [{ type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage: { output_tokens: out } }, { type: 'message_stop' }];
function sse(res, events) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  res.end();
}

// The question of the current turn: the last user message that is not only tool results.
function currentQuestion(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    if (blocks.some((b) => b.type === 'tool_result')) continue;
    const texts = blocks.filter((b) => b.type === 'text' && !/^<context>/.test(b.text));
    return { text: texts.length ? texts[texts.length - 1].text : '', step: messages.slice(i + 1).filter((x) => x.role === 'assistant').length };
  }
  return { text: '', step: 0 };
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    if (req.method === 'GET' && req.url.startsWith('/v1/models/')) {
      const id = decodeURIComponent(req.url.split('/').pop().split('?')[0]);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id, display_name: `Eval mock (${id})`, type: 'model', created_at: '2026-01-01T00:00:00Z' }));
    }
    if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) { res.writeHead(404); return res.end(); }
    const j = JSON.parse(body);
    const { text, step } = currentQuestion(j.messages);
    // request sizes in characters, to estimate what a real run sends (tools and system are the same every step)
    const sizes = { tools: JSON.stringify(j.tools ?? []).length, system: JSON.stringify(j.system ?? '').length, messages: JSON.stringify(j.messages).length, ntools: (j.tools ?? []).length };
    const hit = byPrompt.get(text.trim());
    const evs = [msgStart(j.model)];
    if (!hit) {
      appendFileSync(LOG, JSON.stringify({ unknown: text.slice(0, 120), step, sizes }) + '\n');
      evs.push(...textBlock(0, 'The eval mock only knows the eval tasks.'), ...end('end_turn', 10));
      return sse(res, evs);
    }
    const { t, i } = hit;
    if (SLOW.has(t.id)) { appendFileSync(LOG, JSON.stringify({ id: t.id, slow: true, step }) + '\n'); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(`event: message_start\ndata: ${JSON.stringify(msgStart(j.model))}\n\n`); return; }
    const wrong = WRONG.has(t.id) || (WRONG_EVERY > 0 && i % WRONG_EVERY === WRONG_EVERY - 1);
    const style = t.check.type === 'object' ? 'construct' : i % 2 ? 'text' : 'result';
    appendFileSync(LOG, JSON.stringify({ id: t.id, style, wrong, step, sizes }) + '\n');
    const no = /[æøå]|\b(og|til|det|den|er|på|av|for|med)\b/i.test(t.prompt);
    if (style === 'construct') {
      const fx = FIXTURES[t.id];
      if (step === 0 && fx) {
        evs.push(...textBlock(0, no ? 'Jeg konstruerer det nå.' : 'Building it now.'));
        evs.push(...toolBlock(1, 'toolu_c1', 'run_commands', { commands: (wrong ? fx.wrong : fx.good)[0] }), ...end('tool_use', 60));
      } else evs.push(...textBlock(0, fx ? (no ? 'Ferdig. Konstruksjonen er tegnet.' : 'Done. The construction is drawn.') : 'No fixture for this task.'), ...end('end_turn', 20));
      return sse(res, evs);
    }
    const ans = answerTeX(t, wrong);
    if (style === 'result') {
      if (step === 0) evs.push(...toolBlock(0, 'toolu_r1', 'compute', { code: '1 + 1' }), ...end('tool_use', 30));
      else if (step === 1) evs.push(...toolBlock(0, 'toolu_r2', 'present_result', { title: no ? 'Svar' : 'Answer', markdown: `$$\\boxed{${ans}}$$` }), ...end('tool_use', 40));
      else evs.push(...textBlock(0, no ? 'Svaret er festet over.' : 'The answer is pinned above.'), ...end('end_turn', 20));
      return sse(res, evs);
    }
    evs.push(...textBlock(0, `${no ? 'Her er utregningen kort.' : 'Here is the short working.'}\n\n**${no ? 'Svar' : 'Answer'}:** $${ans}$`), ...end('end_turn', 80));
    return sse(res, evs);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`eval mock on ${PORT}, ${tasks.length} tasks`));
