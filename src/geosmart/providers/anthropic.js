// Claude through the Anthropic API (official SDK), the user's own API key.
'use strict';
const { looksLikeHtml, HTML_ANSWER } = require('./sse.js');
const path = require('path');

const MODELS = {
    opus: { id: 'claude-opus-5-5', label: 'Opus 5.5' },
    sonnet: { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
};

function sdk() { return require(path.join(__dirname, '..', 'vendor', 'node_modules', '@anthropic-ai', 'sdk')).default; }
// Model steps retry in main (retry.js, with a notice to the user); the
// key test keeps the SDK's own quiet retries.
function client(key, maxRetries) {
    const Anthropic = sdk();
    const opts = { apiKey: key, maxRetries: maxRetries == null ? 2 : maxRetries };
    if (process.env.GEOSMART_BASE_URL) opts.baseURL = process.env.GEOSMART_BASE_URL;
    return new Anthropic(opts);
}

// Prompt caching. Four breakpoints at most: the last tool, the system block,
// the message the previous request ended on (so this request reads exactly
// what that one wrote) and the last message (written for the next step).
// Markers go on copies; the stored history never carries cache_control.
const CACHE = { type: 'ephemeral' };
const NO_MARK = new Set(['thinking', 'redacted_thinking']);
function markLast(msg) {
    if (!msg || !Array.isArray(msg.content)) return msg;
    for (let i = msg.content.length - 1; i >= 0; i--) {
        const b = msg.content[i];
        if (!b || NO_MARK.has(b.type)) continue;
        const content = msg.content.slice();
        content[i] = Object.assign({}, b, { cache_control: CACHE });
        return Object.assign({}, msg, { content });
    }
    return msg;
}
function cachedMessages(hist) {
    const out = hist.slice();
    const last = out.length - 1;
    if (last < 0) return out;
    // The previous request ended on the user message before this one.
    let prev = last - 1;
    while (prev >= 0 && out[prev].role !== 'user') prev--;
    if (prev >= 0) out[prev] = markLast(out[prev]);
    out[last] = markLast(out[last]);
    return out;
}

module.exports = {
    id: 'anthropic',
    name: 'Claude',
    needsKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyHint: 'sk-ant-…',
    models: MODELS,
    defaultModel: 'opus',
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    modelLabel: (st) => (MODELS[st.model] || MODELS.opus).label,

    pushUser(hist, text, context, images) {
        const content = [];
        if (context) content.push({ type: 'text', text: `<context>\n${context}\n</context>` });
        for (const im of images || []) content.push({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.data } });
        content.push({ type: 'text', text });
        hist.push({ role: 'user', content });
    },

    async step({ key, settings, tools, system, hist, signal, emit, usage }) {
        const c = client(key, 0);
        const defs = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
        defs[defs.length - 1] = Object.assign({}, defs[defs.length - 1], { cache_control: CACHE });
        const stream = c.beta.messages.stream({
            model: (MODELS[settings.model] || MODELS.opus).id,
            max_tokens: 32000,
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            thinking: { type: 'adaptive', display: settings.showThinking ? 'summarized' : 'omitted' },
            output_config: { effort: settings.effort },
            system: [{ type: 'text', text: system, cache_control: CACHE }],
            tools: defs,
            messages: cachedMessages(hist),
        }, { signal });
        stream.on('streamEvent', (ev) => {
            if (ev.type === 'content_block_start') {
                const b = ev.content_block;
                if (b.type === 'thinking') emit('thinking-start');
                else if (b.type === 'text') emit('text-start');
                else if (b.type === 'tool_use') emit('tool-pending', { id: b.id, name: b.name });
            } else if (ev.type === 'content_block_delta') {
                const d = ev.delta;
                if (d.type === 'text_delta') emit('text', { text: d.text });
                else if (d.type === 'thinking_delta' && d.thinking) emit('thinking', { text: d.thinking });
            }
        });
        const message = await stream.finalMessage();
        if (message.usage) {
            usage.input += message.usage.input_tokens || 0;
            usage.output += message.usage.output_tokens || 0;
            usage.cacheRead += message.usage.cache_read_input_tokens || 0;
            usage.cacheWrite += message.usage.cache_creation_input_tokens || 0;
        }
        hist.push({ role: 'assistant', content: message.content });
        if (message.stop_reason === 'refusal') return { stop: 'refusal', calls: [] };
        if (message.stop_reason === 'pause_turn') return { stop: 'continue', calls: [] };
        const calls = message.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input }));
        if (calls.length && message.stop_reason === 'max_tokens') return { stop: 'cut', calls };
        return { stop: calls.length ? 'tools' : 'end', calls };
    },

    // results: [{ id, ok, text, image }]
    pushResults(hist, results) {
        hist.push({
            role: 'user',
            content: results.map((r) => r.image
                ? { type: 'tool_result', tool_use_id: r.id, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: r.image } }, { type: 'text', text: r.text }] }
                : { type: 'tool_result', tool_use_id: r.id, content: r.text, is_error: r.ok ? undefined : true }),
        });
    },

    _cachedMessages: cachedMessages, // for tools/core-test-cache.cjs

    async testKey(key, settings) {
        const m = await client(key).models.retrieve((MODELS[settings.model] || MODELS.opus).id);
        return 'Connected. ' + (m.display_name || m.id) + ' is ready.';
    },

    friendlyError(e) {
        const A = sdk();
        if (e && looksLikeHtml(e.message)) return HTML_ANSWER;
        if (e && e.status === 529) return 'Claude is overloaded right now. Try again in a minute.';
        if (e instanceof A.AuthenticationError) return 'Your Claude API key was rejected. Open AI Settings and paste a valid key.';
        if (e instanceof A.PermissionDeniedError) return 'This API key is not allowed to use that model.';
        if (e instanceof A.RateLimitError) return 'Rate limited by the Claude API. Wait a moment and try again.';
        if (e instanceof A.BadRequestError) return 'The Claude API rejected the request: ' + (e.message || 'bad request');
        if (e instanceof A.InternalServerError) return 'The Claude API had a server error. Try again.';
        if (e instanceof A.APIConnectionError) return 'Could not reach the Claude API. Check your internet connection.';
        if (e instanceof A.APIError) return 'Claude API error: ' + (e.message || e.status);
        return null;
    },
};
