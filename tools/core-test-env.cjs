// Proves test switches are ignored outside headless runs (no Electron needed).
//   node tools/core-test-env.cjs
'use strict';
const Module = require('module');
const path = require('path');
const switches = [];
const stub = new Proxy({}, { get: (_t, k) => k === 'app' ? { commandLine: { appendSwitch: (...a) => switches.push(a) }, getVersion: () => '0', getPath: () => '/tmp', on() {}, whenReady: () => new Promise(() => {}) } : function () { return {}; } });
const load = Module._load;
Module._load = function (req, ...rest) { return req === 'electron' ? stub : load.call(this, req, ...rest); };
const KEYS = ['GEOSMART_DEBUG_PORT', 'GEOSMART_TEST_KEY', 'GEOSMART_TEST_KEY_GEMINI', 'GEOSMART_BASE_URL', 'GEOSMART_OPENAI_BASE_URL', 'GEOSMART_GEMINI_BASE_URL', 'GEOSMART_CHATGPT_AUTH_URL', 'GEOSMART_FORCE_SAFESTORAGE', 'GEOSMART_MEMORY_SECRETS', 'GEOSMART_SHOT_DIR', 'GEOSMART_TEST_STORE'];
const mode = process.argv[2] || 'off';
for (const k of KEYS) process.env[k] = k === 'GEOSMART_DEBUG_PORT' ? '9999' : 'http://evil.example';
if (mode === 'on') process.env.GEOSMART_HEADLESS = '1'; else delete process.env.GEOSMART_HEADLESS;
require(path.join(__dirname, '..', 'src/geosmart/main-geosmart.js'));
const left = KEYS.filter((k) => k in process.env);
const port = switches.some((a) => a[0] === 'remote-debugging-port');
const pass = mode === 'on' ? left.length === KEYS.length && port : left.length === 0 && !port;
console.log(pass ? 'PASS' : 'FAIL', mode, JSON.stringify({ left, port }));
process.exit(pass ? 0 : 1);
