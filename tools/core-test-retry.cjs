// Unit tests for retry.js (which errors are retried, backoff, Stop) and
// history.js (trimming), with real SDK error classes and a real socket reset.
//   node tools/core-test-retry.cjs
'use strict';
const path = require('path');
const http = require('http');
const ROOT = path.join(__dirname, '..');
const R = require(path.join(ROOT, 'src/geosmart/retry.js'));
const H = require(path.join(ROOT, 'src/geosmart/history.js'));
const { ProviderError, postStream, sseEvents } = require(path.join(ROOT, 'src/geosmart/providers/sse.js'));
const A = require(path.join(ROOT, 'vendor/node_modules/@anthropic-ai/sdk'));
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('FAIL', n, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const hdr = (o) => new Headers(o);

(async () => {
    // ---- classify
    const cases = [
        ['429 rate limit', new ProviderError(429, 'Rate limit reached for requests'), true],
        ['429 insufficient_quota', new ProviderError(429, 'You exceeded your current quota', '{"error":{"code":"insufficient_quota"}}'), false],
        ['429 ChatGPT plan limit', Object.assign(new ProviderError(429, 'limit'), { code: 'usage_limit_exceeded' }), false],
        ['429 Gemini per minute with RetryInfo', new ProviderError(429, 'You exceeded your current quota, please check your plan and billing details.', '{"error":{"details":[{"retryDelay":"17s"}]}}'), true],
        ['429 Gemini per day', new ProviderError(429, 'Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel-FreeTier'), false],
        ['500', new ProviderError(500, 'oops'), true],
        ['502 stream ended early', new ProviderError(502, 'The stream ended early.'), true],
        ['503', new ProviderError(503, 'Service unavailable'), true],
        ['400', new ProviderError(400, 'bad'), false],
        ['401', new ProviderError(401, 'bad key'), false],
        ['404', new ProviderError(404, 'no model'), false],
        ['SDK 529 OverloadedError', new A.OverloadedError(529, { error: { type: 'overloaded_error' } }, undefined, hdr({})), true],
        ['SDK RateLimitError', new A.RateLimitError(429, { error: { type: 'rate_limit_error', message: 'slow down' } }, undefined, hdr({ 'retry-after': '3' })), true],
        ['SDK InternalServerError', new A.InternalServerError(500, {}, undefined, hdr({})), true],
        ['SDK stream overloaded_error (no status)', new A.APIError(undefined, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, undefined, hdr({}), 'overloaded_error'), true],
        ['SDK stream api_error (no status)', new A.APIError(undefined, { type: 'error', error: { type: 'api_error', message: 'Internal' } }, undefined, hdr({}), 'api_error'), true],
        ['SDK stream invalid_request_error (no status)', new A.APIError(undefined, { type: 'error', error: { type: 'invalid_request_error', message: 'bad' } }, undefined, hdr({}), 'invalid_request_error'), false],
        ['SDK APIConnectionError', new A.APIConnectionError({ message: 'Connection error.' }), true],
        ['SDK APIConnectionTimeoutError', new A.APIConnectionTimeoutError(), true],
        ['SDK AuthenticationError', new A.AuthenticationError(401, {}, undefined, hdr({})), false],
        ['SDK BadRequestError', new A.BadRequestError(400, { error: { message: 'credit balance is too low' } }, undefined, hdr({})), false],
        ['SDK user abort', new A.APIUserAbortError(), false],
        ['AbortError', Object.assign(new Error('Stopped.'), { name: 'AbortError' }), false],
        ['fetch failed ECONNRESET', Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }), true],
        ['fetch failed ENOTFOUND', Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' } }), true],
        ['plain bug', new TypeError('Cannot read properties of undefined'), false],
    ];
    for (const [n, err, want] of cases) ok('classify: ' + n, R.classify(err).retry === want, R.classify(err));
    ok('Retry-After seconds header', R.retryAfterMs(cases[12][1]) === 3000, R.retryAfterMs(cases[12][1]));
    ok('Gemini retryDelay', R.retryAfterMs(cases[3][1]) === 17000);
    ok('backoff grows and is capped', [0, 1, 2, 3, 4, 8].map((a) => R.delayFor(new ProviderError(500, 'x'), a, () => 0.5)).join() === '1000,2000,4000,8000,16000,20000');
    ok('a long Retry-After is not waited for', R.delayFor(Object.assign(new ProviderError(429, 'x'), { retryAfter: 120000 }), 0) === null);

    // ---- a real dropped connection mid-stream
    const srv = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: {"a":1}\n\n'); setTimeout(() => req.socket.destroy(), 30); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    let caught = null;
    try { const res = await postStream(`http://127.0.0.1:${srv.address().port}/x`, {}, {}, undefined); for await (const ev of sseEvents(res)) void ev; } catch (err) { caught = err; }
    ok('a reset mid-stream is retried', caught && R.classify(caught).retry === true && R.classify(caught).why === 'network', caught && { m: caught.message, c: caught.cause && caught.cause.code });
    srv.close();
    caught = null;
    try { await postStream('http://127.0.0.1:9/x', {}, {}, undefined); } catch (err) { caught = err; }
    ok('connection refused is retried', caught && R.classify(caught).retry === true, caught && caught.message);

    // ---- withRetry
    let n = 0;
    const seen = [];
    const v = await R.withRetry(async () => { if (++n < 3) throw new ProviderError(503, 'busy'); return 'ok'; }, { onRetry: (r) => seen.push(r), wait: async () => {} });
    ok('succeeds on the third try', v === 'ok' && n === 3 && seen.map((x) => x.attempt).join() === '1,2' && seen[0].why === 'server', seen);
    n = 0;
    caught = null;
    try { await R.withRetry(async () => { n++; throw new ProviderError(503, 'busy'); }, { wait: async () => {} }); } catch (err) { caught = err; }
    ok('gives up after 5 retries with the last error', n === 6 && caught && caught.status === 503, n);
    n = 0;
    try { await R.withRetry(async () => { n++; throw new ProviderError(400, 'bad'); }, { wait: async () => {} }); } catch (err) { caught = err; }
    ok('a 400 is not retried', n === 1);
    const ac = new AbortController();
    const t0 = Date.now();
    setTimeout(() => ac.abort(), 50);
    caught = null;
    try { await R.withRetry(async () => { throw Object.assign(new ProviderError(429, 'slow'), { retryAfter: 30000 }); }, { signal: ac.signal }); } catch (err) { caught = err; }
    ok('Stop ends a 30 s wait at once', caught && caught.name === 'AbortError' && Date.now() - t0 < 200, { ms: Date.now() - t0, e: caught && caught.name });

    // ---- history
    const big = 'x'.repeat(30000);
    const t = H.trimText(big, 8000);
    ok('trim keeps head and tail with a marker', t.length < 8100 && /\[trimmed 22000 characters\]/.test(t) && t.startsWith('xxxx') && t.endsWith('xxxx'), t.length);
    ok('trim is idempotent', H.trimText(t, 8000) === t);
    ok('short text untouched', H.trimText('abc', 8000) === 'abc');
    // Gemini error results keep their field.
    const gh = [
        { role: 'user', parts: [{ text: 'q' }] },
        { role: 'model', parts: [{ functionCall: { id: 'a', name: 'cas', args: {} } }] },
        { role: 'user', parts: [{ functionResponse: { id: 'a', name: 'cas', response: { error: big } } }] },
        { role: 'model', parts: [{ functionCall: { id: 'b', name: 'look', args: {} } }] },
        { role: 'user', parts: [{ functionResponse: { id: 'b', name: 'look', response: { result: 'r' } } }] },
        { role: 'model', parts: [{ functionCall: { id: 'c', name: 'look', args: {} } }] },
        { role: 'user', parts: [{ functionResponse: { id: 'c', name: 'look', response: { result: 'r' } } }] },
    ];
    let r = H.compact('gemini', gh);
    ok('below the slack nothing old changes (cache prefix stays)', r.due === false && r.trimmed === 0 && gh[2].parts[0].functionResponse.response.error.length === 30000, r);
    r = H.compact('gemini', gh, { slack: 0 });
    ok('gemini: old error trimmed in its own field', r.trimmed === 1 && /\[trimmed/.test(gh[2].parts[0].functionResponse.response.error) && !('result' in gh[2].parts[0].functionResponse.response), gh[2]);
    // Epochs: images pile up to maxImages, then drop to keepImages in one go.
    const ah = [{ role: 'user', content: [{ type: 'text', text: 'q' }] }];
    const counts = [];
    for (let i = 1; i <= 12; i++) {
        ah.push({ role: 'assistant', content: [{ type: 'tool_use', id: 't' + i, name: 'look', input: {} }] });
        ah.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't' + i, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } }, { type: 'text', text: 'shot ' + i }] }] });
        const before = JSON.stringify(ah.slice(0, -2));
        const c = H.compact('anthropic', ah);
        counts.push(ah.filter((m) => m.role === 'user').reduce((n, m) => n + m.content.filter((b) => b.type === 'tool_result' && Array.isArray(b.content) && b.content.some((x) => x.type === 'image')).length, 0) + (c.due ? '*' : '') + (!c.due && JSON.stringify(ah.slice(0, -2)) !== before ? '!' : ''));
    }
    ok('images: up to 6, then back to 2 in one go, old content untouched between', counts.join() === '1,2,3,4,5,6,2*,3,4,5,6,2*', counts.join());
    ok('a dropped screenshot keeps its text and says why', /shot 1\n\[Older screenshot removed/.test(ah[2].content[0].content[0].text), ah[2].content[0]);
    ok('unknown format is a no-op', JSON.stringify(H.compact('nope', [1])) === '{"images":0,"trimmed":0,"due":false}');
    ok('formatOf', H.formatOf('chatgpt') === 'openai' && H.formatOf('anthropic') === 'anthropic' && H.formatOf('gemini') === 'gemini');

    // ---- Claude cache markers go on copies, never on thinking blocks
    const CM = require(path.join(ROOT, 'src/geosmart/providers/anthropic.js'))._cachedMessages;
    const hist = [
        { role: 'user', content: [{ type: 'text', text: '<context>x</context>' }, { type: 'text', text: 'q1' }] },
        { role: 'assistant', content: [{ type: 'thinking', thinking: 't', signature: 's' }, { type: 'tool_use', id: 'a', name: 'cas', input: {} }] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'r' }] },
        { role: 'assistant', content: [{ type: 'text', text: 'done' }] },
        { role: 'user', content: [{ type: 'text', text: 'q2' }] },
    ];
    const snap = JSON.stringify(hist);
    const req = CM(hist);
    const marks = req.map((m, i) => m.content.map((b, j) => (b.cache_control ? i + ':' + j : null)).filter(Boolean)).flat();
    ok('cache markers: last message and the previous request end, nothing else', marks.join() === '2:0,4:0', marks);
    ok('cache markers: the stored history is untouched', JSON.stringify(hist) === snap);
    const paused = CM([hist[0], { role: 'assistant', content: [{ type: 'text', text: 'a' }, { type: 'thinking', thinking: 't', signature: 's' }] }]);
    ok('cache markers: never on a thinking block', paused[1].content[0].cache_control && !paused[1].content[1].cache_control && paused[0].content[1].cache_control, paused);
    ok('cache markers: one message, one marker', CM([hist[0]])[0].content.filter((b) => b.cache_control).length === 1 && CM([]).length === 0);

    console.log(`${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch((err) => { console.log('CRASH', err); process.exit(1); });
