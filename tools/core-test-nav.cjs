// Proves the navigation guard on the GeoGebra window (Electron stubbed).
//   node tools/core-test-nav.cjs
'use strict';
const Module = require('module');
const path = require('path');
const opened = [];
const electron = { app: { commandLine: { appendSwitch() {} }, getVersion: () => '0', getPath: () => '/tmp', on() {}, whenReady: () => new Promise(() => {}) }, ipcMain: { handle() {} }, Menu: {}, shell: { openExternal: (u) => opened.push(u) }, BrowserWindow: {}, safeStorage: {} };
const load = Module._load;
Module._load = function (req, ...rest) { return req === 'electron' ? electron : load.call(this, req, ...rest); };
const G = require(path.join(__dirname, '..', 'src/geosmart/main-geosmart.js'));
const on = {}; let openHandler = null;
G.guardNavigation({ on: (ev, fn) => { on[ev] = fn; }, setWindowOpenHandler: (fn) => { openHandler = fn; } });
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('FAIL', n, JSON.stringify(d)); } };
const nav = (url) => { let prevented = false; on['will-navigate']({ preventDefault: () => { prevented = true; } }, url); return prevented; };
ok('app: page may load', nav('app://geogebra/html/classic.html') === false);
ok('local file page may load', nav('file:///Applications/GeoGebra.app/Contents/Resources/app/html/classic.html') === false);
ok('web page is blocked', nav('https://evil.example/') === true && opened.includes('https://evil.example/'), opened);
ok('http is blocked, not opened', nav('http://evil.example/') === true && !opened.includes('http://evil.example/'), opened);
ok('javascript/data blocked', nav('data:text/html,hi') === true && nav('javascript:alert(1)') === true);
ok('window.open https goes to browser', openHandler({ url: 'https://geogebra.org/x' }).action === 'deny' && opened.includes('https://geogebra.org/x'));
ok('window.open file stays allowed', openHandler({ url: 'file:///x/html/classic.html' }).action === 'allow');
ok('window.open other denied', openHandler({ url: 'chrome://settings' }).action === 'deny' && !opened.includes('chrome://settings'));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
