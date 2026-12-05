// Retries a model step after a transient API error (rate limit, overload,
// server error, dropped connection) with backoff. Stop wins at once: the wait
// ends the moment the run's signal aborts.
'use strict';

const MAX_TRIES = 5;          // retries after the first attempt
const BASE_MS = 1000;
const CAP_MS = 20000;
const MAX_AFTER_MS = 60000;   // a longer Retry-After is not worth waiting for

const abortError = () => { const e = new Error('Stopped.'); e.name = 'AbortError'; return e; };
function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal && signal.aborted) return reject(abortError());
        const onAbort = () => { clearTimeout(t); reject(abortError()); };
        const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', onAbort); resolve(); }, ms);
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
}

// Quota and plan limits look like 429 but do not pass by waiting.
const DAILY = /insufficient_quota|usage_limit_exceeded|PerDay|per day|daily/i;
const HARD_LIMIT = /billing|free tier|credit balance/i;
const NET = /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENETUNREACH|ENETDOWN|EHOSTUNREACH|EAI_AGAIN|ENOTFOUND|UND_ERR_SOCKET|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|fetch failed|terminated|other side closed|socket hang up|network|Connection error|stream ended early/i;

function headerValue(e, name) {
    const h = e && e.headers;
    if (!h) return null;
    try { return typeof h.get === 'function' ? h.get(name) : h[name]; } catch (err) { return null; }
}
// Milliseconds the server asked for, or null.
function retryAfterMs(e) {
    if (e && typeof e.retryAfter === 'number') return e.retryAfter;
    const ms = headerValue(e, 'retry-after-ms');
    if (ms && !isNaN(+ms)) return +ms;
    const s = headerValue(e, 'retry-after');
    if (s) { if (!isNaN(+s)) return +s * 1000; const d = Date.parse(s); if (!isNaN(d)) return Math.max(0, d - Date.now()); }
    const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(String(e && e.body || ''));
    if (m) return +m[1] * 1000;
    return null;
}

// { retry, why } for an error from a provider step.
function classify(e) {
    if (!e || e.name === 'AbortError' || e.name === 'APIUserAbortError') return { retry: false };
    const text = [e.message, e.code, e.type, e.error && e.error.error && e.error.error.type, e.body].filter(Boolean).join(' ');
    const status = typeof e.status === 'number' ? e.status : null;
    if (status === 429) {
        if (DAILY.test(text)) return { retry: false };
        if (retryAfterMs(e) != null) return { retry: true, why: 'rate' }; // the server says when
        return HARD_LIMIT.test(text) ? { retry: false } : { retry: true, why: 'rate' };
    }
    if (status === 529 || /overloaded/i.test(text)) return { retry: true, why: 'busy' };
    if (status && [408, 409, 425].includes(status)) return { retry: true, why: 'server' };
    if (status && status >= 500) return { retry: true, why: 'server' };
    if (status && status < 500) return { retry: false };
    // No HTTP status: connection problems, or an error event inside the stream.
    if (/api_error|server_error|internal/i.test(text) && e.constructor && /APIError|ProviderError/.test(e.constructor.name)) return { retry: true, why: 'server' };
    const cause = e.cause ? [e.cause.code, e.cause.message].filter(Boolean).join(' ') : '';
    if (NET.test(text + ' ' + cause) || /APIConnection/.test(e.constructor && e.constructor.name || '')) return { retry: true, why: 'network' };
    return { retry: false };
}

function delayFor(e, attempt, random) {
    const asked = retryAfterMs(e);
    if (asked != null) return asked > MAX_AFTER_MS ? null : Math.max(500, asked);
    const base = Math.min(CAP_MS, BASE_MS * 2 ** attempt);
    return Math.round(base * (0.75 + 0.5 * (random || Math.random)()));
}

const WHY = { rate: 'rate limited', busy: 'overloaded', server: 'server error', network: 'connection lost' };

// fn(attempt) runs one step; onRetry({ attempt, max, seconds, why, error }) is
// told before each wait. Throws the last error when retries run out.
async function withRetry(fn, { signal, onRetry, max = MAX_TRIES, random, wait = sleep } = {}) {
    for (let attempt = 0; ; attempt++) {
        try { return await fn(attempt); } catch (e) {
            if (signal && signal.aborted) throw e;
            const c = classify(e);
            if (!c.retry || attempt >= max) throw e;
            const ms = delayFor(e, attempt, random);
            if (ms == null) throw e;
            if (onRetry) onRetry({ attempt: attempt + 1, max, seconds: Math.max(1, Math.round(ms / 1000)), why: c.why, reason: WHY[c.why], error: e });
            await wait(ms, signal);
        }
    }
}

module.exports = { withRetry, classify, retryAfterMs, delayFor, sleep, MAX_TRIES, WHY };
