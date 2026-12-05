/* Discreet AI layer inside GeoGebra Classic 6 (renderer side).
 * - Adds a few AI items to GeoGebra's own right-click menus.
 * - Side panel (Cmd+J), quick-ask bar (Cmd+K), settings (Cmd+,).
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
        for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
        return el;
    };
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const api = () => window.ggbApplet;
    const ready = () => !!(api() && api().getXML && api().evalCommandGetLabels);

    const ICON = {
        spark: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.5l1.9 5.6a3 3 0 0 0 1.9 1.9l5.7 1.9-5.7 1.9a3 3 0 0 0-1.9 1.9L12 21.5l-1.9-5.8a3 3 0 0 0-1.9-1.9L2.5 11.9l5.7-1.9a3 3 0 0 0 1.9-1.9z" fill="currentColor"/><path d="M19 2l.6 1.7 1.7.6-1.7.6L19 6.6l-.6-1.7-1.7-.6 1.7-.6z" fill="currentColor" opacity=".7"/></svg>',
        send: '<svg viewBox="0 0 24 24"><path d="M12 19V5m0 0l-6 6m6-6l6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>',
        close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
        plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
        check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        warn: '<svg viewBox="0 0 24 24"><path d="M12 8v5m0 3.5v.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="9.2" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
        explain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.6M12 16.8v.1"/></svg>',
        analyse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18M5 16l4-6 4 3 6-9"/></svg>',
        draw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4-1 10.5-10.5a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 6.5l3 3"/></svg>',
        caret: '<svg class="gs-caret" viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        chevron: '<svg viewBox="0 0 12 12"><path d="M4.5 3l3 3-3 3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        enter: '<svg class="gs-enter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 5v7a3 3 0 0 1-3 3H5"/><path d="M9 11l-4 4 4 4"/></svg>',
        steps: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        // OpenAI's ChatGPT logo, from their Sign in with ChatGPT button assets.
        chatgpt: '<svg viewBox="0 0 21 21" fill="none" aria-hidden="true"><path d="M11.8102 19.1625C11.2327 19.1625 10.6841 19.0528 10.1643 18.8334C9.64459 18.6139 9.18259 18.3078 8.77834 17.9151C8.33944 18.0653 7.88322 18.1404 7.40967 18.1404C6.63582 18.1404 5.91972 17.9498 5.26137 17.5686C4.60302 17.1875 4.07172 16.6677 3.66747 16.0094C3.27477 15.351 3.07842 14.6176 3.07842 13.8091C3.07842 13.4742 3.12462 13.1103 3.21702 12.7176C2.75502 12.2903 2.39697 11.7994 2.14287 11.245C1.88877 10.679 1.76172 10.09 1.76172 9.47785C1.76172 8.85415 1.89454 8.25355 2.16019 7.67605C2.42584 7.09855 2.79544 6.6019 3.26899 6.1861C3.75409 5.75875 4.31427 5.46422 4.94952 5.30252C5.07657 4.64417 5.34222 4.05512 5.74647 3.53537C6.16227 3.00407 6.67047 2.58827 7.27107 2.28797C7.87167 1.98767 8.51269 1.83752 9.19414 1.83752C9.77164 1.83752 10.3203 1.94725 10.84 2.1667C11.3598 2.38615 11.8218 2.69222 12.226 3.08492C12.6649 2.93477 13.1211 2.8597 13.5947 2.8597C14.3685 2.8597 15.0846 3.05027 15.743 3.43142C16.4013 3.81257 16.9269 4.33232 17.3196 4.99067C17.7238 5.64902 17.9259 6.38245 17.9259 7.19095C17.9259 7.5259 17.8797 7.88973 17.7873 8.28242C18.2493 8.70977 18.6074 9.20643 18.8615 9.77238C19.1156 10.3268 19.2426 10.91 19.2426 11.5222C19.2426 12.1459 19.1098 12.7465 18.8442 13.324C18.5785 13.9015 18.2031 14.4039 17.718 14.8313C17.2445 15.2471 16.6901 15.5358 16.0548 15.6975C15.9278 16.3559 15.6564 16.9449 15.2406 17.4647C14.8363 17.996 14.3339 18.4118 13.7333 18.7121C13.1327 19.0124 12.4917 19.1625 11.8102 19.1625ZM7.53094 16.9969C8.10844 16.9969 8.61087 16.8756 9.03822 16.6331L12.2953 14.762C12.4108 14.6811 12.4686 14.5714 12.4686 14.4328V12.9429L8.27592 15.351C8.02182 15.5012 7.76772 15.5012 7.51362 15.351L4.23919 13.4626C4.23919 13.4973 4.23342 13.5377 4.22187 13.5839C4.22187 13.6301 4.22187 13.6994 4.22187 13.7918C4.22187 14.3808 4.36047 14.9237 4.63767 15.4203C4.92642 15.9054 5.32489 16.2866 5.83309 16.5638C6.34129 16.8525 6.90724 16.9969 7.53094 16.9969ZM7.70419 14.1729C7.77349 14.2076 7.83702 14.2249 7.89477 14.2249C7.95252 14.2249 8.01027 14.2076 8.06802 14.1729L9.36739 13.4279L5.19207 11.0024C4.93797 10.8523 4.81092 10.6271 4.81092 10.3268V6.56725C4.23342 6.82135 3.77142 7.21405 3.42492 7.74535C3.07842 8.2651 2.90517 8.8426 2.90517 9.47785C2.90517 10.0438 3.04954 10.5866 3.33829 11.1064C3.62704 11.6261 4.00242 12.0189 4.46442 12.2845L7.70419 14.1729ZM11.8102 18.0191C12.4224 18.0191 12.9768 17.8805 13.4734 17.6033C13.9701 17.3261 14.3628 16.9449 14.6515 16.4598C14.9403 15.9747 15.0846 15.4319 15.0846 14.8313V11.0891C15.0846 10.9505 15.0269 10.8465 14.9114 10.7772L13.5947 10.0149V14.8486C13.5947 15.1489 13.4676 15.3741 13.2135 15.5243L9.93912 17.4127C10.5051 17.817 11.1288 18.0191 11.8102 18.0191ZM12.4686 11.6781V9.32192L10.5108 8.21312L8.53579 9.32192V11.6781L10.5108 12.7869L12.4686 11.6781ZM7.40967 6.15145C7.40967 5.85115 7.53672 5.62592 7.79082 5.47577L11.0652 3.58735C10.4993 3.1831 9.87559 2.98097 9.19414 2.98097C8.58199 2.98097 8.02759 3.11957 7.53094 3.39677C7.03429 3.67397 6.64159 4.05512 6.35284 4.54022C6.07564 5.02532 5.93704 5.56817 5.93704 6.16878V9.89365C5.93704 10.0323 5.99479 10.142 6.11029 10.2228L7.40967 10.9851V6.15145ZM16.2108 14.4328C16.7883 14.1787 17.2445 13.786 17.5794 13.2547C17.9259 12.7234 18.0992 12.1459 18.0992 11.5222C18.0992 10.9562 17.9548 10.4134 17.6661 9.89365C17.3773 9.3739 17.0019 8.9812 16.5399 8.71555L13.3002 6.84445C13.2309 6.79825 13.1673 6.78092 13.1096 6.79248C13.0518 6.79248 12.9941 6.8098 12.9363 6.84445L11.637 7.5721L15.8296 10.0149C15.9567 10.0842 16.0491 10.1766 16.1068 10.2921C16.1761 10.3961 16.2108 10.5231 16.2108 10.6733V14.4328ZM12.7284 5.6317C12.9825 5.47 13.2366 5.47 13.4907 5.6317L16.7825 7.55477C16.7825 7.47393 16.7825 7.36997 16.7825 7.24292C16.7825 6.68852 16.6439 6.163 16.3667 5.66635C16.101 5.15815 15.7141 4.7539 15.2059 4.4536C14.7093 4.1533 14.1318 4.00315 13.4734 4.00315C12.8959 4.00315 12.3935 4.12442 11.9661 4.36697L8.70904 6.23808C8.59354 6.31892 8.53579 6.42865 8.53579 6.56725V8.0572L12.7284 5.6317Z" fill="currentColor"/></svg>',
    };
    const svgImg = (svg, color) => 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" style="color:${color}" `));

    // ---------- platform ----------
    const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
    const MOD = IS_MAC ? '⌘' : 'Ctrl+';
    const SHIFT_MOD = IS_MAC ? '⇧⌘' : 'Ctrl+Shift+';
    const modKey = (e) => (IS_MAC ? e.metaKey : e.ctrlKey);

    // ---------- language ----------
    const LANG = (new URLSearchParams(location.search).get('lang') || navigator.language || 'en').replace('_', '-');
    const NB = /^(nb|nn|no)\b/i.test(LANG);
    const T = NB ? {
        explain: (o) => `Forklar ${o} med KI`, analyse: (o) => `Analyser ${o} med KI`, build: (o) => `Bygg videre fra ${o} med KI`,
        work: (o) => `Bruk ${o} med KI`, draw: 'Tegn her med KI…', ask: 'Spør KI…', placeholder: 'Spør KI…',
        quick: 'Be KI tegne, løse eller forklare…', about: 'Om ',
        pExplain: (o) => `Forklar ${o}: hva det er, hvordan det er definert og hva det viser.`,
        pAnalyse: (o) => `Analyser ${o}: viktige egenskaper (nullpunkter, ekstremalpunkter, skjæringspunkter, asymptoter eller sentrum og radius, det som er relevant). Marker de viktige punktene i grafikkfeltet.`,
        pBuild: (o) => `Foreslå noen nyttige konstruksjoner med utgangspunkt i punktet ${o}, og lag den som passer best med resten av konstruksjonen min.`,
        pWork: (o) => `Bruk ${o} til å finne ut det som er interessant eller nødvendig her, og vis stegene.`,
        pExplainAll: 'Forklar konstruksjonen min steg for steg: hva hvert objekt er og hvordan de henger sammen.',
        pCheck: 'Sjekk konstruksjonen og eventuelle utregninger for feil. Pek ut det som er galt eller mistenkelig og hvordan det kan rettes. Ikke endre noe med mindre det åpenbart er feil.',
        greet: 'Hva skal vi jobbe med?', greetSub: 'Spør om konstruksjonen, eller høyreklikk noe i GeoGebra.',
        sug: ['Tegn f(x) = x³ − 3x og marker ekstremalpunktene', 'Forklar konstruksjonen min steg for steg', 'Lag en glider som roterer en trekant', 'Sjekk arbeidet mitt for feil'],
        steps: (n) => `${n} steg`, failed: (n) => `${n} feilet`, showSteps: 'Vis steg', hideSteps: 'Skjul steg', earlier: (n) => `${n} tidligere steg`,
        working: 'Jobber', thinking: 'Tenker', reasoning: 'Resonnering', undo: 'Angre endringene', undone: 'Angret',
        newChat: 'Ny samtale', settingsT: 'Innstillinger', close: 'Lukk', hintSend: 'Enter sender, Shift+Enter gir ny linje', allSettings: 'Alle innstillinger…', effort: 'Innsats', addKey: 'Legg til nøkkel', signInT: 'Logg inn',
        qAsk: 'Spør', qChoose: 'Velg', qClose: 'Lukk', qExplain: (o) => `Forklar ${o}`, qAnalyse: (o) => `Analyser ${o}`, qWork: (o) => `Bruk ${o}`, qDraw: 'Tegn noe her', qExplainAll: 'Forklar konstruksjonen min', qCheck: 'Sjekk arbeidet mitt',
    } : {
        explain: (o) => `Explain ${o} with AI`, analyse: (o) => `Analyse ${o} with AI`, build: (o) => `Build from ${o} with AI`,
        work: (o) => `Work with ${o} using AI`, draw: 'Draw here with AI…', ask: 'Ask AI…', placeholder: 'Ask AI…',
        quick: 'Ask AI to draw, solve or explain…', about: 'About ',
        pExplain: (o) => `Explain ${o}: what it is, how it is defined and what it shows.`,
        pAnalyse: (o) => `Analyse ${o}: key features (zeros, extrema, intercepts, asymptotes or centre and radius, as relevant). Mark the important points on the graph.`,
        pBuild: (o) => `Suggest a few useful constructions starting from point ${o} and build the one that fits the rest of my construction best.`,
        pWork: (o) => `Use ${o} to work out anything interesting or required here, showing the steps.`,
        pExplainAll: 'Explain my construction step by step: what each object is and how they relate.',
        pCheck: 'Check my construction and any calculations for mistakes. Point out anything wrong or suspicious and how to fix it. Do not change anything unless it is clearly broken.',
        greet: 'What should we work on?', greetSub: 'Ask about your construction, or right-click anything in GeoGebra.',
        sug: ['Draw f(x) = x³ − 3x and mark its extrema', 'Explain my construction step by step', 'Make a slider that rotates a triangle', 'Check my work for mistakes'],
        steps: (n) => (n === 1 ? "1 step" : `${n} steps`), failed: (n) => `${n} failed`, showSteps: 'Show steps', hideSteps: 'Hide steps', earlier: (n) => (n === 1 ? "1 earlier step" : `${n} earlier steps`),
        working: 'Working', thinking: 'Thinking', reasoning: 'Reasoning', undo: 'Undo changes', undone: 'Undone',
        newChat: 'New chat', settingsT: 'Settings', close: 'Close', hintSend: 'Enter to send, Shift+Enter for a new line', allSettings: 'All settings…', effort: 'Effort', addKey: 'Add key', signInT: 'Sign in',
        qAsk: 'Ask', qChoose: 'Choose', qClose: 'Close', qExplain: (o) => `Explain ${o}`, qAnalyse: (o) => `Analyse ${o}`, qWork: (o) => `Work with ${o}`, qDraw: 'Draw something here', qExplainAll: 'Explain my construction', qCheck: 'Check my work',
    };

    // ---------- state ----------
    let settings = null;
    let panelOpen = false;
    let currentRun = null; // { runId, el, ... }
    let pendingContext = null; // { label, text } shown as a chip above the composer
    const turns = []; // one per question: { text, target, userEl, bot, runId, raw }
    const PANEL_W = 400;

    async function refreshSettings() {
        settings = await host.getSettings();
        applyTheme();
        renderModelChip();
        return settings;
    }
    // Light or dark panel: the setting, or the system when it is Auto.
    const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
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
        return parts.join('\n');
    }

    // ---------- tools (called from the main process) ----------
    let casReady = false;
    async function casEval(expr) {
        const g = api();
        const before = new Set(g.getAllObjectNames());
        let out = g.evalCommandCAS(expr);
        for (let i = 0; i < 40 && (out === '?' || out === '') && !casReady; i++) {
            await sleep(150);
            out = g.evalCommandCAS(expr);
        }
        casReady = casReady || (out !== '?' && out !== '');
        // CAS evaluation can leave helper objects (e.g. integration constants) behind.
        for (const n of g.getAllObjectNames()) if (!before.has(n)) g.deleteObject(n);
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
            const names = g.getAllObjectNames();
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
                // when they work. So success = true OR the construction XML changed.
                const before = new Set(g.getAllObjectNames());
                const xml0 = g.getXML();
                let ok = false;
                // GeoGebra loads its scripting commands lazily: until then the first
                // SetColor/ZoomIn/... throws "Scripting commands not loaded yet".
                for (let attempt = 0; attempt < 20; attempt++) {
                    try { ok = g.evalCommand(cmd) === true; break; }
                    catch (e) {
                        ok = false;
                        if (!/not loaded yet/i.test(String(e && e.message || e))) break;
                        await new Promise((r) => setTimeout(r, 250));
                    }
                }
                if (!ok) { try { ok = g.getXML() !== xml0; } catch (e) { /* ignore */ } }
                if (!ok) {
                    results.push({ command: cmd, ok: false, error: 'No effect: GeoGebra rejected this command (unknown name, wrong arguments or syntax error) or it changed nothing. Check the English command syntax.' });
                } else {
                    okCount++;
                    const made = g.getAllObjectNames().filter((n) => !before.has(n));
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
            const gone = [], missing = [];
            for (const n of names) { if (g.exists(n)) { g.deleteObject(n); gone.push(n); } else missing.push(n); }
            return { ok: gone.length > 0, edited: gone.length > 0, result: { deleted: gone, missing }, error: gone.length ? undefined : 'None of these exist: ' + missing.join(', '), summary: 'Deleted ' + (gone.join(', ') || 'nothing') };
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
        html = `<span class="gs-tex${display ? ' gs-tex-d' : ''}" data-tex="${esc(tex)}" title="Click to copy LaTeX">${html}</span>`;
        if (mathCache.size > 800) mathCache.clear();
        mathCache.set(key, html);
        return html;
    }
    const pendingMath = (tex) => `<div class="gs-math gs-math-pending"><code>${esc(tex)}</code></div>`;
    const RUN_LANGS = /^(ggb|geogebra)$/i;
    function codeBlock(lang, code, open) {
        const run = RUN_LANGS.test(lang);
        const label = run ? 'GeoGebra' : (lang || 'Code');
        const btns = open ? '' : (run ? '<button class="gs-code-btn" data-gs-run>Run in GeoGebra</button>' : '') + '<button class="gs-code-btn" data-gs-copy>Copy</button>';
        return `<div class="gs-code${run ? ' gs-code-ggb' : ''}"><div class="gs-code-head"><span>${esc(label)}</span><span class="gs-code-btns">${btns}</span></div><pre><code>${esc(code)}</code></pre></div>`;
    }
    function inline(s) {
        // s is already HTML-escaped; \u0000n\u0000 placeholders hold code and math.
        return s
            .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" data-ext="1">$1</a>')
            .replace(/(^|[\s(])(https:\/\/[^\s<)]+[^\s<).,;:!?'"])/g, '$1<a href="$2" data-ext="1">$2</a>')
            .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
            .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^\w])__([^_]+?)__(?!\w)/g, '$1<strong>$2</strong>')
            .replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?!\*)/g, '$1<em>$2</em>')
            .replace(/(^|[^\w])_([^_\s](?:[^_]*[^_\s])?)_(?!\w)/g, '$1<em>$2</em>')
            .replace(/~~([^~]+)~~/g, '<del>$1</del>')
            .replace(/==([^=\s][^=]*?)==/g, '<mark>$1</mark>');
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

    // ---------- UI: launcher, panel, quick bar, settings ----------
    let ui = {};
    function buildUI() {
        ui.modelChip = h('button', { class: 'gs-chip gs-model', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => toggleModelPop() });
        ui.thread = h('div', { class: 'gs-thread' });
        setTimeout(wireThread, 0);
        const sugIcons = [ICON.draw, ICON.explain, ICON.analyse, ICON.check];
        ui.empty = h('div', { class: 'gs-empty' },
            h('h2', {}, T.greet),
            h('p', {}, T.greetSub),
            h('div', { class: 'gs-suggest' }, T.sug.map((t, i) => h('button', { class: 'gs-suggestion', html: sugIcons[i] + `<span>${esc(t)}</span>`, onclick: () => ask(t, null) }))));
        ui.thread.append(ui.empty);

        ui.ctxChip = h('div', { class: 'gs-context hidden' });
        ui.input = h('textarea', { class: 'gs-input', rows: 1, placeholder: T.placeholder, spellcheck: 'false', 'aria-label': T.placeholder });
        ui.input.addEventListener('input', () => { autosize(); syncSend(); });
        ui.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
            e.stopPropagation();
        });
        ['keyup', 'keypress'].forEach((t) => ui.input.addEventListener(t, (e) => e.stopPropagation()));
        ui.sendBtn = h('button', { class: 'gs-send idle', title: 'Send (Enter)', 'aria-label': 'Send', html: ICON.send, onclick: () => (currentRun ? host.stop() : submit()) });

        ui.panel = h('aside', { class: 'gs-panel', 'aria-label': 'AI assistant' },
            h('header', { class: 'gs-head' },
                h('span', { class: 'gs-title' }, h('span', { class: 'gs-mark', html: ICON.spark }), 'AI'),
                ui.modelChip,
                h('div', { class: 'gs-head-actions' },
                    h('button', { class: 'gs-icon-btn', title: `${T.newChat} (${SHIFT_MOD}K)`, 'aria-label': T.newChat, html: ICON.plus, onclick: newChat }),
                    h('button', { class: 'gs-icon-btn', title: `${T.settingsT} (${MOD},)`, 'aria-label': T.settingsT, html: ICON.gear, onclick: () => openSettings() }),
                    h('button', { class: 'gs-icon-btn', title: `${T.close} (${MOD}J)`, 'aria-label': T.close, html: ICON.close, onclick: () => togglePanel(false) }))),
            ui.thread,
            h('footer', { class: 'gs-composer' }, ui.ctxChip, h('div', { class: 'gs-input-row' }, ui.input, ui.sendBtn),
                h('div', { class: 'gs-composer-hint' }, h('span', {}, T.hintSend), h('button', { onclick: () => openQuick() }, `${MOD}K`))));

        // quick ask palette (Cmd/Ctrl+K)
        ui.quickInput = h('input', { class: 'gs-quick-input', placeholder: T.quick, spellcheck: 'false', 'aria-label': T.quick });
        ui.quickInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
            const items = [...ui.quickList.querySelectorAll('.gs-quick-item')];
            const at = items.findIndex((x) => x.classList.contains('active'));
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!items.length) return;
                const next = e.key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length - 1 : at - 1);
                items.forEach((x, k) => x.classList.toggle('active', k === next));
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const typed = ui.quickInput.value.trim();
                if (at >= 0 && !typed) items[at].click();
                else if (typed) { closeQuick(); ask(typed, pendingContext && pendingContext.target); }
            } else if (e.key === 'Escape') closeQuick();
        });
        ui.quickInput.addEventListener('input', () => {
            const typed = !!ui.quickInput.value.trim();
            ui.quickList.style.display = typed ? 'none' : '';
            ui.quickList.querySelectorAll('.gs-quick-item').forEach((x) => x.classList.remove('active'));
        });
        ['keyup', 'keypress'].forEach((t) => ui.quickInput.addEventListener(t, (e) => e.stopPropagation()));
        ui.quickCtx = h('div', { class: 'gs-quick-ctx' });
        ui.quickList = h('div', { class: 'gs-quick-list', role: 'listbox' });
        ui.quickModel = h('span', { class: 'gs-quick-model' });
        ui.quick = h('div', { class: 'gs-quick-wrap hidden', onmousedown: (e) => { if (e.target === ui.quick) closeQuick(); } },
            h('div', { class: 'gs-quick', role: 'dialog', 'aria-label': T.ask },
                h('div', { class: 'gs-quick-top' }, h('span', { class: 'gs-mark', html: ICON.spark }), ui.quickInput, ui.quickCtx),
                ui.quickList,
                h('div', { class: 'gs-quick-foot' },
                    h('span', {}, h('kbd', { class: 'gs-kbd' }, '↵'), T.qAsk),
                    h('span', {}, h('kbd', { class: 'gs-kbd' }, '↑↓'), T.qChoose),
                    h('span', {}, h('kbd', { class: 'gs-kbd' }, 'Esc'), T.qClose),
                    ui.quickModel)));

        ui.settings = h('div', { class: 'gs-sheet-wrap hidden', onmousedown: (e) => { if (e.target === ui.settings) closeSettings(); } });

        document.body.append(ui.panel, ui.quick, ui.settings);
    }
    function syncSend() { if (ui.sendBtn) ui.sendBtn.classList.toggle('idle', !currentRun && !ui.input.value.trim()); }
    function autosize() {
        ui.input.style.height = 'auto';
        ui.input.style.height = Math.min(160, ui.input.scrollHeight) + 'px';
    }
    const EFFORT_LABEL = { none: 'Fast', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
    function renderModelChip() {
        if (!ui.modelChip || !settings) return;
        const label = settings.modelLabel || settings.model;
        const eff = EFFORT_LABEL[settings.effortShown || settings.effort] || settings.effortShown || settings.effort;
        ui.modelChip.innerHTML = `<span>${esc(label)}</span><span class="gs-dot">·</span><span class="gs-muted">${esc(eff)}</span>${ICON.caret}`;
        ui.modelChip.title = settings.provider === 'chatgpt' ? 'Using your ChatGPT plan' : 'Model and effort';
        if (ui.quickModel) ui.quickModel.textContent = label;
    }

    // ---------- model popover: provider, model and effort in one place ----------
    let popEl = null;
    function closePop() { if (popEl) { popEl.remove(); popEl = null; ui.modelChip.setAttribute('aria-expanded', 'false'); } }
    async function toggleModelPop() {
        if (popEl) { closePop(); return; }
        await refreshSettings();
        const s = settings;
        const order = ['anthropic', 'chatgpt', 'openai', 'gemini'].filter((id) => s.providers[id]);
        const NAME = { anthropic: 'Claude', chatgpt: 'ChatGPT plan', openai: 'OpenAI', gemini: 'Gemini' };
        popEl = h('div', { class: 'gs-pop', role: 'menu' });
        const pick = async (pid, model) => {
            const switching = pid !== s.provider;
            await host.setSettings({ provider: pid, models: { [pid]: model } });
            if (switching && turns.length) await newChat();
            closePop();
            await refreshSettings();
        };
        for (const pid of order) {
            const p = s.providers[pid];
            const ready = p.needsKey ? p.hasKey : !!(p.available && p.available.ok);
            popEl.append(h('div', { class: 'gs-pop-label' }, NAME[pid] || p.name, ready ? null : h('em', {}, p.needsKey ? T.addKey : T.signInT)));
            for (const [mid, label] of Object.entries(p.models)) {
                const on = pid === s.provider && s.models[pid] === mid;
                popEl.append(h('button', { class: 'gs-pop-item' + (on ? ' on' : '') + (ready ? '' : ' locked'), role: 'menuitemradio', 'aria-checked': String(on),
                    html: `<span>${esc(label)}</span>${ICON.check.replace('<svg ', '<svg class="gs-check" ')}`,
                    onclick: async () => { if (!ready) { await host.setSettings({ provider: pid, models: { [pid]: mid } }); if (pid !== s.provider && turns.length) await newChat(); closePop(); openSettings(); return; } pick(pid, mid); } }));
            }
        }
        popEl.append(h('hr'), h('div', { class: 'gs-pop-label' }, T.effort));
        const effSeg = h('div', { class: 'gs-seg' });
        for (const [v, l] of [['low', 'Low'], ['medium', 'Med'], ['high', 'High'], ['xhigh', 'Extra'], ['max', 'Max']]) {
            effSeg.append(h('button', { class: 'gs-seg-btn' + (s.effort === v ? ' on' : ''), onclick: async () => { await host.setSettings({ effort: v }); await refreshSettings(); effSeg.querySelectorAll('.gs-seg-btn').forEach((b) => b.classList.toggle('on', b === effSeg.children[['low', 'medium', 'high', 'xhigh', 'max'].indexOf(v)])); } }, h('span', { class: 'gs-seg-label' }, l)));
        }
        popEl.append(effSeg, h('hr'), h('button', { class: 'gs-pop-item', html: ICON.gear.replace('<svg ', '<svg style="width:16px;height:16px;opacity:.65" ') + `<span>${esc(T.allSettings)}</span>`, onclick: () => { closePop(); openSettings(); } }));
        document.body.append(popEl);
        const r = ui.modelChip.getBoundingClientRect();
        popEl.style.left = Math.max(8, Math.min(r.left, innerWidth - popEl.offsetWidth - 8)) + 'px';
        popEl.style.top = (r.bottom + 6) + 'px';
        ui.modelChip.setAttribute('aria-expanded', 'true');
        const first = popEl.querySelector('.gs-pop-item.on') || popEl.querySelector('.gs-pop-item');
        if (first) first.focus({ preventScroll: true });
    }
    document.addEventListener('mousedown', (e) => { if (popEl && !popEl.contains(e.target) && !ui.modelChip.contains(e.target)) closePop(); }, true);
    document.addEventListener('keydown', (e) => { if (popEl && e.key === 'Escape') { e.stopPropagation(); closePop(); ui.modelChip.focus(); } }, true);

    // Dock the panel beside GeoGebra instead of covering the drawing.
    function relayout() {
        const g = api();
        const w = window.innerWidth - (panelOpen ? PANEL_W : 0);
        document.body.classList.toggle('gs-docked', panelOpen);
        if (g && g.setSize) { try { g.setSize(Math.max(480, w), window.innerHeight); } catch (e) { /* ignore */ } }
    }
    function togglePanel(force) {
        panelOpen = typeof force === 'boolean' ? force : !panelOpen;
        ui.panel.classList.toggle('open', panelOpen);
        relayout();
        if (panelOpen) setTimeout(() => ui.input.focus(), 180);
    }
    window.addEventListener('resize', () => { if (panelOpen) setTimeout(relayout, 30); });

    function openQuick(target) {
        if (target !== undefined) pendingContext = target ? { target, label: target.label } : null;
        const t = pendingContext && pendingContext.target;
        ui.quickCtx.textContent = pendingContext && pendingContext.label ? T.about + pendingContext.label : '';
        // Suggestions that fit what was right-clicked.
        const o = t && t.object;
        const rows = o
            ? [[ICON.explain, T.qExplain(o), T.pExplain(o)], [ICON.analyse, T.qAnalyse(o), T.pAnalyse(o)], [ICON.draw, T.qWork(o), T.pWork(o)]]
            : [[ICON.explain, T.qExplainAll, T.pExplainAll], [ICON.check, T.qCheck, T.pCheck], [ICON.draw, T.sug[0], T.sug[0]]];
        ui.quickList.innerHTML = '';
        ui.quickList.style.display = '';
        for (const [ic, label, prompt] of rows) {
            ui.quickList.append(h('button', { class: 'gs-quick-item', role: 'option', html: ic + `<span>${esc(label)}</span>` + ICON.enter,
                onmouseenter: (e) => ui.quickList.querySelectorAll('.gs-quick-item').forEach((x) => x.classList.toggle('active', x === e.currentTarget)),
                onclick: () => { closeQuick(); ask(prompt, t || null); } }));
        }
        renderModelChip();
        ui.quick.classList.remove('hidden');
        ui.quickInput.value = '';
        setTimeout(() => ui.quickInput.focus(), 20);
    }
    function closeQuick() { ui.quick.classList.add('hidden'); }

    function setContextChip(target) {
        pendingContext = target ? { target, label: target.label } : null;
        ui.ctxChip.innerHTML = '';
        if (target && target.label) {
            ui.ctxChip.append(h('span', {}, T.about + target.label), h('button', { class: 'gs-ctx-x', title: 'Remove', html: ICON.close, onclick: () => setContextChip(null) }));
            ui.ctxChip.classList.remove('hidden');
        } else ui.ctxChip.classList.add('hidden');
    }

    function submit() {
        const text = ui.input.value.trim();
        if (!text || currentRun) return;
        ui.input.value = '';
        autosize();
        ask(text, pendingContext && pendingContext.target);
    }

    async function newChat() {
        await host.newChat();
        currentRun = null;
        turns.length = 0;
        ui.thread.innerHTML = '';
        ui.thread.append(ui.empty);
        setBusy(false);
        setContextChip(null);
    }

    function setBusy(b) {
        ui.panel.classList.toggle('busy', b);
        ui.sendBtn.innerHTML = b ? ICON.stop : ICON.send;
        ui.sendBtn.setAttribute('aria-label', b ? 'Stop' : 'Send');
        ui.sendBtn.title = b ? `Stop (${MOD}.)` : 'Send (Enter)';
    }

    // ---------- conversation rendering ----------
    function scrollDown(force) {
        const t = ui.thread;
        if (force || t.scrollHeight - t.scrollTop - t.clientHeight < 140) t.scrollTop = t.scrollHeight;
    }
    async function ask(text, target) {
        if (!ready()) return;
        if (currentRun) return;
        if (!settings) await refreshSettings();
        togglePanel(true);
        if (ui.empty.isConnected) ui.empty.remove();
        const context = buildContext(target);
        const userEl = h('div', { class: 'gs-msg gs-user' }, target && target.label ? h('div', { class: 'gs-about' }, T.about + target.label) : null, h('div', { class: 'gs-bubble' }, text));
        const turn = { text, target, userEl, bot: null, runId: null, raw: '' };
        ui.thread.append(userEl);
        const bot = h('div', { class: 'gs-msg gs-bot' });
        const status = h('div', { class: 'gs-status' }, h('span', { class: 'gs-pulse', html: '<i></i><i></i><i></i>' }), h('span', {}, T.thinking));
        bot.append(status);
        ui.thread.append(bot);
        turn.bot = bot;
        userEl._gsTurn = bot._gsTurn = turn;
        turns.push(turn);
        scrollDown(true);
        setContextChip(null);
        setBusy(true);
        currentRun = { runId: null, turn, bot, status, textEl: null, textBuf: '', allText: '', thinkEl: null, thinkBuf: '', tools: new Map(), cards: [], queued: [], t0: Date.now() };
        syncSend();
        const runId = await host.ask(text, context);
        turn.runId = runId;
        if (currentRun) {
            currentRun.runId = runId;
            for (const ev of currentRun.queued) onEvent(ev);
            currentRun.queued = [];
        }
    }

    let renderScheduled = false;
    function scheduleRender() {
        if (renderScheduled) return;
        renderScheduled = true;
        requestAnimationFrame(() => {
            renderScheduled = false;
            const r = currentRun;
            if (!r) return;
            if (r.textEl) r.textEl.innerHTML = markdown(r.textBuf);
            if (r.thinkEl) r.thinkEl.querySelector('.gs-think-body').innerHTML = markdown(r.thinkBuf);
            scrollDown();
        });
    }

    const TOOL_LABEL = {
        get_construction: 'Read the construction', inspect_object: 'Inspected', cas: 'CAS', look: 'Looked at the drawing',
        run_commands: 'Ran', style_object: 'Styled', delete_objects: 'Deleted', set_view: 'Moved the view',
        ggb_api: 'API', get_xml: 'Read the XML', set_xml: 'Changed the XML', list_api: 'Listed the API',
    };

    function onEvent(ev) {
        const r = currentRun;
        if (!r) return;
        if (!r.runId) { r.queued.push(ev); return; }
        if (ev.runId !== r.runId) return;
        switch (ev.type) {
            case 'start':
                r.status.lastChild.textContent = T.thinking;
                break;
            case 'thinking-start':
                if (!r.thinkEl) {
                    r.thinkEl = h('details', { class: 'gs-think live' }, h('summary', { html: ICON.chevron + `<span>${esc(T.reasoning)}</span>` }), h('div', { class: 'gs-think-body' }));
                    r.bot.insertBefore(r.thinkEl, r.status);
                }
                break;
            case 'thinking':
                r.thinkBuf += ev.text;
                if (!r.thinkEl) onEvent(Object.assign({}, ev, { type: 'thinking-start' }));
                scheduleRender();
                break;
            case 'text-start':
                r.allTextBreak = true;
                if (r.thinkEl) r.thinkEl.classList.remove('live');
                r.cards.forEach((c) => settleCard(c));
                if (r.textEl && r.textBuf.trim()) { r.textBuf += '\n\n'; }
                if (!r.textEl) { r.textEl = h('div', { class: 'gs-text' }); r.bot.insertBefore(r.textEl, r.status); }
                else if (r.textEl.nextSibling !== r.status) { // a tool ran in between: start a new text block
                    r.textEl = h('div', { class: 'gs-text' }); r.textBuf = ''; r.bot.insertBefore(r.textEl, r.status);
                }
                r.status.classList.add('hidden');
                break;
            case 'text':
                if (!r.textEl) onEvent({ runId: r.runId, type: 'text-start' });
                if (r.allTextBreak) { if (r.allText) r.allText += '\n\n'; r.allTextBreak = false; }
                r.textBuf += ev.text;
                r.allText += ev.text;
                scheduleRender();
                break;
            case 'tool-pending':
                r.status.classList.remove('hidden');
                r.status.lastChild.textContent = T.working;
                break;
            case 'tool-start': {
                if (r.thinkEl) r.thinkEl.classList.remove('live');
                const el = h('div', { class: 'gs-tool running' }, h('span', { class: 'gs-tool-ic' }), h('span', { class: 'gs-tool-label' }, TOOL_LABEL[ev.name] || ev.name), h('span', { class: 'gs-tool-detail' }, toolDetail(ev.name, ev.input)));
                const card = stepsCard(r);
                card.list.append(el);
                card.rows.push(el);
                el._card = card;
                updateCard(card);
                r.tools.set(ev.id, el);
                r.status.classList.remove('hidden');
                r.status.lastChild.textContent = T.working;
                scrollDown();
                break;
            }
            case 'tool-end': {
                const el = r.tools.get(ev.id);
                if (el) {
                    el.classList.remove('running');
                    el.classList.add(ev.ok && !ev.partial ? 'ok' : 'fail');
                    el.querySelector('.gs-tool-ic').innerHTML = ev.ok && !ev.partial ? ICON.check : ICON.warn;
                    if (ev.summary) el.querySelector('.gs-tool-detail').textContent = short(ev.summary, 90);
                    if (el._card) { if (!(ev.ok && !ev.partial)) el._card.fails++; el._card.t1 = Date.now(); updateCard(el._card); }
                }
                r.status.lastChild.textContent = T.thinking;
                break;
            }
            case 'notice':
                r.bot.insertBefore(h('div', { class: 'gs-note' }, ev.message), r.status);
                break;
            case 'needs-key':
                finishRun();
                r.bot.append(h('div', { class: 'gs-note warn' }, ev.signIn ? `Continue with ${ev.provider} in AI Settings to start. ` : `Add your ${ev.provider || 'Claude'} API key to start. `, h('button', { class: 'gs-link', onclick: () => openSettings() }, 'Open Settings')));
                openSettings();
                break;
            case 'error':
                finishRun(ev.edited);
                r.bot.append(h('div', { class: 'gs-note warn' }, ev.message, ' ', /key/i.test(ev.message) ? h('button', { class: 'gs-link', onclick: () => openSettings() }, 'Open Settings') : null));
                break;
            case 'stopped':
                finishRun(ev.edited);
                r.bot.append(h('div', { class: 'gs-note' }, 'Stopped.'));
                break;
            case 'done':
                finishRun(ev.edited, ev.usage);
                break;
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
        if (name === 'get_xml') return input.name || 'whole file';
        if (name === 'set_xml') return input.mode === 'replace' ? 'replace all' : 'merge';
        if (name === 'look') return input.view && input.view !== 'graphics' ? input.view : '';
        return '';
    }

    function finishRun(edited, usage) {
        const r = currentRun;
        if (!r) return;
        r.status.remove();
        if (r.thinkEl) r.thinkEl.classList.remove('live');
        r.cards.forEach((c) => settleCard(c));
        if (r.turn) r.turn.raw = r.allText;
        if (r.textEl) r.textEl.innerHTML = markdown(r.textBuf);
        if (r.thinkEl) r.thinkEl.querySelector('.gs-think-body').innerHTML = markdown(r.thinkBuf || '_No summary._');
        r.bot.querySelectorAll('a[data-ext]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); host.openExternal(a.href); }));
        const foot = h('div', { class: 'gs-msg-foot' });
        if (edited) {
            const snap = runHeavy ? runSnapshot : null;
            const undoBtn = h('button', { class: 'gs-pill', html: ICON.undo + `<span>${esc(T.undo)}</span>`, onclick: () => {
                try { if (snap) { api().setXML(snap); api().setUndoPoint(); } else api().undo(); } catch (e) { /* ignore */ }
                undoBtn.disabled = true;
                undoBtn.querySelector('span').textContent = T.undone;
            } });
            foot.append(undoBtn);
        }
        if (usage && (usage.input || usage.output)) foot.append(h('span', { class: 'gs-usage', title: 'Tokens used (input incl. cache reads / output)' }, `${fmtTok(usage.input + usage.cacheRead)} in · ${fmtTok(usage.output)} out`));
        if (foot.childNodes.length) r.bot.append(foot);
        currentRun = null;
        setBusy(false);
        syncSend();
        scrollDown();
    }

    // ---------- steps card: live while working, folds away when there are many ----------
    const LIVE_ROWS = 3;
    function stepsCard(r) {
        const prev = r.status.previousSibling;
        if (prev && prev._card && prev._card.live) return prev._card;
        const title = h('span', { class: 'gs-steps-title' });
        const meta = h('span', { class: 'gs-steps-meta' });
        const togText = h('span', {});
        const ic = h('span', { class: 'gs-steps-ic', html: ICON.steps });
        const head = h('button', { class: 'gs-steps-head', 'aria-expanded': 'false' }, ic, title, meta, h('span', { class: 'gs-steps-toggle' }, togText, h('span', { html: ICON.caret })));
        const list = h('div', {});
        const el = h('div', { class: 'gs-steps live' }, head, h('div', { class: 'gs-steps-body' }, list));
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
            card.meta.textContent = '· ' + T.steps(n);
            card.togText.textContent = ex ? T.hideSteps : T.earlier(Math.max(0, n - LIVE_ROWS));
        } else {
            const secs = Math.round((card.t1 - card.t0) / 1000);
            card.title.textContent = T.steps(n);
            card.meta.innerHTML = (card.fails ? ` · <span class="bad">${esc(T.failed(card.fails))}</span>` : '') + (secs >= 1 ? ` · ${secs} s` : '');
            card.togText.textContent = ex ? T.hideSteps : T.showSteps;
            card.ic.innerHTML = card.fails ? ICON.warn : ICON.steps;
            card.ic.style.color = card.fails ? 'var(--gs-bad)' : '';
        }
    }
    function fmtTok(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); }
    function markEdited() { /* reserved for live indicators */ }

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
        c.querySelectorAll('.gs-think, .gs-tool, .gs-msg-foot, .gs-status').forEach((e) => e.remove());
        const holder = h('div', { style: 'position:fixed;left:-9999px;top:0;white-space:normal' }, c);
        document.body.append(holder);
        const text = holder.innerText.replace(/\n{3,}/g, '\n\n').trim();
        holder.remove();
        return text;
    }
    function transcript() {
        return turns.map((t) => `**You:** ${t.text}\n\n**AI:** ${t.raw || (t.bot ? plainText(t.bot) : '')}`).join('\n\n---\n\n');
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
        flash(failed ? `${failed} of ${commands.length} did not work` : (commands.length === 1 ? 'Done' : `Ran ${commands.length} commands`), x, y);
    }

    let ctxEl = null;
    function closeCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
    function showCtx(items, x, y) {
        closeCtx();
        ctxEl = h('div', { class: 'gs-ctx', role: 'menu' });
        for (const it of items) {
            if (it === '-') { if (ctxEl.lastChild && ctxEl.lastChild.tagName !== 'HR') ctxEl.append(h('hr')); continue; }
            ctxEl.append(h('button', { role: 'menuitem', disabled: it.disabled || false, html: (it.icon || '') + `<span>${esc(it.label)}</span>`, onclick: (e) => { closeCtx(); it.run(e); } }));
        }
        document.body.append(ctxEl);
        const w = ctxEl.offsetWidth, hgt = ctxEl.offsetHeight;
        ctxEl.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
        ctxEl.style.top = Math.max(4, Math.min(y, innerHeight - hgt - 4)) + 'px';
        const first = ctxEl.querySelector('button:not(:disabled)');
        if (first) first.focus({ preventScroll: true });
    }
    const IC_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
    const IC_EDIT = ICON.draw;
    const IC_RETRY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/></svg>';
    const IC_TEX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5H7l6 7-6 7h11"/></svg>';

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
        const busy = !!currentRun;
        const items = [];
        if (sel) items.push({ label: 'Copy selection', icon: IC_COPY, run: () => copyText(sel) });
        if (tex) items.push({ label: 'Copy LaTeX', icon: IC_TEX, run: () => copyText(tex.getAttribute('data-tex')) });
        if (code) items.push({ label: 'Copy code', icon: IC_COPY, run: () => copyText(code.querySelector('pre').innerText) });
        if (code && code.classList.contains('gs-code-ggb')) items.push({ label: 'Run in GeoGebra', icon: ICON.draw, run: () => runCodeBlock(code.querySelector('[data-gs-run]')) });
        if (items.length) items.push('-');
        if (isUser) {
            items.push({ label: 'Copy message', icon: IC_COPY, run: () => copyText(turn.text) });
            items.push({ label: 'Edit message', icon: IC_EDIT, run: () => startEdit(turn) });
        } else {
            const done = currentRun == null || currentRun.turn !== turn;
            items.push({ label: 'Copy reply', icon: IC_COPY, disabled: !done, run: () => copyText(plainText(turn.bot)) });
            items.push({ label: 'Copy as Markdown', icon: IC_TEX, disabled: !done || !turn.raw, run: () => copyText(turn.raw) });
            items.push({ label: 'Edit question', icon: IC_EDIT, run: () => startEdit(turn) });
            items.push({ label: 'Try again', icon: IC_RETRY, disabled: busy, run: () => resend(turn, turn.text) });
        }
        items.push('-');
        items.push({ label: 'Copy whole chat', icon: IC_COPY, disabled: !turns.length, run: () => copyText(transcript()) });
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
            h('span', { class: 'gs-edit-hint' }, 'Replies after this are replaced'),
            h('button', { class: 'gs-btn-sm', onclick: cancel }, 'Cancel'),
            h('button', { class: 'gs-btn-sm primary', onclick: send }, 'Send')));
        bubble.style.display = 'none';
        bubble.after(box);
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        ta.style.height = Math.min(220, Math.max(64, ta.scrollHeight + 2)) + 'px';
    }

    // Drop this question and everything after it (here and in Claude's
    // memory of the chat), then ask again from that point.
    async function resend(turn, text) {
        if (currentRun) {
            await host.stop();
            for (let i = 0; i < 100 && currentRun; i++) await sleep(50);
            if (currentRun) return;
        }
        const idx = turns.indexOf(turn);
        if (idx < 0) return;
        const gone = turns.splice(idx);
        await host.truncate(gone.map((t) => t.runId).filter(Boolean));
        let el = turn.userEl;
        while (el) { const next = el.nextSibling; el.remove(); el = next; }
        if (!turns.length) ui.thread.append(ui.empty);
        await ask(text, turn.target);
        const last = turns[turns.length - 1];
        if (last && text !== turn.text) last.userEl.append(h('div', { class: 'gs-edited' }, 'Edited'));
    }

    function wireThread() {
        ui.thread.addEventListener('contextmenu', onThreadMenu);
        ui.thread.addEventListener('click', (e) => {
            const run = e.target.closest('[data-gs-run]');
            if (run) { runCodeBlock(run); return; }
            const cp = e.target.closest('[data-gs-copy]');
            if (cp) { copyText(cp.closest('.gs-code').querySelector('pre').innerText).then(() => { const [x, y] = at(cp); flash('Copied', x, y); }); return; }
            const tex = e.target.closest('.gs-tex');
            if (tex && !String(getSelection() || '')) { copyText(tex.getAttribute('data-tex')).then(() => flash('LaTeX copied', e.clientX, e.clientY - 6)); }
        });
        ui.thread.addEventListener('scroll', closeCtx, { passive: true });
        document.addEventListener('mousedown', (e) => { if (ctxEl && !ctxEl.contains(e.target)) closeCtx(); }, true);
        document.addEventListener('keydown', (e) => { if (ctxEl && e.key === 'Escape') { e.stopPropagation(); closeCtx(); } }, true);
        window.addEventListener('blur', closeCtx);
    }

    // ---------- settings sheet ----------
    async function openSettings() {
        await refreshSettings();
        const s = settings;
        const pid = s.provider;
        const prov = s.providers[pid];
        const keyInput = h('input', { class: 'gs-field', type: 'password', placeholder: prov.hasKey ? `Saved (${prov.keyHint}). Paste a new key to replace it.` : (prov.keyPlaceholder || 'API key'), autocomplete: 'off', spellcheck: 'false' });
        ['keydown', 'keyup', 'keypress'].forEach((t) => keyInput.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'keydown' && e.key === 'Enter') saveKey(); }));
        const keyStatus = h('div', { class: 'gs-key-status' + (prov.hasKey ? ' ok' : '') }, prov.hasKey ? `Key saved in ${s.keyStore} (${prov.keyHint}).` : `No key yet. GeoSmart uses your own ${prov.name} API key.`);
        async function saveKey() {
            const k = keyInput.value.trim();
            keyStatus.className = 'gs-key-status';
            if (!k) {
                keyStatus.textContent = 'Testing saved key…';
                const t = await host.testKey(pid, '');
                keyStatus.textContent = t.message; keyStatus.className = 'gs-key-status ' + (t.ok ? 'ok' : 'bad');
                return;
            }
            keyStatus.textContent = 'Checking key…';
            const t = await host.testKey(pid, k);
            if (!t.ok) { keyStatus.textContent = t.message; keyStatus.className = 'gs-key-status bad'; return; }
            try {
                const r = await host.setKey(pid, k);
                keyInput.value = '';
                keyInput.placeholder = `Saved (${r.keyHint}). Paste a new key to replace it.`;
                keyStatus.textContent = t.message + ' Saved.';
                keyStatus.className = 'gs-key-status ok';
                refreshSettings();
            } catch (e) { keyStatus.textContent = String(e.message || e); keyStatus.className = 'gs-key-status bad'; }
        }
        const host_ = (u) => { try { return new URL(u).host; } catch (e) { return u; } };
        const ext = (url, text) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); host.openExternal(url); } }, text || host_(url));
        // Key section, or for a sign-in provider (Codex) its status.
        let access;
        if (prov.needsKey) {
            access = h('section', {},
                h('h3', {}, `${prov.name} API key`),
                h('div', { class: 'gs-key-row' }, keyInput, h('button', { class: 'gs-btn primary', onclick: saveKey }, prov.hasKey ? 'Test / Save' : 'Save')),
                keyStatus,
                h('div', { class: 'gs-help' }, 'Get a key at ', ext(prov.keyUrl), `. It is stored in ${s.keyStore} and only sent to ${prov.name}.`, prov.note ? ' ' + prov.note : ''),
                prov.hasKey ? h('button', { class: 'gs-link danger', onclick: async () => { await host.clearKey(pid); openSettings(); } }, 'Remove saved key') : null);
        } else if (prov.signIn) {
            // Sign in with ChatGPT: the user's plan, no key.
            const st = h('div', { class: 'gs-key-status' + (prov.available.ok ? ' ok' : '') }, prov.available.message);
            const busyBtn = (b, text) => { b.disabled = true; b.classList.add('waiting'); b.querySelector('span').textContent = text; };
            const signInBtn = h('button', { class: 'gs-btn gs-chatgpt-btn', html: ICON.chatgpt + '<span>Continue with ChatGPT</span>', onclick: async () => {
                busyBtn(signInBtn, 'Waiting for your browser…');
                st.className = 'gs-key-status'; st.textContent = 'Finish signing in in your browser, then come back here.';
                const r = await host.chatgptSignIn();
                if (r && r.ok) openSettings();
                else { st.className = 'gs-key-status bad'; st.textContent = (r && r.message) || 'Sign-in failed.'; signInBtn.disabled = false; signInBtn.classList.remove('waiting'); signInBtn.querySelector('span').textContent = 'Continue with ChatGPT'; }
            } });
            access = h('section', {},
                h('h3', {}, 'ChatGPT plan'),
                st,
                prov.available.ok
                    ? h('div', { class: 'gs-key-row' },
                        h('button', { class: 'gs-btn', onclick: async () => { st.className = 'gs-key-status'; st.textContent = 'Checking…'; const t = await host.testKey(pid, ''); st.textContent = t.message; st.className = 'gs-key-status ' + (t.ok ? 'ok' : 'bad'); } }, 'Test'),
                        h('button', { class: 'gs-btn', onclick: async () => { await host.chatgptSignOut(); openSettings(); } }, 'Sign out'))
                    : signInBtn,
                h('div', { class: 'gs-help' }, prov.note + ' ', ext(prov.manageUrl, 'Manage usage'), '. Sign-in happens on openai.com; GeoSmart never sees your password.'));
        } else {
            const st = h('div', { class: 'gs-key-status' + (prov.available.ok ? ' ok' : ' bad') }, prov.available.message || (prov.available.ok ? 'Ready.' : 'Not available.'));
            access = h('section', {},
                h('h3', {}, prov.name),
                st,
                prov.note ? h('div', { class: 'gs-help' }, prov.note) : null,
                prov.available.ok ? h('button', { class: 'gs-btn', onclick: async () => { st.className = 'gs-key-status'; st.textContent = 'Checking…'; const t = await host.testKey(pid, ''); st.textContent = t.message; st.className = 'gs-key-status ' + (t.ok ? 'ok' : 'bad'); } }, 'Test') : null);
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
        const effortHelp = {
            low: 'Fastest and cheapest. Good for quick drawings and simple questions.',
            medium: 'Balanced. A good default for most homework and constructions.',
            high: 'Thinks longer. Better for proofs, tricky geometry and multi-step builds.',
            xhigh: 'Extra careful. For hard problems where accuracy matters most.',
            max: 'No limit on effort. Slowest and most expensive.',
        };
        const effortNote = h('div', { class: 'gs-help' }, effortHelp[s.effort]);
        const save = async (partial) => { await host.setSettings(partial); await refreshSettings(); };
        const toggle = (label, sub, key) => {
            const input = h('input', { type: 'checkbox', class: 'gs-switch' });
            input.checked = !!s[key];
            input.addEventListener('change', () => save({ [key]: input.checked }));
            return h('label', { class: 'gs-toggle' }, h('span', {}, h('span', { class: 'gs-toggle-label' }, label), h('span', { class: 'gs-help' }, sub)), input);
        };
        const order = ['anthropic', 'chatgpt', 'openai', 'gemini'].filter((id) => s.providers[id]);
        const SUB = { anthropic: 'API key', chatgpt: 'Your plan', openai: 'API key', gemini: 'API key' };
        const LABEL = { anthropic: 'Claude', chatgpt: 'ChatGPT', openai: 'OpenAI', gemini: 'Gemini' };
        const models = Object.entries(prov.models).map(([value, label]) => ({ value, label }));
        const sheet = h('div', { class: 'gs-sheet', role: 'dialog', 'aria-label': 'AI Settings' },
            h('header', { class: 'gs-sheet-head' }, h('h2', {}, 'AI Settings'), h('button', { class: 'gs-icon-btn', html: ICON.close, title: 'Close', onclick: closeSettings })),
            order.length > 1 ? h('section', {},
                h('h3', {}, 'AI provider'),
                seg('provider', order.map((id) => ({ value: id, label: LABEL[id] || s.providers[id].name, sub: SUB[id] })), pid, async (v) => { await save({ provider: v }); if (turns.length) await newChat(); openSettings(); }),
                h('div', { class: 'gs-help' }, 'Switching starts a new chat.')) : null,
            access,
            h('section', {},
                h('h3', {}, 'Model'),
                models.length > 1 ? seg('model', models, s.models[pid], (v) => save({ models: { [pid]: v } })) : h('div', { class: 'gs-help' }, models[0] ? models[0].label : '')),
            h('section', {},
                h('h3', {}, 'Effort'),
                seg('effort', [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'xhigh', label: 'Extra' }, { value: 'max', label: 'Max' }], s.effort, (v) => { effortNote.textContent = effortHelp[v]; save({ effort: v }); }),
                effortNote),
            h('section', {},
                h('h3', {}, 'Appearance'),
                seg('theme', [{ value: 'auto', label: 'Auto', sub: 'Follows your system' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], s.theme || 'auto', (v) => save({ theme: v }))),
            h('section', {},
                toggle('Allow the AI to edit the construction', 'Off means it can read, look and explain, but never changes your drawing.', 'allowEdits'),
                toggle('Show reasoning summaries', 'A collapsible summary of how the AI approached the problem.', 'showThinking')));
        ui.settings.innerHTML = '';
        ui.settings.append(sheet);
        ui.settings.classList.remove('hidden');
        if (prov.needsKey && !prov.hasKey) setTimeout(() => keyInput.focus(), 50);
    }
    function closeSettings() { ui.settings.classList.add('hidden'); }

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
        if (e.target.closest && e.target.closest('.gs-panel, .gs-quick-wrap, .gs-sheet-wrap')) return;
        const a = areaAt(e.clientX, e.clientY);
        lastRight = { t: Date.now(), x: e.clientX, y: e.clientY, area: a.area, row: a.row, point: a.area === 'graphics' ? graphPoint(e.clientX, e.clientY) : null };
    }, true);
    document.addEventListener('pointerdown', (e) => {
        if (e.button !== 2) return;
        if (e.target.closest && e.target.closest('.gs-panel, .gs-quick-wrap, .gs-sheet-wrap')) return;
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
        const target = { area: lastRight.area, point: lastRight.point, object, label: object ? (title && objectFromText(title) ? title.trim() : object) : (lastRight.point ? `the point (${lastRight.point.x}, ${lastRight.point.y})` : null) };
        if (object && target.label.length > 40) target.label = object;

        const items = [];
        if (object) {
            const type = (() => { try { return api().getObjectType(object); } catch (e) { return ''; } })();
            items.push(menuItem(ICON.explain, T.explain(object), () => ask(T.pExplain(object), target)));
            if (/function|curve|conic|parabola|hyperbola|ellipse|circle|polynomial|implicit/.test(type)) {
                items.push(menuItem(ICON.analyse, T.analyse(object), () => ask(T.pAnalyse(object), target)));
            } else if (/point/.test(type)) {
                items.push(menuItem(ICON.analyse, T.build(object), () => ask(T.pBuild(object), target)));
            } else {
                items.push(menuItem(ICON.analyse, T.work(object), () => ask(T.pWork(object), target)));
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
    document.addEventListener('keydown', (e) => {
        if (!modKey(e) || e.altKey) return;
        const k = e.key.toLowerCase();
        const take = () => { e.preventDefault(); e.stopPropagation(); };
        if (k === 'k' && !e.shiftKey) { take(); openQuick(null); }
        else if (k === 'k' && e.shiftKey && !IS_MAC) { take(); newChat(); }
        else if (k === 'j') { take(); togglePanel(); }
        else if (k === ',' && !IS_MAC) { take(); openSettings(); }
        else if (k === '.') { if (currentRun) { take(); host.stop(); } }
    }, true);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (!ui.quick.classList.contains('hidden')) closeQuick();
            else if (!ui.settings.classList.contains('hidden')) closeSettings();
        }
    }, true);

    host.onMenu((action) => {
        switch (action) {
            case 'settings': openSettings(); break;
            case 'ask': openQuick(null); break;
            case 'toggle': togglePanel(); break;
            case 'new': newChat(); break;
            case 'stop': host.stop(); break;
            case 'explain-all': ask(T.pExplainAll, null); break;
            case 'check': ask(T.pCheck, null); break;
        }
    });
    host.onEvent(onEvent);

    window.GeoSmart = { runTool, ask, openQuick, togglePanel, openSettings, markdown, _test: { decorateMenu, objectFromText, graphPoint, buildContext, turns, resend, startEdit, onThreadMenu, transcript, plainText } };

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
