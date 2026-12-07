// IPC and link guards for the main process (audit F-01, F-02).
// Pure functions, no Electron, so tools/core-test-ipc.cjs can test them.
'use strict';

// GeoGebra loads its own page from app://html/<name>.html (classic.html,
// graphing.html, ...). Only that page, in the window's top frame, may use the
// geosmart:* channels. A web page that got into the window (or an iframe in
// it) is refused even though the preload gave it the bridge.
function trustedFrame(frame) {
    if (!frame) return false;
    try { if (frame.parent) return false; } catch (e) { return false; }
    let u;
    try { u = new URL(String(frame.url)); } catch (e) { return false; }
    return u.protocol === 'app:' && u.host === 'html' && /^\/[\w-]+\.html$/.test(u.pathname) && !u.username && !u.password;
}
function frameUrl(e) {
    try { return String(e && e.senderFrame && e.senderFrame.url || '(no frame)').slice(0, 200); } catch (err) { return '(gone)'; }
}

// Links leave GeoGebra only as plain https URLs to a named host.
function httpsUrl(url) {
    if (typeof url !== 'string' || url.length > 2048) return null;
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return null;
    return u.toString();
}

// At most `burst` opens at once, then one per `everyMs`. A script that got
// into the page cannot flood the browser with tabs.
function makeLimiter(burst, everyMs, now) {
    now = now || Date.now;
    let tokens = burst, last = now();
    return () => {
        const t = now();
        tokens = Math.min(burst, tokens + (t - last) / everyMs);
        last = t;
        if (tokens < 1) return false;
        tokens -= 1;
        return true;
    };
}

// Settings the page may change at any time. Anything that decides where the
// construction goes (provider) or what the AI may do (allowEdits) only
// changes while the panel reports its settings view open.
const GATED_SETTINGS = ['provider', 'allowEdits'];
function gatedChanges(partial, current) {
    if (!partial || typeof partial !== 'object') return [];
    return GATED_SETTINGS.filter((k) => k in partial && partial[k] !== current[k]);
}

// Images the user pasted or uploaded into the chat. The panel already scales
// them down; this only lets through what every provider accepts: at most
// MAX_IMAGES PNG, JPEG, WebP or GIF images, each a clean base64 string under
// 5 MB once decoded (the strictest provider limit). Anything else is dropped.
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
function userImages(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const im of raw.slice(0, MAX_IMAGES)) {
        if (!im || typeof im !== 'object') continue;
        const mime = String(im.mime || '').toLowerCase();
        const data = typeof im.data === 'string' ? im.data : '';
        if (!IMAGE_TYPES.includes(mime) || !data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) continue;
        if (data.length / 4 * 3 > MAX_IMAGE_BYTES) continue;
        out.push({ mime, data });
    }
    return out;
}

module.exports = { trustedFrame, frameUrl, httpsUrl, makeLimiter, gatedChanges, GATED_SETTINGS, userImages, IMAGE_TYPES, MAX_IMAGES, MAX_IMAGE_BYTES };
