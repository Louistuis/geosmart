// gs.lou15.com: the GeoSmart site and its setup script at the same address.
//   Browser                          -> the product page (static assets)
//   curl -fsSL https://gs.lou15.com | bash   -> install.sh
//   irm https://gs.lou15.com | iex           -> install.ps1
//   .../uninstall                    -> the same scripts in uninstall mode
//   .../install.sh, .../install.ps1  -> the scripts as plain text, for reading
//
// The scripts install one pinned release: the version and the sha256 of its
// zip come from scripts/release.json (written by `./release.sh pin`) and are
// filled in here, so a script refuses a download that is not that release.
import SH from './scripts/install.sh';
import PS from './scripts/install.ps1';
import RELEASE from './scripts/release.json';

const HOME = 'gs.lou15.com';
const CLI = /^(curl|wget|libcurl|httpie|xh|aria2|fetch)\b/i;
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$/;
const SHA256 = /^[0-9a-f]{64}$/;

// Strict, so nothing but a version and two hex digests can reach a script.
function pinned() {
    const r = RELEASE || {};
    const f = r.files || {};
    const pin = {
        version: String(r.version || ''),
        mac: String((f['GeoSmart-macOS.zip'] || {}).sha256 || ''),
        win: String((f['GeoSmart-Windows.zip'] || {}).sha256 || ''),
    };
    return VERSION.test(pin.version) && SHA256.test(pin.mac) && SHA256.test(pin.win) ? pin : null;
}

// Responses at / depend on the User-Agent (page or script), so no shared
// cache may keep them and every cache must key on the User-Agent.
function byAgent(headers) {
    const h = new Headers(headers);
    h.append('vary', 'User-Agent');
    h.set('cache-control', 'private, no-cache');
    return h;
}

function script(kind, mode, varies) {
    const pin = pinned();
    const plain = { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' };
    if (!pin) {
        return new Response('GeoSmart setup is not available right now. Try again later.\n', {
            status: 503,
            headers: varies ? byAgent(Object.assign({}, plain)) : Object.assign({ 'cache-control': 'no-store' }, plain),
        });
    }
    const body = kind === 'ps1'
        ? PS.replace("$Mode = 'install'", `$Mode = '${mode}'`)
            .replace('@GEOSMART_VERSION@', pin.version).replace('@GEOSMART_SHA256_WINDOWS@', pin.win)
        : SH.replace('local MODE=install', `local MODE=${mode}`)
            .replace('@GEOSMART_VERSION@', pin.version).replace('@GEOSMART_SHA256_MACOS@', pin.mac);
    const headers = Object.assign({ 'cache-control': 'public, max-age=300' }, plain);
    return new Response(body, { headers: varies ? byAgent(headers) : headers });
}

export default {
    async fetch(req, env) {
        const url = new URL(req.url);
        if (url.hostname !== HOME && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
            url.hostname = HOME; url.port = '';
            return Response.redirect(url.toString(), 301);
        }
        const ua = req.headers.get('user-agent') || '';
        const ps = /PowerShell/i.test(ua);
        const terminal = ps || CLI.test(ua);
        const p = url.pathname.replace(/\/+$/, '') || '/';

        if (p === '/install.sh') return script('sh', 'install', false);
        if (p === '/install.ps1') return script('ps1', 'install', false);
        if (p === '/uninstall.sh') return script('sh', 'uninstall', false);
        if (p === '/uninstall.ps1') return script('ps1', 'uninstall', false);
        if (p === '/' || p === '/install' || p === '/uninstall') {
            const mode = p === '/uninstall' ? 'uninstall' : 'install';
            if (terminal) return script(ps ? 'ps1' : 'sh', mode, true);
            if (p !== '/') return new Response(null, { status: 302, headers: byAgent({ location: `https://${HOME}/#setup` }) });
            const page = await env.ASSETS.fetch(req);
            return new Response(page.body, { status: page.status, statusText: page.statusText, headers: byAgent(page.headers) });
        }
        return env.ASSETS.fetch(req);
    },
};
