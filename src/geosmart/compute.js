// GeoSmart compute (main process side): runs model-written JavaScript in a
// locked-down worker thread (see compute-worker.js) and returns text.
// Never blocks the UI: the main thread only starts the worker and waits.
'use strict';
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');

const LIMITS = { heapMb: 384, defaultSeconds: 20, maxSeconds: 120, parallel: 2, savedBytes: 4000000 };
const WORKER = path.join(__dirname, 'compute-worker.js');

// Source text for the sandbox, read once. math.js is optional: without it
// the plain JavaScript and BigInt parts still work.
let sources = null;
function loadSources() {
    if (sources) return sources;
    sources = (async () => {
        const toolkit = await fs.promises.readFile(path.join(__dirname, 'toolkit.js'), 'utf8');
        const libs = [];
        for (const base of [path.join(__dirname, 'vendor', 'node_modules'), path.join(__dirname, '..', '..', 'vendor', 'node_modules')]) {
            try { libs.push({ name: 'math', code: await fs.promises.readFile(path.join(base, 'mathjs', 'lib', 'browser', 'math.js'), 'utf8') }); break; } catch (e) { /* try the next place */ }
        }
        return { toolkit, libs };
    })();
    sources.catch(() => { sources = null; });
    return sources;
}

// At most LIMITS.parallel workers at once; the rest wait their turn.
let active = 0;
const waiting = [];
function acquire(signal) {
    if (active < LIMITS.parallel) { active++; return Promise.resolve(); }
    return new Promise((resolve, reject) => {
        const entry = { resolve, reject };
        waiting.push(entry);
        if (signal) signal.addEventListener('abort', () => { const i = waiting.indexOf(entry); if (i >= 0) { waiting.splice(i, 1); reject(abortError()); } }, { once: true });
    });
}
function release() {
    const next = waiting.shift();
    if (next) next.resolve(); else active--;
}
function abortError() { const e = new Error('Stopped.'); e.name = 'AbortError'; return e; }

// run({ code, seconds, saved, signal }) -> { ok, result, output, error, verdict, saved, ms, timedOut }
// saved: Map name -> encoded text kept from earlier runs; updated in place.
async function run({ code, seconds, saved, signal }) {
    if (signal && signal.aborted) throw abortError();
    const src = await loadSources();
    await acquire(signal);
    try {
        return await runWorker(src, String(code || ''), clampSeconds(seconds), saved, signal);
    } finally {
        release();
    }
}
function clampSeconds(s) {
    s = Number(s);
    if (!Number.isFinite(s) || s <= 0) return LIMITS.defaultSeconds;
    return Math.max(1, Math.min(LIMITS.maxSeconds, s));
}

function runWorker(src, code, seconds, saved, signal) {
    return new Promise((resolve, reject) => {
        const timeoutMs = Math.round(seconds * 1000);
        const t0 = Date.now();
        let worker, finished = false, hard = null;
        const finish = (fn, value) => {
            if (finished) return;
            finished = true;
            clearTimeout(hard);
            if (signal) signal.removeEventListener('abort', onAbort);
            if (worker) worker.terminate().catch(() => {});
            fn(value);
        };
        const fail = (error, extra) => finish(resolve, Object.assign({ ok: false, error, result: '', output: '', verdict: null, ms: Date.now() - t0 }, extra || {}));
        const onAbort = () => finish(reject, abortError());
        try {
            worker = new Worker(WORKER, {
                workerData: { code, timeoutMs, toolkit: src.toolkit, libs: src.libs, saved: JSON.stringify(Object.fromEntries(saved || [])) },
                resourceLimits: { maxOldGenerationSizeMb: LIMITS.heapMb, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
                env: {}, argv: [], execArgv: [], stdin: false, stdout: true, stderr: true,
            });
        } catch (e) {
            return fail('The compute sandbox could not start: ' + String(e && e.message || e));
        }
        // Nothing the code prints through Node may reach the app's own output.
        worker.stdout.resume();
        worker.stderr.resume();
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        // The worker enforces the time limit itself; this is the backstop for code
        // that manages to block it some other way.
        hard = setTimeout(() => fail(`Stopped: no answer after ${seconds} s (time limit). Make the computation smaller or raise "seconds" (up to ${LIMITS.maxSeconds}).`, { timedOut: true }), timeoutMs + 4000);
        worker.once('message', (msg) => {
            let m = null, body = null;
            try { m = JSON.parse(String(msg)); if (m && typeof m.body === 'string') body = JSON.parse(m.body); } catch (e) { m = null; }
            if (!m || typeof m !== 'object') return fail('The sandbox gave an unreadable answer.');
            if (!m.ok) return fail(String(m.error || 'The sandbox failed.').slice(0, 2000));
            body = body && typeof body === 'object' ? body : {};
            const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
            const out = { ok: false, result: '', output: str(body.output, 24000), error: '', verdict: null, ms: Number(m.ms) || Date.now() - t0, timedOut: !!m.timedOut };
            if (saved && typeof body.saved === 'string') mergeSaved(saved, body.saved);
            if (m.timedOut) out.error = `Timed out after ${seconds} s. Make the computation smaller, or pass "seconds" (up to ${LIMITS.maxSeconds}).`;
            else if (body.state === 'ok') {
                out.ok = true;
                out.result = body.hasResult ? str(body.result, 40000) : '';
                out.hasResult = !!body.hasResult;
                if (body.verdict && typeof body.verdict === 'object' && typeof body.verdict.ok === 'boolean') out.verdict = { ok: body.verdict.ok, text: str(body.verdict.text, 300) };
            } else if (body.state === 'error') out.error = str(body.error, 3000) || 'The code threw an error.';
            else if (body.state === 'waiting') out.error = 'The code returned a promise that never settled. Nothing can run later here: there are no timers.';
            else out.error = m.lost ? 'The code threw an error that could not be read.' : 'The computation ended without a result.';
            finish(resolve, out);
        });
        worker.once('error', (e) => {
            const oom = e && (e.code === 'ERR_WORKER_OUT_OF_MEMORY' || /out of memory/i.test(String(e.message)));
            fail(oom ? `Out of memory (limit ${LIMITS.heapMb} MB). Use less memory: stream instead of storing, use typed arrays, or split the work.` : 'The computation crashed: ' + String(e && e.message || e).slice(0, 300));
        });
        worker.once('exit', () => fail('The computation stopped without an answer.'));
    });
}

function mergeSaved(saved, text) {
    let delta;
    try { delta = JSON.parse(text); } catch (e) { return; }
    if (!delta || typeof delta !== 'object') return;
    for (const [k, v] of Object.entries(delta)) {
        if (!/^[\w.\- ]{1,60}$/.test(k)) continue;
        if (v === null) saved.delete(k);
        else if (typeof v === 'string' && v.length <= 1000000) saved.set(k, v);
    }
    // Keep the newest entries within the total budget.
    let total = 0;
    for (const v of saved.values()) total += v.length;
    for (const k of Array.from(saved.keys())) { if (total <= LIMITS.savedBytes) break; total -= saved.get(k).length; saved.delete(k); }
}

// Text for the model from a finished run.
function format(r) {
    const parts = [];
    if (r.ok) {
        if (r.hasResult) parts.push(r.result);
        if (r.output) parts.push((r.hasResult ? 'Printed:\n' : '') + r.output);
        if (!r.hasResult && !r.output) parts.push('The code ran but returned nothing. End with an expression or `return value`, or use print().');
    } else {
        parts.push('Error: ' + r.error);
        if (r.output) parts.push('Printed before the error:\n' + r.output);
    }
    return parts.join('\n\n');
}

// True when math.js is present (for capabilities()).
async function ready() {
    try { const s = await loadSources(); return { ok: true, math: s.libs.length > 0 }; } catch (e) { return { ok: false, math: false }; }
}

module.exports = { run, format, ready, LIMITS };
