// Minimal mock of the Anthropic Messages API (SSE) for offline tests.
// Turn 1: thinking + text + run_commands tool call. Turn 2 (after tool_result): look. Turn 3: final text.
import http from 'http';
import fs from 'fs';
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
const msgStart = (model) => ({ type: 'message_start', message: { id: 'msg_mock', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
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

http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', async () => {
        // ---------- OpenAI Responses + Sign in with ChatGPT mock ----------
        const bearer = (req.headers.authorization || '').replace(/^Bearer /, '');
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
                return issue(1);
            }
            if (f.grant_type === 'refresh_token') return issue(+(f.refresh_token || 'rt-0').split('-')[1] + 1);
            res.writeHead(400); return res.end();
        }
        if (req.url.startsWith('/v1/') && /^(sk-oa|at-)/.test(bearer)) {
            const plan = bearer.startsWith('at-');
            if (!plan && bearer !== 'sk-oa-test-0000000000000000') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'Incorrect API key provided.' } })); }
            if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ models: [{ slug: 'gpt-6.2-astra', display_name: 'GPT-6.2 Astra', visibility: 'list' }, { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol', visibility: 'list' }] })); }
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
            fs.appendFileSync(LOG, JSON.stringify({ openai: j.model, plan, effort: j.reasoning, n: j.input.length, problems, outs: outs.map((o) => typeof o.output === 'string' ? 'text' : o.output.map((c) => c.type).join('+')) }) + '\n');
            if (problems.length) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: problems.join('; ') } })); }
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
        // GeoSmart 3 host tools: user text containing "GS3 host" runs
        // compute + cas in parallel, then plan, ask_user, verify, present_result.
        const firstUser = JSON.stringify(j.messages.find((m) => m.role === 'user') || '');
        if (/GS3 host/.test(firstUser)) {
            const step = results.length ? results[0].tool_use_id : '';
            if (!results.length) {
                evs.push(...toolBlock(0, 'toolu_h1', 'compute', { code: 'check.equal("(x+1)^2", "x^2+2x+1")' }));
                evs.push(...toolBlock(1, 'toolu_h2', 'compute', { code: 'nt.factor(2n ** 64n + 1n)' }));
                evs.push(...end('tool_use', 40));
            } else if (step === 'toolu_h1') {
                evs.push(...toolBlock(0, 'toolu_h3', 'update_plan', { items: [{ text: 'Factor', status: 'done' }, { text: 'Ask', status: 'active' }] }));
                evs.push(...toolBlock(1, 'toolu_h4', 'ask_user', { question: 'Degrees or radians?', options: ['Degrees', 'Radians'] }));
                evs.push(...end('tool_use', 40));
            } else if (step === 'toolu_h3') {
                evs.push(...toolBlock(0, 'toolu_h5', 'verify', { ok: true, text: 'Checked with compute' }));
                evs.push(...toolBlock(1, 'toolu_h6', 'present_result', { title: 'Factors', markdown: '$2^{64}+1 = 274177 \\cdot 67280421310721$' }));
                evs.push(...end('tool_use', 40));
            } else {
                evs.push(...textBlock(0, 'Done. Results: ' + results.map((r) => String(typeof r.content === 'string' ? r.content : JSON.stringify(r.content)).slice(0, 80)).join(' | ')));
                evs.push(...end('end_turn', 20));
            }
            return sse(res, evs);
        }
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
