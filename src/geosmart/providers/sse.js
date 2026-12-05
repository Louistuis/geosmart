// Shared helpers for providers called with plain fetch.
'use strict';

class ProviderError extends Error {
    constructor(status, message, body) { super(message); this.status = status; this.body = body; }
}

async function postStream(url, headers, body, signal) {
    const res = await fetch(url, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', accept: 'text/event-stream' }, headers), body: JSON.stringify(body), signal });
    if (!res.ok) throw await httpError(res);
    return res;
}
// A web page instead of an API answer: a network login page (school or hotel Wi-Fi) or a proxy.
const HTML_ANSWER = 'The network answered with a web page instead of the AI service. A Wi-Fi login page or a proxy may be in the way: open a browser, sign in to the network, then try again.';
const looksLikeHtml = (s) => /<\s*(!doctype|html|head|body|title)\b/i.test(String(s || ''));
async function httpError(res) {
    let text = '';
    try { text = await res.text(); } catch (e) { /* ignore */ }
    let msg = text;
    try { const j = JSON.parse(text); msg = (j.error && (j.error.message || j.error.status)) || j.message || text; } catch (e) { /* not JSON */ }
    if (looksLikeHtml(msg)) msg = HTML_ANSWER;
    const err = new ProviderError(res.status, String(msg || res.statusText).slice(0, 400), text);
    err.headers = res.headers; // Retry-After for retry.js
    return err;
}
// Yields { event, data } for each server-sent event.
async function* sseEvents(res) {
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 2);
            let event = 'message';
            const data = [];
            for (const line of raw.split('\n')) {
                if (line.startsWith('event:')) event = line.slice(6).trim();
                else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
            }
            if (data.length) yield { event, data: data.join('\n') };
        }
    }
}
// Error text shared by the key-based providers.
function commonError(e, name, keyName) {
    if (e && (looksLikeHtml(e.body) || e.message === HTML_ANSWER)) return HTML_ANSWER;
    if (!(e instanceof ProviderError)) {
        if (e && /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(String(e.message || e))) return `Could not reach ${name}. Check your internet connection.`;
        return null;
    }
    if (e.status === 401 || e.status === 403 && /key|auth|permission denied/i.test(e.message)) return `Your ${keyName} was rejected: ${e.message}`;
    if (e.status === 429) return `Rate limited or out of quota at ${name}: ${e.message}`;
    if (e.status >= 500) return `${name} had a server error. Try again.`;
    return `${name} rejected the request: ${e.message}`;
}

module.exports = { ProviderError, postStream, httpError, sseEvents, commonError, looksLikeHtml, HTML_ANSWER };
