#!/usr/bin/env node
// GeoSmart patcher (macOS and Windows). Runs under plain Node or under
// GeoGebra's own Electron with ELECTRON_RUN_AS_NODE=1.
//
//   patch.js apply   <geogebra resources/app dir> <geosmart dir> [result.json]
//   patch.js restore <geogebra resources/app dir> [result.json]
//   patch.js status  <geogebra resources/app dir> [result.json]
//   patch.js vendor  <node_modules dir> <out dir>      (release.sh: copy only what ships)
//
// <geosmart dir> is the repo or release folder (src/, vendor/node_modules/).
// Exit code 0 on success. A result file is written when given, because a
// Windows GUI executable run as Node has no console the caller can read.
'use strict';
const fs = require('fs');
const path = require('path');

const [cmd, appDir, a3, a4] = process.argv.slice(2);
const resultFile = cmd === 'apply' ? a4 : cmd === 'vendor' ? '' : a3;
const BACKUP = appDir ? path.join(appDir, '.geosmart-original') : '';

function done(ok, message, extra) {
    const out = Object.assign({ ok, message }, extra || {});
    if (resultFile) { try { fs.writeFileSync(resultFile, JSON.stringify(out, null, 2)); } catch (e) { /* ignore */ } }
    (ok ? console.log : console.error)(message);
    process.exit(ok ? 0 : 1);
}
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const isPatched = () => fs.existsSync(path.join(appDir, 'main.js')) && read(path.join(appDir, 'main.js')).includes('main-geosmart');
const htmlFiles = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.html'));

// ---------- what ships from vendor/node_modules ----------
// Only files that run go into the release zips and the patched app, plus
// every license file. npm installs much more (types, sources, source maps,
// ES module twins, KaTeX's other builds, all of math.js): none of it is loaded.
//   - The Anthropic SDK and its declared dependencies, loaded with require().
//   - KaTeX: the minified script and style and the woff2 fonts (Chromium
//     never asks for the woff or ttf fallbacks). Goes to html/geosmart.
//   - math.js: only lib/browser/math.js, which compute.js reads as text.
//     It has its dependencies built in, so they ship as license files only.
const LICENSE = /^(licen[cs]e|notice|copying|unlicense)/i;
const NOT_RUNTIME = /(\.d\.[cm]?ts|\.[cm]?ts|\.map|\.md|\.markdown|\.test\.[cm]?js|\.spec\.[cm]?js)$/i;
function vendorFiles(NM, withKatex) {
    const files = new Set();
    const missing = [];
    const rel = (abs) => path.relative(NM, abs).split(path.sep).join('/');
    const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
    const need = (abs) => { if (fs.existsSync(abs)) files.add(rel(abs)); else missing.push(rel(abs)); };
    // Node's lookup: the package's own node_modules first, then each parent's.
    function resolve(fromDir, name) {
        const stop = path.dirname(NM);
        for (let d = fromDir; ; d = path.dirname(d)) {
            const c = path.join(d, 'node_modules', name);
            if (fs.existsSync(path.join(c, 'package.json'))) return c;
            if (d === stop || path.dirname(d) === d) return null;
        }
    }
    // A package and everything it depends on (optional peers that are not installed are skipped).
    function closure(root) {
        const seen = new Set();
        const walk = (dir) => {
            if (seen.has(dir)) return;
            seen.add(dir);
            const pj = json(path.join(dir, 'package.json'));
            for (const name of Object.keys(Object.assign({}, pj.dependencies, pj.optionalDependencies))) {
                const d = resolve(dir, name);
                if (d) walk(d); else if (!(pj.optionalDependencies || {})[name]) missing.push(name);
            }
        };
        walk(root);
        return [...seen];
    }
    // package.json and the license files; a package without one keeps its README, which then holds the license.
    const licenses = (dir) => {
        files.add(rel(path.join(dir, 'package.json')));
        const top = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile());
        const lic = top.filter((f) => LICENSE.test(f));
        for (const f of lic.length ? lic : top.filter((f) => /^readme/i.test(f))) files.add(rel(path.join(dir, f)));
    };
    function runtime(dir) {
        licenses(dir);
        const pj = json(path.join(dir, 'package.json'));
        const esm = pj.type === 'module';
        const walk = (d) => {
            for (const e of fs.readdirSync(d, { withFileTypes: true })) {
                const p = path.join(d, e.name);
                if (e.isDirectory()) { if (!/^(node_modules|\.github|test|tests|__tests__)$/.test(e.name)) walk(p); continue; }
                if (!e.isFile()) continue;
                if (LICENSE.test(e.name)) { files.add(rel(p)); continue; }
                if (NOT_RUNTIME.test(e.name)) continue;
                // An .mjs file next to a .js or .cjs build of the same module is never loaded by require().
                if (!esm && e.name.endsWith('.mjs')) {
                    const stem = p.slice(0, -4);
                    if (fs.existsSync(stem + '.js') || fs.existsSync(stem + '.cjs')) continue;
                }
                files.add(rel(p));
            }
        };
        walk(dir);
    }

    const sdk = path.join(NM, '@anthropic-ai', 'sdk');
    if (!fs.existsSync(path.join(sdk, 'package.json'))) missing.push('@anthropic-ai/sdk');
    else for (const d of closure(sdk)) runtime(d);

    const math = path.join(NM, 'mathjs');
    if (!fs.existsSync(path.join(math, 'package.json'))) missing.push('mathjs');
    else {
        need(path.join(math, 'lib', 'browser', 'math.js'));
        need(path.join(math, 'lib', 'browser', 'math.js.LICENSE.txt'));
        for (const d of closure(math)) licenses(d);
    }

    if (withKatex) {
        const kx = path.join(NM, 'katex');
        need(path.join(kx, 'package.json'));
        need(path.join(kx, 'LICENSE'));
        for (const f of ['katex.min.js', 'katex.min.css']) need(path.join(kx, 'dist', f));
        const fonts = path.join(kx, 'dist', 'fonts');
        const woff2 = fs.existsSync(fonts) ? fs.readdirSync(fonts).filter((f) => f.endsWith('.woff2')) : [];
        if (!woff2.length) missing.push('katex/dist/fonts/*.woff2');
        for (const f of woff2) files.add(rel(path.join(fonts, f)));
    }
    return { files: [...files].sort(), missing };
}
function copyVendor(NM, dest, withKatex) {
    const { files, missing } = vendorFiles(NM, withKatex);
    if (missing.length) done(false, 'Dependencies missing (' + missing.slice(0, 4).join(', ') + '). Use a release download, or run `npm ci` in vendor/ first.');
    let bytes = 0;
    for (const f of files) {
        const to = path.join(dest, ...f.split('/'));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(path.join(NM, ...f.split('/')), to);
        bytes += fs.statSync(to).size;
    }
    return { count: files.length, bytes };
}

if (cmd === 'vendor') {
    const out = a3 && path.resolve(a3);
    if (!appDir || !out || !fs.existsSync(appDir)) done(false, 'usage: patch.js vendor <node_modules dir> <out dir>');
    const r = copyVendor(path.resolve(appDir), out, true);
    done(true, `vendor: ${r.count} files, ${(r.bytes / 1048576).toFixed(1)} MB`, r);
}

if (!cmd || !appDir) done(false, 'usage: patch.js apply|restore|status <resources/app dir> [geosmart dir] [result.json]');
if (!fs.existsSync(path.join(appDir, 'main.js')) || !fs.existsSync(path.join(appDir, 'html', 'classic.html'))) {
    done(false, `Not a GeoGebra Classic 6 app folder: ${appDir}`);
}

if (cmd === 'status') done(true, isPatched() ? 'patched' : 'not patched', { patched: isPatched() });

if (cmd === 'restore') {
    if (!fs.existsSync(path.join(BACKUP, 'main.js'))) done(false, 'No backup found, nothing to restore.');
    fs.copyFileSync(path.join(BACKUP, 'main.js'), path.join(appDir, 'main.js'));
    fs.copyFileSync(path.join(BACKUP, 'preload.js'), path.join(appDir, 'preload.js'));
    for (const f of htmlFiles(path.join(BACKUP, 'html'))) fs.copyFileSync(path.join(BACKUP, 'html', f), path.join(appDir, 'html', f));
    for (const d of [path.join(appDir, 'geosmart'), path.join(appDir, 'html', 'geosmart'), BACKUP]) fs.rmSync(d, { recursive: true, force: true });
    done(true, 'Restored the original GeoGebra files.');
}

if (cmd !== 'apply') done(false, 'unknown command ' + cmd);
const SRC = a3 && path.resolve(a3);
if (!SRC || !fs.existsSync(path.join(SRC, 'src', 'geosmart', 'main-geosmart.js'))) done(false, 'GeoSmart folder not found: ' + a3);
const NM = path.join(SRC, 'vendor', 'node_modules');
{
    const { missing } = vendorFiles(NM, true);
    if (missing.length) done(false, 'Dependencies missing (' + missing.slice(0, 4).join(', ') + '). Use a release download, or run `npm ci` in vendor/ first.');
}

// 1. Snapshot pristine files (fresh install or after a GeoGebra update).
if (!isPatched()) {
    fs.rmSync(BACKUP, { recursive: true, force: true });
    fs.mkdirSync(path.join(BACKUP, 'html'), { recursive: true });
    fs.copyFileSync(path.join(appDir, 'main.js'), path.join(BACKUP, 'main.js'));
    fs.copyFileSync(path.join(appDir, 'preload.js'), path.join(BACKUP, 'preload.js'));
    for (const f of htmlFiles(path.join(appDir, 'html'))) fs.copyFileSync(path.join(appDir, 'html', f), path.join(BACKUP, 'html', f));
    fs.writeFileSync(path.join(BACKUP, 'SAVED.json'), JSON.stringify({ saved: new Date().toISOString() }));
}
if (!fs.existsSync(path.join(BACKUP, 'main.js'))) done(false, 'Backup missing. Reinstall GeoGebra, then patch again.');

// 2. main.js: exact hooks on the pristine copy; stop if GeoGebra changed them.
let s = read(path.join(BACKUP, 'main.js'));
function rep(a, b) {
    const n = s.split(a).length - 1;
    if (n !== 1) done(false, 'GeoGebra changed its main.js; this GeoSmart version cannot hook into it (' + a.slice(0, 50) + ').');
    s = s.replace(a, b);
}
rep("const fs = require('fs');", "const fs = require('fs');\nconst GS = require('./geosmart/main-geosmart.js');");
rep('webPreferences: {\n            nodeIntegration: false,', 'webPreferences: {\n            backgroundThrottling: !GS.headless,\n            nodeIntegration: false,');
rep('win = new BrowserWindow(pref);', 'win = new BrowserWindow(pref);\n    GS.attach(win);');
rep('        pref.show = true;\n        win.show();', '        pref.show = true;\n        if (!GS.headless) win.show();');
{
    const a = s.indexOf('        Menu.setApplicationMenu(Menu.buildFromTemplate([');
    const b = a < 0 ? -1 : s.indexOf('        ));\n', a);
    if (a < 0 || b < 0) done(false, 'GeoGebra changed its main.js menu; cannot hook into it.');
    s = s.slice(0, a) + '        Menu.setApplicationMenu(GS.buildMenu());\n' + s.slice(b + '        ));\n'.length);
}
fs.writeFileSync(path.join(appDir, 'main.js'), s);

// 3. preload.js: GeoGebra's own bridge plus ours.
fs.writeFileSync(path.join(appDir, 'preload.js'), read(path.join(BACKUP, 'preload.js')) + '\n\n' + read(path.join(SRC, 'src', 'preload-addon.js')));

// 4. Code: main-process module + runtime deps, page UI + KaTeX.
const G = path.join(appDir, 'geosmart');
const H = path.join(appDir, 'html', 'geosmart');
fs.rmSync(G, { recursive: true, force: true });
fs.rmSync(H, { recursive: true, force: true });
fs.mkdirSync(G, { recursive: true });
for (const f of fs.readdirSync(path.join(SRC, 'src', 'geosmart'))) fs.cpSync(path.join(SRC, 'src', 'geosmart', f), path.join(G, f), { recursive: true });
// GeoSmart's own version (the app's version is GeoGebra's), shown in AI Settings.
{
    let v = 'dev';
    try { v = JSON.parse(read(path.join(SRC, 'vendor', 'package.json'))).version || v; } catch (e) { /* keep dev */ }
    fs.writeFileSync(path.join(G, 'version.json'), JSON.stringify({ version: v }));
}
copyVendor(NM, path.join(G, 'vendor', 'node_modules'), false);
fs.cpSync(path.join(SRC, 'src', 'renderer'), H, { recursive: true });
const KX = path.join(NM, 'katex');
fs.copyFileSync(path.join(KX, 'dist', 'katex.min.js'), path.join(H, 'katex.min.js'));
fs.copyFileSync(path.join(KX, 'dist', 'katex.min.css'), path.join(H, 'katex.min.css'));
fs.copyFileSync(path.join(KX, 'LICENSE'), path.join(H, 'katex-LICENSE.txt'));
fs.mkdirSync(path.join(H, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(path.join(KX, 'dist', 'fonts'))) {
    if (f.endsWith('.woff2')) fs.copyFileSync(path.join(KX, 'dist', 'fonts', f), path.join(H, 'fonts', f));
}

// 5. Load the UI in every page, from the pristine HTML each time.
const TAG = '<link rel="stylesheet" href="geosmart/katex.min.css"><link rel="stylesheet" href="geosmart/geosmart.css"><link rel="stylesheet" href="geosmart/geosmart-ext.css">'
    + '<script src="geosmart/katex.min.js" defer></script><script src="geosmart/geosmart-ext.js" defer></script><script src="geosmart/geosmart.js" defer></script>\n</head>';
for (const f of htmlFiles(path.join(BACKUP, 'html'))) {
    const html = fs.readFileSync(path.join(BACKUP, 'html', f), 'utf8');
    if (!html.includes('</head>')) continue;
    fs.writeFileSync(path.join(appDir, 'html', f), html.replace('</head>', TAG));
}

done(true, `GeoSmart patched into ${appDir}.`, { patched: true });
