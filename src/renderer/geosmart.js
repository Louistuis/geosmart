/* GeoSmart: the AI layer inside GeoGebra Classic 6 (renderer side).
 * - Adds a few AI items to GeoGebra's own right-click menus.
 * - Side panel (Cmd/Ctrl+J), command palette (Cmd/Ctrl+K), settings (Cmd/Ctrl+,).
 * - Shows a run as it happens: plan, steps, questions, answer, changes.
 * - Executes the agent's tools against window.ggbApplet.
 */
(function () {
    'use strict';
    const host = window.geosmartHost;
    if (!host || window.GeoSmart) return;

    // ---------- small helpers ----------
    const $ = (sel, root) => (root || document).querySelector(sel);
    const h = (tag, attrs, ...kids) => {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (k === 'class') el.className = v;
            else if (k === 'html') el.innerHTML = v;
            else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
            else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
        }
        for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
        return el;
    };
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const api = () => window.ggbApplet;
    const ready = () => !!(api() && api().getXML && api().evalCommandGetLabels);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    // Icons: 24 grid, 1.8 stroke, round caps, currentColor.
    const S = (body, extra, width) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width || 1.8}" stroke-linecap="round" stroke-linejoin="round"${extra || ''}>${body}</svg>`;
    const ICON = {
        spark: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.5l1.9 5.6a3 3 0 0 0 1.9 1.9l5.7 1.9-5.7 1.9a3 3 0 0 0-1.9 1.9L12 21.5l-1.9-5.8a3 3 0 0 0-1.9-1.9L2.5 11.9l5.7-1.9a3 3 0 0 0 1.9-1.9z" fill="currentColor"/><path d="M19 2l.6 1.7 1.7.6-1.7.6L19 6.6l-.6-1.7-1.7-.6 1.7-.6z" fill="currentColor" opacity=".7"/></svg>',
        send: '<svg viewBox="0 0 24 24"><path d="M12 19V5m0 0l-6 6m6-6l6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>',
        close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
        plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        image: S('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.6-4.6a1.5 1.5 0 0 0-2.1 0L5.5 19.2"/>'),
        undo: S('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', '', 2),
        check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        warn: '<svg viewBox="0 0 24 24"><path d="M12 8v5m0 3.5v.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="9.2" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
        explain: S('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.6M12 16.8v.1"/>'),
        analyse: S('<path d="M3 20h18M5 16l4-6 4 3 6-9"/>'),
        draw: S('<path d="M4 20l4-1 10.5-10.5a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 6.5l3 3"/>'),
        caret: '<svg class="gs-caret" viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        chevron: '<svg viewBox="0 0 12 12"><path d="M4.5 3l3 3-3 3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        enter: S('<path d="M20 5v7a3 3 0 0 1-3 3H5"/><path d="M9 11l-4 4 4 4"/>', ' class="gs-enter"'),
        // one per tool kind
        read: S('<path d="M5 7h14M5 12h14M5 17h9"/>'),
        look: S('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>'),
        compute: S('<path d="M3 13h3l3 6 4-14h8"/>'),
        plan: S('<path d="M11 6h9M11 12h9M11 18h9"/><path d="M3.5 6.2l1.4 1.4 2.6-2.8M3.5 12.2l1.4 1.4 2.6-2.8M3.5 18.2l1.4 1.4 2.6-2.8"/>'),
        askq: S('<path d="M20 12a8 8 0 0 1-11.8 7L4 20l1-4.2A8 8 0 1 1 20 12z"/><path d="M9.8 9.7a2.3 2.3 0 1 1 3.3 2.1c-.6.3-1 .8-1 1.4M12.1 16.2v.1"/>'),
        tool: S('<circle cx="12" cy="12" r="3.2"/>'),
        // misc
        copy: S('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
        retry: S('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/>'),
        tex: S('<path d="M18 5H7l6 7-6 7h11"/>'),
        back: S('<path d="M14.5 5.5L8 12l6.5 6.5"/>', '', 2),
        down: S('<path d="M12 5v14m0 0l-6-6m6 6l6-6"/>', '', 2),
        panel: S('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M14.5 5v14"/>'),
        theme: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>'),
        mouse: S('<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 3v7M12 10h5.5"/>'),
        key: S('<rect x="3" y="6.5" width="18" height="11" rx="2.5"/><path d="M7 10.5h.1M11 10.5h.1M15 10.5h.1M8 14h8"/>'),
        shape: S('<path d="M12 4.5L20.5 19h-17z"/>'),
        answer: S('<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8L16 9.6"/>'),
        chatgpt: '<svg viewBox="0 0 21 21" fill="none" aria-hidden="true"><path d="M11.8102 19.1625C11.2327 19.1625 10.6841 19.0528 10.1643 18.8334C9.64459 18.6139 9.18259 18.3078 8.77834 17.9151C8.33944 18.0653 7.88322 18.1404 7.40967 18.1404C6.63582 18.1404 5.91972 17.9498 5.26137 17.5686C4.60302 17.1875 4.07172 16.6677 3.66747 16.0094C3.27477 15.351 3.07842 14.6176 3.07842 13.8091C3.07842 13.4742 3.12462 13.1103 3.21702 12.7176C2.75502 12.2903 2.39697 11.7994 2.14287 11.245C1.88877 10.679 1.76172 10.09 1.76172 9.47785C1.76172 8.85415 1.89454 8.25355 2.16019 7.67605C2.42584 7.09855 2.79544 6.6019 3.26899 6.1861C3.75409 5.75875 4.31427 5.46422 4.94952 5.30252C5.07657 4.64417 5.34222 4.05512 5.74647 3.53537C6.16227 3.00407 6.67047 2.58827 7.27107 2.28797C7.87167 1.98767 8.51269 1.83752 9.19414 1.83752C9.77164 1.83752 10.3203 1.94725 10.84 2.1667C11.3598 2.38615 11.8218 2.69222 12.226 3.08492C12.6649 2.93477 13.1211 2.8597 13.5947 2.8597C14.3685 2.8597 15.0846 3.05027 15.743 3.43142C16.4013 3.81257 16.9269 4.33232 17.3196 4.99067C17.7238 5.64902 17.9259 6.38245 17.9259 7.19095C17.9259 7.5259 17.8797 7.88973 17.7873 8.28242C18.2493 8.70977 18.6074 9.20643 18.8615 9.77238C19.1156 10.3268 19.2426 10.91 19.2426 11.5222C19.2426 12.1459 19.1098 12.7465 18.8442 13.324C18.5785 13.9015 18.2031 14.4039 17.718 14.8313C17.2445 15.2471 16.6901 15.5358 16.0548 15.6975C15.9278 16.3559 15.6564 16.9449 15.2406 17.4647C14.8363 17.996 14.3339 18.4118 13.7333 18.7121C13.1327 19.0124 12.4917 19.1625 11.8102 19.1625ZM7.53094 16.9969C8.10844 16.9969 8.61087 16.8756 9.03822 16.6331L12.2953 14.762C12.4108 14.6811 12.4686 14.5714 12.4686 14.4328V12.9429L8.27592 15.351C8.02182 15.5012 7.76772 15.5012 7.51362 15.351L4.23919 13.4626C4.23919 13.4973 4.23342 13.5377 4.22187 13.5839C4.22187 13.6301 4.22187 13.6994 4.22187 13.7918C4.22187 14.3808 4.36047 14.9237 4.63767 15.4203C4.92642 15.9054 5.32489 16.2866 5.83309 16.5638C6.34129 16.8525 6.90724 16.9969 7.53094 16.9969ZM7.70419 14.1729C7.77349 14.2076 7.83702 14.2249 7.89477 14.2249C7.95252 14.2249 8.01027 14.2076 8.06802 14.1729L9.36739 13.4279L5.19207 11.0024C4.93797 10.8523 4.81092 10.6271 4.81092 10.3268V6.56725C4.23342 6.82135 3.77142 7.21405 3.42492 7.74535C3.07842 8.2651 2.90517 8.8426 2.90517 9.47785C2.90517 10.0438 3.04954 10.5866 3.33829 11.1064C3.62704 11.6261 4.00242 12.0189 4.46442 12.2845L7.70419 14.1729ZM11.8102 18.0191C12.4224 18.0191 12.9768 17.8805 13.4734 17.6033C13.9701 17.3261 14.3628 16.9449 14.6515 16.4598C14.9403 15.9747 15.0846 15.4319 15.0846 14.8313V11.0891C15.0846 10.9505 15.0269 10.8465 14.9114 10.7772L13.5947 10.0149V14.8486C13.5947 15.1489 13.4676 15.3741 13.2135 15.5243L9.93912 17.4127C10.5051 17.817 11.1288 18.0191 11.8102 18.0191ZM12.4686 11.6781V9.32192L10.5108 8.21312L8.53579 9.32192V11.6781L10.5108 12.7869L12.4686 11.6781ZM7.40967 6.15145C7.40967 5.85115 7.53672 5.62592 7.79082 5.47577L11.0652 3.58735C10.4993 3.1831 9.87559 2.98097 9.19414 2.98097C8.58199 2.98097 8.02759 3.11957 7.53094 3.39677C7.03429 3.67397 6.64159 4.05512 6.35284 4.54022C6.07564 5.02532 5.93704 5.56817 5.93704 6.16878V9.89365C5.93704 10.0323 5.99479 10.142 6.11029 10.2228L7.40967 10.9851V6.15145ZM16.2108 14.4328C16.7883 14.1787 17.2445 13.786 17.5794 13.2547C17.9259 12.7234 18.0992 12.1459 18.0992 11.5222C18.0992 10.9562 17.9548 10.4134 17.6661 9.89365C17.3773 9.3739 17.0019 8.9812 16.5399 8.71555L13.3002 6.84445C13.2309 6.79825 13.1673 6.78092 13.1096 6.79248C13.0518 6.79248 12.9941 6.8098 12.9363 6.84445L11.637 7.5721L15.8296 10.0149C15.9567 10.0842 16.0491 10.1766 16.1068 10.2921C16.1761 10.3961 16.2108 10.5231 16.2108 10.6733V14.4328ZM12.7284 5.6317C12.9825 5.47 13.2366 5.47 13.4907 5.6317L16.7825 7.55477C16.7825 7.47393 16.7825 7.36997 16.7825 7.24292C16.7825 6.68852 16.6439 6.163 16.3667 5.66635C16.101 5.15815 15.7141 4.7539 15.2059 4.4536C14.7093 4.1533 14.1318 4.00315 13.4734 4.00315C12.8959 4.00315 12.3935 4.12442 11.9661 4.36697L8.70904 6.23808C8.59354 6.31892 8.53579 6.42865 8.53579 6.56725V8.0572L12.7284 5.6317Z" fill="currentColor"/></svg>',
    };
    const svgImg = (svg, color) => 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" style="color:${color}" `));

    // ---------- platform ----------
    // let, not const: the test hook can switch them to check the other platform's labels.
    let IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
    let MOD = IS_MAC ? '⌘' : 'Ctrl+';
    let SHIFT_MOD = IS_MAC ? '⇧⌘' : 'Ctrl+Shift+';
    const modKey = (e) => (IS_MAC ? e.metaKey : e.ctrlKey);

    // ---------- language ----------
    const LANG = (new URLSearchParams(location.search).get('lang') || navigator.language || 'en').replace('_', '-');
    const NB = /^(nb|nn|no)\b/i.test(LANG);
    const STR = {
        en: {
            // GeoGebra's right-click menus
            explain: (o) => `Explain ${o} with AI`, analyse: (o) => `Analyse ${o} with AI`, build: (o) => `Build from ${o} with AI`,
            work: (o) => `Work with ${o} using AI`, draw: 'Draw here with AI…', ask: 'Ask AI…', about: 'About ',
            thePoint: (x, y) => `the point (${x}, ${y})`,
            pExplain: (o) => `Explain ${o}: what it is, how it is defined and what it shows.`,
            pAnalyse: (o) => `Analyse ${o}: key features (zeros, extrema, intercepts, asymptotes or centre and radius, as relevant). Mark the important points on the graph.`,
            pBuild: (o) => `Suggest a few useful constructions starting from point ${o} and build the one that fits the rest of my construction best.`,
            pWork: (o) => `Use ${o} to work out anything interesting or required here, showing the steps.`,
            pExplainAll: 'Explain my construction step by step: what each object is and how they relate.',
            pCheck: 'Check my construction and any calculations for mistakes. Point out anything wrong or suspicious and how to fix it. Do not change anything unless it is clearly broken.',
            // panel
            panelLabel: 'GeoSmart, AI assistant', placeholder: 'Ask GeoSmart…', answerPh: 'Type your answer…',
            greet: 'What should we work on?', greetSub: 'GeoSmart is an AI that works inside your GeoGebra. It can draw, solve, check and explain.',
            examples: 'Try one of these',
            ex: [
                ['draw', 'Draw', 'Draw f(x) = x³ − 3x and mark its extrema'],
                ['explain', 'Explain', 'Explain my construction step by step'],
                ['build', 'Build', 'Make a slider that rotates a triangle'],
                ['check', 'Check', 'Check my work for mistakes'],
                ['solve', 'Solve', 'Find the tangents to y = x² that pass through (1, −3)'],
                ['hard', 'Hard problem', 'A 100 m fence along a river: which rectangle has the largest area? Show it with a slider and prove it.'],
            ],
            tipRight: 'Right-click anything in GeoGebra to ask about it.', tipQuick: 'asks from anywhere.',
            whatCan: 'What can it do?',
            setupTitle: 'Connect an AI to start', setupSub: 'Sign in with your ChatGPT plan, or add an API key for Claude, OpenAI or Gemini.', setupSubKeys: 'Add your own API key. It stays on this computer.', setupBtn: 'Set up',
            newChat: 'New chat', settingsT: 'Settings', close: 'Close', help: 'What can it do?', resize: 'Resize the panel', quickT: 'Ask or run a command',
            send: 'Send', stop: 'Stop', jump: 'Jump to latest',
            attach: 'Add image', attachT: 'Add an image. You can also paste or drop one.', removeImg: 'Remove image', dropHere: 'Drop images here',
            imgMax: (n) => `Up to ${n} images per message.`, imgBad: 'GeoSmart could not read that image.', imgOnly: 'Images cannot be sent as an answer.', imgAlt: (i) => `Image ${i}`,
            editsOn: 'Can edit', editsOff: 'Read only',
            editsOnTitle: 'The AI may change your construction. Click to make it read only.',
            editsOffTitle: 'The AI can only read and explain. Click to allow changes.',
            modelTitle: 'Model and effort', planTitle: 'Using your ChatGPT plan', allSettings: 'All settings…', effort: 'Effort', addKey: 'Add key', signInT: 'Sign in',
            // a run
            working: 'Working', thinking: 'Thinking', reasoning: 'Reasoning', noSummary: '_No summary._', waiting: 'Waiting for your answer',
            steps: (n) => (n === 1 ? '1 step' : `${n} steps`), failed: (n) => `${n} failed`, showSteps: 'Show steps', hideSteps: 'Hide steps', earlier: (n) => (n === 1 ? '1 earlier step' : `${n} earlier steps`),
            step: (n) => `step ${n}`, stepOf: (n, m) => `step ${n} of ${m}`, secs: (s) => `${s} s`,
            plan: 'Plan', planCount: (d, n) => `${d} of ${n}`, planDone: (n) => `${n} of ${n} done`, show: 'Show', hide: 'Hide',
            askTitle: 'Question for you', skip: 'Skip', skipped: 'Skipped', notAnswered: 'Not answered', orType: 'Or type your own answer below.', typeBelow: 'Type your answer below.',
            planState: { done: 'Done: ', active: 'Now: ', pending: 'To do: ' }, failedSr: 'Failed: ',
            retryWhy: { rate: (p) => `${p} is limiting requests`, busy: (p) => `${p} is busy`, server: (p) => `${p} had a server error`, network: (p) => `Lost the connection to ${p}`, other: (p) => `${p} did not answer` },
            retrying: 'trying again', retryMeta: (s, a, m) => (s > 0 ? `in ${s} s · ${a} of ${m}` : `${a} of ${m}`), theAI: 'The AI',
            busyRefused: 'The last answer is still stopping. Try again in a moment.',
            result: 'Answer', copy: 'Copy', copied: 'Copied', checked: 'Checked', checkFailed: 'Check did not pass',
            changed: 'Changed your construction', added: (n) => (n === 1 ? '1 new object' : `${n} new objects`), removed: (n) => `${n} removed`,
            undo: 'Undo', undone: 'Undone', undoTitle: 'Undo everything this reply changed',
            stopped: 'Stopped.', needKey: (p) => `Add your ${p} API key to start.`, needSignIn: (p) => `Sign in with ${p} to start.`, openSettings: 'Open Settings',
            usageTitle: 'Tokens used (in, with cached / out)', usage: (i, o) => `${i} in · ${o} out`,
            tool: {
                get_construction: 'Read the construction', inspect_object: 'Inspected', cas: 'Calculated', look: 'Looked at the drawing',
                run_commands: 'Ran', style_object: 'Styled', delete_objects: 'Deleted', set_view: 'Moved the view',
                ggb_api: 'Used GeoGebra', get_xml: 'Read the file', set_xml: 'Changed the file', list_api: 'Listed what GeoGebra can do',
            },
            wholeFile: 'whole file', replaceAll: 'replace all', merge: 'merge',
            // what it can do
            capTitle: 'What GeoSmart can do', capIntro: 'It works in your GeoGebra file with the tools below. You see every step it takes.',
            capKinds: {
                read: ['Read', 'Reads your objects, values and definitions.'],
                look: ['Look', 'Looks at the drawing, like you do.'],
                compute: ['Calculate', 'Solves and simplifies exactly with GeoGebra CAS.'],
                edit: ['Draw and change', 'Creates, styles, moves and deletes objects.'],
                plan: ['Plan', 'Splits a big task into steps and ticks them off.'],
                ask: ['Ask you', 'Asks when something is unclear, then carries on.'],
                tool: ['More', 'Other tools.'],
            },
            capBuiltin: {
                read: ['Objects and values', 'Definitions', 'The file itself'], look: ['Graphics view'], compute: ['CAS'],
                edit: ['GeoGebra commands', 'Colours and styles', 'View and zoom', 'Delete', 'Everything in GeoGebra'],
            },
            capOff: 'Off', capTurnOn: 'Turn on', capUndo: 'Every change can be undone with one click.',
            capWays: 'Ways to ask', wAsk: 'Ask or run a command', wPanel: 'Show or hide this panel', wNew: 'New chat', wSettings: 'Settings', wStop: 'Stop the AI', wRight: 'Right-click an object or the drawing', wRightKey: 'Right-click',
            capAbout: (v) => `GeoSmart ${v}. An unofficial add-on, not made by GeoGebra.`, back: 'Back',
            // command palette
            quick: 'Ask, or type a command…', qSuggest: 'Suggestions', qCommands: 'Commands', qAskTag: 'Ask AI', qEnter: 'Choose', qMove: 'Move', qClose: 'Close',
            qExplain: (o) => `Explain ${o}`, qAnalyse: (o) => `Analyse ${o}`, qWork: (o) => `Work with ${o}`, qExplainAll: 'Explain my construction', qCheck: 'Check my work',
            cPanel: 'Show or hide the panel', cAllow: 'Allow changes to my construction', cReadOnly: 'Make the AI read only', cDark: 'Dark appearance', cLight: 'Light appearance', cCopyChat: 'Copy whole chat',
            // message menu and editing
            copySel: 'Copy selection', copyTex: 'Copy LaTeX', copyCode: 'Copy code', runGgb: 'Run in GeoGebra', copyMsg: 'Copy message', editMsg: 'Edit message',
            copyReply: 'Copy reply', copyMd: 'Copy as Markdown', copyAnswer: 'Copy answer', editQ: 'Edit question', retry: 'Try again',
            editHint: 'Replies after this are replaced', cancel: 'Cancel', edited: 'Edited', texCopied: 'LaTeX copied', texTitle: 'Click to copy LaTeX',
            done: 'Done', ranN: (n) => `Ran ${n} commands`, failedN: (f, n) => `${f} of ${n} did not work`, code: 'Code', you: 'You', remove: 'Remove',
            // settings
            sTitle: 'Settings', sProvider: 'Which AI', sProviderHelp: 'Pick the AI that answers.', sSwitch: 'Switching starts a new chat.',
            provName: { anthropic: 'Claude', chatgpt: 'ChatGPT', openai: 'OpenAI', gemini: 'Gemini' }, provPop: { anthropic: 'Claude', chatgpt: 'ChatGPT plan', openai: 'OpenAI', gemini: 'Gemini' },
            provSub: { anthropic: 'API key', chatgpt: 'Your plan, no key', openai: 'API key', gemini: 'API key' },
            ready: 'Ready', notSet: 'Not set up',
            sConnect: (p) => `Connect ${p}`, sKey: (p) => `${p} API key`, keyPh: 'API key', keySavedPh: (hint) => `Saved (${hint}). Paste a new key to replace it.`,
            keySaved: (store, hint) => `Key saved in ${store} (${hint}).`, keyNone: (p) => `No key yet. GeoSmart uses your own ${p} API key.`,
            keyTesting: 'Testing saved key…', keyChecking: 'Checking key…', savedDot: 'Saved.', save: 'Save', test: 'Test',
            keyGet: 'Get a key at ', keyStored: (store, p) => `. It is stored in ${store} and only sent to ${p}.`, removeKey: 'Remove saved key',
            cgBtn: 'Continue with ChatGPT', cgWaiting: 'Waiting for your browser…', cgFinish: 'Finish signing in in your browser, then come back here.', cgFailed: 'Sign-in failed.', cgCancel: 'Cancel',
            cgStuck: 'Still waiting. If ChatGPT says a permission is unavailable, your ChatGPT plan cannot be used in other apps (Free plans cannot). Press Cancel and use an API key instead.',
            signOut: 'Sign out', manage: 'Manage usage', cgHelp: 'Sign-in happens on openai.com. GeoSmart never sees your password.', checking: 'Checking…', readyDot: 'Ready.', notAvail: 'Not available.',
            sModel: 'Model', sModelHelp: 'The version of the AI. If you are unsure, keep the first one.',
            sEffort: 'Effort', sEffortHelp: 'How long it thinks before it answers.',
            effortSeg: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max' },
            effortName: { none: 'Fast', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' },
            effortHelp: {
                low: 'Fastest and cheapest. Good for quick drawings and simple questions.',
                medium: 'Balanced. A good default for most homework and constructions.',
                high: 'Thinks longer. Better for proofs, tricky geometry and multi-step builds.',
                xhigh: 'Extra careful. For hard problems where accuracy matters most.',
                max: 'No limit on effort. Slowest and most expensive.',
            },
            sAllow: 'What it may do', allowEdits: 'Let the AI change my construction', allowEditsSub: 'Off means it can read, look and explain, but never changes your drawing.',
            showThinking: 'Show how it reasoned', showThinkingSub: 'A short summary you can open above each answer.',
            sLook: 'Appearance', auto: 'Auto', autoSub: 'Follows your system', light: 'Light', dark: 'Dark',
        },
        nb: {
            explain: (o) => `Forklar ${o} med KI`, analyse: (o) => `Analyser ${o} med KI`, build: (o) => `Bygg videre fra ${o} med KI`,
            work: (o) => `Bruk ${o} med KI`, draw: 'Tegn her med KI…', ask: 'Spør KI…', about: 'Om ',
            thePoint: (x, y) => `punktet (${x}, ${y})`,
            pExplain: (o) => `Forklar ${o}: hva det er, hvordan det er definert og hva det viser.`,
            pAnalyse: (o) => `Analyser ${o}: viktige egenskaper (nullpunkter, ekstremalpunkter, skjæringspunkter, asymptoter eller sentrum og radius, det som er relevant). Marker de viktige punktene i grafikkfeltet.`,
            pBuild: (o) => `Foreslå noen nyttige konstruksjoner med utgangspunkt i punktet ${o}, og lag den som passer best med resten av konstruksjonen min.`,
            pWork: (o) => `Bruk ${o} til å finne ut det som er interessant eller nødvendig her, og vis stegene.`,
            pExplainAll: 'Forklar konstruksjonen min steg for steg: hva hvert objekt er og hvordan de henger sammen.',
            pCheck: 'Sjekk konstruksjonen og eventuelle utregninger for feil. Pek ut det som er galt eller mistenkelig og hvordan det kan rettes. Ikke endre noe med mindre det åpenbart er feil.',
            panelLabel: 'GeoSmart, KI-assistent', placeholder: 'Spør GeoSmart…', answerPh: 'Skriv svaret ditt…',
            greet: 'Hva skal vi jobbe med?', greetSub: 'GeoSmart er en KI som jobber inne i GeoGebra. Den kan tegne, løse, sjekke og forklare.',
            examples: 'Prøv en av disse',
            ex: [
                ['draw', 'Tegn', 'Tegn f(x) = x³ − 3x og marker ekstremalpunktene'],
                ['explain', 'Forklar', 'Forklar konstruksjonen min steg for steg'],
                ['build', 'Bygg', 'Lag en glider som roterer en trekant'],
                ['check', 'Sjekk', 'Sjekk arbeidet mitt for feil'],
                ['solve', 'Løs', 'Finn tangentene til y = x² som går gjennom (1, −3)'],
                ['hard', 'Vanskelig oppgave', 'Et gjerde på 100 m langs en elv: hvilket rektangel gir størst areal? Vis det med en glider og bevis det.'],
            ],
            tipRight: 'Høyreklikk hva som helst i GeoGebra for å spørre om det.', tipQuick: 'spør fra hvor som helst.',
            whatCan: 'Hva kan den gjøre?',
            setupTitle: 'Koble til en KI for å starte', setupSub: 'Logg inn med ChatGPT-abonnementet ditt, eller legg til en API-nøkkel for Claude, OpenAI eller Gemini.', setupSubKeys: 'Legg til din egen API-nøkkel. Den blir på denne maskinen.', setupBtn: 'Sett opp',
            newChat: 'Ny samtale', settingsT: 'Innstillinger', close: 'Lukk', help: 'Hva kan den gjøre?', resize: 'Endre bredden på panelet', quickT: 'Spør eller kjør en kommando',
            send: 'Send', stop: 'Stopp', jump: 'Gå til siste',
            attach: 'Legg til bilde', attachT: 'Legg til et bilde. Du kan også lime inn eller slippe et bilde her.', removeImg: 'Fjern bildet', dropHere: 'Slipp bilder her',
            imgMax: (n) => `Opptil ${n} bilder per melding.`, imgBad: 'GeoSmart klarte ikke å lese bildet.', imgOnly: 'Bilder kan ikke sendes som svar.', imgAlt: (i) => `Bilde ${i}`,
            editsOn: 'Kan endre', editsOff: 'Bare lese',
            editsOnTitle: 'KI-en kan endre konstruksjonen din. Klikk for bare lesing.',
            editsOffTitle: 'KI-en kan bare lese og forklare. Klikk for å tillate endringer.',
            modelTitle: 'Modell og innsats', planTitle: 'Bruker ChatGPT-abonnementet ditt', allSettings: 'Alle innstillinger…', effort: 'Innsats', addKey: 'Legg til nøkkel', signInT: 'Logg inn',
            working: 'Jobber', thinking: 'Tenker', reasoning: 'Resonnering', noSummary: '_Ingen oppsummering._', waiting: 'Venter på svaret ditt',
            steps: (n) => `${n} steg`, failed: (n) => `${n} feilet`, showSteps: 'Vis steg', hideSteps: 'Skjul steg', earlier: (n) => `${n} tidligere steg`,
            step: (n) => `steg ${n}`, stepOf: (n, m) => `steg ${n} av ${m}`, secs: (s) => `${s} s`,
            plan: 'Plan', planCount: (d, n) => `${d} av ${n}`, planDone: (n) => `${n} av ${n} ferdig`, show: 'Vis', hide: 'Skjul',
            askTitle: 'Spørsmål til deg', skip: 'Hopp over', skipped: 'Hoppet over', notAnswered: 'Ikke besvart', orType: 'Eller skriv ditt eget svar under.', typeBelow: 'Skriv svaret ditt under.',
            planState: { done: 'Ferdig: ', active: 'Nå: ', pending: 'Gjenstår: ' }, failedSr: 'Feilet: ',
            retryWhy: { rate: (p) => `${p} begrenser forespørslene`, busy: (p) => `${p} er opptatt`, server: (p) => `${p} hadde en serverfeil`, network: (p) => `Mistet forbindelsen til ${p}`, other: (p) => `${p} svarte ikke` },
            retrying: 'prøver igjen', retryMeta: (s, a, m) => (s > 0 ? `om ${s} s · ${a} av ${m}` : `${a} av ${m}`), theAI: 'KI-en',
            busyRefused: 'Det forrige svaret holder fortsatt på å stoppe. Prøv igjen om litt.',
            result: 'Svar', copy: 'Kopier', copied: 'Kopiert', checked: 'Sjekket', checkFailed: 'Sjekken gikk ikke gjennom',
            changed: 'Endret konstruksjonen din', added: (n) => (n === 1 ? '1 nytt objekt' : `${n} nye objekter`), removed: (n) => `${n} fjernet`,
            undo: 'Angre', undone: 'Angret', undoTitle: 'Angre alt dette svaret endret',
            stopped: 'Stoppet.', needKey: (p) => `Legg til API-nøkkelen din for ${p} for å starte.`, needSignIn: (p) => `Logg inn med ${p} for å starte.`, openSettings: 'Åpne innstillinger',
            usageTitle: 'Brukte tokens (inn, med hurtiglager / ut)', usage: (i, o) => `${i} inn · ${o} ut`,
            tool: {
                get_construction: 'Leste konstruksjonen', inspect_object: 'Undersøkte', cas: 'Regnet ut', look: 'Så på tegningen',
                run_commands: 'Kjørte', style_object: 'Endret stil på', delete_objects: 'Slettet', set_view: 'Flyttet visningen',
                ggb_api: 'Brukte GeoGebra', get_xml: 'Leste filen', set_xml: 'Endret filen', list_api: 'Listet opp det GeoGebra kan',
            },
            wholeFile: 'hele filen', replaceAll: 'erstatt alt', merge: 'flett inn',
            capTitle: 'Hva GeoSmart kan gjøre', capIntro: 'Den jobber i GeoGebra-filen din med verktøyene under. Du ser hvert steg den tar.',
            capKinds: {
                read: ['Lese', 'Leser objektene, verdiene og definisjonene dine.'],
                look: ['Se', 'Ser på tegningen, slik du gjør.'],
                compute: ['Regne', 'Løser og forenkler eksakt med GeoGebra CAS.'],
                edit: ['Tegne og endre', 'Lager, stiler, flytter og sletter objekter.'],
                plan: ['Planlegge', 'Deler en stor oppgave i steg og krysser dem av.'],
                ask: ['Spørre deg', 'Spør når noe er uklart, og fortsetter så.'],
                tool: ['Mer', 'Andre verktøy.'],
            },
            capBuiltin: {
                read: ['Objekter og verdier', 'Definisjoner', 'Selve filen'], look: ['Grafikkfeltet'], compute: ['CAS'],
                edit: ['GeoGebra-kommandoer', 'Farger og stil', 'Visning og zoom', 'Sletting', 'Alt i GeoGebra'],
            },
            capOff: 'Av', capTurnOn: 'Slå på', capUndo: 'Hver endring kan angres med ett klikk.',
            capWays: 'Måter å spørre på', wAsk: 'Spør eller kjør en kommando', wPanel: 'Vis eller skjul dette panelet', wNew: 'Ny samtale', wSettings: 'Innstillinger', wStop: 'Stopp KI-en', wRight: 'Høyreklikk et objekt eller tegningen', wRightKey: 'Høyreklikk',
            capAbout: (v) => `GeoSmart ${v}. Et uoffisielt tillegg, ikke laget av GeoGebra.`, back: 'Tilbake',
            quick: 'Spør, eller skriv en kommando…', qSuggest: 'Forslag', qCommands: 'Kommandoer', qAskTag: 'Spør KI', qEnter: 'Velg', qMove: 'Flytt', qClose: 'Lukk',
            qExplain: (o) => `Forklar ${o}`, qAnalyse: (o) => `Analyser ${o}`, qWork: (o) => `Bruk ${o}`, qExplainAll: 'Forklar konstruksjonen min', qCheck: 'Sjekk arbeidet mitt',
            cPanel: 'Vis eller skjul panelet', cAllow: 'Tillat endringer i konstruksjonen min', cReadOnly: 'La KI-en bare lese', cDark: 'Mørkt utseende', cLight: 'Lyst utseende', cCopyChat: 'Kopier hele samtalen',
            copySel: 'Kopier utvalget', copyTex: 'Kopier LaTeX', copyCode: 'Kopier koden', runGgb: 'Kjør i GeoGebra', copyMsg: 'Kopier meldingen', editMsg: 'Rediger meldingen',
            copyReply: 'Kopier svaret', copyMd: 'Kopier som Markdown', copyAnswer: 'Kopier svaret', editQ: 'Rediger spørsmålet', retry: 'Prøv igjen',
            editHint: 'Svarene etter dette erstattes', cancel: 'Avbryt', edited: 'Redigert', texCopied: 'LaTeX kopiert', texTitle: 'Klikk for å kopiere LaTeX',
            done: 'Ferdig', ranN: (n) => `Kjørte ${n} kommandoer`, failedN: (f, n) => `${f} av ${n} virket ikke`, code: 'Kode', you: 'Du', remove: 'Fjern',
            sTitle: 'Innstillinger', sProvider: 'Hvilken KI', sProviderHelp: 'Velg KI-en som svarer.', sSwitch: 'Bytte starter en ny samtale.',
            provName: { anthropic: 'Claude', chatgpt: 'ChatGPT', openai: 'OpenAI', gemini: 'Gemini' }, provPop: { anthropic: 'Claude', chatgpt: 'ChatGPT-abonnement', openai: 'OpenAI', gemini: 'Gemini' },
            provSub: { anthropic: 'API-nøkkel', chatgpt: 'Abonnementet ditt, ingen nøkkel', openai: 'API-nøkkel', gemini: 'API-nøkkel' },
            ready: 'Klar', notSet: 'Ikke satt opp',
            sConnect: (p) => `Koble til ${p}`, sKey: (p) => `API-nøkkel for ${p}`, keyPh: 'API-nøkkel', keySavedPh: (hint) => `Lagret (${hint}). Lim inn en ny nøkkel for å erstatte den.`,
            keySaved: (store, hint) => `Nøkkelen er lagret i ${store} (${hint}).`, keyNone: (p) => `Ingen nøkkel ennå. GeoSmart bruker din egen API-nøkkel for ${p}.`,
            keyTesting: 'Tester lagret nøkkel…', keyChecking: 'Sjekker nøkkelen…', savedDot: 'Lagret.', save: 'Lagre', test: 'Test',
            keyGet: 'Få en nøkkel på ', keyStored: (store, p) => `. Den lagres i ${store} og sendes bare til ${p}.`, removeKey: 'Fjern lagret nøkkel',
            cgBtn: 'Fortsett med ChatGPT', cgWaiting: 'Venter på nettleseren…', cgFinish: 'Fullfør innloggingen i nettleseren, og kom så tilbake hit.', cgFailed: 'Innloggingen feilet.', cgCancel: 'Avbryt',
            cgStuck: 'Venter fortsatt. Sier ChatGPT at en tillatelse er utilgjengelig, kan ikke ChatGPT-abonnementet ditt brukes i andre apper (gratisplanen kan ikke det). Trykk Avbryt og bruk en API-nøkkel i stedet.',
            signOut: 'Logg ut', manage: 'Se forbruk', cgHelp: 'Innloggingen skjer på openai.com. GeoSmart ser aldri passordet ditt.', checking: 'Sjekker…', readyDot: 'Klar.', notAvail: 'Ikke tilgjengelig.',
            sModel: 'Modell', sModelHelp: 'Versjonen av KI-en. Er du usikker, behold den første.',
            sEffort: 'Innsats', sEffortHelp: 'Hvor lenge den tenker før den svarer.',
            effortSeg: { low: 'Lav', medium: 'Middels', high: 'Høy', xhigh: 'Ekstra', max: 'Maks' },
            effortName: { none: 'Rask', minimal: 'Minimal', low: 'Lav', medium: 'Middels', high: 'Høy', xhigh: 'Ekstra høy', max: 'Maks' },
            effortHelp: {
                low: 'Raskest og billigst. Bra for enkle tegninger og korte spørsmål.',
                medium: 'Balansert. Et godt valg for de fleste oppgaver og konstruksjoner.',
                high: 'Tenker lenger. Bedre for bevis, vanskelig geometri og bygg i flere steg.',
                xhigh: 'Ekstra grundig. For vanskelige oppgaver der nøyaktighet betyr mest.',
                max: 'Ingen grense for innsats. Tregest og dyrest.',
            },
            sAllow: 'Hva den får gjøre', allowEdits: 'La KI-en endre konstruksjonen min', allowEditsSub: 'Av betyr at den kan lese, se og forklare, men aldri endrer tegningen din.',
            showThinking: 'Vis hvordan den resonnerte', showThinkingSub: 'En kort oppsummering du kan åpne over hvert svar.',
            sLook: 'Utseende', auto: 'Auto', autoSub: 'Følger systemet', light: 'Lyst', dark: 'Mørkt',
        },
    };
    let T = STR[NB ? 'nb' : 'en'];
    const langCode = () => (T === STR.nb ? 'nb' : 'en');

    // ---------- state ----------
    let settings = null;
    let panelOpen = false;
    let currentRun = null; // the reply being written, see beginTurn()
    let pendingContext = null; // { label, target } shown as a chip above the composer
    const pendingImages = []; // images waiting in the composer tray: { mime, data, url, w, h }
    let imagesBusy = 0; // images still being read
    const turns = []; // one per question: { text, target, userEl, bot, runId, raw }
    const PANEL_MIN = 320, PANEL_MAX = 640, PANEL_DEFAULT = 400, GGB_MIN = 480;
    let panelW = PANEL_DEFAULT;
    try { const w = +localStorage.getItem('gs.panelW'); if (w >= PANEL_MIN && w <= PANEL_MAX) panelW = w; } catch (e) { /* storage may be blocked */ }

    async function refreshSettings() {
        settings = await host.getSettings();
        applyTheme();
        renderModelChip();
        renderEditsChip();
        renderSetup();
        return settings;
    }
    // Light or dark panel: the setting, or the system when it is Auto.
    const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const isDark = () => document.documentElement.getAttribute('data-gs-theme') === 'dark';
    function applyTheme() {
        const pref = (settings && settings.theme) || 'auto';
        const dark = pref === 'dark' || (pref === 'auto' && darkQuery && darkQuery.matches);
        document.documentElement.setAttribute('data-gs-theme', dark ? 'dark' : 'light');
    }
    if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);

    // ---------- construction helpers ----------
    function viewBounds() {
        try {
            const v = JSON.parse(api().getViewProperties(1));
            const xmax = v.xMin + v.width * v.invXscale;
            const ymax = v.yMin + v.height * v.invYscale;
            return { xmin: +v.xMin.toFixed(3), xmax: +xmax.toFixed(3), ymin: +v.yMin.toFixed(3), ymax: +ymax.toFixed(3), px: v };
        } catch (e) { return null; }
    }
    function describeObject(n) {
        const g = api();
        const o = { name: n, type: g.getObjectType(n) };
        try { o.value = g.getValueString(n); } catch (e) { /* ignore */ }
        try { const c = g.getCommandString(n, false); if (c) o.command = c; } catch (e) { /* ignore */ }
        try { const d = g.getDefinitionString(n); if (d && d !== o.value) o.definition = d; } catch (e) { /* ignore */ }
        try { if (!g.getVisible(n)) o.hidden = true; } catch (e) { /* ignore */ }
        try { o.color = g.getColor(n); } catch (e) { /* ignore */ }
        return o;
    }
    function constructionSummary(limit) {
        const g = api();
        const names = g.getAllObjectNames();
        const lines = names.slice(0, limit).map((n) => {
            const o = describeObject(n);
            return `- ${o.name} (${o.type}${o.hidden ? ', hidden' : ''}): ${o.value || ''}${o.command ? '   [' + o.command + ']' : ''}`;
        });
        if (names.length > limit) lines.push(`- … and ${names.length - limit} more (call get_construction)`);
        return lines;
    }

    function buildContext(target) {
        const parts = [`GeoGebra interface language: ${LANG}.`];
        try {
            if (target && target.object && api().exists(target.object)) {
                const o = describeObject(target.object);
                parts.push(`The user right-clicked ${o.type} "${o.name}": ${o.value || ''}${o.command ? ' defined by ' + o.command : ''}.`);
            }
            if (target && target.point) parts.push(`Right-click position in graph coordinates: (${target.point.x}, ${target.point.y}).`);
            if (target && target.area === 'graphics' && !target.object) parts.push('The user right-clicked an empty spot in the Graphics view.');
            const vb = viewBounds();
            if (vb) parts.push(`Visible graphics window: x from ${vb.xmin} to ${vb.xmax}, y from ${vb.ymin} to ${vb.ymax}.`);
            const lines = constructionSummary(60);
            parts.push(lines.length ? 'Construction:\n' + lines.join('\n') : 'The construction is empty.');
        } catch (e) {
            parts.push('(Could not read the construction: ' + e.message + ')');
        }
        // What the user did by hand: selection, changes since the AI's last turn, last actions, active tool.
        try {
            const ux = window.GeoSmartExt && typeof window.GeoSmartExt.context === 'function' && window.GeoSmartExt.context();
            if (ux) parts.push(String(ux));
        } catch (e) { /* the extension layer is optional */ }
        return parts.join('\n');
    }

    // ---------- tools (called from the main process) ----------
    let casReady = false;
    const CAS_CONST = /^[ck]_\{?\d+\}?$/;
    // GeoGebra's hidden CAS constants (c_{1}, k_{1}). Deleting one makes later CAS answers print 1.000... in its place.
    const isCasConst = (n) => CAS_CONST.test(String(n)) && /arbitraryConstant="true"/.test((() => { try { return api().getXML(n) || ''; } catch (e) { return ''; } })());
    const userNames = (g) => g.getAllObjectNames().filter((n) => !isCasConst(n));
    // The construction XML without commands that produced nothing: a command with no
    // result (InflectionPoint(sin(x))) still leaves an empty <command> block behind.
    const solidXml = (x) => String(x).replace(/<command\b[^>]*>[\s\S]*?<\/command>\s*/g, (m) => (/<output\b[^>]*\ba\d+="[^"]+"/.test(m) ? m : ''));
    async function casEval(expr) {
        const g = api();
        const before = new Set(g.getAllObjectNames());
        let out = g.evalCommandCAS(expr);
        for (let i = 0; i < 40 && (out === '?' || out === '') && !casReady; i++) {
            await sleep(150);
            out = g.evalCommandCAS(expr);
        }
        casReady = casReady || (out !== '?' && out !== '');
        // CAS evaluation can leave helper objects behind; remove them, but never
        // GeoGebra's own CAS constants (c_1, k_1...): without them later CAS answers
        // print 1.00000000000000 or 0.00000000000000 where the constant belongs.
        // The constants stay, as auxiliary objects so they do not show up as sliders
        // in the user's Algebra view.
        for (const n of g.getAllObjectNames()) {
            if (before.has(n)) continue;
            if (CAS_CONST.test(n)) { try { g.setAuxiliary(n, true); } catch (e) { /* ignore */ } continue; }
            g.deleteObject(n);
        }
        return out;
    }
    function hexToRgb(hex) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
        if (!m) return null;
        const v = parseInt(m[1], 16);
        return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    }
    function short(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
    // Whole-construction changes (setXML, newConstruction...) can wipe
    // GeoGebra's own undo history, so each run keeps the XML it started from
    // and "Undo changes" restores that instead when one of them was used.
    let runSnapshot = null, runHeavy = false;
    const HEAVY = /^(setXML|setBase64|newConstruction|reset|setFileJSON|openFile|evalXML|setPerspective|enable3D|enableCAS)$/;
    const API_DENY = /^(remove|register|unregister|setErrorDialogsActive|getBase64|showMenuBar|startSaveCallback)/;
    function jsonSafe(v) {
        if (v === undefined) return null;
        try { const t = JSON.stringify(v); return t === undefined ? String(v) : JSON.parse(t); } catch (e) { return String(v); }
    }

    const tools = {
        __begin() {
            const g = api();
            runSnapshot = null; runHeavy = false;
            try { runSnapshot = g.getXML(); } catch (e) { /* ignore */ }
            try { g.setErrorDialogsActive(false); } catch (e) { /* ignore */ }
            try { g.setUndoPoint(); } catch (e) { /* ignore */ }
            return { ok: true };
        },
        __end({ edited }) {
            const g = api();
            try { g.setErrorDialogsActive(true); } catch (e) { /* ignore */ }
            if (edited) { try { g.setUndoPoint(); } catch (e) { /* ignore */ } }
            return { ok: true };
        },
        get_construction() {
            const g = api();
            const names = userNames(g);
            const objects = names.slice(0, 400).map(describeObject);
            const vb = viewBounds();
            return {
                ok: true,
                result: { objects, more: Math.max(0, names.length - 400), view: vb && { xmin: vb.xmin, xmax: vb.xmax, ymin: vb.ymin, ymax: vb.ymax } },
                summary: `${names.length} object${names.length === 1 ? '' : 's'}`,
            };
        },
        inspect_object({ name }) {
            const g = api();
            if (!g.exists(name)) return { ok: false, error: `No object named "${name}". Names: ${g.getAllObjectNames().join(', ')}` };
            const o = describeObject(name);
            try { o.numeric = g.getValue(name); } catch (e) { /* ignore */ }
            if (/point|vector/.test(o.type)) { o.x = g.getXcoord(name); o.y = g.getYcoord(name); }
            try { o.independent = g.isIndependent(name); o.fixed = g.isFixed(name); o.layer = g.getLayer(name); } catch (e) { /* ignore */ }
            try { o.caption = g.getCaption(name, true); } catch (e) { /* ignore */ }
            try { o.xml = g.getXML(name).slice(0, 4000); } catch (e) { /* ignore */ }
            return { ok: true, result: o, summary: `${name}: ${short(o.value || o.type, 60)}` };
        },
        async cas({ expression }) {
            const out = await casEval(expression);
            if (!out || out === '?') return { ok: false, error: 'CAS could not evaluate this (undefined or invalid syntax).', summary: short(expression, 60) + ' → ?' };
            return { ok: true, result: out, summary: short(expression, 40) + ' = ' + short(out, 60) };
        },
        look({ view } = {}) {
            const g = api();
            const v = { graphics: '1', graphics2: '2', '3d': '"T"' }[view];
            if (v) { try { g.evalCommand(`SetActiveView(${v})`); } catch (e) { /* ignore */ } }
            const png = g.getPNGBase64(1, false, 72);
            if (!png) return { ok: false, error: 'Could not capture the graphics view.' };
            return { ok: true, image: png.replace(/^data:image\/png;base64,/, ''), result: 'Screenshot of Graphics view 1.', summary: '' };
        },
        async run_commands({ commands }) {
            const g = api();
            const results = [];
            let okCount = 0;
            for (const cmd of commands) {
                // evalCommand returns true only for commands that define objects;
                // scripting commands (SetColor, ZoomIn, Delete...) return false even
                // when they work. So success = a new object OR a changed construction XML.
                const before = new Set(g.getAllObjectNames());
                const xml0 = g.getXML();
                let accepted = false;
                // GeoGebra loads its scripting commands lazily: until then the first
                // SetColor/ZoomIn/... throws "Scripting commands not loaded yet".
                for (let attempt = 0; attempt < 20; attempt++) {
                    try { accepted = g.evalCommand(cmd) === true; break; }
                    catch (e) {
                        accepted = false;
                        if (!/not loaded yet/i.test(String(e && e.message || e))) break;
                        await new Promise((r) => setTimeout(r, 250));
                    }
                }
                const made = g.getAllObjectNames().filter((n) => !before.has(n));
                let changed = made.length > 0;
                if (!changed) { try { changed = solidXml(g.getXML()) !== solidXml(xml0); } catch (e) { /* ignore */ } }
                // true from evalCommand is not enough: InflectionPoint(sin(x)) or Line(u, v)
                // with two vectors return true and make nothing. A redefinition or a
                // scripting command shows up as a changed XML instead.
                if (accepted && !changed) {
                    results.push({ command: cmd, ok: false, error: 'No effect: GeoGebra accepted this command but it created nothing and changed nothing. It may have no result for these inputs (or the object was already exactly like this). Check the inputs or use another command.' });
                } else if (!changed) {
                    const scripting = /^\s*(Set\w+|Zoom(In|Out)|Pan|CenterView|Start\w*|Stop\w*|Show\w+|Hide\w+|Delete|Rename|UpdateConstruction|Execute|Repeat)\s*\(/.test(cmd);
                    results.push({ command: cmd, ok: false, error: scripting
                        ? 'No change. For a scripting command this also happens when the object or view is already in that state (then there is nothing to do). Otherwise GeoGebra rejected it: check the English syntax and argument order.'
                        : 'No effect: GeoGebra rejected this command (unknown name, wrong arguments or syntax error) or it changed nothing. Check the English command syntax.' });
                } else {
                    okCount++;
                    const r = { command: cmd, ok: true };
                    if (made.length) { r.created = made; r.values = made.slice(0, 6).map((n) => { try { return g.getValueString(n); } catch (e) { return n; } }); }
                    results.push(r);
                }
            }
            const failed = results.length - okCount;
            return {
                ok: okCount > 0 || commands.length === 0,
                edited: okCount > 0,
                result: results,
                error: okCount === 0 ? JSON.stringify(results) : undefined,
                summary: failed ? `${failed} of ${commands.length} had no effect: ` + results.filter((r) => !r.ok).map((r) => r.command).join('   ') : commands.join('   '),
                partial: failed > 0,
                commands,
            };
        },
        style_object(input) {
            const g = api();
            const n = input.name;
            if (!g.exists(n)) return { ok: false, error: `No object named "${n}".` };
            const done = [];
            if (input.color) { const c = hexToRgb(input.color); if (!c) return { ok: false, error: 'color must be a hex value like #1E88E5' }; g.setColor(n, c[0], c[1], c[2]); done.push('color'); }
            if (input.thickness != null) { g.setLineThickness(n, input.thickness); done.push('thickness'); }
            if (input.line_style != null) { g.setLineStyle(n, input.line_style); done.push('line style'); }
            if (input.point_size != null) { g.setPointSize(n, input.point_size); done.push('point size'); }
            if (input.filling != null) { g.setFilling(n, input.filling); done.push('filling'); }
            if (input.visible != null) { g.setVisible(n, input.visible); done.push(input.visible ? 'shown' : 'hidden'); }
            if (input.caption != null) { g.setCaption(n, input.caption); g.setLabelStyle(n, 3); g.setLabelVisible(n, true); done.push('caption'); }
            if (input.label_visible != null) { g.setLabelVisible(n, input.label_visible); done.push('label'); }
            if (input.fixed != null) { g.setFixed(n, input.fixed, true); done.push(input.fixed ? 'fixed' : 'unfixed'); }
            return { ok: true, edited: done.length > 0, result: `Updated ${n}: ${done.join(', ') || 'nothing'}`, summary: `Styled ${n}` };
        },
        delete_objects({ names }) {
            const g = api();
            const gone = [], missing = [], kept = [];
            for (const n of names) {
                if (!g.exists(n)) missing.push(n);
                else if (isCasConst(n)) kept.push(n); // the CAS needs it; it is hidden and not part of the drawing
                else { g.deleteObject(n); gone.push(n); }
            }
            const result = { deleted: gone, missing };
            if (kept.length) result.kept = kept.join(', ') + ' (hidden CAS constants, kept so later CAS answers stay correct)';
            return { ok: gone.length > 0 || (kept.length > 0 && !missing.length), edited: gone.length > 0, result, error: gone.length || kept.length ? undefined : 'None of these exist: ' + missing.join(', '), summary: 'Deleted ' + (gone.join(', ') || 'nothing') };
        },
        set_view({ xmin, xmax, ymin, ymax }) {
            if (!(xmax > xmin && ymax > ymin)) return { ok: false, error: 'xmax must be greater than xmin and ymax greater than ymin' };
            api().setCoordSystem(xmin, xmax, ymin, ymax); // API call, no lazy scripting module
            return { ok: true, edited: true, result: 'View updated.', summary: `View x ${xmin}…${xmax}, y ${ymin}…${ymax}` };
        },
        get_xml({ name }) {
            const g = api();
            if (name && !g.exists(name)) return { ok: false, error: `No object named "${name}".` };
            const xml = name ? g.getXML(name) : g.getXML();
            const cut = xml.length > 120000;
            return { ok: true, result: cut ? xml.slice(0, 120000) + '\n<!-- cut: ' + (xml.length - 120000) + ' more characters; ask for one object by name -->' : xml, summary: (name ? name + ': ' : 'Whole file: ') + Math.round(xml.length / 1000) + 'k characters' };
        },
        set_xml({ xml, mode }) {
            const g = api();
            const xml0 = g.getXML();
            runHeavy = true;
            if (mode === 'replace') g.setXML(xml);
            else g.evalXML(xml);
            const changed = g.getXML() !== xml0;
            return changed
                ? { ok: true, edited: true, result: `Applied (${mode}). ${g.getAllObjectNames().length} objects now.`, summary: mode === 'replace' ? 'replaced everything' : 'merged' }
                : { ok: false, error: 'GeoGebra ignored this XML (invalid or no effect). Check it against get_xml output.' };
        },
        async ggb_api({ method, args }) {
            const g = api();
            args = Array.isArray(args) ? args : [];
            if (API_DENY.test(method)) return { ok: false, error: `${method} is not available here.` };
            if (typeof g[method] !== 'function') {
                const near = Object.keys(Object.getPrototypeOf(g) || {}).concat(Object.keys(g)).filter((k) => typeof g[k] === 'function' && k.toLowerCase().includes(method.toLowerCase().slice(0, 5))).slice(0, 12);
                return { ok: false, error: `ggbApplet has no method "${method}".` + (near.length ? ' Similar: ' + near.join(', ') : '') };
            }
            const xml0 = /^(get|is|exists|has)/.test(method) ? null : g.getXML();
            if (HEAVY.test(method)) runHeavy = true;
            let out;
            for (let attempt = 0; attempt < 20; attempt++) {
                try { out = g[method](...args); break; }
                catch (e) {
                    if (!/not loaded yet/i.test(String(e && e.message || e)) || attempt === 19) throw e;
                    await sleep(250);
                }
            }
            if (out && typeof out.then === 'function') out = await out;
            let edited = false;
            if (xml0 != null) { try { edited = g.getXML() !== xml0; } catch (e) { /* ignore */ } }
            let result = jsonSafe(out);
            if (typeof result === 'string' && result.length > 60000) result = result.slice(0, 60000) + '…(cut)';
            const shown = args.map((a) => JSON.stringify(a)).join(', ');
            return { ok: true, edited: edited || (xml0 != null && !/^(get|is|exists|has)/.test(method)), result: { returned: result, changedConstruction: edited }, summary: short(`${method}(${shown})`, 80) };
        },
        list_api() {
            const g = api();
            const names = new Set();
            for (let o = g; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) if (typeof g[k] === 'function' && !/^_|^constructor$/.test(k) && !API_DENY.test(k)) names.add(k);
            const all = [...names].sort();
            return { ok: true, result: all.join(', '), summary: all.length + ' methods' };
        },
    };

    async function runTool(name, input) {
        if (!ready()) return { ok: false, error: 'GeoGebra is still loading.' };
        const fn = tools[name] || (window.GeoSmartExt && window.GeoSmartExt.tools && window.GeoSmartExt.tools[name]);
        if (!fn) return { ok: false, error: 'Unknown tool ' + name };
        try {
            const r = await fn(input || {});
            if (r && r.edited) markEdited();
            return r;
        } catch (e) {
            return { ok: false, error: String(e && e.message || e) };
        }
    }

    // ---------- markdown + math ----------
    // A small GitHub-flavoured Markdown renderer with KaTeX math. It runs on
    // every animation frame while a reply streams, so it is forgiving about
    // unfinished input (open code fences, half-written $$ blocks, tables).
    const KATEX_MACROS = {
        '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}', '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}',
        '\\dd': '\\mathop{}\\!\\mathrm{d}', '\\e': '\\mathrm{e}', '\\abs': '\\left|#1\\right|', '\\norm': '\\left\\lVert#1\\right\\rVert',
        '\\vek': '\\vec{#1}', '\\deg': '^{\\circ}',
    };
    const mathCache = new Map();
    function renderMath(tex, display) {
        const key = (display ? 'D' : 'I') + tex;
        let html = mathCache.get(key);
        if (html != null) return html;
        if (window.katex) {
            try {
                html = window.katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, macros: Object.assign({}, KATEX_MACROS), maxExpand: 500 });
            } catch (e) { html = null; }
        }
        if (html == null) html = `<code>${esc(tex)}</code>`;
        html = `<span class="gs-tex${display ? ' gs-tex-d' : ''}" data-tex="${esc(tex)}" title="${esc(T.texTitle)}">${html}</span>`;
        if (mathCache.size > 800) mathCache.clear();
        mathCache.set(key, html);
        return html;
    }
    const pendingMath = (tex) => `<div class="gs-math gs-math-pending"><code>${esc(tex)}</code></div>`;
    const RUN_LANGS = /^(ggb|geogebra)$/i;
    function codeBlock(lang, code, open) {
        const run = RUN_LANGS.test(lang);
        const label = run ? 'GeoGebra' : (lang || T.code);
        const btns = open ? '' : (run ? `<button class="gs-code-btn" data-gs-run>${esc(T.runGgb)}</button>` : '') + `<button class="gs-code-btn" data-gs-copy>${esc(T.copy)}</button>`;
        return `<div class="gs-code${run ? ' gs-code-ggb' : ''}"><div class="gs-code-head"><span>${esc(label)}</span><span class="gs-code-btns">${btns}</span></div><pre><code>${esc(code)}</code></pre></div>`;
    }
    // Links are matched on escaped text with a strict character set (no quotes, brackets, spaces,
    // placeholders or entities other than &amp;), checked again as a real https URL, and parked
    // behind \u0001n\u0001 placeholders so no later rule can run over the generated tags.
    const URL_CH = "(?:[A-Za-z0-9\\-._~:/?#\\[\\]@!$+,;=%*]|&amp;)";
    const RE_MDLINK = new RegExp('\\[([^\\]\\u0000\\u0001]+)\\]\\((https://' + URL_CH + '+)\\)', 'g');
    const RE_AUTOLINK = new RegExp('(^|[\\s(]|<br>)(https://' + URL_CH + '+)', 'g');
    function safeUrl(escaped) {
        const raw = escaped.replace(/&amp;/g, '&');
        if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?([/?#][A-Za-z0-9\-._~:/?#[\]@!$&+,;=%*]*)?$/.test(raw)) return '';
        try { const u = new URL(raw); return u.protocol === 'https:' ? u.href : ''; } catch (e) { return ''; }
    }
    function inline(s) {
        // s is already HTML-escaped; \u0000n\u0000 placeholders hold code and math.
        const links = [];
        const park = (url, text) => `\u0001${links.push(`<a href="${esc(url)}" data-ext="1" rel="noopener noreferrer">${text}</a>`) - 1}\u0001`;
        s = s.replace(/\u0001/g, '')
            .replace(RE_MDLINK, (m, text, url) => { const u = safeUrl(url); return u ? park(u, text) : m; })
            .replace(RE_AUTOLINK, (m, pre, url) => {
                const tail = /[.,;:!?*]+$/.exec(url);
                const body = tail ? url.slice(0, -tail[0].length) : url;
                const u = safeUrl(body);
                return u ? pre + park(u, body) + (tail ? tail[0] : '') : m;
            });
        return s
            .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
            .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^\w])__([^_]+?)__(?!\w)/g, '$1<strong>$2</strong>')
            .replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?!\*)/g, '$1<em>$2</em>')
            .replace(/(^|[^\w])_([^_\s](?:[^_]*[^_\s])?)_(?!\w)/g, '$1<em>$2</em>')
            .replace(/~~([^~]+)~~/g, '<del>$1</del>')
            .replace(/==([^=\s][^=]*?)==/g, '<mark>$1</mark>')
            .replace(/\u0001(\d+)\u0001/g, (_, k) => links[+k] || '');
    }
    function splitRow(line) {
        let t = line.trim();
        if (t.startsWith('|')) t = t.slice(1);
        if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
        return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
    }
    const isDivider = (line) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && line.includes('|');
    function markdown(src) {
        const store = [];
        const keep = (html) => `\u0000${store.push(html) - 1}\u0000`;
        let s = String(src).replace(/\r\n?/g, '\n');
        // 1. Fenced code, line by line (an unclosed fence at the end is still streaming).
        {
            const src = s.split('\n');
            const kept = [];
            for (let i = 0; i < src.length; i++) {
                const f = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(src[i]);
                if (!f) { kept.push(src[i]); continue; }
                const close = new RegExp('^\\s*' + f[1][0].replace('`', '\\`') + '{' + f[1].length + ',}\\s*$');
                const body = [];
                let j = i + 1;
                while (j < src.length && !close.test(src[j])) body.push(src[j++]);
                kept.push(keep(codeBlock(f[2], body.join('\n'), j >= src.length)));
                i = j;
            }
            s = kept.join('\n');
        }
        // 2. Inline code before math, so `$x` stays code.
        s = s.replace(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (_, t, c) => keep(`<code>${esc(c.trim())}</code>`));
        // 3. Escaped dollars are literal.
        s = s.replace(/\\\$/g, () => keep('$'));
        // 4. Display math: $$..$$, \[..\], bare \begin{align}...\end{align}.
        s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => '\n' + keep(`<div class="gs-math">${renderMath(t.trim(), true)}</div>`) + '\n');
        s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => '\n' + keep(`<div class="gs-math">${renderMath(t.trim(), true)}</div>`) + '\n');
        s = s.replace(/\\begin\{(equation|align|gather|multline|alignat|eqnarray|flalign)(\*?)\}([\s\S]+?)\\end\{\1\2\}/g,
            (m) => '\n' + keep(`<div class="gs-math">${renderMath(m.replace(/eqnarray/g, 'align'), true)}</div>`) + '\n');
        // Unfinished display math while streaming: show the raw TeX quietly.
        s = s.replace(/\$\$([^$]*)$/, (_, t) => '\n' + keep(pendingMath(t)));
        s = s.replace(/\\\[((?:(?!\\\])[\s\S])*)$/, (_, t) => '\n' + keep(pendingMath(t)));
        // 5. Inline math: \(..\) and $..$ (not prices like "$5 and $6").
        s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => keep(renderMath(t.trim(), false)));
        s = s.replace(/(^|[^\\$\w])\$(?![\s$])([^$\n]*?[^\s\\$])\$(?![\d$\w])/g, (_, pre, t) => pre + keep(renderMath(t, false)));
        s = esc(s);

        const lines = s.split('\n');
        const out = [];
        let para = [];
        let lists = []; // stack of { type, indent, items: [html] }
        let quote = null;
        const flushPara = () => { if (para.length) { out.push('<p>' + inline(para.join('<br>')) + '</p>'); para = []; } };
        const closeList = () => {
            while (lists.length) {
                const l = lists.pop();
                const html = `<${l.type}${l.start && l.start !== 1 ? ` start="${l.start}"` : ''}>` + l.items.map((i) => '<li>' + i + '</li>').join('') + `</${l.type}>`;
                if (lists.length) { const p = lists[lists.length - 1]; p.items[p.items.length - 1] += html; } else out.push(html);
            }
        };
        const flushQuote = () => { if (quote) { out.push('<blockquote>' + inline(quote.join('<br>')) + '</blockquote>'); quote = null; } };
        const flushAll = () => { flushPara(); closeList(); flushQuote(); };

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].replace(/\s+$/, '');
            let m;
            if (quote && !/^\s*&gt;/.test(line) && line.trim()) { quote.push(line); continue; }
            if (!line.trim()) { flushPara(); flushQuote(); if (lists.length && !(lines[i + 1] || '').match(/^\s*([-*+•]|\d+[.)])\s+/)) closeList(); continue; }
            if ((m = /^\s*&gt;\s?(.*)$/.exec(line))) { flushPara(); closeList(); (quote = quote || []).push(m[1]); continue; }
            if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line))) { flushAll(); const n = Math.min(6, m[1].length + 2); out.push(`<h${n}>${inline(m[2])}</h${n}>`); continue; }
            if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushAll(); out.push('<hr>'); continue; }
            // Table: header row, divider row, then body rows.
            if (line.includes('|') && i + 1 < lines.length && isDivider(lines[i + 1])) {
                flushAll();
                const head = splitRow(line);
                const align = splitRow(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : ''));
                const rows = [];
                i += 2;
                while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
                i--;
                const cell = (tag, c, k) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(c)}</${tag}>`;
                out.push('<div class="gs-table"><table><thead><tr>' + head.map((c, k) => cell('th', c, k)).join('') + '</tr></thead><tbody>'
                    + rows.map((r) => '<tr>' + head.map((_, k) => cell('td', r[k] || '', k)).join('') + '</tr>').join('') + '</tbody></table></div>');
                continue;
            }
            if ((m = /^(\s*)([-*+•]|(\d+)[.)])\s+(.*)$/.exec(line))) {
                flushPara(); flushQuote();
                const indent = m[1].replace(/\t/g, '    ').length;
                const type = m[3] ? 'ol' : 'ul';
                while (lists.length && (indent < lists[lists.length - 1].indent || (indent === lists[lists.length - 1].indent && lists[lists.length - 1].type !== type))) {
                    const l = lists.pop();
                    const html = `<${l.type}${l.start && l.start !== 1 ? ` start="${l.start}"` : ''}>` + l.items.map((x) => '<li>' + x + '</li>').join('') + `</${l.type}>`;
                    if (lists.length) { const p = lists[lists.length - 1]; p.items[p.items.length - 1] += html; } else out.push(html);
                }
                if (!lists.length || indent > lists[lists.length - 1].indent) lists.push({ type, indent, items: [], start: m[3] ? +m[3] : 0 });
                let item = m[4];
                const task = /^\[([ xX])\]\s+(.*)$/.exec(item);
                item = task ? `<span class="gs-task${task[1] !== ' ' ? ' done' : ''}"></span>${inline(task[2])}` : inline(item);
                lists[lists.length - 1].items.push(item);
                continue;
            }
            if (lists.length && /^\s{2,}\S/.test(line)) { // continuation of a list item
                const l = lists[lists.length - 1];
                const t = line.trim();
                l.items[l.items.length - 1] += /^\u0000\d+\u0000$/.test(t) ? t : '<br>' + inline(t);
                continue;
            }
            if (/^\u0000\d+\u0000$/.test(line.trim())) { flushPara(); closeList(); out.push(line.trim()); continue; }
            closeList();
            para.push(line);
        }
        flushAll();
        let html = out.join('');
        for (let n = 0; n < 3 && /\u0000\d+\u0000/.test(html); n++) html = html.replace(/\u0000(\d+)\u0000/g, (_, k) => store[+k]);
        return html;
    }
    // Inline Markdown (math, bold, code) for one-line texts such as plan items.
    const inlineMd = (s) => markdown(String(s)).replace(/^<p>([\s\S]*)<\/p>$/, '$1');
    const plainOf = (s) => String(s).replace(/\$+|\*\*|`/g, '');
    // GeoGebra labels as people read them: R_{1} becomes R₁.
    const prettyName = (n) => String(n).replace(/_\{?(\d+)\}?/g, (_, d) => d.replace(/\d/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[c])).replace(/_\{([^}]*)\}/g, '$1');

    // ---------- UI: panel, command palette, settings ----------
    let ui = {};
    // Which kind a built-in tool is, until the main process sends `kind` itself.
    const KIND = {
        get_construction: 'read', inspect_object: 'read', get_xml: 'read', list_api: 'read', cas: 'compute', look: 'look',
        run_commands: 'edit', style_object: 'edit', delete_objects: 'edit', set_view: 'edit', ggb_api: 'edit', set_xml: 'edit',
    };
    const KIND_ICON = { read: ICON.read, edit: ICON.draw, compute: ICON.compute, look: ICON.look, plan: ICON.plan, ask: ICON.askq, tool: ICON.tool };
    const EX_ICON = { draw: ICON.draw, explain: ICON.explain, build: ICON.shape, check: ICON.check, solve: ICON.compute, hard: ICON.plan };
    const EMPTY_EX = ['draw', 'solve', 'check', 'hard'];
    // Keep a coordinate pair like (1, −3) on one line when the text wraps.
    const keepPairs = (s) => s.replace(/\(([^()\s]+), ([^()\s]+)\)/g, '($1,\u00a0$2)');
    // Settings changed outside the settings sheet: the edits chip, the palette, the model
    // menu and the effort and theme controls, each only ever on the user's own click on
    // that control. Main takes edits and provider only while AI Settings is reported
    // open, so for those two the panel opens the gate for this one change and closes it
    // again (unless the sheet itself is open). If main still refuses, nothing was saved:
    // the caller redraws from the stored settings and AI Settings opens instead.
    async function changeSetting(partial) {
        const lift = ('allowEdits' in partial || 'provider' in partial) && !sheetOpen();
        let r = false;
        try {
            if (lift) await tellSettingsOpen(true);
            r = await host.setSettings(partial);
        } catch (e) { r = false; } finally {
            if (lift && !sheetOpen()) await tellSettingsOpen(false);
        }
        if (r !== false && !(r && Array.isArray(r.refused) && r.refused.length)) return true;
        await refreshSettings();
        openSettings();
        return false;
    }
    const iconBtn = (icon, title, label, onclick) => h('button', { class: 'gs-icon-btn', title, 'aria-label': label, html: icon, onclick });
    // Keys typed in our own UI never reach GeoGebra's shortcuts.
    const keepKeys = (el) => ['keydown', 'keyup', 'keypress'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));

    function buildEmpty() {
        ui.setupSub = h('span', {}, T.setupSub);
        ui.setup = h('div', { class: 'gs-setup', hidden: true },
            h('div', { class: 'gs-setup-text' }, h('strong', {}, T.setupTitle), ui.setupSub),
            h('button', { class: 'gs-btn primary', onclick: () => openSettings() }, T.setupBtn));
        return h('div', { class: 'gs-empty' },
            h('div', { class: 'gs-hero' }, h('h2', {}, T.greet), h('p', {}, T.greetSub)),
            ui.setup,
            h('div', { class: 'gs-label' }, T.examples),
            // Four examples are enough to show the range; the others live in the palette.
            h('div', { class: 'gs-examples' }, T.ex.filter(([kind]) => EMPTY_EX.includes(kind)).map(([kind, tag, text]) => h('button', { class: 'gs-ex', onclick: () => ask(text, null) },
                h('span', { class: 'gs-ex-ic', html: EX_ICON[kind] || ICON.spark }),
                h('span', { class: 'gs-ex-body' }, h('span', { class: 'gs-ex-tag' }, tag), h('span', { class: 'gs-ex-text' }, keepPairs(text))),
                h('span', { class: 'gs-ex-go', html: ICON.chevron })))),
            h('div', { class: 'gs-tips' },
                h('div', { class: 'gs-tip' }, h('span', { class: 'gs-tip-ic', html: ICON.mouse }), h('span', {}, T.tipRight)),
                h('div', { class: 'gs-tip' }, h('span', { class: 'gs-tip-ic', html: ICON.key }), h('span', {}, h('kbd', { class: 'gs-kbd' }, `${MOD}K`), ' ', T.tipQuick))),
            h('button', { class: 'gs-more', onclick: () => toggleCaps(true) }, h('span', {}, T.whatCan), h('span', { class: 'gs-more-go', html: ICON.chevron })));
    }
    // First run: nothing is connected yet, so say what to do before anything else.
    function renderSetup() {
        if (!ui.setup || !settings) return;
        ui.setup.hidden = !!settings.hasKey;
        ui.setupSub.textContent = settings.providers && settings.providers.chatgpt ? T.setupSub : T.setupSubKeys;
    }

    function buildUI() {
        ui = {};
        ui.modelChip = h('button', { class: 'gs-chip gs-model', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => toggleModelPop() });
        ui.editsChip = h('button', { class: 'gs-chip gs-edits', onclick: () => toggleEdits() });
        // The thread scrolls; the log inside it holds the messages, so one ResizeObserver
        // sees every change in height (new cards, math, folding) and can follow it.
        ui.log = h('div', { class: 'gs-log' });
        ui.thread = h('div', { class: 'gs-thread' }, ui.log);
        wireThread(ui.thread);
        ui.empty = buildEmpty();
        ui.log.append(ui.empty);
        ui.caps = h('div', { class: 'gs-caps', hidden: true });
        ui.jump = h('button', { class: 'gs-jump', title: T.jump, 'aria-label': T.jump, tabindex: '-1', 'aria-hidden': 'true', html: ICON.down, onclick: () => scrollDown(true) });

        ui.ctxChip = h('div', { class: 'gs-context hidden' });
        ui.input = h('textarea', { class: 'gs-input', rows: 1, placeholder: T.placeholder, spellcheck: 'false', 'aria-label': T.placeholder });
        ui.input.addEventListener('input', () => { autosize(); syncSend(); });
        ui.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
        });
        ui.sendBtn = h('button', { class: 'gs-send idle', html: ICON.send, onclick: () => (sendMode() === 'stop' ? stopRun() : submit()) });
        // Images: the picture button, paste into the box, or drop on the panel.
        ui.fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/heic,image/heif', multiple: true, hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
        ui.fileInput.addEventListener('change', () => { addImages([...ui.fileInput.files]); ui.fileInput.value = ''; });
        ui.attachBtn = h('button', { class: 'gs-attach', type: 'button', title: T.attachT, 'aria-label': T.attach, html: ICON.image, onclick: () => ui.fileInput.click() });
        ui.tray = h('div', { class: 'gs-tray', hidden: true });
        ui.input.addEventListener('paste', (e) => {
            const files = [...((e.clipboardData && e.clipboardData.items) || [])].filter((it) => it.kind === 'file' && /^image\//.test(it.type)).map((it) => it.getAsFile()).filter(Boolean);
            if (!files.length) return;
            // A copied image often comes with its file name or HTML as text; keep only the image.
            e.preventDefault();
            addImages(files);
        });

        // Drag the left edge to make the panel narrower or wider.
        ui.resizer = h('div', { class: 'gs-resizer', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': T.resize, title: T.resize, tabindex: '0' });
        ui.resizer.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            ui.resizer.setPointerCapture(e.pointerId);
            ui.panel.classList.add('resizing');
            let raf = 0;
            const move = (ev) => { setPanelW(window.innerWidth - ev.clientX); if (!raf) raf = requestAnimationFrame(() => { raf = 0; relayout(); }); };
            const up = () => {
                ['pointermove', 'pointerup', 'pointercancel'].forEach((t, i) => ui.resizer.removeEventListener(t, i ? up : move));
                ui.panel.classList.remove('resizing');
                setPanelW(panelW, true);
                relayout();
            };
            ui.resizer.addEventListener('pointermove', move);
            ui.resizer.addEventListener('pointerup', up);
            ui.resizer.addEventListener('pointercancel', up);
        });
        ui.resizer.addEventListener('dblclick', () => { setPanelW(PANEL_DEFAULT, true); relayout(); });
        ui.resizer.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            setPanelW(panelW + (e.key === 'ArrowLeft' ? 16 : -16), true);
            relayout();
        });

        ui.helpBtn = iconBtn(ICON.explain, T.help, T.help, () => toggleCaps());
        ui.helpBtn.setAttribute('aria-pressed', 'false');
        ui.panel = h('aside', { class: 'gs-panel', 'aria-label': T.panelLabel },
            h('header', { class: 'gs-head' },
                h('span', { class: 'gs-title' }, h('span', { class: 'gs-mark', html: ICON.spark }), 'GeoSmart'),
                h('div', { class: 'gs-head-actions' },
                    iconBtn(ICON.plus, `${T.newChat} (${SHIFT_MOD}K)`, T.newChat, newChat),
                    ui.helpBtn,
                    iconBtn(ICON.gear, `${T.settingsT} (${MOD},)`, T.settingsT, () => openSettings()),
                    iconBtn(ICON.close, `${T.close} (${MOD}J)`, T.close, () => togglePanel(false)))),
            h('div', { class: 'gs-body' }, ui.thread, ui.caps, ui.jump),
            h('footer', { class: 'gs-composer' }, ui.ctxChip, ui.tray, h('div', { class: 'gs-input-row' }, ui.attachBtn, ui.input, ui.sendBtn), ui.fileInput,
                h('div', { class: 'gs-composer-bar' }, ui.modelChip, ui.editsChip,
                    h('button', { class: 'gs-kbd-btn', title: T.quickT, 'aria-label': T.quickT, onclick: () => openQuick() }, h('kbd', { class: 'gs-kbd' }, `${MOD}K`)))),
            // Last in the tab order: the panel's own controls come first.
            ui.resizer);
        ui.panel.inert = true;
        keepKeys(ui.panel);
        wireDrop(ui.panel);
        setPanelW(panelW);

        // command palette (Cmd/Ctrl+K): ask, pick a suggestion or run a command
        ui.quickInput = h('input', { class: 'gs-quick-input', type: 'text', placeholder: T.quick, spellcheck: 'false', autocomplete: 'off', 'aria-label': T.quick, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'gs-quick-list' });
        ui.quickInput.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!quickRows.length) return;
                const n = quickRows.length;
                setQuickActive(e.key === 'ArrowDown' ? (quickAt + 1) % n : (quickAt <= 0 ? n - 1 : quickAt - 1), true);
            } else if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                if (quickAt >= 0 && quickRows[quickAt]) quickRows[quickAt].click();
            } else if (e.key === 'Tab') e.preventDefault();
        });
        ui.quickInput.addEventListener('input', renderQuick);
        ui.quickCtx = h('div', { class: 'gs-quick-ctx' });
        ui.quickList = h('div', { class: 'gs-quick-list', role: 'listbox', id: 'gs-quick-list' });
        ui.quickModel = h('span', { class: 'gs-quick-model' });
        ui.quick = h('div', { class: 'gs-quick-wrap hidden', onmousedown: (e) => { if (e.target === ui.quick) closeQuick(); } },
            h('div', { class: 'gs-quick', role: 'dialog', 'aria-label': T.quickT },
                h('div', { class: 'gs-quick-top' }, h('span', { class: 'gs-mark', html: ICON.spark }), ui.quickInput, ui.quickCtx),
                ui.quickList,
                h('div', { class: 'gs-quick-foot' },
                    h('span', {}, h('kbd', { class: 'gs-kbd' }, '↵'), T.qEnter),
                    h('span', {}, h('kbd', { class: 'gs-kbd' }, '↑'), h('kbd', { class: 'gs-kbd' }, '↓'), T.qMove),
                    h('span', {}, h('kbd', { class: 'gs-kbd' }, 'Esc'), T.qClose),
                    ui.quickModel)));
        keepKeys(ui.quick);

        ui.settings = h('div', { class: 'gs-sheet-wrap hidden', onmousedown: (e) => { if (e.target === ui.settings) closeSettings(); } });
        keepKeys(ui.settings);
        ui.settings.addEventListener('keydown', (e) => trapTab(ui.settings, e));

        // Screen readers pick the voice from lang; GeoGebra's own page has none.
        ui.panel.lang = ui.quick.lang = ui.settings.lang = langCode();
        document.body.append(ui.panel, ui.quick, ui.settings);
        setBusy(false);
    }

    // What the round button does right now: send, or stop the run. While the AI
    // waits for a typed answer, text in the composer is that answer.
    function sendMode() {
        if (!currentRun) return 'send';
        return currentRun.ask && currentRun.ask.allowText && ui.input.value.trim() ? 'send' : 'stop';
    }
    function syncSend() {
        if (!ui.sendBtn) return;
        const mode = sendMode();
        ui.sendBtn.classList.toggle('idle', !currentRun && !ui.input.value.trim() && !pendingImages.length);
        ui.sendBtn.classList.toggle('stop', mode === 'stop');
        if (ui.sendBtn._mode !== mode) {
            ui.sendBtn._mode = mode;
            ui.sendBtn.innerHTML = mode === 'stop' ? ICON.stop : ICON.send;
            ui.sendBtn.setAttribute('aria-label', mode === 'stop' ? T.stop : T.send);
            ui.sendBtn.title = mode === 'stop' ? `${T.stop} (${MOD}.)` : `${T.send} (Enter)`;
        }
        const answering = !!(currentRun && currentRun.ask && currentRun.ask.allowText);
        ui.input.placeholder = answering ? T.answerPh : T.placeholder;
        // A screen reader in the composer hears the question it answers.
        if (answering && currentRun.ask.qId) ui.input.setAttribute('aria-describedby', currentRun.ask.qId);
        else ui.input.removeAttribute('aria-describedby');
    }
    function autosize() {
        ui.input.style.height = 'auto';
        const hgt = ui.input.scrollHeight;
        ui.input.style.height = Math.min(160, hgt) + 'px';
        // A scrollbar only once the text is taller than the field can grow.
        ui.input.style.overflowY = hgt > 160 ? 'auto' : 'hidden';
    }
    function renderModelChip() {
        if (!ui.modelChip || !settings) return;
        const label = settings.modelLabel || settings.model;
        const e = settings.effortShown || settings.effort;
        const eff = T.effortName[e] || e;
        ui.modelChip.innerHTML = `<span>${esc(label)}</span><span class="gs-dot">·</span><span class="gs-muted">${esc(eff)}</span>${ICON.caret}`;
        ui.modelChip.title = settings.provider === 'chatgpt' ? T.planTitle : T.modelTitle;
        if (ui.quickModel) ui.quickModel.textContent = label;
    }
    function renderEditsChip() {
        if (!ui.editsChip || !settings) return;
        const on = !!settings.allowEdits;
        ui.editsChip.innerHTML = (on ? ICON.draw : ICON.look) + `<span>${esc(on ? T.editsOn : T.editsOff)}</span>`;
        ui.editsChip.title = on ? T.editsOnTitle : T.editsOffTitle;
        ui.editsChip.classList.toggle('off', !on);
        ui.editsChip.setAttribute('aria-pressed', String(on));
    }
    async function toggleEdits(force) {
        if (!settings) await refreshSettings();
        await changeSetting({ allowEdits: typeof force === 'boolean' ? force : !settings.allowEdits });
        await refreshSettings();
        if (ui.caps && !ui.caps.hidden) toggleCaps(true);
    }
    async function setTheme(v) { await changeSetting({ theme: v }); await refreshSettings(); }

    // ---------- model popover: provider, model and effort in one place ----------
    let popEl = null;
    function closePop() { if (popEl) { popEl.remove(); popEl = null; if (ui.modelChip) ui.modelChip.setAttribute('aria-expanded', 'false'); } }
    async function toggleModelPop() {
        if (popEl) { closePop(); return; }
        await refreshSettings();
        const s = settings;
        const order = ['anthropic', 'chatgpt', 'openai', 'gemini'].filter((id) => s.providers[id]);
        popEl = h('div', { class: 'gs-pop', role: 'menu', 'aria-label': T.modelTitle });
        keepKeys(popEl);
        // Arrow keys move through the menu, like a native one.
        popEl.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const items = [...popEl.querySelectorAll('.gs-pop-item, .gs-seg-btn')];
            const i = items.indexOf(document.activeElement);
            const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
            if (next) next.focus();
        });
        const pick = async (pid, model) => {
            const switching = pid !== s.provider;
            if (!(await changeSetting({ provider: pid, models: { [pid]: model } }))) { closePop(); return; }
            if (switching && turns.length) await newChat();
            closePop();
            await refreshSettings();
        };
        for (const pid of order) {
            const p = s.providers[pid];
            const ok = p.needsKey ? p.hasKey : !!(p.available && p.available.ok);
            popEl.append(h('div', { class: 'gs-pop-label' }, T.provPop[pid] || p.name, ok ? null : h('em', {}, p.needsKey ? T.addKey : T.signInT)));
            for (const [mid, label] of Object.entries(p.models)) {
                const on = pid === s.provider && s.models[pid] === mid;
                popEl.append(h('button', { class: 'gs-pop-item' + (on ? ' on' : '') + (ok ? '' : ' locked'), role: 'menuitemradio', 'aria-checked': String(on),
                    html: `<span>${esc(label)}</span>${ICON.check.replace('<svg ', '<svg class="gs-check" ')}`,
                    onclick: async () => {
                        if (ok) { pick(pid, mid); return; }
                        // Not set up yet: switch to it and open AI Settings to add the key or sign in.
                        const saved = await changeSetting({ provider: pid, models: { [pid]: mid } });
                        if (saved && pid !== s.provider && turns.length) await newChat();
                        closePop();
                        openSettings();
                    } }));
            }
        }
        popEl.append(h('hr'), h('div', { class: 'gs-pop-label' }, T.effort));
        const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
        const effSeg = h('div', { class: 'gs-seg' });
        for (const v of levels) {
            effSeg.append(h('button', { class: 'gs-seg-btn' + (s.effort === v ? ' on' : ''), onclick: async () => {
                await changeSetting({ effort: v });
                await refreshSettings();
                [...effSeg.children].forEach((b, i) => b.classList.toggle('on', levels[i] === v));
            } }, h('span', { class: 'gs-seg-label' }, T.effortSeg[v])));
        }
        popEl.append(effSeg, h('hr'), h('button', { class: 'gs-pop-item', html: ICON.gear.replace('<svg ', '<svg class="gs-pop-ic" ') + `<span>${esc(T.allSettings)}</span>`, onclick: () => { closePop(); openSettings(); } }));
        popEl.lang = langCode();
        document.body.append(popEl);
        // The chip sits at the bottom of the panel, so the menu opens upwards when it has to.
        const r = ui.modelChip.getBoundingClientRect();
        const ph = popEl.offsetHeight;
        popEl.style.left = clamp(r.left, 8, innerWidth - popEl.offsetWidth - 8) + 'px';
        const below = r.bottom + 6 + ph <= innerHeight - 8;
        popEl.style.top = (below ? r.bottom + 6 : Math.max(8, r.top - 6 - ph)) + 'px';
        popEl.classList.toggle('up', !below);
        ui.modelChip.setAttribute('aria-expanded', 'true');
        const first = popEl.querySelector('.gs-pop-item.on') || popEl.querySelector('.gs-pop-item');
        if (first) first.focus({ preventScroll: true });
    }
    document.addEventListener('mousedown', (e) => { if (popEl && !popEl.contains(e.target) && !(ui.modelChip && ui.modelChip.contains(e.target))) closePop(); }, true);
    document.addEventListener('keydown', (e) => { if (popEl && e.key === 'Escape') { e.stopPropagation(); closePop(); ui.modelChip.focus(); } }, true);

    // ---------- docking: the panel sits beside GeoGebra instead of covering the drawing ----------
    function setPanelW(w, save) {
        panelW = Math.round(clamp(w, PANEL_MIN, Math.max(PANEL_MIN, Math.min(PANEL_MAX, window.innerWidth - GGB_MIN))));
        if (ui.panel) ui.panel.style.setProperty('--gs-panel-w', panelW + 'px');
        dockedVar();
        if (ui.resizer) ui.resizer.setAttribute('aria-valuenow', String(panelW));
        if (save) { try { localStorage.setItem('gs.panelW', String(panelW)); } catch (e) { /* ignore */ } }
    }
    // The palette and the settings sheet centre on GeoGebra beside the open panel,
    // when there is room for them there.
    function dockedVar() {
        const w = panelOpen && window.innerWidth - panelW >= 640 ? panelW : 0;
        document.documentElement.style.setProperty('--gs-docked-w', w + 'px');
    }
    function relayout() {
        const g = api();
        const w = window.innerWidth - (panelOpen ? panelW : 0);
        document.body.classList.toggle('gs-docked', panelOpen);
        if (g && g.setSize) { try { g.setSize(Math.max(GGB_MIN, w), window.innerHeight); } catch (e) { /* ignore */ } }
    }
    function togglePanel(force) {
        const was = panelOpen;
        panelOpen = typeof force === 'boolean' ? force : !panelOpen;
        ui.panel.classList.toggle('open', panelOpen);
        ui.panel.inert = !panelOpen;
        dockedVar();
        if (was !== panelOpen) relayout();
        if (panelOpen && !was) setTimeout(() => ui.input.focus({ preventScroll: true }), 180);
        if (!panelOpen) { closePop(); closeCtx(); }
    }
    window.addEventListener('resize', () => { setPanelW(panelW); if (panelOpen) setTimeout(relayout, 30); });

    // ---------- "What can it do?" ----------
    async function toggleCaps(force) {
        const open = typeof force === 'boolean' ? force : ui.caps.hidden;
        if (!open) {
            if (ui.caps.hidden) return;
            ui.caps.hidden = true;
            ui.helpBtn.setAttribute('aria-pressed', 'false');
            ui.helpBtn.classList.remove('on');
            return;
        }
        togglePanel(true);
        let caps = null;
        if (typeof host.capabilities === 'function') { try { caps = await host.capabilities(); } catch (e) { caps = null; } }
        if (!settings) await refreshSettings();
        showCaps(caps);
    }
    function showCaps(caps) {
        const groups = new Map(); // kind -> labels
        const list = caps && Array.isArray(caps.tools) ? caps.tools : null;
        if (list) {
            for (const t of list) {
                if (!t) continue;
                const k = KIND_ICON[t.kind] ? t.kind : 'tool';
                const label = String(t.label || t.name || '').trim();
                if (!groups.has(k)) groups.set(k, []);
                if (label && !groups.get(k).includes(label)) groups.get(k).push(label);
            }
        } else for (const [k, labels] of Object.entries(T.capBuiltin)) groups.set(k, labels.slice());
        const editsOff = !!(settings && !settings.allowEdits);
        if (editsOff && !groups.has('edit')) groups.set('edit', []);
        const order = ['read', 'look', 'compute', 'edit', 'plan', 'ask', 'tool'].filter((k) => groups.has(k));
        const version = (caps && caps.version) || (settings && settings.version) || '';
        const way = (label, keys) => h('div', { class: 'gs-way' }, h('span', {}, label), h('kbd', { class: 'gs-kbd' }, keys));
        ui.caps.replaceChildren(
            h('div', { class: 'gs-caps-head' }, h('button', { class: 'gs-back', onclick: () => toggleCaps(false) }, h('span', { html: ICON.back }), T.back)),
            h('h2', {}, T.capTitle),
            h('p', { class: 'gs-caps-intro' }, T.capIntro),
            h('div', { class: 'gs-cap-list' }, order.map((k) => {
                const off = k === 'edit' && editsOff;
                const [name, desc] = T.capKinds[k] || T.capKinds.tool;
                return h('div', { class: 'gs-cap' + (off ? ' off' : '') },
                    h('span', { class: 'gs-cap-ic', html: KIND_ICON[k] }),
                    h('div', { class: 'gs-cap-body' },
                        h('div', { class: 'gs-cap-name' }, name, off ? h('span', { class: 'gs-badge' }, T.capOff) : null,
                            off ? h('button', { class: 'gs-link', onclick: () => toggleEdits(true) }, T.capTurnOn) : null),
                        h('div', { class: 'gs-cap-desc' }, desc),
                        groups.get(k).length ? h('div', { class: 'gs-cap-tools' }, groups.get(k).map((l) => h('span', { class: 'gs-tag' }, l))) : null));
            })),
            h('div', { class: 'gs-caps-note' }, h('span', { class: 'gs-tip-ic', html: ICON.undo }), h('span', {}, T.capUndo)),
            h('div', { class: 'gs-label' }, T.capWays),
            h('div', { class: 'gs-ways' },
                way(T.wAsk, `${MOD}K`), way(T.wPanel, `${MOD}J`), way(T.wNew, `${SHIFT_MOD}K`), way(T.wSettings, `${MOD},`), way(T.wStop, `${MOD}.`), way(T.wRight, T.wRightKey)),
            version ? h('p', { class: 'gs-caps-about' }, T.capAbout(version)) : null);
        ui.caps.hidden = false;
        ui.caps.scrollTop = 0;
        ui.helpBtn.setAttribute('aria-pressed', 'true');
        ui.helpBtn.classList.add('on');
    }

    // ---------- command palette ----------
    let quickRows = [], quickAt = -1;
    function setQuickActive(i, scroll) {
        quickAt = i;
        quickRows.forEach((x, k) => { x.classList.toggle('active', k === i); x.setAttribute('aria-selected', String(k === i)); });
        if (scroll && quickRows[i]) quickRows[i].scrollIntoView({ block: 'nearest' });
    }
    // Asking while the AI is busy would be dropped, so keep the text in the composer instead.
    function askOrKeep(text, target) {
        if (!currentRun) { ask(text, target); return; }
        togglePanel(true);
        if (target) setContextChip(target);
        ui.input.value = text;
        autosize();
        syncSend();
        ui.input.focus();
    }
    function renderQuick() {
        const q = ui.quickInput.value.trim();
        const ql = q.toLowerCase();
        const t = pendingContext && pendingContext.target;
        const o = t && t.object;
        const go = (prompt) => () => ask(prompt, t || null);
        // Suggestions that fit what was right-clicked.
        const sug = currentRun ? [] : o
            ? [[ICON.explain, T.qExplain(o), go(T.pExplain(o))], [ICON.analyse, T.qAnalyse(o), go(T.pAnalyse(o))], [ICON.draw, T.qWork(o), go(T.pWork(o))]]
            : [[ICON.explain, T.qExplainAll, go(T.pExplainAll)], [ICON.check, T.qCheck, go(T.pCheck)], [ICON.draw, T.ex[0][2], go(T.ex[0][2])], [ICON.compute, T.ex[4][2], go(T.ex[4][2])]];
        const edits = !!(settings && settings.allowEdits);
        const cmds = [];
        // The fifth field marks the few commands listed before anything is typed;
        // the rest show up as soon as their name is typed.
        if (currentRun) cmds.push([ICON.stop, T.wStop, () => stopRun(), `${MOD}.`, true]);
        cmds.push([ICON.plus, T.newChat, () => { togglePanel(true); newChat(); }, `${SHIFT_MOD}K`, true],
            [ICON.panel, T.cPanel, () => togglePanel(), `${MOD}J`, true],
            [ICON.explain, T.whatCan, () => toggleCaps(true), null, true],
            [edits ? ICON.look : ICON.draw, edits ? T.cReadOnly : T.cAllow, () => toggleEdits()],
            [ICON.theme, isDark() ? T.cLight : T.cDark, () => setTheme(isDark() ? 'light' : 'dark')],
            [ICON.gear, T.settingsT, () => openSettings(), `${MOD},`, true]);
        if (turns.length) cmds.push([ICON.copy, T.cCopyChat, () => copyText(transcript())]);
        const match = (row) => (!ql ? row[4] !== false : row[1].toLowerCase().includes(ql));
        ui.quickList.replaceChildren();
        const add = (title, rows, tag) => {
            if (!rows.length) return;
            if (title) ui.quickList.append(h('div', { class: 'gs-quick-head' }, title));
            for (const [ic, label, run, keys] of rows) {
                const b = h('button', { class: 'gs-quick-item', role: 'option', tabindex: '-1', onclick: () => { closeQuick(); run(); } },
                    h('span', { class: 'gs-quick-ic', html: ic }), h('span', { class: 'gs-quick-label' }, label),
                    tag ? h('span', { class: 'gs-quick-tag' }, tag) : null, keys ? h('kbd', { class: 'gs-kbd' }, keys) : null, h('span', { class: 'gs-quick-enter', html: ICON.enter }));
                b.addEventListener('mousemove', () => { const k = quickRows.indexOf(b); if (k !== quickAt) setQuickActive(k); });
                ui.quickList.append(b);
            }
        };
        // One typed word that starts a command's word ("new", "sett") means that
        // command; anything longer is a question for the AI.
        const starts = (row) => !/\s/.test(ql) && ql.length > 1 && row[1].toLowerCase().split(/\s+/).some((w) => w.startsWith(ql));
        const direct = q ? cmds.filter(starts) : [];
        add(direct.length ? T.qCommands : null, direct);
        if (q) add(null, [[ICON.spark, q, () => askOrKeep(q, t || null)]], T.qAskTag);
        add(T.qSuggest, sug.filter(match));
        add(direct.length ? null : T.qCommands, cmds.filter((row) => (ql ? match(row) : !!row[4]) && !direct.includes(row)));
        quickRows = [...ui.quickList.querySelectorAll('.gs-quick-item')];
        // Nothing is chosen until you type or press an arrow, so a stray Enter never starts a run.
        setQuickActive(q ? 0 : -1);
    }
    // Where the keyboard was before a dialog opened, so closing it can put it back.
    let quickReturn = null, settingsReturn = null;
    const focusBack = (el) => { if (el && el.isConnected && typeof el.focus === 'function' && !(ui.panel && ui.panel.inert && ui.panel.contains(el))) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } };
    const outsideDialogs = (el) => (el && el !== document.body && !(ui.quick && ui.quick.contains(el)) && !(ui.settings && ui.settings.contains(el)) ? el : null);
    // Tab stays inside an open dialog.
    function trapTab(root, e) {
        if (e.key !== 'Tab') return;
        const els = [...root.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!els.length) return;
        const i = els.indexOf(document.activeElement);
        const next = e.shiftKey ? (i <= 0 ? els[els.length - 1] : els[i - 1]) : (i < 0 || i === els.length - 1 ? els[0] : els[i + 1]);
        e.preventDefault();
        next.focus();
    }
    function openQuick(target) {
        if (ui.quick.classList.contains('hidden')) quickReturn = outsideDialogs(document.activeElement);
        if (target !== undefined) pendingContext = target ? { target, label: target.label } : null;
        ui.quickCtx.textContent = pendingContext && pendingContext.label ? T.about + pendingContext.label : '';
        renderModelChip();
        ui.quickInput.value = '';
        renderQuick();
        ui.quick.classList.remove('hidden');
        ui.quickList.scrollTop = 0;
        setTimeout(() => ui.quickInput.focus(), 20);
    }
    function closeQuick() {
        if (ui.quick.classList.contains('hidden')) return;
        ui.quick.classList.add('hidden');
        const back = quickReturn;
        quickReturn = null;
        focusBack(back);
    }

    function setContextChip(target) {
        pendingContext = target ? { target, label: target.label } : null;
        ui.ctxChip.innerHTML = '';
        if (target && target.label) {
            ui.ctxChip.append(h('span', {}, T.about + target.label), h('button', { class: 'gs-ctx-x', title: T.remove, 'aria-label': T.remove, html: ICON.close, onclick: () => setContextChip(null) }));
            ui.ctxChip.classList.remove('hidden');
        } else ui.ctxChip.classList.add('hidden');
    }

    function submit() {
        const text = ui.input.value.trim();
        if (currentRun) {
            // The AI asked something and takes a typed answer: this is it.
            // Attached images wait in the tray for the next message.
            const a = currentRun.ask;
            if (!text || !a || !a.allowText) return;
            ui.input.value = '';
            autosize();
            a.answer(text);
            return;
        }
        if (!text && !pendingImages.length) return;
        if (imagesBusy) return; // still reading a pasted image; Enter again in a moment
        const images = pendingImages.splice(0);
        renderTray();
        ui.input.value = '';
        autosize();
        ask(text, pendingContext && pendingContext.target, images);
    }

    // ---------- images in the composer ----------
    // Each image is scaled down in the page (longest side IMG_EDGE px, under
    // about IMG_BYTES) and sent as PNG or JPEG, which every provider reads.
    const IMG_MAX = 6, IMG_EDGE = 1568, IMG_BYTES = 3.5 * 1024 * 1024;
    const b64Bytes = (b64) => Math.floor(b64.length / 4 * 3);
    function loadImage(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
            img.src = url;
        });
    }
    function readB64(file) {
        return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result).replace(/^data:[^,]*,/, ''));
            fr.onerror = () => reject(fr.error);
            fr.readAsDataURL(file);
        });
    }
    async function prepImage(file) {
        const img = await loadImage(file);
        const w = img.naturalWidth, hgt = img.naturalHeight;
        if (!w || !hgt) throw new Error('empty');
        // Small PNG and JPEG files go as they are.
        if (/^image\/(png|jpeg)$/.test(file.type) && Math.max(w, hgt) <= IMG_EDGE && file.size <= IMG_BYTES) {
            const data = await readB64(file);
            return { mime: file.type, data, url: `data:${file.type};base64,${data}`, w, h: hgt };
        }
        const k = Math.min(1, IMG_EDGE / Math.max(w, hgt));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k));
        c.height = Math.max(1, Math.round(hgt * k));
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, c.width, c.height);
        // PNG keeps screenshots and diagrams sharp; a photo that comes out too big goes as JPEG.
        let url = c.toDataURL('image/png'), mime = 'image/png';
        if (b64Bytes(url.slice(url.indexOf(',') + 1)) > IMG_BYTES) {
            const flat = document.createElement('canvas');
            flat.width = c.width; flat.height = c.height;
            const fg = flat.getContext('2d');
            fg.fillStyle = '#fff';
            fg.fillRect(0, 0, flat.width, flat.height);
            fg.drawImage(c, 0, 0);
            for (const q of [0.88, 0.75, 0.6]) {
                url = flat.toDataURL('image/jpeg', q); mime = 'image/jpeg';
                if (b64Bytes(url.slice(url.indexOf(',') + 1)) <= IMG_BYTES) break;
            }
        }
        const data = url.slice(url.indexOf(',') + 1);
        if (b64Bytes(data) > 5 * 1024 * 1024) throw new Error('too big');
        return { mime, data, url, w: c.width, h: c.height };
    }
    async function addImages(files) {
        files = files.filter((f) => f && (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(f.name || '')));
        if (!files.length) return;
        const room = IMG_MAX - pendingImages.length - imagesBusy;
        if (files.length > room) flash(T.imgMax(IMG_MAX), ...at(ui.attachBtn));
        const take = files.slice(0, Math.max(0, room));
        imagesBusy += take.length;
        syncSend();
        let bad = false;
        for (const f of take) {
            try { pendingImages.push(await prepImage(f)); } catch (e) { bad = true; }
            imagesBusy--;
            renderTray();
        }
        if (bad) flash(T.imgBad, ...at(ui.attachBtn));
        syncSend();
        ui.input.focus();
    }
    function renderTray() {
        if (!ui.tray) return;
        ui.tray.replaceChildren(...pendingImages.map((im, i) => h('div', { class: 'gs-thumb' },
            h('img', { src: im.url, alt: T.imgAlt(i + 1), draggable: 'false' }),
            h('button', { class: 'gs-thumb-x', type: 'button', title: T.removeImg, 'aria-label': `${T.removeImg} ${i + 1}`, html: ICON.close, onclick: () => { pendingImages.splice(pendingImages.indexOf(im), 1); renderTray(); syncSend(); ui.input.focus(); } }))));
        ui.tray.hidden = !pendingImages.length;
        syncSend();
    }
    // Dropping files anywhere on the panel adds the images. GeoGebra's own drop
    // handling (opening a .ggb file) never sees a drop on the panel.
    function wireDrop(el) {
        let depth = 0;
        const hasFiles = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
        el.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); if (depth++ === 0) el.classList.add('dropping'); });
        el.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; });
        el.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; e.stopPropagation(); if (--depth <= 0) { depth = 0; el.classList.remove('dropping'); } });
        el.addEventListener('drop', (e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            e.stopPropagation();
            depth = 0;
            el.classList.remove('dropping');
            addImages([...e.dataTransfer.files]);
        });
        el.setAttribute('data-drop', T.dropHere);
    }

    async function newChat() {
        await host.newChat();
        if (currentRun) { clearInterval(currentRun.timer); clearTimeout(currentRun.busyWait); }
        currentRun = null;
        turns.length = 0;
        ui.log.replaceChildren(ui.empty);
        stick = true;
        toggleCaps(false);
        setBusy(false);
        setContextChip(null);
        showJump(false);
    }

    function setBusy(b) {
        ui.panel.classList.toggle('busy', b);
        if (!b) ui.panel.classList.remove('waiting', 'retrying');
        syncSend();
    }

    // ---------- conversation rendering ----------
    // The thread follows new content until the user scrolls up, and follows
    // again once they are back at the bottom. Only the user's own scrolling
    // (wheel, touch, keys, scrollbar) lets go; content that shrinks or folds
    // never does. A ResizeObserver on the log follows growth that happens
    // later (fonts, math, cards unfolding).
    let stick = true, lastTop = 0, followUp = 0, userAt = 0, dragging = false;
    function pin() {
        const t = ui.thread;
        t.scrollTop = t.scrollHeight;
        lastTop = t.scrollTop;
    }
    // The jump button is only reachable (mouse, Tab, screen reader) while it shows.
    function showJump(on) {
        if (ui.jump.classList.contains('show') === on) return;
        ui.jump.classList.toggle('show', on);
        ui.jump.tabIndex = on ? 0 : -1;
        ui.jump.setAttribute('aria-hidden', String(!on));
    }
    function scrollDown(force) {
        if (force) stick = true;
        if (!stick) return;
        pin();
        if (!followUp) followUp = requestAnimationFrame(() => { followUp = 0; if (stick) pin(); });
    }
    // One question and the reply being written under it.
    function beginTurn(text, target, images) {
        if (ui.empty.isConnected) ui.empty.remove();
        toggleCaps(false);
        images = images || [];
        const userEl = h('div', { class: 'gs-msg gs-user' }, target && target.label ? h('div', { class: 'gs-about' }, T.about + target.label) : null,
            images.length ? h('div', { class: 'gs-user-imgs' }, ...images.map((im, i) => h('img', { src: im.url, alt: T.imgAlt(i + 1), draggable: 'false', style: `aspect-ratio:${im.w} / ${im.h}` }))) : null,
            text ? h('div', { class: 'gs-bubble' }, keepPairs(text)) : null);
        const bot = h('div', { class: 'gs-msg gs-bot' });
        // Only the words are a live region; the timer under them would be read out every second.
        const statusText = h('span', { class: 'gs-status-text', role: 'status' }, T.thinking);
        const statusMeta = h('span', { class: 'gs-status-meta', 'aria-hidden': 'true' });
        const status = h('div', { class: 'gs-status' }, h('span', { class: 'gs-pulse', 'aria-hidden': 'true', html: '<i></i><i></i><i></i>' }), statusText, statusMeta);
        bot.append(status);
        const turn = { text, target, images, userEl, bot, runId: null, raw: '' };
        userEl._gsTurn = bot._gsTurn = turn;
        ui.log.append(userEl, bot);
        turns.push(turn);
        let before = null;
        try { if (ready()) before = new Set(api().getAllObjectNames()); } catch (e) { /* ignore */ }
        const r = currentRun = {
            runId: null, turn, bot, status, statusText, statusMeta, phase: 'thinking', t0: Date.now(), timer: 0, queued: [],
            textEl: null, textBuf: '', allText: '', thinkEl: null, thinkBuf: '',
            tools: new Map(), running: [], cards: [], stepCount: 0, progress: null,
            plan: null, asks: new Map(), ask: null, results: new Map(), lastResult: null, looseChecks: [], before,
            context: null, attempt: null, retry: null, busyTries: 0, busyWait: 0,
        };
        r.timer = setInterval(() => { if (currentRun === r) updateStatus(r); else clearInterval(r.timer); }, 1000);
        scrollDown(true);
        setContextChip(null);
        setBusy(true);
        return r;
    }
    function attachRun(r, runId) {
        r.turn.runId = runId;
        if (currentRun !== r) return;
        r.runId = runId;
        const queued = r.queued;
        r.queued = [];
        for (const ev of queued) onEvent(ev);
    }
    const wireImages = (images) => (images || []).map((im) => ({ mime: im.mime, data: im.data }));
    async function ask(text, target, images) {
        if (!ready()) return;
        if (currentRun) return;
        if (!settings) await refreshSettings();
        togglePanel(true);
        const context = buildContext(target);
        const r = beginTurn(text, target, images);
        r.context = context;
        attachRun(r, await host.ask(text, context, wireImages(images)));
    }
    // The panel never asks while it shows a run, but main may still be winding the
    // last one down (just after Stop or New chat) and refuse with busy. Ask again in
    // a moment, a few times, before saying so.
    function busyAgain(r) {
        if (r.busyTries >= 10 || r.stepCount || r.textBuf || r.plan) return false;
        r.busyTries++;
        r.runId = null;
        r.queued = [];
        r.busyWait = setTimeout(async () => {
            r.busyWait = 0;
            if (currentRun !== r) return;
            attachRun(r, await host.ask(r.turn.text, r.context, wireImages(r.turn.images)));
        }, 300);
        return true;
    }
    // Stop, also while the panel is still waiting to ask again after a busy refusal.
    function stopRun() {
        const r = currentRun;
        if (r && r.busyWait) {
            clearTimeout(r.busyWait);
            r.busyWait = 0;
            finishRun(false);
            r.bot.append(h('div', { class: 'gs-ended' }, h('span', { class: 'gs-ended-ic', 'aria-hidden': 'true', html: ICON.stop }), T.stopped));
        }
        host.stop();
    }

    // Where a model step, or a retried attempt of it, began, so the text and
    // reasoning a failed attempt already streamed can be taken out again.
    function markAttempt(r) {
        r.attempt = { textEl: r.textEl, textBuf: r.textBuf, allLen: r.allText.length, allBreak: r.allTextBreak, thinkLen: r.thinkBuf.length, nodes: new Set(r.bot.children) };
    }
    function dropAttempt(r) {
        const a = r.attempt;
        if (!a) return;
        for (const el of [...r.bot.children]) {
            if (!a.nodes.has(el) && (el.classList.contains('gs-text') || el.classList.contains('gs-think'))) el.remove();
        }
        r.textEl = a.textEl && a.textEl.isConnected ? a.textEl : null;
        r.textBuf = r.textEl ? a.textBuf : '';
        if (r.textEl) { r.textEl._tail = null; r.textDirty = true; }
        r.allText = r.allText.slice(0, a.allLen);
        r.allTextBreak = a.allBreak;
        r.thinkBuf = r.thinkBuf.slice(0, a.thinkLen);
        if (r.thinkEl && !r.thinkEl.isConnected) r.thinkEl = null;
        else if (r.thinkEl) r.thinkDirty = true;
        scheduleRender();
    }
    // A passing API error: the step is tried again after a short wait. One quiet
    // line, the status line, says so and counts down; nothing stays behind.
    function retryNotice(r, ev) {
        if (ev.discardPartial) dropAttempt(r);
        const why = T.retryWhy[ev.why] || T.retryWhy.other;
        r.retry = { text: why(String(ev.provider || T.theAI)) + ', ' + T.retrying, attempt: +ev.attempt || 1, max: +ev.max || 1, until: Date.now() + Math.max(0, +ev.seconds || 0) * 1000 };
        r.status.classList.remove('hidden');
        r.status.classList.add('retry');
        ui.panel.classList.add('retrying');
        markAttempt(r);
        updateStatus(r);
        scrollDown();
    }

    // The line under a reply while it is being written: what the AI is doing
    // now, which step it is on and how long it has taken.
    function updateStatus(r) {
        let text;
        if (r.ask) text = T.waiting;
        else if (r.retry) text = r.retry.text;
        else if (r.plan && r.plan.active) text = r.plan.active; // the plan says best what is going on
        else if (r.running.length) text = T.working; // the running step right above says what
        else text = r.phase === 'working' ? T.working : T.thinking;
        if (r.statusText.textContent !== text) r.statusText.textContent = text;
        r.status.classList.toggle('waiting', !!r.ask);
        ui.panel.classList.toggle('waiting', !!r.ask);
        const p = r.progress;
        const n = p ? p.step : r.stepCount;
        const parts = [];
        if (n > 0) parts.push(p && p.max > 0 && p.step / p.max >= 0.5 ? T.stepOf(p.step, p.max) : T.step(n));
        const secs = Math.round((Date.now() - r.t0) / 1000);
        if (secs >= 3) parts.push(T.secs(secs));
        let meta = parts.join(' · ');
        if (r.retry && !r.ask) meta = T.retryMeta(Math.ceil((r.retry.until - Date.now()) / 1000), r.retry.attempt, r.retry.max);
        if (r.statusMeta.textContent !== meta) r.statusMeta.textContent = meta;
    }

    // ---------- streaming text ----------
    // Re-rendering a whole reply on every frame gets slow once it is long, and
    // it resets selection and hover. So finished blocks are rendered once and
    // only the unfinished tail is redrawn. stableCut() finds how far the text
    // is safe to freeze: a paragraph break that is not inside code, display
    // math or a list that may still continue.
    function stableCut(buf, from) {
        let cut = from, fences = 0, dollars = 0, brackets = 0, envs = 0;
        const re = /\n[ \t]*\n+/g;
        re.lastIndex = from;
        let last = from, m;
        while ((m = re.exec(buf))) {
            const seg = buf.slice(last, m.index);
            for (const line of seg.split('\n')) if (/^\s*(`{3,}|~{3,})/.test(line)) fences++;
            dollars += (seg.match(/\$\$/g) || []).length;
            brackets += (seg.match(/\\\[/g) || []).length - (seg.match(/\\\]/g) || []).length;
            envs += (seg.match(/\\begin\{/g) || []).length - (seg.match(/\\end\{/g) || []).length;
            last = m.index;
            const end = m.index + m[0].length;
            if (end >= buf.length) break;
            const next = buf.slice(end, end + 12);
            if (fences % 2 || dollars % 2 || brackets || envs) continue;
            if (/^(\s|[-*+•]\s|\d+[.)]\s|&gt;|>)/.test(next)) continue;
            cut = end;
        }
        return cut;
    }
    function renderText(r, final) {
        const el = r.textEl;
        if (!el) return;
        const buf = r.textBuf;
        if (final) {
            el.innerHTML = markdown(buf);
            el._tail = null;
            return;
        }
        if (!el._tail) {
            el.replaceChildren();
            el._tail = h('div', { class: 'gs-tail' });
            el.append(el._tail);
            el._stable = 0;
            el._tailSrc = null;
        }
        const cut = stableCut(buf, el._stable);
        if (cut > el._stable) {
            el._tail.insertAdjacentHTML('beforebegin', markdown(buf.slice(el._stable, cut)));
            el._stable = cut;
        }
        const tail = buf.slice(el._stable);
        if (tail !== el._tailSrc) { el._tail.innerHTML = markdown(tail); el._tailSrc = tail; }
    }
    // The text block new text goes into: the last thing before the status line.
    function textBlock(r) {
        if (r.textEl && r.textEl.nextSibling === r.status) return;
        if (r.textEl) renderText(r, true);
        r.textEl = h('div', { class: 'gs-text' });
        r.textBuf = '';
        r.bot.insertBefore(r.textEl, r.status);
    }
    let renderScheduled = false;
    function scheduleRender() {
        if (renderScheduled) return;
        renderScheduled = true;
        requestAnimationFrame(() => {
            renderScheduled = false;
            const r = currentRun;
            if (!r) return;
            if (r.textDirty) { r.textDirty = false; renderText(r, false); }
            if (r.thinkDirty && r.thinkEl) { r.thinkDirty = false; r.thinkEl.querySelector('.gs-think-body').innerHTML = markdown(r.thinkBuf); }
            scrollDown();
        });
    }

    function note(kind, ...kids) {
        return h('div', { class: 'gs-note' + (kind ? ' ' + kind : '') }, kind === 'warn' ? h('span', { class: 'gs-note-ic', html: ICON.warn }) : null, h('span', {}, ...kids));
    }
    const settingsLink = () => h('button', { class: 'gs-link', onclick: () => openSettings() }, T.openSettings);

    function onEvent(ev) {
        const r = currentRun;
        if (!r || !ev) return;
        if (!r.runId) { r.queued.push(ev); return; }
        if (ev.runId !== r.runId) return;
        // Anything the run does after a retry wait means it is going again.
        if (r.retry && ev.type !== 'notice') { r.retry = null; r.status.classList.remove('retry'); ui.panel.classList.remove('retrying'); updateStatus(r); }
        switch (ev.type) {
            case 'start':
                r.phase = 'thinking';
                markAttempt(r);
                updateStatus(r);
                break;
            case 'thinking-start':
                if (!r.thinkEl) {
                    r.thinkEl = h('details', { class: 'gs-think live' }, h('summary', { html: ICON.chevron + `<span>${esc(T.reasoning)}</span>` }), h('div', { class: 'gs-think-body' }));
                    r.bot.insertBefore(r.thinkEl, r.bot.firstChild);
                }
                break;
            case 'thinking':
                r.thinkBuf += ev.text;
                if (!r.thinkEl) onEvent(Object.assign({}, ev, { type: 'thinking-start' }));
                r.thinkDirty = true;
                scheduleRender();
                break;
            case 'text-start':
                r.allTextBreak = true;
                if (r.thinkEl) r.thinkEl.classList.remove('live');
                r.cards.forEach((c) => settleCard(c));
                if (r.textEl && r.textEl.nextSibling === r.status && r.textBuf.trim()) r.textBuf += '\n\n';
                textBlock(r);
                r.status.classList.add('hidden');
                break;
            case 'text':
                if (!r.textEl) onEvent({ runId: r.runId, type: 'text-start' });
                else if (r.textEl.nextSibling !== r.status) { textBlock(r); r.status.classList.add('hidden'); }
                if (r.allTextBreak) { if (r.allText) r.allText += '\n\n'; r.allTextBreak = false; }
                r.textBuf += ev.text;
                r.allText += ev.text;
                r.textDirty = true;
                scheduleRender();
                break;
            case 'tool-pending':
                r.phase = 'working';
                r.status.classList.remove('hidden');
                updateStatus(r);
                break;
            case 'tool-start': {
                if (r.thinkEl) r.thinkEl.classList.remove('live');
                r.phase = 'working';
                r.status.classList.remove('hidden');
                const kind = KIND_ICON[ev.kind] ? ev.kind : (KIND[ev.name] || 'tool');
                const label = ev.label ? String(ev.label) : '';
                // Planning, asking and self-checks show up as their own cards and lines, not as steps.
                if (kind === 'plan' || kind === 'ask' || ev.name === 'verify') { r.tools.set(ev.id, null); updateStatus(r); break; }
                r.stepCount++;
                const el = h('div', { class: 'gs-tool running', 'data-kind': kind },
                    h('span', { class: 'gs-tool-ic', html: KIND_ICON[kind] }),
                    h('span', { class: 'gs-tool-label' }, label || T.tool[ev.name] || ev.name),
                    h('span', { class: 'gs-tool-detail' }, toolDetail(ev.name, ev.input)));
                const card = stepsCard(r);
                card.list.append(el);
                card.rows.push(el);
                el._card = card;
                updateCard(card);
                r.tools.set(ev.id, el);
                r.running.push({ id: ev.id, label });
                updateStatus(r);
                scrollDown();
                break;
            }
            case 'tool-end': {
                const el = r.tools.get(ev.id);
                r.running = r.running.filter((x) => x.id !== ev.id);
                if (el) {
                    const good = ev.ok && !ev.partial;
                    el.classList.remove('running');
                    el.classList.add(good ? 'ok' : 'fail');
                    if (!good) { el.querySelector('.gs-tool-ic').innerHTML = ICON.warn; el.querySelector('.gs-tool-label').prepend(h('span', { class: 'gs-sr' }, T.failedSr)); }
                    if (ev.summary) el.querySelector('.gs-tool-detail').textContent = short(ev.summary, 90);
                    if (el._card) { if (!good) el._card.fails++; el._card.t1 = Date.now(); updateCard(el._card); }
                }
                if (!r.running.length) r.phase = 'thinking';
                updateStatus(r);
                break;
            }
            case 'progress':
                if (ev.step >= 0) { r.progress = { step: +ev.step || 0, max: +ev.max || 0 }; updateStatus(r); }
                markAttempt(r);
                break;
            case 'plan':
                renderPlan(r, ev.items);
                break;
            case 'ask-user':
                renderAsk(r, ev);
                break;
            case 'result':
                renderResult(r, ev);
                break;
            case 'verify':
                renderVerify(r, ev);
                break;
            case 'notice':
                if (ev.kind === 'retry') { retryNotice(r, ev); break; }
                r.bot.insertBefore(note('', ev.message), r.status);
                break;
            case 'needs-key':
                finishRun();
                r.bot.append(note('warn', ev.signIn ? T.needSignIn(ev.provider || 'ChatGPT') : T.needKey(ev.provider || 'Claude'), ' ', settingsLink()));
                openSettings();
                break;
            case 'error':
                if (ev.busy && busyAgain(r)) break;
                finishRun(ev.edited);
                if (ev.busy) {
                    // Not an error the user made: a quiet line, and the question back in the composer.
                    r.bot.append(note('', T.busyRefused));
                    if (!ui.input.value.trim()) { ui.input.value = r.turn.text; autosize(); syncSend(); }
                    break;
                }
                r.bot.append(note('warn', ev.message, ' ', /key/i.test(ev.message) ? settingsLink() : null));
                break;
            case 'stopped':
                finishRun(ev.edited);
                r.bot.append(h('div', { class: 'gs-ended' }, h('span', { class: 'gs-ended-ic', 'aria-hidden': 'true', html: ICON.stop }), T.stopped));
                break;
            case 'done':
                finishRun(ev.edited, ev.usage);
                break;
            // anything else is from a newer main process: ignore it
        }
    }

    function toolDetail(name, input) {
        input = input || {};
        if (name === 'run_commands') return short((input.commands || []).join('   '), 90);
        if (name === 'cas') return short(input.expression || '', 80);
        if (name === 'inspect_object' || name === 'style_object') return input.name || '';
        if (name === 'delete_objects') return (input.names || []).join(', ');
        if (name === 'set_view') return `x ${input.xmin}…${input.xmax}, y ${input.ymin}…${input.ymax}`;
        if (name === 'ggb_api') return short(`${input.method}(${(input.args || []).map((a) => JSON.stringify(a)).join(', ')})`, 90);
        if (name === 'get_xml') return input.name || T.wholeFile;
        if (name === 'set_xml') return input.mode === 'replace' ? T.replaceAll : T.merge;
        if (name === 'look') return input.view && input.view !== 'graphics' ? input.view : '';
        return '';
    }

    function finishRun(edited, usage) {
        const r = currentRun;
        if (!r) return;
        clearInterval(r.timer);
        r.status.remove();
        if (r.thinkEl) r.thinkEl.classList.remove('live');
        r.cards.forEach((c) => settleCard(c));
        settlePlan(r);
        for (const a of r.asks.values()) a.finish(null, true);
        r.bot.querySelectorAll('.gs-tool.running').forEach((el) => el.classList.remove('running'));
        r.running = [];
        const answers = [...r.results.values()].map((c) => `**${c.title.textContent}**\n\n${c.md}`);
        if (r.turn) r.turn.raw = [r.allText].concat(answers).filter((s) => s && s.trim()).join('\n\n');
        renderText(r, true);
        if (r.thinkEl) r.thinkEl.querySelector('.gs-think-body').innerHTML = markdown(r.thinkBuf || T.noSummary);
        if (edited) r.bot.append(changesBar(r));
        // input is uncached input only; all input read is input + cacheRead + cacheWrite.
        const tokIn = usage ? (+usage.input || 0) + (+usage.cacheRead || 0) + (+usage.cacheWrite || 0) : 0;
        if (usage && (tokIn || usage.output)) r.bot.append(h('div', { class: 'gs-usage', title: T.usageTitle }, T.usage(fmtTok(tokIn), fmtTok(usage.output || 0))));
        currentRun = null;
        setBusy(false);
        scrollDown();
    }

    // What the reply changed, with the one click that takes it back.
    function changesBar(r) {
        const snap = runHeavy ? runSnapshot : null;
        let added = [], removed = [];
        try {
            if (r.before && ready()) {
                const now = api().getAllObjectNames();
                const nowSet = new Set(now);
                added = now.filter((n) => !r.before.has(n));
                removed = [...r.before].filter((n) => !nowSet.has(n));
            }
        } catch (e) { /* ignore */ }
        const parts = [];
        if (added.length) parts.push(T.added(added.length));
        if (removed.length) parts.push(T.removed(removed.length));
        const title = h('span', { class: 'gs-changes-title' }, parts.length ? parts.join(' · ') : T.changed);
        const names = added.length ? h('span', { class: 'gs-changes-names' }, added.slice(0, 8).map(prettyName).join(', ') + (added.length > 8 ? '…' : '')) : null;
        const btn = h('button', { class: 'gs-btn-sm gs-undo', title: T.undoTitle, html: ICON.undo + `<span>${esc(T.undo)}</span>`, onclick: () => {
            try { if (snap) { api().setXML(snap); api().setUndoPoint(); } else api().undo(); } catch (e) { /* ignore */ }
            btn.disabled = true;
            btn.querySelector('span').textContent = T.undone;
            bar.classList.add('undone');
        } });
        const bar = h('div', { class: 'gs-changes' }, h('span', { class: 'gs-card-ic', html: ICON.draw }), h('span', { class: 'gs-changes-text' }, title, names), btn);
        return bar;
    }

    // ---------- plan: a live checklist ----------
    function renderPlan(r, items) {
        if (!Array.isArray(items)) return;
        items = items.filter((it) => it && it.text != null).map((it, i) => ({
            id: String(it.id != null ? it.id : i), text: String(it.text), status: it.status === 'active' || it.status === 'done' ? it.status : 'pending',
        }));
        let p = r.plan;
        if (!p) {
            if (!items.length) return;
            const meta = h('span', { class: 'gs-card-meta' });
            const head = h('button', { class: 'gs-card-head', 'aria-expanded': 'true' },
                h('span', { class: 'gs-card-ic', html: ICON.plan }), h('span', { class: 'gs-card-title' }, T.plan), meta, h('span', { class: 'gs-card-toggle', html: ICON.caret }));
            const list = h('ol', { class: 'gs-plan-list' });
            const bar = h('div', { class: 'gs-plan-bar' }, h('i'));
            const el = h('div', { class: 'gs-card gs-plan live' }, head, bar, h('div', { class: 'gs-fold' }, h('div', {}, list)));
            head.addEventListener('click', () => { const c = el.classList.toggle('collapsed'); head.setAttribute('aria-expanded', String(!c)); });
            r.bot.insertBefore(el, r.status);
            p = r.plan = { el, head, list, meta, bar: bar.firstChild, rows: new Map(), active: '', done: 0, total: 0 };
        }
        const seen = new Set();
        let done = 0, active = '';
        items.forEach((it, i) => {
            seen.add(it.id);
            let row = p.rows.get(it.id);
            if (!row) {
                row = h('li', { class: 'gs-plan-item' }, h('span', { class: 'gs-plan-mark', 'aria-hidden': 'true', html: ICON.check }), h('span', { class: 'gs-sr' }), h('span', { class: 'gs-plan-text' }));
                p.rows.set(it.id, row);
            }
            row.className = 'gs-plan-item ' + it.status;
            row.children[1].textContent = T.planState[it.status];
            const t = row.lastChild;
            if (t._src !== it.text) { t.innerHTML = inlineMd(it.text); t._src = it.text; }
            if (p.list.children[i] !== row) p.list.insertBefore(row, p.list.children[i] || null);
            if (it.status === 'done') done++;
            if (it.status === 'active' && !active) active = it.text;
        });
        for (const [id, row] of [...p.rows]) if (!seen.has(id)) { row.remove(); p.rows.delete(id); }
        p.active = plainOf(active);
        p.done = done;
        p.total = items.length;
        p.meta.textContent = T.planCount(done, items.length);
        p.bar.style.transform = `scaleX(${items.length ? done / items.length : 0})`;
        updateStatus(r);
        scrollDown();
    }
    function settlePlan(r) {
        const p = r.plan;
        if (!p) return;
        p.el.classList.remove('live');
        if (p.total && p.done === p.total) {
            p.meta.textContent = T.planDone(p.total);
            p.el.classList.add('collapsed', 'complete');
            p.head.setAttribute('aria-expanded', 'false');
        }
    }

    // ---------- ask-user: the AI needs something from you ----------
    const testAnswers = [];
    function sendAnswer(id, value) {
        testAnswers.push({ id, value });
        if (typeof host.answer !== 'function') return;
        try { const p = host.answer(id, value); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
    }
    function renderAsk(r, ev) {
        if (ev.id == null) return;
        const key = String(ev.id);
        const old = r.asks.get(key);
        if (old) { if (old.done) return; old.el.remove(); }
        const options = Array.isArray(ev.options) ? ev.options.filter((o) => o != null && String(o).trim()).map(String).slice(0, 9) : [];
        const allowText = ev.allowText === true || !options.length;
        const card = { id: ev.id, allowText, done: false, el: null, answer: null, finish: null };
        const body = h('div', { class: 'gs-ask-body' });
        // ended: the run stopped or finished before anyone answered.
        card.finish = (value, ended) => {
            if (card.done) return;
            card.done = true;
            card.el.classList.remove('live');
            card.el.classList.add('answered');
            body.replaceChildren(value == null ? h('span', { class: 'gs-ask-skipped' }, ended ? T.notAnswered : T.skipped) : h('span', { class: 'gs-ask-answer', html: inlineMd(value) }));
            skip.remove();
            if (r.ask === card) r.ask = [...r.asks.values()].reverse().find((a) => !a.done) || null;
            if (currentRun === r) { updateStatus(r); syncSend(); }
        };
        card.answer = (value) => { if (card.done) return; card.finish(value); sendAnswer(card.id, value); };
        const skip = h('button', { class: 'gs-link gs-ask-skip', onclick: () => card.answer(null) }, T.skip);
        if (options.length) {
            body.append(h('div', { class: 'gs-ask-options' }, options.map((o, i) => h('button', { class: 'gs-ask-opt', onclick: () => card.answer(o) },
                h('kbd', { class: 'gs-kbd', 'aria-hidden': 'true' }, String(i + 1)), h('span', { html: inlineMd(o) })))));
        }
        // A typed answer goes in the composer below, so there is one place to type.
        if (allowText) body.append(h('div', { class: 'gs-ask-hint' }, options.length ? T.orType : T.typeBelow));
        const qId = card.qId = 'gs-q-' + (++askSeq);
        card.el = h('div', { class: 'gs-card gs-ask live', role: 'group', 'aria-labelledby': qId },
            h('div', { class: 'gs-ask-head' }, h('span', { class: 'gs-card-ic', 'aria-hidden': 'true', html: ICON.askq }), h('span', { class: 'gs-card-title' }, T.askTitle), skip),
            h('div', { class: 'gs-ask-q gs-text', id: qId, html: markdown(String(ev.question || '')) }),
            body);
        // 1 to 9 pick an option while the card has focus.
        card.el.addEventListener('keydown', (e) => {
            if (card.done || e.metaKey || e.ctrlKey || e.altKey) return;
            const k = +e.key;
            if (k >= 1 && k <= options.length) { e.preventDefault(); card.answer(options[k - 1]); }
        });
        r.asks.set(key, card);
        r.ask = card;
        r.bot.insertBefore(card.el, r.status);
        r.cards.forEach((c) => settleCard(c));
        r.status.classList.remove('hidden');
        updateStatus(r);
        syncSend();
        scrollDown(true);
        // Take the keyboard only when the user is already in the panel, and never
        // from the composer: it answers too, and typed digits must not pick an option.
        const a = document.activeElement;
        if (panelOpen && (!a || a === document.body || (ui.panel.contains(a) && a !== ui.input))) {
            const first = card.el.querySelector('.gs-ask-opt') || ui.input;
            first.focus({ preventScroll: true });
        }
    }
    let askSeq = 0;

    // ---------- result: the checked final answer, set apart ----------
    function renderResult(r, ev) {
        const key = String(ev.id != null ? ev.id : 'r' + r.results.size);
        const md = String(ev.markdown || '');
        let c = r.results.get(key);
        if (!c) {
            const title = h('span', { class: 'gs-card-title' });
            const body = h('div', { class: 'gs-text gs-result-body' });
            const foot = h('div', { class: 'gs-result-foot' });
            const copyBtn = h('button', { class: 'gs-ghost', html: ICON.copy + `<span>${esc(T.copy)}</span>`, onclick: () => copyText(c.md).then(() => {
                const s = copyBtn.querySelector('span');
                s.textContent = T.copied;
                copyBtn.classList.add('done');
                setTimeout(() => { s.textContent = T.copy; copyBtn.classList.remove('done'); }, 1400);
            }) });
            const el = h('div', { class: 'gs-card gs-result' }, h('div', { class: 'gs-result-head' }, h('span', { class: 'gs-card-ic', html: ICON.answer }), title, copyBtn), body, foot);
            c = { el, title, body, foot, md: null };
            el._gsResult = c;
            r.results.set(key, c);
            r.bot.insertBefore(el, r.status);
            // Checks that came before the answer belong to it: move them into its footer.
            for (const line of r.looseChecks.splice(0)) foot.append(line);
        }
        c.title.textContent = ev.title ? String(ev.title) : T.result;
        if (c.md !== md) { c.md = md; c.body.innerHTML = markdown(md); }
        r.lastResult = c;
        scrollDown();
    }
    // A self-check: one quiet line, on the answer it belongs to when there is one.
    function renderVerify(r, ev) {
        const ok = ev.ok !== false;
        const line = h('div', { class: 'gs-verify ' + (ok ? 'ok' : 'bad') },
            h('span', { class: 'gs-verify-ic', html: ok ? ICON.check : ICON.warn }),
            h('span', { html: inlineMd(ev.text ? String(ev.text) : (ok ? T.checked : T.checkFailed)) }));
        if (r.lastResult) r.lastResult.foot.append(line);
        else { r.bot.insertBefore(line, r.status); r.looseChecks.push(line); }
        scrollDown();
    }

    // ---------- steps card: live while working, folds away when there are many ----------
    const LIVE_ROWS = 3;
    function stepsCard(r) {
        const prev = r.status.previousSibling;
        if (prev && prev._card && prev._card.live) return prev._card;
        const title = h('span', { class: 'gs-card-title' });
        const meta = h('span', { class: 'gs-card-meta' });
        const togText = h('span', {});
        const ic = h('span', { class: 'gs-card-ic gs-steps-ic', html: ICON.check });
        const head = h('button', { class: 'gs-card-head gs-steps-head', 'aria-expanded': 'false' }, ic, title, meta, h('span', { class: 'gs-card-toggle' }, togText, h('span', { html: ICON.caret })));
        const list = h('div', {});
        const el = h('div', { class: 'gs-steps live' }, head, h('div', { class: 'gs-fold' }, list));
        const card = { el, head, list, title, meta, togText, ic, rows: [], fails: 0, live: true, t0: Date.now(), t1: Date.now() };
        el._card = card;
        head.addEventListener('click', () => {
            const ex = !el.classList.contains('expanded');
            el.classList.toggle('expanded', ex);
            head.setAttribute('aria-expanded', String(ex));
            updateCard(card);
        });
        r.bot.insertBefore(el, r.status);
        r.cards.push(card);
        return card;
    }
    function settleCard(card) {
        if (!card.live) return;
        card.live = false;
        card.el.classList.remove('live');
        updateCard(card);
    }
    function updateCard(card) {
        const n = card.rows.length;
        const ex = card.el.classList.contains('expanded');
        card.rows.forEach((row, i) => row.classList.toggle('older', card.live && i < n - LIVE_ROWS));
        const headed = card.live ? n > LIVE_ROWS : n >= 3;
        card.el.classList.toggle('has-head', headed);
        card.el.classList.toggle('collapsed', !card.live && n >= 3);
        if (card.live) {
            card.title.textContent = T.working;
            card.meta.textContent = T.steps(n);
            card.togText.textContent = ex ? T.hideSteps : T.earlier(Math.max(0, n - LIVE_ROWS));
        } else {
            const secs = Math.round((card.t1 - card.t0) / 1000);
            card.title.textContent = T.steps(n);
            card.meta.innerHTML = [card.fails ? `<span class="bad">${esc(T.failed(card.fails))}</span>` : '', secs >= 1 ? esc(T.secs(secs)) : ''].filter(Boolean).join(' · ');
            card.togText.textContent = ex ? T.hideSteps : T.showSteps;
            card.ic.innerHTML = card.fails ? ICON.warn : ICON.check;
            card.ic.classList.toggle('bad', !!card.fails);
        }
    }
    function fmtTok(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); }
    function markEdited() { /* reserved for live indicators */ }

    // Outside links open in the browser (the test hook can record them instead).
    function openOut(url) {
        if (Array.isArray(test.externalLog)) { test.externalLog.push(url); return; }
        host.openExternal(url);
    }

    // ---------- copy, run, right-click menu, edit ----------
    async function copyText(text) {
        try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall back */ }
        const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0' });
        ta.value = text;
        document.body.append(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ }
        ta.remove();
        return ok;
    }
    let flashEl = null, flashTimer = 0;
    function flash(text, x, y) {
        if (!flashEl) { flashEl = h('div', { class: 'gs-flash' }); document.body.append(flashEl); }
        flashEl.textContent = text;
        flashEl.style.left = x + 'px';
        flashEl.style.top = y + 'px';
        flashEl.classList.add('show');
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => flashEl.classList.remove('show'), 1100);
    }
    const at = (el) => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top]; };

    // Plain text of a reply: Markdown markers gone, formulas kept as $LaTeX$.
    function plainText(root) {
        const c = root.cloneNode(true);
        c.querySelectorAll('.gs-tex').forEach((m) => { const t = m.getAttribute('data-tex'); m.replaceWith(m.classList.contains('gs-tex-d') ? `$$${t}$$` : `$${t}$`); });
        c.querySelectorAll('.gs-code-head').forEach((e) => e.remove());
        c.querySelectorAll('.gs-think, .gs-steps, .gs-plan, .gs-ask, .gs-verify, .gs-changes, .gs-usage, .gs-status, .gs-result-head button').forEach((e) => e.remove());
        const holder = h('div', { style: 'position:fixed;left:-9999px;top:0;white-space:normal' }, c);
        document.body.append(holder);
        const text = holder.innerText.replace(/\n{3,}/g, '\n\n').trim();
        holder.remove();
        return text;
    }
    function transcript() {
        return turns.map((t) => `**${T.you}:** ${t.text}\n\n**GeoSmart:** ${t.raw || (t.bot ? plainText(t.bot) : '')}`).join('\n\n---\n\n');
    }

    async function runCodeBlock(btn) {
        const code = btn.closest('.gs-code').querySelector('pre').innerText;
        const commands = code.split('\n').map((l) => l.trim()).filter((l) => l && !/^(#|\/\/)/.test(l));
        if (!commands.length || !ready()) return;
        const g = api();
        try { g.setErrorDialogsActive(false); } catch (e) { /* ignore */ }
        const r = await tools.run_commands({ commands });
        try { g.setErrorDialogsActive(true); g.setUndoPoint(); } catch (e) { /* ignore */ }
        const failed = (r.result || []).filter((x) => !x.ok).length;
        const [x, y] = at(btn);
        flash(failed ? T.failedN(failed, commands.length) : (commands.length === 1 ? T.done : T.ranN(commands.length)), x, y);
    }

    let ctxEl = null;
    function closeCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
    function showCtx(items, x, y) {
        closeCtx();
        ctxEl = h('div', { class: 'gs-ctx', role: 'menu' });
        keepKeys(ctxEl);
        for (const it of items) {
            if (it === '-') { if (ctxEl.lastChild && ctxEl.lastChild.tagName !== 'HR') ctxEl.append(h('hr')); continue; }
            ctxEl.append(h('button', { role: 'menuitem', disabled: it.disabled || false, html: (it.icon || '') + `<span>${esc(it.label)}</span>`, onclick: (e) => { closeCtx(); it.run(e); } }));
        }
        ctxEl.lang = langCode();
        document.body.append(ctxEl);
        const w = ctxEl.offsetWidth, hgt = ctxEl.offsetHeight;
        ctxEl.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
        ctxEl.style.top = Math.max(4, Math.min(y, innerHeight - hgt - 4)) + 'px';
        const first = ctxEl.querySelector('button:not(:disabled)');
        if (first) first.focus({ preventScroll: true });
        // Arrow keys move through the menu.
        ctxEl.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const btns = [...ctxEl.querySelectorAll('button:not(:disabled)')];
            const i = btns.indexOf(document.activeElement);
            const next = btns[(i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length];
            if (next) next.focus();
        });
    }

    function onThreadMenu(e) {
        const msg = e.target.closest('.gs-msg');
        if (!msg || !msg._gsTurn) return;
        e.preventDefault();
        e.stopPropagation();
        const turn = msg._gsTurn;
        const isUser = msg.classList.contains('gs-user');
        const sel = String(getSelection() || '').trim();
        const tex = e.target.closest('.gs-tex');
        const code = e.target.closest('.gs-code');
        const res = e.target.closest('.gs-result');
        const busy = !!currentRun;
        const items = [];
        if (sel) items.push({ label: T.copySel, icon: ICON.copy, run: () => copyText(sel) });
        if (tex) items.push({ label: T.copyTex, icon: ICON.tex, run: () => copyText(tex.getAttribute('data-tex')) });
        if (code) items.push({ label: T.copyCode, icon: ICON.copy, run: () => copyText(code.querySelector('pre').innerText) });
        if (code && code.classList.contains('gs-code-ggb')) items.push({ label: T.runGgb, icon: ICON.draw, run: () => runCodeBlock(code.querySelector('[data-gs-run]')) });
        if (res && res._gsResult) items.push({ label: T.copyAnswer, icon: ICON.copy, run: () => copyText(res._gsResult.md) });
        if (items.length) items.push('-');
        if (isUser) {
            items.push({ label: T.copyMsg, icon: ICON.copy, run: () => copyText(turn.text) });
            items.push({ label: T.editMsg, icon: ICON.draw, run: () => startEdit(turn) });
        } else {
            const done = currentRun == null || currentRun.turn !== turn;
            items.push({ label: T.copyReply, icon: ICON.copy, disabled: !done, run: () => copyText(plainText(turn.bot)) });
            items.push({ label: T.copyMd, icon: ICON.tex, disabled: !done || !turn.raw, run: () => copyText(turn.raw) });
            items.push({ label: T.editQ, icon: ICON.draw, run: () => startEdit(turn) });
            items.push({ label: T.retry, icon: ICON.retry, disabled: busy, run: () => resend(turn, turn.text) });
        }
        items.push('-');
        items.push({ label: T.cCopyChat, icon: ICON.copy, disabled: !turns.length, run: () => copyText(transcript()) });
        showCtx(items, e.clientX, e.clientY);
    }

    function startEdit(turn) {
        if (!turn.userEl.isConnected || turn.userEl.querySelector('.gs-edit')) return;
        const bubble = turn.userEl.querySelector('.gs-bubble');
        const ta = h('textarea', { spellcheck: 'false' });
        ta.value = turn.text;
        const cancel = () => { box.remove(); bubble.style.display = ''; };
        const send = () => { const t = ta.value.trim(); if (!t) return; cancel(); resend(turn, t); };
        ta.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
        });
        const box = h('div', { class: 'gs-edit' }, ta, h('div', { class: 'gs-edit-row' },
            h('span', { class: 'gs-edit-hint' }, T.editHint),
            h('button', { class: 'gs-btn-sm', onclick: cancel }, T.cancel),
            h('button', { class: 'gs-btn-sm primary', onclick: send }, T.send)));
        bubble.style.display = 'none';
        bubble.after(box);
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        ta.style.height = Math.min(220, Math.max(64, ta.scrollHeight + 2)) + 'px';
    }

    // Drop this question and everything after it (here and in the AI's
    // memory of the chat), then ask again from that point.
    async function resend(turn, text) {
        if (currentRun) {
            stopRun();
            for (let i = 0; i < 100 && currentRun; i++) await sleep(50);
            if (currentRun) return;
        }
        const idx = turns.indexOf(turn);
        if (idx < 0) return;
        const gone = turns.splice(idx);
        await host.truncate(gone.map((t) => t.runId).filter(Boolean));
        let el = turn.userEl;
        while (el) { const next = el.nextSibling; el.remove(); el = next; }
        if (!turns.length) ui.log.append(ui.empty);
        await ask(text, turn.target, turn.images);
        const last = turns[turns.length - 1];
        if (last && text !== turn.text) last.userEl.append(h('div', { class: 'gs-edited' }, T.edited));
    }

    function wireThread(thread) {
        thread.addEventListener('contextmenu', onThreadMenu);
        // Middle-click and drag would also navigate or open a window: block them on links.
        thread.addEventListener('auxclick', (e) => { if (e.target.closest('a')) e.preventDefault(); });
        thread.addEventListener('dragstart', (e) => { if (e.target.closest('a')) e.preventDefault(); });
        thread.addEventListener('click', (e) => {
            // Every link in the thread opens outside; the GeoGebra window itself never navigates.
            const link = e.target.closest('a');
            if (link && thread.contains(link)) {
                e.preventDefault();
                if (link.hasAttribute('data-ext') && /^https:\/\//i.test(link.href)) openOut(link.href);
                return;
            }
            const run = e.target.closest('[data-gs-run]');
            if (run) { runCodeBlock(run); return; }
            const cp = e.target.closest('[data-gs-copy]');
            if (cp) { copyText(cp.closest('.gs-code').querySelector('pre').innerText).then(() => { const [x, y] = at(cp); flash(T.copied, x, y); }); return; }
            const tex = e.target.closest('.gs-tex');
            if (tex && !String(getSelection() || '')) { copyText(tex.getAttribute('data-tex')).then(() => flash(T.texCopied, e.clientX, e.clientY - 6)); }
        });
        const intent = () => { userAt = Date.now(); };
        thread.addEventListener('wheel', intent, { passive: true });
        thread.addEventListener('touchmove', intent, { passive: true });
        thread.addEventListener('keydown', (e) => { if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key)) intent(); });
        thread.addEventListener('pointerdown', () => { dragging = true; });
        window.addEventListener('pointerup', () => { if (dragging) { dragging = false; intent(); } }, true);
        thread.addEventListener('scroll', () => {
            closeCtx();
            const top = thread.scrollTop;
            const gap = thread.scrollHeight - top - thread.clientHeight;
            const byUser = dragging || Date.now() - userAt < 600;
            if (gap < 48) stick = true;
            else if (byUser && top < lastTop - 4) stick = false;
            lastTop = top;
            showJump(!stick && gap > 200);
        }, { passive: true });
        if (window.ResizeObserver) {
            const ro = new ResizeObserver(() => { if (stick) pin(); });
            ro.observe(thread);
            if (thread.firstChild) ro.observe(thread.firstChild);
        }
    }
    document.addEventListener('mousedown', (e) => { if (ctxEl && !ctxEl.contains(e.target)) closeCtx(); }, true);
    document.addEventListener('keydown', (e) => { if (ctxEl && e.key === 'Escape') { e.stopPropagation(); closeCtx(); } }, true);
    window.addEventListener('blur', closeCtx);

    // ---------- settings sheet ----------
    async function openSettings() {
        await refreshSettings();
        const s = settings;
        const pid = s.provider;
        const prov = s.providers[pid];
        const pname = T.provName[pid] || prov.name;
        const keyInput = h('input', { class: 'gs-field', type: 'password', placeholder: prov.hasKey ? T.keySavedPh(prov.keyHint) : (prov.keyPlaceholder || T.keyPh), autocomplete: 'off', spellcheck: 'false', 'aria-label': T.sKey(pname) });
        const keyStatus = h('div', { class: 'gs-key-status' + (prov.hasKey ? ' ok' : '') }, prov.hasKey ? T.keySaved(s.keyStore, prov.keyHint) : T.keyNone(prov.name));
        // Save is the main action; testing a key that is already saved is a quiet one.
        const saveBtn = h('button', { class: 'gs-btn' + (prov.hasKey ? '' : ' primary'), onclick: () => saveKey() }, prov.hasKey ? T.test : T.save);
        keyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveKey(); });
        keyInput.addEventListener('input', () => {
            const testing = prov.hasKey && !keyInput.value.trim();
            saveBtn.textContent = testing ? T.test : T.save;
            saveBtn.classList.toggle('primary', !testing);
        });
        async function saveKey() {
            const k = keyInput.value.trim();
            keyStatus.className = 'gs-key-status';
            if (!k) {
                if (!prov.hasKey) { keyInput.focus(); keyStatus.textContent = T.keyNone(prov.name); return; }
                keyStatus.textContent = T.keyTesting;
                const t = await host.testKey(pid, '');
                keyStatus.textContent = t.message; keyStatus.className = 'gs-key-status ' + (t.ok ? 'ok' : 'bad');
                return;
            }
            keyStatus.textContent = T.keyChecking;
            const t = await host.testKey(pid, k);
            if (!t.ok) { keyStatus.textContent = t.message; keyStatus.className = 'gs-key-status bad'; return; }
            try {
                const r = await host.setKey(pid, k);
                keyInput.value = '';
                keyInput.placeholder = T.keySavedPh(r.keyHint);
                keyStatus.textContent = t.message + ' ' + T.savedDot;
                keyStatus.className = 'gs-key-status ok';
                await refreshSettings();
                openSettings();
            } catch (e) { keyStatus.textContent = String(e.message || e); keyStatus.className = 'gs-key-status bad'; }
        }
        const host_ = (u) => { try { return new URL(u).host; } catch (e) { return u; } };
        const ext = (url, text) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); openOut(url); } }, text || host_(url));
        const head = (title, sub) => h('div', { class: 'gs-sec-head' }, h('h3', {}, title), sub ? h('p', {}, sub) : null);
        const testBtn = (st) => h('button', { class: 'gs-btn', onclick: async () => { st.className = 'gs-key-status'; st.textContent = T.checking; const t = await host.testKey(pid, ''); st.textContent = t.message; st.className = 'gs-key-status ' + (t.ok ? 'ok' : 'bad'); } }, T.test);
        // Key section, or for a sign-in provider its status.
        let access;
        if (prov.needsKey) {
            access = h('section', {},
                head(T.sKey(pname)),
                h('div', { class: 'gs-key-row' }, keyInput, saveBtn),
                keyStatus,
                h('div', { class: 'gs-help' }, T.keyGet, ext(prov.keyUrl), T.keyStored(s.keyStore, prov.name), prov.note ? ' ' + prov.note : ''),
                prov.hasKey ? h('button', { class: 'gs-link danger', onclick: async () => { await host.clearKey(pid); openSettings(); } }, T.removeKey) : null);
        } else if (prov.signIn) {
            // Sign in with ChatGPT: the user's plan, no key.
            const st = h('div', { class: 'gs-key-status' + (prov.available.ok ? ' ok' : '') }, prov.available.message);
            // While the browser is open: a Cancel button, and after a while a hint for
            // the plan that ChatGPT will not share (the page then never comes back).
            const cancelBtn = h('button', { class: 'gs-btn gs-cg-cancel', type: 'button', hidden: true, onclick: () => { if (typeof host.chatgptCancel === 'function') host.chatgptCancel(); } }, T.cgCancel);
            const signInBtn = h('button', { class: 'gs-btn gs-chatgpt-btn', html: ICON.chatgpt + `<span>${esc(T.cgBtn)}</span>`, onclick: async () => {
                signInBtn.disabled = true; signInBtn.classList.add('waiting'); signInBtn.querySelector('span').textContent = T.cgWaiting;
                cancelBtn.hidden = false;
                st.className = 'gs-key-status'; st.textContent = T.cgFinish;
                const stuck = setTimeout(() => { if (signInBtn.isConnected && signInBtn.disabled) st.textContent = T.cgStuck; }, 45000);
                const r = await host.chatgptSignIn();
                clearTimeout(stuck);
                if (r && r.ok) return openSettings();
                cancelBtn.hidden = true;
                st.className = 'gs-key-status' + (r && r.cancelled ? '' : ' bad'); st.textContent = (r && r.message) || T.cgFailed;
                signInBtn.disabled = false; signInBtn.classList.remove('waiting'); signInBtn.querySelector('span').textContent = T.cgBtn;
            } });
            access = h('section', {},
                head(T.sConnect(pname)),
                st,
                prov.available.ok
                    ? h('div', { class: 'gs-key-row' }, testBtn(st), h('button', { class: 'gs-btn', onclick: async () => { await host.chatgptSignOut(); openSettings(); } }, T.signOut))
                    : h('div', { class: 'gs-key-row' }, signInBtn, cancelBtn),
                h('div', { class: 'gs-help' }, prov.note ? prov.note + ' ' : '', prov.manageUrl ? ext(prov.manageUrl, T.manage) : null, prov.manageUrl ? '. ' : '', T.cgHelp));
        } else {
            const st = h('div', { class: 'gs-key-status' + (prov.available.ok ? ' ok' : ' bad') }, prov.available.message || (prov.available.ok ? T.readyDot : T.notAvail));
            access = h('section', {},
                head(T.sConnect(pname)),
                st,
                prov.note ? h('div', { class: 'gs-help' }, prov.note) : null,
                prov.available.ok ? h('div', { class: 'gs-key-row' }, testBtn(st)) : null);
        }
        const seg = (name, options, value, onPick) => {
            const wrap = h('div', { class: 'gs-seg', role: 'radiogroup', 'data-name': name });
            for (const o of options) {
                const b = h('button', { class: 'gs-seg-btn' + (o.value === value ? ' on' : ''), role: 'radio', 'aria-checked': String(o.value === value), onclick: () => {
                    wrap.querySelectorAll('.gs-seg-btn').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
                    b.classList.add('on'); b.setAttribute('aria-checked', 'true');
                    onPick(o.value);
                } }, h('span', { class: 'gs-seg-label' }, o.label), o.sub ? h('span', { class: 'gs-seg-sub' }, o.sub) : null);
                wrap.append(b);
            }
            return wrap;
        };
        const effortNote = h('div', { class: 'gs-help' }, T.effortHelp[s.effort] || '');
        const save = async (partial) => { let r = null; try { r = await host.setSettings(partial); } catch (e) { /* refused */ } await refreshSettings(); return r; };
        const toggle = (label, sub, key) => {
            const input = h('input', { type: 'checkbox', class: 'gs-switch', role: 'switch' });
            input.checked = !!s[key];
            // Always show what was stored, also if main refused the change.
            input.addEventListener('change', async () => { await save({ [key]: input.checked }); if (settings) input.checked = !!settings[key]; });
            return h('label', { class: 'gs-toggle' }, h('span', {}, h('span', { class: 'gs-toggle-label' }, label), h('span', { class: 'gs-help' }, sub)), input);
        };
        const order = ['anthropic', 'chatgpt', 'openai', 'gemini'].filter((id) => s.providers[id]);
        const provReady = (p) => (p.needsKey ? p.hasKey : !!(p.available && p.available.ok));
        const provCards = h('div', { class: 'gs-provs', role: 'radiogroup', 'data-name': 'provider' }, order.map((id) => {
            const p = s.providers[id];
            const ok = provReady(p);
            return h('button', { class: 'gs-prov' + (id === pid ? ' on' : ''), role: 'radio', 'aria-checked': String(id === pid), 'data-value': id,
                onclick: async () => { if (id === pid) return; await save({ provider: id }); if (turns.length) await newChat(); openSettings(); } },
                h('span', { class: 'gs-prov-name' }, T.provName[id] || p.name),
                h('span', { class: 'gs-prov-sub' }, T.provSub[id] || ''),
                h('span', { class: 'gs-prov-state' + (ok ? ' ok' : '') }, ok ? T.ready : T.notSet));
        }));
        const models = Object.entries(prov.models).map(([value, label]) => ({ value, label }));
        const sheet = h('div', { class: 'gs-sheet' + (ui.settings.classList.contains('hidden') ? ' gs-enter-anim' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': T.sTitle, tabindex: '-1' },
            h('header', { class: 'gs-sheet-head' }, h('h2', {}, T.sTitle), h('button', { class: 'gs-icon-btn', html: ICON.close, title: T.close, 'aria-label': T.close, onclick: closeSettings })),
            order.length > 1 ? h('section', {},
                head(T.sProvider, T.sProviderHelp + (turns.length ? ' ' + T.sSwitch : '')),
                provCards) : null,
            access,
            h('section', {},
                head(T.sModel, T.sModelHelp),
                models.length > 1 ? seg('model', models, s.models[pid], (v) => save({ models: { [pid]: v } })) : h('div', { class: 'gs-help' }, models[0] ? models[0].label : '')),
            h('section', {},
                head(T.sEffort, T.sEffortHelp),
                seg('effort', ['low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({ value: v, label: T.effortSeg[v] })), s.effort, (v) => { effortNote.textContent = T.effortHelp[v]; save({ effort: v }); }),
                effortNote),
            h('section', {},
                head(T.sAllow),
                toggle(T.allowEdits, T.allowEditsSub, 'allowEdits'),
                toggle(T.showThinking, T.showThinkingSub, 'showThinking')),
            h('section', {},
                head(T.sLook),
                seg('theme', [{ value: 'auto', label: T.auto, sub: T.autoSub }, { value: 'light', label: T.light }, { value: 'dark', label: T.dark }], s.theme || 'auto', (v) => save({ theme: v }))),
            s.version ? h('footer', { class: 'gs-sheet-foot' }, T.capAbout(s.version)) : null);
        const top = ui.settings.firstChild ? ui.settings.firstChild.scrollTop : 0;
        const wasOpen = !ui.settings.classList.contains('hidden');
        if (!wasOpen) { settingsReturn = outsideDialogs(document.activeElement); tellSettingsOpen(true); }
        ui.settings.replaceChildren(sheet);
        ui.settings.classList.remove('hidden');
        if (wasOpen) sheet.scrollTop = top;
        if (prov.needsKey && !prov.hasKey) setTimeout(() => keyInput.focus({ preventScroll: wasOpen }), 50);
        else if (!wasOpen) sheet.focus({ preventScroll: true });
    }
    // The main process may only take key and setting changes while the sheet is open.
    const settingsLog = [];
    function tellSettingsOpen(open) {
        if (settingsLog.length < 50) settingsLog.push(!!open);
        if (typeof host.settingsOpen !== 'function') return Promise.resolve(false);
        try { const p = host.settingsOpen(!!open); return p && p.catch ? p.catch(() => false) : Promise.resolve(p); } catch (e) { return Promise.resolve(false); /* older main process */ }
    }
    const sheetOpen = () => !!(ui.settings && !ui.settings.classList.contains('hidden'));
    function closeSettings() {
        if (ui.settings.classList.contains('hidden')) return;
        ui.settings.classList.add('hidden');
        tellSettingsOpen(false);
        const back = settingsReturn;
        settingsReturn = null;
        focusBack(back);
    }

    // ---------- right-click integration ----------
    let lastRight = null;
    function areaAt(x, y) {
        const el = document.elementFromPoint(x, y);
        if (!el) return { area: 'other' };
        const av = el.closest && el.closest('.avItem');
        if (av) return { area: 'algebra', row: av };
        if (el.closest && el.closest('.EuclidianPanel')) return { area: 'graphics' };
        return { area: 'other' };
    }
    function graphPoint(x, y) {
        const vb = viewBounds();
        if (!vb) return null;
        const v = vb.px;
        const frame = $('.GeoGebraFrame.jsloaded') || $('.GeoGebraFrame');
        const fr = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
        const px = x - fr.left - v.left, py = y - fr.top - v.top;
        if (px < 0 || py < 0 || px > v.width || py > v.height) return null;
        const gx = v.xMin + px * v.invXscale;
        const gy = (v.yMin + v.height * v.invYscale) - py * v.invYscale;
        const r = (n) => Math.round(n * 100) / 100;
        return { x: r(gx), y: r(gy) };
    }
    function objectFromText(text) {
        if (!text) return null;
        const names = api().getAllObjectNames().slice().sort((a, b) => b.length - a.length);
        const clean = text.replace(/ /g, ' ').trim();
        for (const n of names) {
            const re = new RegExp('(^|[\\s:(,])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[\\s(=:,′\'])');
            if (re.test(clean)) return n;
        }
        return null;
    }
    function rowObject(row) {
        if (!row) return null;
        // Formulas are drawn on a canvas, so the readable text lives in aria-labels.
        const texts = [row.textContent || ''].concat([...row.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') || ''));
        const names = api().getAllObjectNames().slice().sort((a, b) => b.length - a.length);
        for (const raw of texts) {
            const t = raw.replace(/ /g, ' ').trim();
            if (!t) continue;
            for (const n of names) {
                if (t.startsWith(n + '(') || t.startsWith(n + ' ') || t.startsWith(n + '=') || t.startsWith(n + ':') || t === n) return n;
            }
        }
        return null;
    }

    document.addEventListener('contextmenu', (e) => {
        if (e.target.closest && e.target.closest('.gs-panel, .gs-quick-wrap, .gs-sheet-wrap, .gs-pop, .gs-ctx')) return;
        const a = areaAt(e.clientX, e.clientY);
        lastRight = { t: Date.now(), x: e.clientX, y: e.clientY, area: a.area, row: a.row, point: a.area === 'graphics' ? graphPoint(e.clientX, e.clientY) : null };
    }, true);
    document.addEventListener('pointerdown', (e) => {
        if (e.button !== 2) return;
        if (e.target.closest && e.target.closest('.gs-panel, .gs-quick-wrap, .gs-sheet-wrap, .gs-pop, .gs-ctx')) return;
        const a = areaAt(e.clientX, e.clientY);
        lastRight = { t: Date.now(), x: e.clientX, y: e.clientY, area: a.area, row: a.row, point: a.area === 'graphics' ? graphPoint(e.clientX, e.clientY) : null };
    }, true);

    function closeGgbPopup() {
        const opts = { bubbles: true, cancelable: true, clientX: 1, clientY: 1, button: 0, view: window };
        for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
            const Ctor = t.startsWith('pointer') ? PointerEvent : MouseEvent;
            document.body.dispatchEvent(new Ctor(t, opts));
        }
    }

    function menuItem(icon, label, onPick, extraClass) {
        const li = h('li', { class: 'gwt-MenuItem listMenuItem gs-item ' + (extraClass || ''), role: 'menuitem', tabindex: '0' },
            h('img', { class: 'gwt-Image gs-item-ic', src: svgImg(icon, '#000'), alt: '' }),
            h('span', { class: 'gs-item-label' }, label));
        const fire = (e) => { e.preventDefault(); e.stopPropagation(); closeGgbPopup(); setTimeout(onPick, 30); };
        li.addEventListener('click', fire, true);
        li.addEventListener('mousedown', (e) => e.stopPropagation(), true);
        li.addEventListener('pointerdown', (e) => e.stopPropagation(), true);
        li.addEventListener('mouseup', (e) => e.stopPropagation(), true);
        li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fire(e); });
        return li;
    }

    function decorateMenu(popup) {
        if (popup.__gs || popup.classList.contains('KeyBoard')) return;
        const bar = popup.querySelector('ul.gwt-MenuBar-vertical');
        if (!bar || !lastRight || Date.now() - lastRight.t > 1500) return;
        if (popup.closest('.gs-panel')) return;
        popup.__gs = true;
        const titleEl = bar.querySelector('.menuTitle');
        const title = titleEl ? titleEl.textContent : '';
        let object = objectFromText(title);
        if (!object && lastRight.area === 'algebra') object = rowObject(lastRight.row);
        if (lastRight.area === 'other' && !object) return;
        const target = { area: lastRight.area, point: lastRight.point, object, label: object ? (title && objectFromText(title) ? title.trim() : object) : (lastRight.point ? T.thePoint(lastRight.point.x, lastRight.point.y) : null) };
        if (object && target.label.length > 40) target.label = object;

        const items = [];
        if (object) {
            const type = (() => { try { return api().getObjectType(object); } catch (e) { return ''; } })();
            items.push(menuItem(ICON.explain, T.explain(object), () => askOrKeep(T.pExplain(object), target)));
            if (/function|curve|conic|parabola|hyperbola|ellipse|circle|polynomial|implicit/.test(type)) {
                items.push(menuItem(ICON.analyse, T.analyse(object), () => askOrKeep(T.pAnalyse(object), target)));
            } else if (/point/.test(type)) {
                items.push(menuItem(ICON.analyse, T.build(object), () => askOrKeep(T.pBuild(object), target)));
            } else {
                items.push(menuItem(ICON.analyse, T.work(object), () => askOrKeep(T.pWork(object), target)));
            }
        } else {
            items.push(menuItem(ICON.draw, T.draw, () => openQuick(target)));
        }
        items.push(menuItem(ICON.spark, T.ask, () => openQuick(target)));

        const sep = h('li', { class: 'menuSeparator neutral-300 gs-sep', role: 'presentation' });
        bar.append(sep, ...items);
        // Keep the popup inside the window after growing it.
        requestAnimationFrame(() => {
            const r = popup.getBoundingClientRect();
            if (r.bottom > window.innerHeight - 8) popup.style.top = Math.max(8, parseFloat(popup.style.top || 0) - (r.bottom - window.innerHeight + 8)) + 'px';
            if (r.right > window.innerWidth - 8) popup.style.left = Math.max(8, parseFloat(popup.style.left || 0) - (r.right - window.innerWidth + 8)) + 'px';
        });
    }

    new MutationObserver((muts) => {
        for (const m of muts) {
            for (const n of m.addedNodes) {
                if (n.nodeType !== 1) continue;
                if (n.classList.contains('gwt-PopupPanel')) decorateMenu(n);
                else if (n.querySelectorAll) n.querySelectorAll('.gwt-PopupPanel').forEach(decorateMenu);
            }
            if (m.type === 'attributes' && m.target.classList && m.target.classList.contains('gwt-PopupPanel')) decorateMenu(m.target);
        }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });

    // Option-right-click anywhere: straight to GeoSmart's quick bar.
    document.addEventListener('mousedown', (e) => {
        if (e.button === 2 && e.altKey) {
            e.preventDefault(); e.stopPropagation();
            const a = areaAt(e.clientX, e.clientY);
            openQuick({ area: a.area, point: a.area === 'graphics' ? graphPoint(e.clientX, e.clientY) : null, object: null, label: null });
        }
    }, true);

    // ---------- keyboard + menu bar ----------
    // On macOS the menu bar owns these shortcuts too; on Windows there is no
    // menu bar, so the page handles Ctrl+K / J / , / . / Shift+K itself.
    // Only these combinations are taken: with the panel closed, every other
    // key goes to GeoGebra untouched.
    document.addEventListener('keydown', (e) => {
        if (!modKey(e) || e.altKey) return;
        const k = e.key.toLowerCase();
        const take = () => { e.preventDefault(); e.stopPropagation(); };
        if (k === 'k' && !e.shiftKey) { take(); openQuick(null); }
        else if (k === 'k' && e.shiftKey && !IS_MAC) { take(); togglePanel(true); newChat(); }
        else if (k === 'j') { take(); togglePanel(); }
        else if (k === ',' && !IS_MAC) { take(); openSettings(); }
        else if (k === '.') { if (currentRun) { take(); stopRun(); } }
    }, true);
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !ui.quick) return;
        if (!ui.quick.classList.contains('hidden')) { e.stopPropagation(); closeQuick(); }
        else if (!ui.settings.classList.contains('hidden')) { e.stopPropagation(); closeSettings(); }
        else if (!ui.caps.hidden && ui.panel.contains(document.activeElement)) { e.stopPropagation(); toggleCaps(false); ui.helpBtn.focus(); }
    }, true);

    host.onMenu((action) => {
        switch (action) {
            case 'settings': openSettings(); break;
            case 'ask': openQuick(null); break;
            case 'toggle': togglePanel(); break;
            case 'new': togglePanel(true); newChat(); break;
            case 'stop': stopRun(); break;
            case 'explain-all': askOrKeep(T.pExplainAll, null); break;
            case 'check': askOrKeep(T.pCheck, null); break;
        }
    });
    host.onEvent(onEvent);
    // Arms main's gate: keys, provider, edits and ChatGPT sign-in change only while AI Settings is open.
    tellSettingsOpen(false);

    // ---------- test hooks ----------
    // Rebuild the whole UI, for switching language or platform labels in a test.
    function rebuild() {
        closePop(); closeCtx();
        if (ui.settings && !ui.settings.classList.contains('hidden')) tellSettingsOpen(false);
        if (currentRun) clearInterval(currentRun.timer);
        currentRun = null;
        turns.length = 0;
        pendingContext = null;
        mathCache.clear();
        for (const el of [ui.panel, ui.quick, ui.settings]) if (el) el.remove();
        buildUI();
        if (panelOpen) { ui.panel.classList.add('open'); ui.panel.inert = false; }
        return refreshSettings();
    }
    let fakeSeq = 0;
    const test = {
        decorateMenu, objectFromText, graphPoint, buildContext, turns, resend, startEdit, onThreadMenu, transcript, plainText, stableCut, showCaps,
        answers: testAnswers, settingsLog,
        // Start a reply without the main process, then feed it events with emit().
        fakeRun(text, target) {
            togglePanel(true);
            const r = beginTurn(text || 'Test', target || null);
            attachRun(r, 'test-' + (++fakeSeq));
            return r.runId;
        },
        // Feed one event straight into the event handler (the current run's id is filled in).
        emit(ev) {
            if (!currentRun) return false;
            onEvent(Object.assign({ runId: currentRun.runId }, ev));
            return true;
        },
        busy: () => !!currentRun,
        setLang(code) { T = STR[code === 'nb' ? 'nb' : 'en']; return rebuild(); },
        setPlatform(mac) { IS_MAC = !!mac; MOD = IS_MAC ? '⌘' : 'Ctrl+'; SHIFT_MOD = IS_MAC ? '⇧⌘' : 'Ctrl+Shift+'; return rebuild(); },
        setPanelWidth(w) { setPanelW(w, false); relayout(); return panelW; },
        refresh: () => refreshSettings(),
        // Set to an array to record outside links instead of opening the browser.
        externalLog: null,
        scrollState: () => { const t = ui.thread; return { stick, top: Math.round(t.scrollTop), max: t.scrollHeight - t.clientHeight }; },
    };

    // newChat: the New chat button's action (stops any run, clears the thread and state); resolves when done.
    window.GeoSmart = { runTool, ask, newChat: () => newChat(), openQuick, togglePanel, openSettings, markdown, _test: test };

    // ---------- boot ----------
    (async function boot() {
        buildUI();
        for (let i = 0; i < 600 && !ready(); i++) await sleep(100);
        document.body.classList.add('gs-ready');
        await refreshSettings();
        // Warm up the CAS in the background so the first "cas" tool call is instant.
        setTimeout(() => { try { api().evalCommandCAS('1+1'); } catch (e) { /* ignore */ } }, 1500);
        // Ask GeoGebra to load its scripting commands early (a no-op pan does it).
        setTimeout(() => { try { api().evalCommand('Pan(0,0)'); } catch (e) { /* loads in the background */ } }, 1800);
    })();
})();
