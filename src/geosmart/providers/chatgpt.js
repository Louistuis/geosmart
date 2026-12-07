// "Continue with ChatGPT": the user's ChatGPT plan through OpenAI's Sign in
// with ChatGPT for open-source, locally run apps
// (developers.openai.com/siwc/token-sharing-open-source).
// OAuth 2 with PKCE on a 127.0.0.1 loopback redirect, dynamic client
// registration on first sign-in, rotating refresh tokens. Only the refresh
// token, issued client id and account label are stored (Keychain / DPAPI);
// access tokens live in memory.
'use strict';
const http = require('http');
const crypto = require('crypto');
const { make, MODELS, BASE } = require('./openai.js');
const { ProviderError } = require('./sse.js');

const AUTH = () => process.env.GEOSMART_CHATGPT_AUTH_URL || 'https://auth.openai.com';
const RESOURCE = 'https://api.openai.com/v1';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwtClaims = (t) => { try { return JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString('utf8')); } catch (e) { return {}; } };

let io = null;          // { readSecret, writeSecret, deleteSecret, openExternal, hostId }
let session = null;     // { client_id, refresh_token, sub, email }
let access = null;      // { token, exp }
let refreshing = null;
let pendingLogin = null;

async function load() {
    if (session) return session;
    const raw = await io.readSecret();
    if (!raw) return null;
    try { session = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')); } catch (e) { session = null; }
    return session;
}
async function save(next) {
    session = next;
    await io.writeSecret(Buffer.from(JSON.stringify(next)).toString('base64'));
}
async function tokenRequest(params) {
    const res = await fetch(`${AUTH()}/api/accounts/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(params).toString() });
    const text = await res.text();
    let j = {};
    try { j = JSON.parse(text); } catch (e) { /* not JSON */ }
    if (!res.ok) { const e = new ProviderError(res.status, j.error_description || j.error || text.slice(0, 200)); e.code = j.error || ''; throw e; }
    return j;
}
function remember(tok, client_id, prev) {
    access = { token: tok.access_token, exp: Date.now() + (tok.expires_in || 3600) * 1000 };
    const idc = tok.id_token ? jwtClaims(tok.id_token) : {};
    return { client_id, refresh_token: tok.refresh_token || (prev && prev.refresh_token), sub: idc.sub || (prev && prev.sub), email: idc.email || (prev && prev.email) || '', id_token: tok.id_token || (prev && prev.id_token) };
}

async function getToken() {
    if (access && access.exp - 60000 > Date.now()) return access.token;
    if (!refreshing) {
        refreshing = (async () => {
            const s = await load();
            if (!s || !s.refresh_token) throw Object.assign(new ProviderError(401, 'Not signed in to ChatGPT.'), { code: 'invalid_user' });
            try {
                const tok = await tokenRequest({ grant_type: 'refresh_token', client_id: s.client_id, refresh_token: s.refresh_token, resource: RESOURCE });
                await save(remember(tok, s.client_id, s));
            } catch (e) {
                if (/invalid_grant|invalid_refresh_token|token_expired|refresh_token/.test(e.code || '')) { access = null; await save(Object.assign({}, s, { refresh_token: null })); }
                throw e;
            }
        })().finally(() => { refreshing = null; });
    }
    await refreshing;
    return access.token;
}

// Messages for the sign-in, in the panel's language.
const MSG = {
    en: {
        timeout: 'Sign-in timed out. If ChatGPT said a permission is unavailable, your ChatGPT plan cannot be used in other apps (Free plans cannot). Use an API key instead, or try again.',
        cancelled: 'Sign-in cancelled.',
        denied: 'ChatGPT did not give GeoSmart access. If ChatGPT said a permission is unavailable, your ChatGPT plan cannot be used in other apps (Free plans cannot). Use an API key instead.',
        noPlan: 'You signed in, but ChatGPT did not allow GeoSmart to use your plan. Free ChatGPT plans cannot be used in other apps. Use an API key instead.',
        refused: 'ChatGPT refused the sign-in. Your ChatGPT plan may not allow use in other apps (Free plans cannot). Use an API key instead, or try again.',
        noClient: 'OpenAI did not return a client id. Try again.',
        nonce: 'Sign-in check failed (nonce). Try again.',
        wrongClient: 'ChatGPT answered for a different GeoSmart registration. Try again.',
    },
    nb: {
        timeout: 'Innloggingen tok for lang tid. Sa ChatGPT at en tillatelse er utilgjengelig, kan ikke ChatGPT-abonnementet ditt brukes i andre apper (gratisplanen kan ikke det). Bruk en API-nøkkel i stedet, eller prøv igjen.',
        cancelled: 'Innloggingen ble avbrutt.',
        denied: 'ChatGPT ga ikke GeoSmart tilgang. Sa ChatGPT at en tillatelse er utilgjengelig, kan ikke ChatGPT-abonnementet ditt brukes i andre apper (gratisplanen kan ikke det). Bruk en API-nøkkel i stedet.',
        noPlan: 'Du ble logget inn, men ChatGPT lot ikke GeoSmart bruke abonnementet ditt. Gratisplanen i ChatGPT kan ikke brukes i andre apper. Bruk en API-nøkkel i stedet.',
        refused: 'ChatGPT avviste innloggingen. Abonnementet ditt kan kanskje ikke brukes i andre apper (gratisplanen kan ikke det). Bruk en API-nøkkel i stedet, eller prøv igjen.',
        noClient: 'OpenAI sendte ingen klient-ID. Prøv igjen.',
        nonce: 'Innloggingskontrollen feilet (nonce). Prøv igjen.',
        wrongClient: 'ChatGPT svarte for en annen GeoSmart-registrering. Prøv igjen.',
    },
};
const TIMEOUT_MS = () => Number(process.env.GEOSMART_HEADLESS && process.env.GEOSMART_SIGNIN_TIMEOUT_MS) || 5 * 60 * 1000;
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const userError = (text, code) => Object.assign(new Error(text), { code, userFacing: true });
let cancelAttempt = null; // rejects the attempt that is waiting for the browser

// One authorization: open the browser, wait for the loopback redirect, exchange the code.
// prev: the saved registration ({ client_id, id_token, email }) or null for a new one.
async function attempt(prev, M) {
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const nonce = b64url(crypto.randomBytes(16));
    let resolveCb, rejectCb;
    const got = new Promise((res, rej) => { resolveCb = res; rejectCb = rej; });
    got.catch(() => {}); // it can settle while the browser is still being opened; awaited below
    const page = (title, line) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:15px -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:grid;place-items:center;height:90vh;color:#1c1c1f"><div style="text-align:center"><h1 style="font-size:22px;font-weight:600">${title}</h1><p style="color:#55575f">${line}</p></div>`;
    const server = http.createServer((req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/auth/callback') { res.writeHead(404); return res.end(); }
        const q = Object.fromEntries(u.searchParams);
        if (q.state !== state) { res.writeHead(400, { 'content-type': 'text/html' }); return res.end(page('Sign-in failed', 'This link does not match the sign-in GeoSmart started. Try again from GeoGebra.')); }
        res.writeHead(200, { 'content-type': 'text/html', connection: 'close' });
        if (q.error) {
            res.end(page('Not signed in', 'You can close this tab. GeoGebra shows what to do next.'));
            return rejectCb(userError(q.error === 'access_denied' ? M.denied : (q.error_description || q.error), q.error));
        }
        res.end(page('Signed in to GeoSmart', 'You can close this tab and go back to GeoGebra.'));
        resolveCb(q);
    });
    const port = await new Promise((resolve) => {
        server.once('error', () => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
        server.listen(1455, '127.0.0.1', () => resolve(server.address().port));
    });
    const redirect = `http://127.0.0.1:${port}/auth/callback`;
    const reauth = !!(prev && prev.client_id);
    const params = {
        client_id: reauth ? prev.client_id : 'dynamic_agent_client',
        ext_agent_host_id: io.hostId(),
        response_type: 'code',
        redirect_uri: redirect,
        scope: SCOPE,
        resource: RESOURCE,
        state, nonce,
        code_challenge_method: 'S256',
        code_challenge: challenge,
    };
    if (!reauth) params.agent_name_hint = 'GeoSmart';
    if (reauth && prev.id_token) params.id_token_hint = prev.id_token;
    if (reauth && prev.email) params.login_hint = prev.email;
    const timer = setTimeout(() => rejectCb(userError(M.timeout, 'timeout')), TIMEOUT_MS());
    cancelAttempt = () => rejectCb(userError(M.cancelled, 'cancelled'));
    try {
        await io.openExternal(`${AUTH()}/api/accounts/authorize?${new URLSearchParams(params).toString()}`);
        const q = await got;
        // A new registration names its issued client id; a reauthorization keeps the saved one.
        if (reauth && q.client_id && q.client_id !== prev.client_id) throw userError(M.wrongClient, 'wrong_client');
        const client_id = reauth ? prev.client_id : q.client_id;
        if (!client_id) throw userError(M.noClient, 'no_client');
        let tok;
        try {
            tok = await tokenRequest({ grant_type: 'authorization_code', client_id, code: q.code, code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE });
        } catch (e) {
            if (e.code === 'invalid_grant') return { retryWith: client_id };
            throw e;
        }
        const idc = tok.id_token ? jwtClaims(tok.id_token) : {};
        if (idc.nonce && idc.nonce !== nonce) throw userError(M.nonce, 'nonce');
        return { tok, client_id };
    } finally {
        cancelAttempt = null;
        clearTimeout(timer);
        server.close();
        server.closeAllConnections && server.closeAllConnections();
    }
}

// Signs in, stores the session. lang: 'en' | 'nb' for the messages.
async function signIn(lang) {
    if (pendingLogin) return pendingLogin;
    const M = MSG[lang === 'nb' ? 'nb' : 'en'];
    pendingLogin = (async () => {
        let prev = await load();
        let out = await attempt(prev, M);
        if (out.retryWith) {
            // OpenAI: on invalid_grant, discard the code and authorize again with the
            // issued client id. Keep the registration so later sign-ins reuse it.
            prev = Object.assign({}, prev && prev.client_id === out.retryWith ? prev : {}, { client_id: out.retryWith, refresh_token: null });
            await save(prev);
            out = await attempt(prev, M);
            if (out.retryWith) throw userError(M.refused, 'invalid_grant');
        }
        const { tok, client_id } = out;
        const granted = String(tok.scope || '').split(/\s+/);
        if (tok.scope && !granted.includes(PLAN_SCOPE)) {
            // Signed in, but without permission to use the plan: keep only the registration.
            const idc = tok.id_token ? jwtClaims(tok.id_token) : {};
            await save({ client_id, refresh_token: null, sub: idc.sub, email: idc.email || '', id_token: tok.id_token });
            access = null;
            throw userError(M.noPlan, 'no_plan_scope');
        }
        await save(remember(tok, client_id, null));
        return { ok: true, email: session.email };
    })().finally(() => { pendingLogin = null; });
    return pendingLogin;
}
function cancelSignIn() {
    if (cancelAttempt) { cancelAttempt(); return true; }
    return false;
}

async function signOut() {
    const s = await load();
    if (s && s.refresh_token) {
        try {
            const d = await (await fetch(`${AUTH()}/.well-known/openid-configuration`)).json();
            if (d.revocation_endpoint) await fetch(d.revocation_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: s.refresh_token, token_type_hint: 'refresh_token', client_id: s.client_id }).toString() });
        } catch (e) { /* cleared locally anyway */ }
    }
    // Keep the issued client id so the next sign-in reuses this registration.
    session = s && s.client_id ? { client_id: s.client_id } : null;
    access = null;
    if (session) await io.writeSecret(Buffer.from(JSON.stringify(session)).toString('base64')); else await io.deleteSecret();
    return { ok: true };
}

const P = make({ id: 'chatgpt', name: 'ChatGPT', plan: true, getToken });
P.note = 'Uses your ChatGPT plan, so replies count toward its limits.';
P.manageUrl = 'https://chatgpt.com/settings/usage';
P.configure = (o) => { io = o; };
P.signIn = signIn;
P.cancelSignIn = cancelSignIn;
P.signOut = signOut;
P.available = async () => {
    const s = await load();
    return s && s.refresh_token ? { ok: true, signedIn: true, message: `Signed in${s.email ? ' as ' + s.email : ''}. You're using your ChatGPT plan.` } : { ok: false, signedIn: false, message: 'Not signed in.' };
};
P.testKey = async () => {
    const token = await getToken();
    const res = await fetch(`${BASE()}/models`, { headers: { authorization: 'Bearer ' + token } });
    if (!res.ok) throw Object.assign(new ProviderError(res.status, (await res.text()).slice(0, 200)), {});
    const j = await res.json();
    const list = (j.models || j.data || []).filter((m) => !m.visibility || m.visibility === 'list').map((m) => m.slug || m.id);
    const ours = Object.values(MODELS).filter((m) => list.includes(m.id)).map((m) => m.label);
    return ours.length ? `Connected. Your plan can use ${ours.join(' and ')}.` : `Connected, but this plan lists ${list.slice(0, 4).join(', ') || 'no models'}.`;
};
module.exports = P;
