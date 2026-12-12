// Mock of the Anthropic, OpenAI (API key and ChatGPT plan, with Sign in with
// ChatGPT) and Gemini APIs for offline tests.
//   node tools/mock-api.mjs <port> [logfile] [full|demo]
// Default Anthropic flow: thinking + text + run_commands, then cas + look, then text.
// "GS3 ..." scenarios (below) run the same script on every provider.
import http from 'http';
import fs from 'fs';
import crypto from 'crypto';
const PORT = +process.argv[2] || 8787;
const LOG = process.argv[3] || '/dev/null';
const DEMO = process.argv[4] === 'demo';
const FULL = process.argv[4] === 'full';
const OAUTH = {};

function sse(res, events) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    res.end();
}
const msgStart = (model) => ({ type: 'message_start', message: { id: 'msg_mock', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: Object.assign({ input_tokens: 1200, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, CUR && CUR.fmt === 'anthropic' ? CUR.usage : {}) } });
const textBlock = (i, text) => [
    { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } },
    ...text.match(/.{1,12}/gs).map((t) => ({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: t } })),
    { type: 'content_block_stop', index: i },
];
const toolBlock = (i, id, name, input) => [
    { type: 'content_block_start', index: i, content_block: { type: 'tool_use', id, name, input: {} } },
    { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } },
    { type: 'content_block_stop', index: i },
];
const end = (reason, out) => [{ type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage: { output_tokens: out } }, { type: 'message_stop' }];


// ---------- prompt cache simulation ----------
// Anthropic: prefix hashes at cache_control breakpoints, 20-block lookback,
// like the real cache. OpenAI and Gemini: the common prefix with the previous
// request of the same conversation. Tokens are characters / 4.
const stripCC = (o) => Array.isArray(o) ? o.map(stripCC) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'cache_control').map(([k, v]) => [k, stripCC(v)])) : o;
const tok = (chars) => Math.ceil(chars / 4);
const A_STORE = new Set();
const PREV = new Map(); // conversation key -> normalized items of the previous request
let CUR = null;         // { fmt, usage, info } for the request being answered
function changedAt(key, items) {
    const prev = PREV.get(key);
    PREV.set(key, items);
    if (!prev) return null;
    for (let i = 0; i < Math.min(prev.length, items.length); i++) if (prev[i] !== items[i]) return i;
    return null;
}
function anthropicCache(j) {
    const problems = [];
    const blocks = [];
    j.tools.forEach((t, i) => { blocks.push({ v: t }); if (t.cache_control && i !== j.tools.length - 1) problems.push('cache_control on a tool that is not the last'); });
    if (!j.tools.length || !j.tools[j.tools.length - 1].cache_control) problems.push('last tool not cached');
    if (!Array.isArray(j.system) || !j.system.length || !j.system[j.system.length - 1].cache_control) problems.push('system not cached');
    for (const b of Array.isArray(j.system) ? j.system : [{ type: 'text', text: j.system }]) blocks.push({ v: b });
    j.messages.forEach((m) => (typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content).forEach((b) => {
        if (b.cache_control && /thinking/.test(b.type)) problems.push('cache_control on a thinking block');
        blocks.push({ v: b });
    }));
    const marked = (m) => Array.isArray(m.content) && m.content.some((b) => b.cache_control);
    const last = j.messages.length - 1;
    if (!marked(j.messages[last])) problems.push('last message not cached');
    let prev = last - 1; while (prev >= 0 && j.messages[prev].role !== 'user') prev--;
    if (prev >= 0 && !marked(j.messages[prev])) problems.push('previous request end not cached');
    const bps = blocks.map((b, i) => (b.v.cache_control ? i : -1)).filter((i) => i >= 0);
    if (bps.length > 4) problems.push(`A maximum of 4 blocks with cache_control may be provided. Found ${bps.length}.`);
    let h = '';
    const hashes = blocks.map((b) => (h = crypto.createHash('sha1').update(h + JSON.stringify(stripCC(b.v))).digest('hex')));
    const sizes = blocks.map((b) => JSON.stringify(stripCC(b.v)).length);
    const upTo = (i) => sizes.slice(0, i + 1).reduce((a, x) => a + x, 0);
    let hit = -1;
    for (const bp of bps) for (let k = bp; k >= Math.max(0, bp - 20); k--) if (A_STORE.has(hashes[k])) { hit = Math.max(hit, k); break; }
    const lastBp = bps.length ? bps[bps.length - 1] : -1;
    const read = hit >= 0 ? tok(upTo(hit)) : 0;
    const write = lastBp > hit ? tok(upTo(lastBp)) - read : 0;
    const input = tok(upTo(blocks.length - 1)) - read - write;
    for (const bp of bps) A_STORE.add(hashes[bp]);
    const items = j.messages.map((m) => JSON.stringify(stripCC(m)));
    const at = changedAt('anthropic:' + items[0], items);
    return { problems, usage: { input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: write }, info: { read, write, input, bps: bps.length, changedAt: at } };
}
function prefixCache(key, items, minTokens, step) {
    const prev = PREV.get(key);
    let common = 0;
    if (prev) while (common < Math.min(prev.length, items.length) && prev[common] === items[common]) common++;
    const at = changedAt(key, items);
    const total = tok(items.reduce((a, x) => a + x.length, 0));
    let cached = tok(items.slice(0, common).reduce((a, x) => a + x.length, 0));
    if (cached < minTokens) cached = 0;
    if (step) cached -= cached % step;
    return { total, cached, changedAt: at };
}

// ---------- GeoSmart 3 scenarios, one script for every provider ----------
// The latest user message picks one: "GS3 host", "GS3 parallel", "GS3 playbook",
// "GS3 long", "GS3 flaky", "GS3 down". Each step is a list of tool calls; the
// step number is how many tool-result batches followed that message. Call ids
// count up across steps (toolu_h1, call_h1, g_h1, ...).
const SCEN = {
    host: [
        [['compute', { code: 'check.equal("(x+1)^2", "x^2+2x+1")' }], ['compute', { code: 'nt.factor(2n ** 64n + 1n)' }]],
        [['update_plan', { items: [{ text: 'Factor', status: 'done' }, { text: 'Ask', status: 'active' }] }], ['ask_user', { question: 'Degrees or radians?', options: ['Degrees', 'Radians'] }]],
        [['verify', { ok: true, text: 'Checked with compute' }], ['present_result', { title: 'Factors', markdown: '$2^{64}+1 = 274177 \\cdot 67280421310721$' }]],
    ],
    // A slow compute and four page reads in one step: the page runs its reads
    // one at a time, compute runs alongside, and no result may mix up.
    parallel: [
        [['compute', { code: 'const t = Date.now(); while (Date.now() - t < 400); "slow done"' }], ['cas', { expression: 'Factor(x^2-1)' }], ['cas', { expression: 'Expand((x+2)^2)' }], ['inspect_object', { name: 'f' }], ['cas', { expression: 'Solve(3x=12)' }]],
    ],
    playbook: [[['playbook', { id: 'cas' }], ['playbook', { id: 'norway' }]]],
    // Ten steps, each a screenshot and a 20 000 character result.
    long: Array.from({ length: 10 }, (_, i) => [['look', {}], ['compute', { code: `"${'abcdefghij'[i]}".repeat(20000)` }]]),
    flaky: [[['compute', { code: '6*7' }]]],
    down: [[['compute', { code: '1' }]]],
};
const TAG = { host: 'h', parallel: 'p', playbook: 'b', long: 'l', flaky: 'k', down: 'd' };
const scenarioOf = (text) => { const m = /\bGS3 (host|parallel|playbook|long|flaky|down)\b/.exec(text || ''); return m ? m[1] : null; };
const FLAKY = {};
const callsFor = (name, step) => {
    let n = 0;
    for (let i = 0; i < step; i++) n += SCEN[name][i].length;
    return (SCEN[name][step] || []).map(([tool, input], i) => ({ id: TAG[name] + (n + i + 1), name: tool, input }));
};
const finalText = (name, results, stats) => 'Done. Results: ' + results.map((r) => (name === 'parallel' ? r.id + '=' : '') + String(r.text).replace(/\s+/g, ' ').slice(0, 80)).join(' | ') + (name === 'long' ? ` STATS images=${stats.images} max=${stats.maxLen} trimmed=${stats.trimmed} pairs=${stats.pairs}` : '');

// Parses a request into { text, step, results, stats } per wire format.
const PARSE = {
    anthropic(j) {
        const msgs = j.messages;
        const isTurn = (m) => m.role === 'user' && (typeof m.content === 'string' || m.content.some((b) => b.type === 'text') && !m.content.some((b) => b.type === 'tool_result'));
        let u = msgs.length - 1; while (u > 0 && !isTurn(msgs[u])) u--;
        const text = typeof msgs[u].content === 'string' ? msgs[u].content : msgs[u].content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
        const step = msgs.slice(u + 1).filter((m) => m.role === 'user').length;
        const last = msgs[msgs.length - 1];
        const results = u === msgs.length - 1 ? [] : last.content.filter((b) => b.type === 'tool_result').map((b) => ({ id: b.tool_use_id, text: typeof b.content === 'string' ? b.content : b.content.filter((c) => c.type === 'text').map((c) => c.text).join(' ') }));
        let images = 0, maxLen = 0, trimmed = 0, pairs = 'ok';
        msgs.forEach((m, i) => {
            if (m.role === 'assistant' && Array.isArray(m.content)) {
                const ids = m.content.filter((b) => b.type === 'tool_use').map((b) => b.id).sort().join();
                const next = msgs[i + 1];
                const got = next && Array.isArray(next.content) ? next.content.filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id).sort().join() : '';
                if (ids && ids !== got) pairs = 'BROKEN@' + i;
            }
            if (m.role === 'user' && Array.isArray(m.content)) for (const b of m.content) if (b.type === 'tool_result') {
                if (Array.isArray(b.content)) images += b.content.filter((c) => c.type === 'image').length;
                const t = typeof b.content === 'string' ? b.content : b.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
                maxLen = Math.max(maxLen, t.length); if (/\[trimmed \d+ characters\]/.test(t)) trimmed++;
            }
        });
        return { text, step, results, stats: { images, maxLen, trimmed, pairs } };
    },
    openai(j) {
        const items = j.input;
        let u = items.length - 1; while (u > 0 && items[u].role !== 'user') u--;
        const text = (items[u].content || []).map((c) => c.text || '').join('\n');
        let step = 0, prev = false;
        for (const it of items.slice(u + 1)) { const o = it.type === 'function_call_output'; if (o && !prev) step++; prev = o; }
        const results = [];
        for (let i = items.length - 1; i > u && items[i].type === 'function_call_output'; i--) results.unshift({ id: items[i].call_id, text: typeof items[i].output === 'string' ? items[i].output : items[i].output.filter((c) => c.type === 'input_text').map((c) => c.text).join(' ') });
        let images = 0, maxLen = 0, trimmed = 0, pairs = 'ok';
        const callIds = items.filter((i) => i.type === 'function_call').map((i) => i.call_id).sort().join();
        const outIds = items.filter((i) => i.type === 'function_call_output').map((i) => i.call_id).sort().join();
        if (callIds !== outIds) pairs = 'BROKEN';
        for (const it of items) if (it.type === 'function_call_output') {
            const t = typeof it.output === 'string' ? it.output : it.output.filter((c) => c.type === 'input_text').map((c) => c.text).join('');
            if (Array.isArray(it.output)) images += it.output.filter((c) => c.type === 'input_image').length;
            maxLen = Math.max(maxLen, t.length); if (/\[trimmed \d+ characters\]/.test(t)) trimmed++;
        }
        return { text, step, results, stats: { images, maxLen, trimmed, pairs } };
    },
    gemini(j) {
        const cs = j.contents;
        let u = cs.length - 1; while (u > 0 && !(cs[u].role === 'user' && cs[u].parts.some((p) => typeof p.text === 'string'))) u--;
        const text = cs[u].parts.filter((p) => typeof p.text === 'string').map((p) => p.text).join('\n');
        const step = cs.slice(u + 1).filter((c) => c.role === 'user').length;
        const last = cs[cs.length - 1];
        const results = u === cs.length - 1 ? [] : last.parts.filter((p) => p.functionResponse).map((p) => ({ id: p.functionResponse.id, text: String(p.functionResponse.response.result ?? p.functionResponse.response.error) }));
        let images = 0, maxLen = 0, trimmed = 0, pairs = 'ok';
        cs.forEach((c, i) => {
            if (c.role === 'model') {
                const ids = c.parts.filter((p) => p.functionCall).map((p) => p.functionCall.id).join();
                const next = cs[i + 1];
                const got = next ? next.parts.filter((p) => p.functionResponse).map((p) => p.functionResponse.id).join() : '';
                if (ids && ids !== got) pairs = 'BROKEN@' + i;
            }
            for (const p of c.parts) if (p.functionResponse) {
                const r = p.functionResponse;
                images += (r.parts || []).filter((x) => x.inlineData).length;
                const t = String(r.response.result ?? r.response.error ?? '');
                maxLen = Math.max(maxLen, t.length); if (/\[trimmed \d+ characters\]/.test(t)) trimmed++;
            }
        });
        return { text, step, results, stats: { images, maxLen, trimmed, pairs } };
    },
};

// Returns true when it answered the request.
function scenario(fmt, j, res, extra) {
    const q = PARSE[fmt](j);
    const name = scenarioOf(q.text);
    if (!name) return false;
    fs.appendFileSync(LOG, JSON.stringify({ scenario: name, fmt, plan: !!(extra && extra.plan), step: q.step, ...q.stats, cache: CUR && CUR.fmt === fmt ? CUR.info : null }) + '\n');
    // Transient failures: "flaky" fails twice per conversation start, "down" always.
    const fail = name === 'down' || (name === 'flaky' && q.step === 0 && (FLAKY[fmt] = (FLAKY[fmt] || 0) + 1) % 3 !== 0);
    if (fail) {
        const second = name === 'flaky' && FLAKY[fmt] % 3 === 2;
        if (fmt === 'anthropic') {
            if (second) return sse(res, [msgStart(j.model), { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]), true;
            res.writeHead(529, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })), true;
        }
        if (fmt === 'openai') {
            if (second) { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(`event: response.failed\ndata: ${JSON.stringify({ type: 'response.failed', response: { status: 'failed', error: { code: 'server_error', message: 'The server had an error.' } } })}\n\n`); return res.end(), true; }
            res.writeHead(503, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'Service unavailable.', type: 'server_error' } })), true;
        }
        if (second) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 500, message: 'Internal error encountered.', status: 'INTERNAL' } })), true; }
        res.writeHead(429, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1s' }] } })), true;
    }
    const calls = callsFor(name, q.step);
    const text = calls.length ? null : finalText(name, q.results, q.stats);
    if (fmt === 'anthropic') {
        const evs = [msgStart(j.model)];
        if (text) evs.push(...textBlock(0, text), ...end('end_turn', 20));
        else { calls.forEach((c, i) => evs.push(...toolBlock(i, 'toolu_' + c.id, c.name, c.input))); evs.push(...end('tool_use', 40)); }
        return sse(res, evs), true;
    }
    if (fmt === 'openai') {
        const ev = [];
        let output;
        if (text) {
            for (const piece of text.match(/.{1,40}/gs)) ev.push({ type: 'response.output_text.delta', item_id: 'msg_s', delta: piece });
            output = [{ type: 'reasoning', id: 'rs_s', summary: [], encrypted_content: 'ENC-S' }, { type: 'message', id: 'msg_s', role: 'assistant', content: [{ type: 'output_text', text }] }];
        } else {
            output = [{ type: 'reasoning', id: 'rs_' + q.step, summary: [], encrypted_content: 'ENC' + q.step }];
            for (const c of calls) {
                const item = { type: 'function_call', id: 'fc_' + c.id, call_id: 'call_' + c.id, name: c.name, ...(extra.plan ? { namespace: 'geogebra' } : {}), arguments: JSON.stringify(c.input) };
                ev.push({ type: 'response.output_item.added', item: Object.assign({}, item, { arguments: '' }) });
                output.push(item);
            }
        }
        ev.push({ type: 'response.completed', response: { status: 'completed', output, usage: CUR && CUR.fmt === 'openai' ? CUR.usage : { input_tokens: 1000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 50 } } });
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const e of ev) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
        return res.end(), true;
    }
    const cand = (parts, finishReason) => ({ candidates: [{ content: { role: 'model', parts }, ...(finishReason ? { finishReason } : {}) }] });
    const um = CUR && CUR.fmt === 'gemini' ? CUR.usage : { promptTokenCount: 900, candidatesTokenCount: 30 };
    const chunks = text
        ? [cand([{ text }]), { ...cand([{ text: '' }], 'STOP'), usageMetadata: um }]
        : [{ ...cand(calls.map((c, i) => Object.assign({ functionCall: { id: 'g_' + c.id, name: c.name, args: c.input } }, i === 0 ? { thoughtSignature: 'SIG-' + c.id } : {})), 'STOP'), usageMetadata: um }];
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const c of chunks) res.write('data: ' + JSON.stringify(c) + '\n\n');
    return res.end(), true;
}

http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', async () => {
        CUR = null;
        // ---------- OpenAI Responses + Sign in with ChatGPT mock ----------
        const bearer = (req.headers.authorization || '').replace(/^Bearer /, '');
        // Sign-in test modes: deny (ChatGPT refuses the plan), hang (the page never
        // redirects), grant-once (invalid_grant on the first exchange), noscope
        // (tokens without the plan scope). Set with GET /__oauth?mode=...
        if (req.url.startsWith('/__oauth')) { OAUTH.mode = new URL(req.url, 'http://x').searchParams.get('mode') || ''; OAUTH.exchanges = 0; res.writeHead(200); return res.end('ok'); }
        if (req.url.startsWith('/api/accounts/authorize') && OAUTH.mode === 'hang') { fs.appendFileSync(LOG, JSON.stringify({ authorize: 'hang' }) + '\n'); res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>A required permission is unavailable.</p>'); }
        if (req.url.startsWith('/api/accounts/authorize') && OAUTH.mode === 'deny') {
            const q = new URL(req.url, 'http://x').searchParams;
            const back = new URL(q.get('redirect_uri'));
            back.searchParams.set('error', 'access_denied'); back.searchParams.set('state', q.get('state'));
            fs.appendFileSync(LOG, JSON.stringify({ authorize: 'deny', client_id: q.get('client_id') }) + '\n');
            res.writeHead(302, { location: back.toString() }); return res.end();
        }
        if (req.url.startsWith('/api/accounts/authorize')) {
            const q = new URL(req.url, 'http://x').searchParams;
            OAUTH.challenge = q.get('code_challenge'); OAUTH.nonce = q.get('nonce');
            const ok = q.get('ext_agent_host_id')?.startsWith('urn:uuid:') && q.get('resource') === 'https://api.openai.com/v1' && /chatgpt\.tokens\.use\.direct/.test(q.get('scope')) && q.get('code_challenge_method') === 'S256';
            const back = new URL(q.get('redirect_uri'));
            back.searchParams.set('state', q.get('state'));
            if (!ok) back.searchParams.set('error', 'invalid_request'); else { back.searchParams.set('code', 'code-1'); if (q.get('client_id') === 'dynamic_agent_client') back.searchParams.set('client_id', 'oaiapp_test'); }
            fs.appendFileSync(LOG, JSON.stringify({ authorize: Object.fromEntries(q), ok }) + '\n');
            res.writeHead(302, { location: back.toString() }); return res.end();
        }
        if (req.url === '/.well-known/openid-configuration') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ revocation_endpoint: `http://127.0.0.1:${PORT}/oauth/revoke` })); }
        if (req.url === '/oauth/revoke') { fs.appendFileSync(LOG, JSON.stringify({ revoke: body }) + '\n'); res.writeHead(200); return res.end(); }
        if (req.url === '/api/accounts/oauth/token') {
            const f = Object.fromEntries(new URLSearchParams(body));
            fs.appendFileSync(LOG, JSON.stringify({ token: f.grant_type, client_id: f.client_id }) + '\n');
            const jwt = (o) => 'h.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.s';
            const issue = (n) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ access_token: 'at-' + n, refresh_token: 'rt-' + n, id_token: jwt({ sub: 'user-1', email: 'student@example.com', nonce: OAUTH.nonce }), token_type: 'Bearer', expires_in: OAUTH.expiresIn || 3600 })); };
            if (f.grant_type === 'authorization_code') {
                const ch = (await import('crypto')).createHash('sha256').update(f.code_verifier).digest('base64url');
                if (f.client_id !== 'oaiapp_test' || ch !== OAUTH.challenge || f.code !== 'code-1') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'invalid_grant' })); }
                OAUTH.exchanges = (OAUTH.exchanges || 0) + 1;
                if (OAUTH.mode === 'grant-once' && OAUTH.exchanges === 1) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'invalid_grant' })); }
                if (OAUTH.mode === 'grant-never') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'invalid_grant' })); }
                if (OAUTH.mode === 'noscope') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ access_token: 'at-x', refresh_token: 'rt-x', scope: 'openid profile email offline_access', id_token: jwt({ sub: 'user-1', email: 'student@example.com', nonce: OAUTH.nonce }), token_type: 'Bearer', expires_in: 3600 })); }
                return issue(1);
            }
            if (f.grant_type === 'refresh_token') return issue(+(f.refresh_token || 'rt-0').split('-')[1] + 1);
            res.writeHead(400); return res.end();
        }
        if (req.url.startsWith('/v1/') && /^(sk-oa|sk-test-openai|at-)/.test(bearer)) {
            const plan = bearer.startsWith('at-');
            if (!plan && !['sk-oa-test-0000000000000000', 'sk-test-openai-000000000000'].includes(bearer)) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'Incorrect API key provided.' } })); }
            if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ models: [{ slug: 'gpt-6.3-astra', display_name: 'GPT-6.3 Astra', visibility: 'list' }, { slug: 'gpt-6.2-astra', display_name: 'GPT-6.2 Astra', visibility: 'list' }, { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol', visibility: 'list' }] })); }
            if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: req.url.split('/').pop(), object: 'model' })); }
            const j = JSON.parse(body);
            const problems = [];
            if (j.store !== false || j.stream !== true) problems.push('store/stream');
            if (plan && (j.tools[0].type !== 'namespace' || 'max_output_tokens' in j)) problems.push('plan route shape');
            if (!plan && j.tools[0].type !== 'function') problems.push('api tools');
            if (j.input[0].role !== 'developer') problems.push('developer first');
            for (const it of j.input) if (it.id) problems.push('item id sent: ' + it.id);
            const rs = j.input.filter((i) => i.type === 'reasoning');
            if (rs.some((r) => !r.encrypted_content)) problems.push('reasoning without encrypted_content');
            const outs = j.input.filter((i) => i.type === 'function_call_output');
            fs.appendFileSync(LOG, JSON.stringify({ openai: j.model, plan, effort: j.reasoning, n: j.input.length, problems, userParts: j.input.filter((i) => i.role === 'user' && Array.isArray(i.content)).map((i) => i.content.map((c) => c.type).join('+')), outs: outs.map((o) => typeof o.output === 'string' ? 'text' : o.output.map((c) => c.type).join('+')) }) + '\n');
            if (!/^geosmart-[0-9a-f-]{36}$/.test(j.prompt_cache_key || '')) problems.push('prompt_cache_key missing');
            const front = JSON.stringify([j.input[0], j.tools, j.reasoning, j.include]);
            const fk = 'openai-front:' + j.prompt_cache_key;
            if (PREV.has(fk) && PREV.get(fk)[0] !== front) problems.push('request front changed within a conversation');
            PREV.set(fk, [front]);
            if (problems.length) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: problems.join('; ') } })); }
            {
                const items = [JSON.stringify(j.input[0]), JSON.stringify(j.tools)].concat(j.input.slice(1).map((x) => JSON.stringify(x)));
                const c = prefixCache('openai:' + j.prompt_cache_key, items, 1024, 128);
                CUR = { fmt: 'openai', usage: { input_tokens: c.total, input_tokens_details: { cached_tokens: c.cached }, output_tokens: 50 }, info: { total: c.total, cached: c.cached, changedAt: c.changedAt } };
            }
            if (scenario('openai', j, res, { plan })) return;
            const ev = []; const add = (o) => ev.push(o);
            const nCalls = outs.length;
            let output;
            if (nCalls === 0) {
                add({ type: 'response.created' });
                add({ type: 'response.reasoning_summary_text.delta', item_id: 'rs_1', summary_index: 0, delta: 'Draw the line, ' });
                add({ type: 'response.reasoning_summary_text.delta', item_id: 'rs_1', summary_index: 0, delta: 'then intersect.' });
                add({ type: 'response.output_text.delta', item_id: 'msg_1', delta: 'On it.' });
                add({ type: 'response.output_item.added', item: { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'run_commands', arguments: '' } });
                output = [{ type: 'reasoning', id: 'rs_1', summary: [{ type: 'summary_text', text: 'Draw the line, then intersect.' }], encrypted_content: 'ENC1' },
                    { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'On it.' }] },
                    { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'run_commands', ...(plan ? { namespace: 'geogebra' } : {}), arguments: JSON.stringify({ commands: ['l: y=x+1', 'SetColor(l,"#8E24AA")'] }) },
                    { type: 'function_call', id: 'fc_2', call_id: 'call_2', name: 'look', arguments: JSON.stringify({ view: 'window' }) }];
            } else {
                const img = outs.some((o) => Array.isArray(o.output) && o.output.some((c) => c.type === 'input_image'));
                const t = `Done. I drew $l: y=x+1$ in purple` + (img ? ' and looked at the window.' : ' (no image).');
                for (const piece of t.match(/.{1,10}/g)) add({ type: 'response.output_text.delta', item_id: 'msg_2', delta: piece });
                output = [{ type: 'reasoning', id: 'rs_2', summary: [], encrypted_content: 'ENC2' }, { type: 'message', id: 'msg_2', role: 'assistant', content: [{ type: 'output_text', text: t }] }];
            }
            add({ type: 'response.completed', response: { status: 'completed', output, usage: { input_tokens: 2000, input_tokens_details: { cached_tokens: 500 }, output_tokens: 120 } } });
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            for (const e of ev) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
            return res.end();
        }
        // ---------- Gemini mock (generateContent streaming) ----------
        if (req.url.startsWith('/v1beta/models/')) {
            const id = decodeURIComponent(req.url.split('/')[3].split(':')[0].split('?')[0]);
            if (req.headers['x-goog-api-key'] !== 'gm-test-key-000000000000000') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 400, message: 'API key not valid.' } })); }
            if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ name: 'models/' + id, displayName: 'Gemini 4 (mock ' + id + ')' })); }
            const j = JSON.parse(body);
            fs.appendFileSync(LOG, JSON.stringify({ gemini: id, level: j.generationConfig.thinkingConfig, ntools: j.tools[0].functionDeclarations.length, contents: j.contents.map((c) => c.role + ':' + c.parts.map((p) => Object.keys(p).join('+')).join(',')) }) + '\n');
            const last = j.contents[j.contents.length - 1];
            const fr = last.parts.filter((p) => p.functionResponse);
            const send = (chunks) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const c of chunks) res.write('data: ' + JSON.stringify(c) + '\n\n'); res.end(); };
            const cand = (parts, finishReason) => ({ candidates: [{ content: { role: 'model', parts }, ...(finishReason ? { finishReason } : {}) }] });
            // Enforce the signature rule on the current turn's model steps.
            const lastUser = j.contents.map((c, i) => c.role === 'user' && c.parts.some((p) => p.text) ? i : -1).filter((i) => i >= 0).pop();
            for (const c of j.contents.slice(lastUser + 1)) {
                if (c.role !== 'model') continue;
                const fc = c.parts.find((p) => p.functionCall);
                if (fc && !fc.thoughtSignature) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 400, message: 'Function call is missing a thought_signature' } })); }
            }
            {
                const items = [JSON.stringify(j.systemInstruction), JSON.stringify(j.tools)].concat(j.contents.map((x) => JSON.stringify(x)));
                const c = prefixCache('gemini:' + id + ':' + items[2], items, 1024, 0);
                CUR = { fmt: 'gemini', usage: { promptTokenCount: c.total, cachedContentTokenCount: c.cached, candidatesTokenCount: 30 }, info: { total: c.total, cached: c.cached, changedAt: c.changedAt } };
            }
            if (scenario('gemini', j, res)) return;
            if (!fr.length) {
                return send([
                    cand([{ text: 'Plan: draw the parabola, then check ', thought: true }]),
                    cand([{ text: 'its zeros with CAS.', thought: true }]),
                    cand([{ text: 'Drawing it now.' }]),
                    cand([{ functionCall: { id: 'g1', name: 'run_commands', args: { commands: ['q(x)=x^2-4', 'SetColor(q,"#43A047")'] } }, thoughtSignature: 'SIG1' }, { functionCall: { id: 'g2', name: 'cas', args: { expression: 'Solve(x^2-4=0)' } } }]),
                    { ...cand([{ text: '', thoughtSignature: 'SIG1b' }], 'STOP'), usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 40, thoughtsTokenCount: 30 } },
                ]);
            }
            if (fr[0].functionResponse.id === 'g1') {
                if (fr.length !== 2 || fr[1].functionResponse.id !== 'g2') { res.writeHead(400); return res.end(JSON.stringify({ error: { code: 400, message: 'expected both responses in order' } })); }
                return send([cand([{ functionCall: { id: 'g3', name: 'look', args: { view: 'window' } }, thoughtSignature: 'SIG2' }], 'STOP')]);
            }
            const img = fr[0].functionResponse.parts && fr[0].functionResponse.parts[0].inlineData;
            return send([
                cand([{ text: `Done. I drew $q(x)=x^2-4$ with zeros $x=\\pm 2$` }]),
                { ...cand([{ text: img ? ' and checked the screenshot (' + img.mimeType + ').' : ' (no image came back).' }], 'STOP'), usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 30, thoughtsTokenCount: 0 } },
            ]);
        }
        if (req.method === 'GET' && req.url.startsWith('/v1/models/')) {
            const id = decodeURIComponent(req.url.split('/').pop().split('?')[0]);
            res.writeHead(200, { 'content-type': 'application/json' });
            return res.end(JSON.stringify({ id, display_name: id === 'claude-opus-5-5' ? 'Claude Opus 5.5' : 'Claude Sonnet 5.5', type: 'model', created_at: '2026-01-01T00:00:00Z' }));
        }
        if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) { res.writeHead(404); return res.end(); }
        const j = JSON.parse(body);
        fs.appendFileSync(LOG, JSON.stringify({ url: req.url, beta: req.headers['anthropic-beta'], key: req.headers['x-api-key'], model: j.model, effort: j.output_config, thinking: j.thinking, fallbacks: j.fallbacks, tools: j.tools.map((t) => t.name), nmsg: j.messages.length, last: j.messages[j.messages.length - 1] }).slice(0, 4000) + '\n');
        const last = j.messages[j.messages.length - 1];
        const results = Array.isArray(last.content) ? last.content.filter((b) => b.type === 'tool_result') : [];
        const turn = j.messages.filter((m) => m.role === 'assistant').length; // assistants so far in this conversation
        const evs = [msgStart(j.model)];
        {
            const c = anthropicCache(j);
            fs.appendFileSync(LOG, JSON.stringify({ anthropicCache: c.info, problems: c.problems }) + '\n');
            if (c.problems.length) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: c.problems.join('; ') } })); }
            CUR = { fmt: 'anthropic', usage: c.usage, info: c.info };
        }
        if (scenario('anthropic', j, res)) return;
        if (DEMO) {
            if (results.length === 0) {
                evs.push({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
                    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Find f\'(x), solve f\'(x)=0, classify with f\'\'(x), then mark the points.' } },
                    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } },
                    { type: 'content_block_stop', index: 0 });
                evs.push(...toolBlock(1, 'toolu_d1', 'cas', { expression: "Solve(Derivative(x^3-3x)=0)" }));
                evs.push(...toolBlock(2, 'toolu_d2', 'run_commands', { commands: ['Max=Extremum(f,-2,0)', 'Min=Extremum(f,0,2)', 'R=Root(f)', 'SetColor(Max,"#E53935")', 'SetColor(Min,"#1E88E5")'] }));
                evs.push(...end('tool_use', 90));
            } else if (results[0].tool_use_id === 'toolu_d1') {
                evs.push(...toolBlock(0, 'toolu_d3', 'look', {}));
                evs.push(...end('tool_use', 20));
            } else {
                evs.push(...textBlock(0, "Here is the shape of $f(x) = x^3 - 3x$:\n\n**Turning points.** $f'(x) = 3x^2 - 3 = 0$ gives $x = \\pm 1$.\n\n- Local maximum at $(-1, 2)$, marked **Max** in red\n- Local minimum at $(1, -2)$, marked **Min** in blue\n\n**Zeros.** $x(x^2-3)=0$, so $x = 0$ and $x = \\pm\\sqrt{3} \\approx \\pm 1.73$.\n\n$$f''(x) = 6x \\quad\\Rightarrow\\quad f''(-1) < 0,\\; f''(1) > 0$$\n\nThe graph is symmetric about the origin, because $f(-x) = -f(x)$."));
                evs.push(...end('end_turn', 160));
            }
            return sse(res, evs);
        }
        if (FULL) {
            // Exercises the full-control tools, then a rich Markdown reply.
            const step = results.length ? results[0].tool_use_id : '';
            if (!results.length) {
                evs.push(...toolBlock(0, 'toolu_f1', 'ggb_api', { method: 'setPerspective', args: ['AGC'] }));
                evs.push(...toolBlock(1, 'toolu_f2', 'run_commands', { commands: ['h(x)=x^2-1', 'a=Slider(0,5,0.1)', 'P=Point(h)', 'SetTrace(P,true)', 'A1=5', 'B1=A1^2'] }));
                evs.push(...end('tool_use', 40));
            } else if (step === 'toolu_f1') {
                evs.push(...toolBlock(0, 'toolu_f3', 'get_xml', { name: 'h' }));
                evs.push(...toolBlock(1, 'toolu_f4', 'ggb_api', { method: 'setValue', args: ['a', 2.5] }));
                evs.push(...toolBlock(2, 'toolu_f5', 'ggb_api', { method: 'nope', args: [] }));
                evs.push(...toolBlock(3, 'toolu_f6', 'list_api', {}));
                evs.push(...end('tool_use', 40));
            } else if (step === 'toolu_f3') {
                evs.push(...toolBlock(0, 'toolu_f7', 'set_xml', { mode: 'merge', xml: '<element type="function" label="h"><show object="true" label="true"/><objColor r="229" g="57" b="53" alpha="0"/><lineStyle thickness="8" type="0"/></element>' }));
                evs.push(...toolBlock(1, 'toolu_f8', 'look', { view: 'window' }));
                evs.push(...end('tool_use', 40));
            } else {
                evs.push(...textBlock(0, "## Result\n\nI opened the **CAS** view and drew $h(x)=x^2-1$.\n\n| x | h(x) |\n|:-:|--:|\n| 0 | $-1$ |\n| 1 | $0$ |\n| 2 | $3$ |\n\n1. Zeros\n   - $x=\\pm 1$\n   - [x] checked with CAS\n2. Vertex at $(0,-1)$\n\n> Tip: drag slider $a$.\n\n$$\\begin{aligned} h(x) &= x^2-1 \\\\ &= (x-1)(x+1) \\end{aligned}$$\n\nTry these yourself:\n\n```ggb\nk(x)=h(x)+a\nSetColor(k,\"#1E88E5\")\n```\n\nPrices like $5 and $6 stay as text. ~~old~~ ==new== \\(\\R^2\\)"));
                evs.push(...end('end_turn', 200));
            }
            return sse(res, evs);
        }
        if (results.length === 0) {
            evs.push({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
                { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'The user wants a line; I will define g and check it.' } },
                { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } },
                { type: 'content_block_stop', index: 0 });
            evs.push(...textBlock(1, 'Sure, drawing it now.'));
            evs.push(...toolBlock(2, 'toolu_1', 'run_commands', { commands: ['g(x)=2x+1', 'Bad(1,2', 'P=Intersect(f,g)'] }));
            evs.push(...end('tool_use', 60));
        } else if (results[0].tool_use_id === 'toolu_1') {
            evs.push(...toolBlock(0, 'toolu_2', 'cas', { expression: 'Solve(x^2-2=2x+1)' }));
            evs.push(...toolBlock(1, 'toolu_3', 'look', {}));
            evs.push(...end('tool_use', 30));
        } else {
            evs.push(...textBlock(0, 'Done. I drew **g** with $g(x)=2x+1$ and marked the intersections $P$:\n\n$$x^2-2=2x+1 \\iff x = 1\\pm\\sqrt{4}$$\n\n- `g(x)=2x+1`\n- `Intersect(f,g)`'));
            evs.push(...end('end_turn', 80));
        }
        sse(res, evs);
    });
}).listen(PORT, '127.0.0.1', () => console.log('mock on', PORT));
