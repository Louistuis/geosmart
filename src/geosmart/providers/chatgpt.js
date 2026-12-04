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

// Opens the browser, waits for the loopback redirect, stores the session.
async function signIn() {
    if (pendingLogin) return pendingLogin;
    pendingLogin = (async () => {
        const prev = await load();
        const verifier = b64url(crypto.randomBytes(32));
        const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
        const state = b64url(crypto.randomBytes(16));
        const nonce = b64url(crypto.randomBytes(16));
        let resolveCb, rejectCb;
        const got = new Promise((res, rej) => { resolveCb = res; rejectCb = rej; });
        const page = (title, line) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:15px -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:grid;place-items:center;height:90vh;color:#1c1c1f"><div style="text-align:center"><h1 style="font-size:22px;font-weight:600">${title}</h1><p style="color:#55575f">${line}</p></div>`;
        const server = http.createServer((req, res) => {
            const u = new URL(req.url, 'http://127.0.0.1');
            if (u.pathname !== '/auth/callback') { res.writeHead(404); return res.end(); }
            const q = Object.fromEntries(u.searchParams);
            if (q.state !== state) { res.writeHead(400, { 'content-type': 'text/html' }); return res.end(page('Sign-in failed', 'This link does not match the sign-in GeoSmart started. Try again from GeoGebra.')); }
            if (q.error) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page('Sign-in cancelled', 'You can close this tab.')); return rejectCb(new Error(q.error === 'access_denied' ? 'Sign-in was cancelled.' : (q.error_description || q.error))); }
            res.writeHead(200, { 'content-type': 'text/html' });
            res.end(page('Signed in to GeoSmart', 'You can close this tab and go back to GeoGebra.'));
            resolveCb(q);
        });
        const port = await new Promise((resolve) => {
            server.once('error', () => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
            server.listen(1455, '127.0.0.1', () => resolve(server.address().port));
        });
        const redirect = `http://127.0.0.1:${port}/auth/callback`;
        const reauth = prev && prev.client_id;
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
        const timer = setTimeout(() => rejectCb(new Error('Sign-in timed out. Try again.')), 5 * 60 * 1000);
        try {
            await io.openExternal(`${AUTH()}/api/accounts/authorize?${new URLSearchParams(params).toString()}`);
            const q = await got;
            const client_id = q.client_id || (reauth ? prev.client_id : null);
            if (!client_id) throw new Error('OpenAI did not return a client id.');
            const tok = await tokenRequest({ grant_type: 'authorization_code', client_id, code: q.code, code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE });
            const idc = tok.id_token ? jwtClaims(tok.id_token) : {};
            if (idc.nonce && idc.nonce !== nonce) throw new Error('Sign-in check failed (nonce). Try again.');
            await save(remember(tok, client_id, null));
            return { ok: true, email: session.email };
        } finally {
            clearTimeout(timer);
            server.close();
        }
    })().finally(() => { pendingLogin = null; });
    return pendingLogin;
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
