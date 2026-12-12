// OpenAI through the Responses API (streaming, stateless: store false with
// encrypted reasoning passed back). Two ways in: the user's own API key, or
// their ChatGPT plan through Sign in with ChatGPT (see chatgpt-auth.js).
'use strict';
const { postStream, sseEvents, httpError, commonError, ProviderError } = require('./sse.js');

const BASE = () => process.env.GEOSMART_OPENAI_BASE_URL || 'https://api.openai.com/v1';
const MODELS = {
    // "astra" is always the newest Astra, so everyone on Astra moves up with it.
    astra: { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' },
    astra62: { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra' },
    sol: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
};
const model = (st) => MODELS[st.model] || MODELS.astra;
const strip = (item) => { const o = Object.assign({}, item); delete o.id; delete o.status; return o; };

function make({ id, name, plan, getToken }) {
    const P = {
        id, name,
        needsKey: !plan,
        models: MODELS,
        defaultModel: 'astra',
        efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        modelLabel: (st) => model(st).label,

        pushUser(hist, text, context, images) {
            const content = [];
            if (context) content.push({ type: 'input_text', text: `<context>\n${context}\n</context>` });
            for (const im of images || []) content.push({ type: 'input_image', image_url: `data:${im.mime};base64,${im.data}`, detail: 'auto' });
            content.push({ type: 'input_text', text });
            hist.push({ role: 'user', content });
        },

        async step(ctx) {
            try { return await once(ctx, ctx.settings.effort); }
            catch (e) {
                // Not every model takes the top effort step; fall back once.
                if (e instanceof ProviderError && e.status === 400 && /effort/i.test(e.message) && ctx.settings.effort === 'max') return once(ctx, 'xhigh');
                throw e;
            }
        },

        pushResults(hist, results) {
            for (const r of results) {
                hist.push({
                    type: 'function_call_output',
                    call_id: r.id,
                    output: r.image ? [{ type: 'input_text', text: r.text }, { type: 'input_image', image_url: 'data:image/png;base64,' + r.image, detail: 'auto' }] : r.text,
                });
            }
        },

        friendlyError(e) {
            if (e instanceof ProviderError && plan) {
                const code = e.code || '';
                if (/usage_limit_exceeded/.test(code + e.message)) return 'You have reached your ChatGPT plan limit for now. See chatgpt.com/settings/usage.';
                if (/user_not_eligible/.test(code + e.message)) return 'This ChatGPT account cannot use its plan in other apps.';
                if (/invalid_user|invalid_grant|refresh_token|token_expired/.test(code + e.message) || e.status === 401) return 'Your ChatGPT sign-in expired. Open AI Settings and continue with ChatGPT again.';
                if (/usage_unavailable/.test(code + e.message)) return 'ChatGPT plan usage is unavailable right now. Try again in a moment.';
            }
            return commonError(e, plan ? 'ChatGPT' : 'OpenAI', plan ? 'ChatGPT sign-in' : 'OpenAI API key');
        },
    };

    async function once({ key, settings, tools, system, hist, signal, emit, usage, cacheKey }, effort) {
        const token = plan ? await getToken() : key;
        const fns = tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.input_schema, strict: false }));
        const body = {
            model: model(settings).id,
            input: [{ role: 'developer', content: system }].concat(hist),
            // The ChatGPT plan route wants custom tools grouped in a namespace.
            tools: plan ? [{ type: 'namespace', name: 'geogebra', description: 'Read and control the user\'s live GeoGebra.', tools: fns }] : fns,
            reasoning: { effort, summary: settings.showThinking ? 'auto' : undefined },
            include: ['reasoning.encrypted_content'],
            store: false,
            stream: true,
            parallel_tool_calls: true,
        };
        // OpenAI caches long prompt prefixes by itself. The front of every
        // request (developer prompt, tools) is the same each step; one random
        // key per conversation keeps its steps on the same cache.
        if (cacheKey) body.prompt_cache_key = cacheKey;
        if (!plan) body.max_output_tokens = 32000;
        const res = await postStream(`${BASE()}/responses`, { authorization: 'Bearer ' + token }, body, signal);
        let final = null, failed = null;
        const textItems = new Set(), thinkItems = new Set();
        for await (const ev of sseEvents(res)) {
            let j;
            try { j = JSON.parse(ev.data); } catch (e) { continue; }
            const type = j.type || ev.event;
            if (type === 'response.output_text.delta') {
                if (!textItems.has(j.item_id)) { textItems.add(j.item_id); emit('text-start'); }
                emit('text', { text: j.delta });
            } else if (type === 'response.reasoning_summary_text.delta') {
                const k = j.item_id + ':' + j.summary_index;
                if (!thinkItems.has(k)) { if (thinkItems.size) emit('thinking', { text: '\n\n' }); thinkItems.add(k); emit('thinking-start'); }
                emit('thinking', { text: j.delta });
            } else if (type === 'response.output_item.added' && j.item && j.item.type === 'function_call') {
                emit('tool-pending', { id: j.item.call_id, name: j.item.name });
            } else if (type === 'response.completed' || type === 'response.incomplete') {
                final = j.response;
            } else if (type === 'response.failed') {
                failed = (j.response && j.response.error) || { message: 'The response failed.' };
            } else if (type === 'error') {
                failed = j.error || j;
            }
        }
        if (failed) {
            // Errors inside the stream carry a code, not an HTTP status; map the
            // passing ones so retry.js retries them.
            const code = String(failed.code || failed.type || '');
            const status = /rate_limit/.test(code) ? 429 : /server_error|overloaded|internal|timeout/.test(code) ? 500 : 400;
            const err = new ProviderError(status, failed.message || 'failed', JSON.stringify(failed)); err.code = code; throw err;
        }
        if (!final) throw new ProviderError(502, 'The stream ended early.');
        const u = final.usage || {};
        const cached = (u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
        usage.input += (u.input_tokens || 0) - cached;
        usage.cacheRead += cached;
        usage.output += u.output_tokens || 0;
        const out = final.output || [];
        for (const item of out) hist.push(strip(item));
        const calls = out.filter((i) => i.type === 'function_call').map((i) => {
            let input = {};
            try { input = JSON.parse(i.arguments || '{}'); } catch (e) { input = { __bad_json: String(i.arguments).slice(0, 200) }; }
            return { id: i.call_id, name: i.name, input };
        });
        if (out.some((i) => i.type === 'refusal' || (i.content || []).some((c) => c.type === 'refusal'))) return { stop: 'refusal', calls: [] };
        if (final.status === 'incomplete' && calls.length) return { stop: 'cut', calls };
        return { stop: calls.length ? 'tools' : 'end', calls };
    }
    return P;
}

// API key provider.
const api = make({ id: 'openai', name: 'OpenAI', plan: false });
api.keyUrl = 'https://platform.openai.com/api-keys';
api.keyHint = 'sk-…';
api.testKey = async (key, settings) => {
    const res = await fetch(`${BASE()}/models/${model(settings).id}`, { headers: { authorization: 'Bearer ' + key } });
    if (!res.ok) throw await httpError(res);
    return `Connected. ${model(settings).label} is ready.`;
};

module.exports = { make, MODELS, BASE, model };
module.exports.provider = api;
