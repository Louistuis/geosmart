// Keeps long runs healthy: before each model step, old screenshots become a
// short note and big old tool results are trimmed. Only the content of tool
// results changes; no message or item is ever added or removed, so every tool
// call keeps its result and the provider's pairing rules hold.
//   compact(format, hist, { keepImages, keepBatches, maxOld })
//   format: 'anthropic' | 'openai' (also the ChatGPT plan) | 'gemini'
'use strict';

const IMAGE_NOTE = '[Older screenshot removed to keep the conversation small. Call look again to see the current state.]';
const TRIM_RE = /\n\[trimmed \d+ characters\]\n/;
const DEFAULTS = { keepImages: 2, keepBatches: 2, maxOld: 8000 };

// Head and tail stay (results usually lead with the answer and end with
// totals or the last error); the middle goes. Idempotent.
function trimText(text, max) {
    text = String(text == null ? '' : text);
    if (text.length <= max || TRIM_RE.test(text)) return text;
    const tail = Math.floor(max * 0.2), head = max - tail;
    const cut = text.length - head - tail;
    return text.slice(0, head) + `\n[trimmed ${cut} characters]\n` + text.slice(text.length - tail);
}

// Each format gives the result batches (oldest first) as lists of handles:
// { image: bool, dropImage(), text(), setText(t) }.
const FORMATS = {
    anthropic(hist) {
        const batches = [];
        for (const m of hist) {
            if (m.role !== 'user' || !Array.isArray(m.content)) continue;
            const items = m.content.filter((b) => b && b.type === 'tool_result').map((b) => ({
                image: Array.isArray(b.content) && b.content.some((c) => c.type === 'image'),
                dropImage() {
                    const text = b.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
                    b.content = [{ type: 'text', text: (text ? text + '\n' : '') + IMAGE_NOTE }];
                },
                text: () => typeof b.content === 'string' ? b.content : null,
                setText(t) { b.content = t; },
            }));
            if (items.length) batches.push(items);
        }
        return batches;
    },
    openai(hist) {
        const batches = [];
        let cur = null;
        for (const it of hist) {
            if (!it || it.type !== 'function_call_output') { cur = null; continue; }
            if (!cur) { cur = []; batches.push(cur); }
            cur.push({
                image: Array.isArray(it.output) && it.output.some((c) => c.type === 'input_image'),
                dropImage() {
                    const text = it.output.filter((c) => c.type === 'input_text').map((c) => c.text).join('\n');
                    it.output = (text ? text + '\n' : '') + IMAGE_NOTE;
                },
                text: () => typeof it.output === 'string' ? it.output : null,
                setText(t) { it.output = t; },
            });
        }
        return batches;
    },
    gemini(hist) {
        const batches = [];
        for (const c of hist) {
            if (c.role !== 'user' || !Array.isArray(c.parts)) continue;
            const items = c.parts.filter((p) => p && p.functionResponse).map((p) => {
                const fr = p.functionResponse;
                const field = () => (fr.response && typeof fr.response.error === 'string' ? 'error' : 'result');
                return {
                    image: Array.isArray(fr.parts) && fr.parts.some((x) => x.inlineData),
                    dropImage() {
                        delete fr.parts;
                        fr.response = Object.assign({}, fr.response);
                        const f = field();
                        fr.response[f] = (typeof fr.response[f] === 'string' && fr.response[f] ? fr.response[f] + '\n' : '') + IMAGE_NOTE;
                    },
                    text: () => (fr.response && typeof fr.response[field()] === 'string' ? fr.response[field()] : null),
                    setText(t) { fr.response = Object.assign({}, fr.response, { [field()]: t }); },
                };
            });
            if (items.length) batches.push(items);
        }
        return batches;
    },
};

function compact(format, hist, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const get = FORMATS[format];
    const out = { images: 0, trimmed: 0 };
    if (!get || !Array.isArray(hist)) return out;
    const batches = get(hist);
    // Screenshots: keep the newest few anywhere in the conversation.
    let seen = 0;
    for (let b = batches.length - 1; b >= 0; b--) {
        for (let i = batches[b].length - 1; i >= 0; i--) {
            const h = batches[b][i];
            if (!h.image) continue;
            if (++seen > o.keepImages) { h.dropImage(); out.images++; }
        }
    }
    // Text: results the model saw a while ago get a size cap.
    for (let b = 0; b < batches.length - o.keepBatches; b++) {
        for (const h of batches[b]) {
            const t = h.text();
            if (t == null || t.length <= o.maxOld) continue;
            const next = trimText(t, o.maxOld);
            if (next !== t) { h.setText(next); out.trimmed++; }
        }
    }
    return out;
}

// Which format a provider's history uses.
const formatOf = (providerId) => ({ anthropic: 'anthropic', openai: 'openai', chatgpt: 'openai', gemini: 'gemini' })[providerId] || null;

module.exports = { compact, trimText, formatOf, IMAGE_NOTE, DEFAULTS };
