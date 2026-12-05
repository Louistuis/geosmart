// Tiny DevTools-protocol client for the eval: connect to the hidden GeoSmart app and evaluate in its page.
// Used by run.mjs. No dependencies (Node 22+ has fetch and WebSocket).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// The page-side object checker, as a function expression: (spec) => { pass, detail }
export const PAGE_CHECK = readFileSync(join(here, 'page-check.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '').trim().replace(/;\s*$/, '');

export async function connect(port, { log = () => {} } = {}) {
  let targets;
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); }
  catch (e) { throw new Error(`No app on port ${port}: start the hidden test app first (${e.cause?.code ?? e.message})`); }
  const target = targets.find((x) => x.type === 'page' && /html\//.test(x.url)) || targets.find((x) => x.type === 'page');
  if (!target) throw new Error(`No page target on port ${port}`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('DevTools socket failed')); });
  let seq = 0;
  const pending = new Map();
  let closed = false;
  ws.onmessage = (m) => { const d = JSON.parse(m.data); const p = pending.get(d.id); if (p) { pending.delete(d.id); p(d); } };
  ws.onclose = () => { closed = true; for (const p of pending.values()) p({ error: { message: 'DevTools socket closed (did the app quit?)' } }); pending.clear(); };
  // Evaluate an expression in the page (promises are awaited). Throws on page exceptions and on timeout.
  async function evaluate(expression, timeoutMs = 30000) {
    if (closed) throw new Error('DevTools socket closed (did the app quit?)');
    const id = ++seq;
    const res = await new Promise((resolve) => {
      const timer = setTimeout(() => { pending.delete(id); resolve({ error: { message: `page call timed out after ${timeoutMs / 1000} s` } }); }, timeoutMs);
      pending.set(id, (d) => { clearTimeout(timer); resolve(d); });
      ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    if (res.error) throw new Error(res.error.message);
    if (res.result?.exceptionDetails) {
      const ex = res.result.exceptionDetails;
      throw new Error(ex.exception?.description?.split('\n')[0] ?? ex.text ?? 'page exception');
    }
    return res.result?.result?.value;
  }
  log(`connected to ${target.url.slice(0, 80)}`);
  return { evaluate, close: () => ws.close(), target };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Run an object check spec in the page.
export function pageCheck(evaluate, spec) {
  return evaluate(`(${PAGE_CHECK})(${JSON.stringify(spec)})`);
}
