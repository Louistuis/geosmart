// GeoSmart compute sandbox (worker thread side).
//
// Runs model-written JavaScript with no ambient authority. Three layers:
//   1. A worker thread with V8 heap limits; the main process kills it on a
//      hard timeout, on Stop and as soon as it has answered.
//   2. A separate V8 context for the code: only ECMAScript builtins plus the
//      maths toolkit, no eval/Function/WebAssembly, no import, no timers.
//   3. This worker's own realm is stripped before any model code runs: no
//      process, require, fetch, timers or Buffer, and the Function
//      constructors are cut off, so even code that got out of layer 2 would
//      find nothing to call.
// Nothing secret is ever passed in: the environment is empty and the only
// inputs are source text and values saved by earlier runs.
'use strict';
const { parentPort, workerData } = require('worker_threads');
const vm = require('vm');

const post = parentPort.postMessage.bind(parentPort);
const now = performance.now.bind(performance);
const Script = vm.Script;
const createContext = vm.createContext;
const stringify = JSON.stringify;

// ---------- layer 3: strip this realm ----------
const KEEP = new Set(['Object', 'Function', 'Array', 'Number', 'parseFloat', 'parseInt', 'Infinity', 'NaN', 'undefined',
    'Boolean', 'String', 'Symbol', 'Date', 'Promise', 'RegExp', 'Error', 'AggregateError', 'EvalError', 'RangeError',
    'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'globalThis', 'JSON', 'Math', 'Intl', 'ArrayBuffer',
    'Uint8Array', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float16Array', 'Float32Array',
    'Float64Array', 'Uint8ClampedArray', 'BigUint64Array', 'BigInt64Array', 'DataView', 'Map', 'BigInt', 'Set', 'WeakMap',
    'WeakSet', 'Proxy', 'Reflect', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'isFinite',
    'isNaN', 'Iterator', 'SuppressedError', 'DisposableStack', 'AsyncDisposableStack']);

function lockdown() {
    const deny = function () { throw new TypeError('not available'); };
    const left = [];
    // Model code may leave rejected promises behind; never let that kill the worker.
    process.on('unhandledRejection', () => {});
    process.on('uncaughtException', () => {});
    for (const k of ['binding', '_linkedBinding', 'dlopen', 'getBuiltinModule', 'kill', 'abort', 'chdir', 'loadEnvFile',
        'execve', '_debugProcess', '_debugEnd', '_startProfilerIdleNotifier', '_stopProfilerIdleNotifier', 'report',
        'mainModule', 'setSourceMapsEnabled', 'openStdin', 'permission', 'finalization', '_rawDebug', 'cpuUsage',
        'resourceUsage', 'memoryUsage', 'hrtime', 'umask', 'cwd', 'setUncaughtExceptionCaptureCallback', 'emitWarning']) {
        try { Object.defineProperty(process, k, { value: undefined, writable: false, configurable: false, enumerable: false }); } catch (e) { /* not there */ }
    }
    try {
        const Module = require('module');
        for (const k of ['_load', '_resolveFilename', 'createRequire', '_findPath', '_nodeModulePaths', 'register', 'runMain', 'wrap']) {
            try { Module[k] = deny; } catch (e) { /* read-only */ }
        }
        Module.prototype.require = deny;
        Module.prototype.load = deny;
        Module.prototype._compile = deny;
        for (const k of Object.keys(Module._cache || {})) delete Module._cache[k];
        for (const k of Object.keys(Module._extensions || {})) Module._extensions[k] = deny;
    } catch (e) { /* no module system to close */ }
    // Cut the classic escape (anything.constructor.constructor("code")): the
    // Function constructors of this realm can no longer be reached from objects.
    for (const proto of [Function.prototype, Object.getPrototypeOf(async function () {}), Object.getPrototypeOf(function* () {}), Object.getPrototypeOf(async function* () {})]) {
        Object.defineProperty(proto, 'constructor', { value: deny, writable: false, configurable: false, enumerable: false });
    }
    for (const k of Reflect.ownKeys(globalThis)) {
        if (KEEP.has(k)) continue;
        try { delete globalThis[k]; } catch (e) { /* try the next way */ }
        if (Object.prototype.hasOwnProperty.call(globalThis, k)) {
            try { Object.defineProperty(globalThis, k, { value: undefined, writable: false, configurable: false }); } catch (e) { /* checked below */ }
        }
        let v;
        try { v = globalThis[k]; } catch (e) { v = undefined; }
        if (v !== undefined) left.push(String(k));
    }
    try { delete globalThis.Function; } catch (e) { /* stays, but its prototype.constructor is cut */ }
    return left;
}

// ---------- layer 2: the context the code runs in ----------
// Runs inside the new context, before anything else. Removes what maths does
// not need and puts a budget on typed-array memory (it lives outside the V8
// heap, so the worker's heap limit does not see it).
const PRELUDE = `(function () {
    'use strict';
    for (const k of ['WebAssembly', 'SharedArrayBuffer', 'Atomics', 'FinalizationRegistry', 'WeakRef', 'console', 'escape', 'unescape']) {
        try { delete globalThis[k]; } catch (e) {}
    }
    const MB = 1048576, ONE = 128 * MB, ALL = 512 * MB;
    let used = 0;
    const charge = (bytes) => {
        bytes = Number(bytes);
        if (!(bytes > 0)) return;
        if (bytes > ONE) throw new RangeError('One array can use at most 128 MB here. Use a smaller or segmented array.');
        if (bytes >= MB) { used += bytes; if (used > ALL) throw new RangeError('Typed arrays can use at most 512 MB in one run.'); }
    };
    const guard = (C, size) => {
        const P = new Proxy(C, {
            construct(target, args, newTarget) {
                const a = args[0];
                if (typeof a === 'number') charge(a * size);
                else if (a !== null && typeof a === 'object' && !(a instanceof ArrayBuffer) && typeof a.length === 'number') charge(a.length * size);
                if (size === 1 && C === ArrayBuffer && args[1] && typeof args[1] === 'object' && args[1].maxByteLength > a) charge(args[1].maxByteLength - a);
                return Reflect.construct(target, args, newTarget === P ? target : newTarget);
            },
        });
        Object.defineProperty(C.prototype, 'constructor', { value: P, writable: false, configurable: false });
        return P;
    };
    for (const name of ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array']) {
        const C = globalThis[name];
        if (typeof C === 'function') globalThis[name] = guard(C, C.BYTES_PER_ELEMENT);
    }
    const AB = ArrayBuffer;
    for (const m of ['transfer', 'transferToFixedLength']) {
        const f = AB.prototype[m];
        if (typeof f === 'function') AB.prototype[m] = function (n) { if (n !== undefined) charge(n); return f.apply(this, arguments); };
    }
    globalThis.ArrayBuffer = guard(AB, 1);
})();`;

function main() {
    const t0 = now();
    const data = workerData;
    const timeoutMs = Math.max(200, Math.min(600000, Number(data.timeoutMs) || 20000));
    const left = lockdown();
    if (left.length) return post(stringify({ ok: false, error: 'Sandbox could not be closed (' + left.slice(0, 6).join(', ') + '). Nothing was run.' }));

    const box = Object.create(null);
    const ctx = createContext(box, { name: 'compute', codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
    const opts = (ms) => Object.freeze(Object.assign(Object.create(null), { timeout: Math.max(50, Math.ceil(ms)), breakOnSigint: false }));
    const run = (src, name, ms) => new Script(src, { filename: name }).runInContext(ctx, opts(ms));
    const libErrors = [];
    run(PRELUDE, 'prelude.js', 5000);
    for (const lib of data.libs || []) {
        try { run(lib.code, lib.name + '.js', 20000); } catch (e) { libErrors.push(lib.name); }
    }
    box.__gs_in = typeof data.saved === 'string' ? data.saved : '{}';
    box.__gs_missing = libErrors.join(',');
    run(data.toolkit, 'toolkit.js', 20000);
    delete box.__gs_in;
    delete box.__gs_missing;

    const code = String(data.code || '');
    // import() would hand the code a promise from this realm; there is no module to import anyway.
    if (/\bimport\b/.test(code)) {
        return post(stringify({ ok: false, error: 'The word "import" is not allowed in compute code (no modules exist here; everything is preloaded).' }));
    }
    // Two shapes: a script whose last expression is the result, or (when the
    // code uses return or await at top level) the body of an async function.
    let script = null, syntax = null;
    for (const src of ['"use strict"; try {\n' + code + '\n} catch (__gs_e) { __gs.fail(__gs_e) }', '(async () => { "use strict";\n' + code + '\n})()']) {
        try { script = new Script(src, { filename: 'compute.js', lineOffset: -1 }); break; } catch (e) { if (!syntax || /return|await/.test(syntax)) syntax = String(e && e.message || 'Syntax error'); }
    }
    const tSetup = now() - t0;
    const tRun = now();
    let timedOut = false, lost = false;
    const report = () => {
        // Formatting already happened inside the context; only a string comes back.
        let out = null;
        try { out = run('__gs.report()', 'report.js', 5000); } catch (e) { out = null; }
        return typeof out === 'string' ? out : '{}';
    };
    if (!script) return post(stringify({ ok: false, error: 'Syntax error: ' + String(syntax).slice(0, 400), setupMs: Math.round(tSetup) }));
    try {
        box.__gs_v = script.runInContext(ctx, opts(timeoutMs));
        const rest = timeoutMs - (now() - tRun);
        if (rest <= 0) timedOut = true;
        else run('__gs.settle(__gs_v)', 'settle.js', rest);
    } catch (e) {
        // Do not look inside e: it may be an object made by the code.
        if (now() - tRun >= timeoutMs - 5) timedOut = true; else lost = true;
    }
    if (!timedOut && now() - tRun >= timeoutMs) timedOut = true;
    const body = report();
    post('{"ok":true,"timedOut":' + (timedOut ? 'true' : 'false') + ',"lost":' + (lost ? 'true' : 'false') + ',"ms":' + Math.round(now() - tRun) + ',"setupMs":' + Math.round(tSetup) + ',"body":' + stringify(body) + '}');
}

try { main(); } catch (e) {
    let msg = 'The sandbox failed to start.';
    try { msg = 'The sandbox failed: ' + String(e && e.message).slice(0, 300); } catch (e2) { /* keep the generic text */ }
    post(stringify({ ok: false, error: msg }));
}
