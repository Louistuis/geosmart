// Google Gemini through the Gemini API (generateContent, streaming), the
// user's own API key from Google AI Studio.
'use strict';
const { postStream, sseEvents, httpError, commonError, ProviderError } = require('./sse.js');

const BASE = () => process.env.GEOSMART_GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
const MODELS = {
    carbon: { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', levels: ['low', 'medium', 'high'] },
    neon: { id: 'gemini-4-neon', label: 'Gemini 4 Neon', levels: ['low', 'medium', 'high', 'xhigh'] },
    hydrogen: { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', levels: ['low', 'medium', 'high', 'xhigh'] },
};
const model = (st) => MODELS[st.model] || MODELS.carbon;

// Gemini takes real JSON Schema via parametersJsonSchema; drop empty item schemas.
function schema(s) {
    if (Array.isArray(s)) return s.map(schema);
    if (!s || typeof s !== 'object') return s;
    const o = {};
    for (const [k, v] of Object.entries(s)) {
        if (k === 'items' && v && typeof v === 'object' && !Object.keys(v).length) continue;
        o[k] = schema(v);
    }
    return o;
}

module.exports = {
    id: 'gemini',
    name: 'Gemini',
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'Gemini API key',
    note: 'Free keys only work with Gemini 4 Hydrogen; Carbon and Neon need billing turned on.',
    models: MODELS,
    defaultModel: 'carbon',
    efforts: ['low', 'medium', 'high', 'xhigh'],
    effortMap: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'xhigh' },
    modelLabel: (st) => model(st).label,

    pushUser(hist, text, context, images) {
        const parts = [];
        if (context) parts.push({ text: `<context>\n${context}\n</context>` });
        for (const im of images || []) parts.push({ inlineData: { mimeType: im.mime, data: im.data } });
        parts.push({ text });
        hist.push({ role: 'user', parts });
    },

    async step({ key, settings, tools, system, hist, signal, emit, usage }) {
        const m = model(settings);
        const level = m.levels.includes(settings.effort) ? settings.effort : m.levels[m.levels.length - 1];
        const res = await postStream(`${BASE()}/models/${m.id}:streamGenerateContent?alt=sse`, { 'x-goog-api-key': key }, {
            systemInstruction: { parts: [{ text: system }] },
            contents: hist,
            tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: schema(t.input_schema) })) }],
            toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
            generationConfig: { maxOutputTokens: 32768, thinkingConfig: { thinkingLevel: level, includeThoughts: !!settings.showThinking } },
        }, signal);

        // Rebuild the model turn exactly: text pieces join up, but a part that
        // carries a thoughtSignature (or a function call) stays its own part.
        const parts = [];
        let finish = null, mode = null;
        for await (const ev of sseEvents(res)) {
            let j;
            try { j = JSON.parse(ev.data); } catch (e) { continue; }
            if (j.error) throw new ProviderError(j.error.code || 500, j.error.message || 'stream error', ev.data);
            if (j.usageMetadata) {
                const u = j.usageMetadata;
                usage._in = u.promptTokenCount || 0;
                usage._cache = u.cachedContentTokenCount || 0;
                usage._out = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
            }
            if (j.promptFeedback && j.promptFeedback.blockReason) finish = 'SAFETY';
            const c = j.candidates && j.candidates[0];
            if (!c) continue;
            if (c.finishReason) finish = c.finishReason;
            for (const p of (c.content && c.content.parts) || []) {
                if (p.functionCall) {
                    parts.push(p);
                    emit('tool-pending', { id: p.functionCall.id || p.functionCall.name, name: p.functionCall.name });
                    mode = null;
                    continue;
                }
                if (typeof p.text === 'string') {
                    const kind = p.thought ? 'thought' : 'text';
                    if (p.text) {
                        if (mode !== kind) emit(kind === 'thought' ? 'thinking-start' : 'text-start');
                        emit(kind === 'thought' ? 'thinking' : 'text', { text: p.text });
                    }
                    mode = kind;
                    const last = parts[parts.length - 1];
                    if (last && typeof last.text === 'string' && !!last.thought === !!p.thought && !last.thoughtSignature && !p.thoughtSignature) last.text += p.text;
                    else parts.push(Object.assign({}, p));
                    continue;
                }
                parts.push(p);
            }
        }
        // promptTokenCount already includes the cached part.
        usage.input += Math.max(0, (usage._in || 0) - (usage._cache || 0)); usage.cacheRead += usage._cache || 0; usage.output += usage._out || 0;
        delete usage._in; delete usage._cache; delete usage._out;
        hist.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });
        if (/SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(finish || '')) return { stop: 'refusal', calls: [] };
        const calls = parts.filter((p) => p.functionCall).map((p, i) => ({ id: p.functionCall.id || `${p.functionCall.name}_${i}`, gid: p.functionCall.id, name: p.functionCall.name, input: p.functionCall.args || {} }));
        if (finish === 'MALFORMED_FUNCTION_CALL' && !calls.length) {
            // Ask the model to try again rather than ending the turn silently.
            hist.push({ role: 'user', parts: [{ text: 'Your last function call was malformed. Call the tool again with valid JSON arguments.' }] });
            return { stop: 'continue', calls: [] };
        }
        if (calls.length && finish === 'MAX_TOKENS') return { stop: 'cut', calls };
        return { stop: calls.length ? 'tools' : 'end', calls };
    },

    // Parallel calls: every response, in order, in one user turn.
    pushResults(hist, results) {
        const model = hist[hist.length - 1];
        const ids = model && model.role === 'model' ? model.parts.filter((p) => p.functionCall).map((p) => p.functionCall.id) : [];
        hist.push({
            role: 'user',
            parts: results.map((r, i) => {
                const fr = { name: r.name, response: r.ok ? { result: r.text } : { error: r.text } };
                if (ids[i]) fr.id = ids[i];
                if (r.image) fr.parts = [{ inlineData: { mimeType: 'image/png', data: r.image, displayName: 'screenshot.png' } }];
                return { functionResponse: fr };
            }),
        });
    },

    async testKey(key, settings) {
        const m = model(settings);
        const res = await fetch(`${BASE()}/models/${m.id}`, { headers: { 'x-goog-api-key': key } });
        if (!res.ok) throw await httpError(res);
        const j = await res.json();
        return `Connected. ${j.displayName || m.label} is listed for this key.` + (settings.model !== 'hydrogen' ? ' If replies fail, the key may need billing for this model.' : '');
    },

    friendlyError(e) {
        if (e instanceof ProviderError && (e.status === 403 || e.status === 429) && /billing|free tier|quota|not available|paid/i.test(e.message)) {
            return `Gemini: ${e.message} Free keys only work with Gemini 4 Hydrogen; pick it in AI Settings or turn on billing.`;
        }
        if (e instanceof ProviderError && e.status === 400 && /API key not valid|unrestricted/i.test(e.message)) return `Your Gemini API key was rejected: ${e.message}`;
        return commonError(e, 'Gemini', 'Gemini API key');
    },
};
