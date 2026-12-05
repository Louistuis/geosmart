// GeoSmart eval: decide pass/fail for one task given the model's final answer text.
// Pure Node, no dependencies. Usage: import { check } from './check.mjs'
//   check(task, answerText, { pageResult }) -> { pass, got, detail }
// Check types (task.check.type):
//   exact   : rational answer "p/q" or integer; candidate must equal it exactly
//   closed  : exact closed form (sqrt, pi, ln...) compared numerically to rel 1e-12;
//             a decimal approximation is rejected
//   numeric : decimal answer string; candidate must agree to check.digits significant digits
//             (BigInt arithmetic, so 30+ digits work); a closed form is also accepted when digits <= 12
//   set     : unordered list of values (answer is an array of strings), each exact or closed
//   tuple   : ordered list (points, vectors, flattened matrices)
//   expr    : expression in check.vars, compared by sampling; check.upToConstant for antiderivatives
//   object  : evaluated in the page by run.mjs; pass comes from opts.pageResult

// ---------- rationals ----------
const babs = (a) => (a < 0n ? -a : a);
function gcd(a, b) { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; }
export function rat(n, d = 1n) {
  n = BigInt(n); d = BigInt(d);
  if (d === 0n) throw new Error('division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const radd = (a, b) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
const rsub = (a, b) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
const rmul = (a, b) => rat(a.n * b.n, a.d * b.d);
const rdiv = (a, b) => rat(a.n * b.d, a.d * b.n);
const req = (a, b) => a.n === b.n && a.d === b.d;
function isqrt(n) {
  if (n < 0n) return null;
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}
export function parseDecimal(s) {
  // "-12.3450e-3" -> rational, exact
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s.trim());
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return null;
  const frac = m[3] ?? '';
  let n = BigInt((m[2] || '0') + frac);
  let d = 10n ** BigInt(frac.length);
  const e = m[4] ? parseInt(m[4], 10) : 0;
  if (e > 0) n *= 10n ** BigInt(e); else if (e < 0) d *= 10n ** BigInt(-e);
  if (m[1] === '-') n = -n;
  return rat(n, d);
}
export function rationalFromString(s) {
  const t = s.trim();
  const m = /^([+-]?\d+)\s*\/\s*(\d+)$/.exec(t);
  if (m) return rat(m[1], m[2]);
  return parseDecimal(t);
}

// ---------- LaTeX / text normalisation ----------
function matchBrace(s, i) {
  // s[i] === '{'; return index of matching '}'
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}') { depth--; if (depth === 0) return j; }
  }
  return -1;
}
function readGroup(s, i) {
  // read a {group} or single char/command after position i (skipping spaces)
  while (s[i] === ' ') i++;
  if (s[i] === '{') { const j = matchBrace(s, i); return [s.slice(i + 1, j), j + 1]; }
  if (s[i] === '\\') { const m = /^\\[a-zA-Z]+/.exec(s.slice(i)); return [m[0], i + m[0].length]; }
  return [s[i] ?? '', i + 1];
}
function replaceCommand(s, name, nargs, fn, optional = false) {
  let out = '';
  let i = 0;
  const re = new RegExp('\\\\' + name + '(?![a-zA-Z])', 'g');
  for (;;) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) { out += s.slice(i); break; }
    out += s.slice(i, m.index);
    let j = m.index + m[0].length;
    let opt = null;
    if (optional && s[j] === '[') { const k = s.indexOf(']', j); opt = s.slice(j + 1, k); j = k + 1; }
    const args = [];
    for (let a = 0; a < nargs; a++) { const [g, nj] = readGroup(s, j); args.push(g); j = nj; }
    out += fn(args, opt);
    i = j;
  }
  return out;
}
export function normalize(src) {
  let s = String(src).replace(/\{,\}/g, ',');
  s = s.replace(/[−–]/g, '-').replace(/[    ]/g, ' ');
  s = s.replace(/\$+/g, ' ').replace(/\\\{/g, '(').replace(/\\\}/g, ')').replace(/\\[()[\]]/g, ' ');
  s = s.replace(/\\in(?![a-zA-Z])|∈/g, ' ∈ ');
  s = s.replace(/\\pm(?![a-zA-Z])/g, '±').replace(/\\mp(?![a-zA-Z])/g, '∓');
  s = s.replace(/\\(left|right|displaystyle|textstyle|bigl|bigr|Bigl|Bigr|big|Big)(?![a-zA-Z])/g, '');
  s = s.replace(/\\[,;:! ]/g, ' ').replace(/\\q?quad/g, ' ').replace(/~/g, ' ');
  s = s.replace(/\\[dt]frac/g, '\\frac');
  s = s.replace(/\\(text|mathrm|operatorname|mathbf|textbf|mathit)\s*\{([^{}]*)\}/g, ' $2 ');
  s = s.replace(/\\(cdot|times)(?![a-zA-Z])/g, '*').replace(/[·×⋅]/g, '*');
  s = s.replace(/\\approx|≈/g, '≈');
  s = s.replace(/\\pi(?![a-zA-Z])|π/g, ' pi ');
  s = s.replace(/√\s*(\d+|[a-z])/g, 'sqrt($1)').replace(/√/g, 'sqrt');
  s = s.replace(/\\infty|∞/g, ' Infinity ');
  s = replaceCommand(s, 'frac', 2, ([a, b]) => `((${a})/(${b}))`);
  s = replaceCommand(s, 'sqrt', 1, ([a], n) => (n ? `((${a})^(1/(${n})))` : `sqrt(${a})`), true);
  s = s.replace(/\\(ln|log|sin|cos|tan|exp|arcsin|arccos|arctan|sinh|cosh|tanh)(?![a-zA-Z])/g, ' $1 ');
  s = s.replace(/\\[a-zA-Z]+/g, ' ');
  s = s.replace(/\{/g, '(').replace(/\}/g, ')');
  s = s.replace(/\*\*/g, '^');
  return s.replace(/\s+/g, ' ').trim();
}

// ---------- tokenizer / parser ----------
const FUNCS = new Set(['sqrt', 'ln', 'log', 'sin', 'cos', 'tan', 'exp', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'abs']);
const CONSTS = new Set(['pi', 'e', 'Infinity']);
function tokenize(s, vars) {
  const toks = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    const num = /^(\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+(?![a-zA-Z]))?/.exec(s.slice(i));
    if (num) { toks.push({ t: 'num', v: num[0] }); i += num[0].length; continue; }
    const id = /^[a-zA-Z]+/.exec(s.slice(i));
    if (id) {
      let w = id[0];
      i += w.length;
      // split a run of letters into known functions, constants, and single-letter variables
      while (w.length) {
        let hit = null;
        for (const f of [...FUNCS, ...CONSTS, ...vars].sort((a, b) => b.length - a.length)) {
          if (w.startsWith(f)) { hit = f; break; }
        }
        if (!hit) hit = w[0];
        toks.push({ t: FUNCS.has(hit) ? 'fn' : 'id', v: hit });
        w = w.slice(hit.length);
      }
      continue;
    }
    if ('+-*/^()|!'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`unexpected character '${c}'`);
  }
  // implicit multiplication
  const out = [];
  for (const tk of toks) {
    const prev = out[out.length - 1];
    const prevEnds = prev && (prev.t === 'num' || prev.t === 'id' || (prev.t === 'op' && (prev.v === ')' || prev.v === '!')));
    const curStarts = tk.t === 'num' || tk.t === 'id' || tk.t === 'fn' || (tk.t === 'op' && tk.v === '(');
    if (prevEnds && curStarts) out.push({ t: 'op', v: '*', implicit: true });
    out.push(tk);
  }
  return out;
}
function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const eat = (v) => { const tk = tokens[p]; if (!tk || tk.v !== v) throw new Error(`expected ${v}`); p++; return tk; };
  function expr() {
    let node = term();
    while (peek() && (peek().v === '+' || peek().v === '-') && peek().t === 'op') {
      const op = tokens[p++].v; node = { op, a: node, b: term() };
    }
    return node;
  }
  function term() {
    let node = unary();
    while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = tokens[p++].v; node = { op, a: node, b: unary() };
    }
    return node;
  }
  function unary() {
    if (peek() && peek().t === 'op' && (peek().v === '-' || peek().v === '+')) {
      const op = tokens[p++].v; const a = unary();
      return op === '-' ? { op: 'neg', a } : a;
    }
    return power();
  }
  function power() {
    let base = postfix();
    if (peek() && peek().t === 'op' && peek().v === '^') { p++; return { op: '^', a: base, b: unary() }; }
    return base;
  }
  function postfix() {
    let node = atom();
    while (peek() && peek().t === 'op' && peek().v === '!') { p++; node = { op: '!', a: node }; }
    return node;
  }
  function atom() {
    const tk = tokens[p++];
    if (!tk) throw new Error('unexpected end');
    if (tk.t === 'num') return { num: tk.v };
    if (tk.t === 'id') return { id: tk.v };
    if (tk.t === 'fn') {
      // optional power on function: sin^2(x)
      let pw = null;
      if (peek() && peek().v === '^') { p++; pw = atom(); if (peek() && peek().implicit) p++; }
      const arg = (peek() && peek().v === '(') ? atom() : unary();
      const node = { fn: tk.v, a: arg };
      return pw ? { op: '^', a: node, b: pw } : node;
    }
    if (tk.v === '(') { const e = expr(); eat(')'); return e; }
    if (tk.v === '|') { const e = expr(); eat('|'); return { fn: 'abs', a: e }; }
    throw new Error(`unexpected ${tk.v}`);
  }
  const tree = expr();
  if (p !== tokens.length) throw new Error(`trailing input at ${tokens[p].v}`);
  return tree;
}
export function parseExpr(text, vars = []) {
  return parse(tokenize(normalize(text), vars));
}
class NotRational extends Error {}
export function evalRational(node) {
  if (node.num !== undefined) return parseDecimal(node.num);
  if (node.id !== undefined) throw new NotRational(node.id);
  if (node.fn) {
    if (node.fn === 'sqrt') {
      const a = evalRational(node.a);
      const rn = isqrt(a.n), rd = isqrt(a.d);
      if (rn === null || rd === null || rn * rn !== a.n || rd * rd !== a.d) throw new NotRational('sqrt');
      return rat(rn, rd);
    }
    if (node.fn === 'abs') { const a = evalRational(node.a); return rat(babs(a.n), a.d); }
    throw new NotRational(node.fn);
  }
  const a = evalRational(node.a);
  switch (node.op) {
    case 'neg': return rat(-a.n, a.d);
    case '!': { if (a.d !== 1n || a.n < 0n || a.n > 5000n) throw new NotRational('!'); let r = 1n; for (let k = 2n; k <= a.n; k++) r *= k; return rat(r); }
  }
  const b = evalRational(node.b);
  switch (node.op) {
    case '+': return radd(a, b);
    case '-': return rsub(a, b);
    case '*': return rmul(a, b);
    case '/': return rdiv(a, b);
    case '^': {
      if (b.d !== 1n || babs(b.n) > 4096n) throw new NotRational('^');
      const r = rat(a.n ** babs(b.n), a.d ** babs(b.n));
      return b.n < 0n ? rdiv(rat(1n), r) : r;
    }
  }
  throw new Error('bad node');
}
export function evalFloat(node, env = {}) {
  if (node.num !== undefined) return Number(node.num);
  if (node.id !== undefined) {
    if (node.id in env) return env[node.id];
    if (node.id === 'pi') return Math.PI;
    if (node.id === 'e') return Math.E;
    if (node.id === 'Infinity') return Infinity;
    throw new Error(`unknown variable ${node.id}`);
  }
  if (node.fn) {
    const a = evalFloat(node.a, env);
    const f = { sqrt: Math.sqrt, ln: Math.log, log: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp,
      arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, abs: Math.abs }[node.fn];
    return f(a);
  }
  const a = evalFloat(node.a, env);
  if (node.op === 'neg') return -a;
  if (node.op === '!') { let r = 1; for (let k = 2; k <= a; k++) r *= k; return r; }
  const b = evalFloat(node.b, env);
  switch (node.op) {
    case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b;
    case '^': return a < 0 && Number.isInteger(1 / b) && (1 / b) % 2 === 1 ? -Math.pow(-a, b) : Math.pow(a, b);
  }
  throw new Error('bad node');
}

// ---------- final-answer extraction ----------
export function lastBoxed(text) {
  const i = text.lastIndexOf('\\boxed');
  if (i < 0) return null;
  const j = text.indexOf('{', i);
  const k = matchBrace(text, j);
  return k > j ? text.slice(j + 1, k) : null;
}
export function extractFinal(text) {
  const s = String(text ?? '');
  const boxed = lastBoxed(s);
  if (boxed !== null) return boxed;
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^[*_#>\s-]*(final answer|answer|svar|endelig svar|resultat|result|løsning)\s*[*_]*\s*[:=]\s*[*_]*\s*(.+)$/i.exec(lines[i]);
    if (m) return m[2];
  }
  return lines[lines.length - 1] ?? '';
}
function cleanTail(s) {
  // drop trailing punctuation, Markdown emphasis and trailing unit words
  let t = s.replace(/[*_`]/g, ' ').trim();
  t = t.replace(/[.;:]+\s*$/, '').trim();
  t = t.replace(/\s+(cm|mm|m|km|units?|enheter|square units|kvadratenheter|cm\^2|m\^2|cm\^\(2\)|m\^\(2\)|cm\^3|m\^3|grader|degrees)\s*$/i, '');
  return t.trim();
}
export function mathSpans(line) {
  const re = /\$\$([^$]+)\$\$|\$([^$]+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;
  const out = [];
  for (const m of String(line).matchAll(re)) out.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
  return out;
}
function stripProse(line) {
  let t = String(line).replace(/\*\*|__/g, ' ');
  const spans = mathSpans(t);
  if (spans.length) return spans;
  t = t.replace(/^[^=:\d(]*:\s*/, '');
  return [t];
}
// split "x = 3/7 ≈ 0.43" into { exact: "3/7", last: "0.43" }
export function segments(final) {
  const spans = stripProse(final);
  const n = normalize(spans[spans.length - 1]);
  const [beforeApprox, ...approx] = n.split('≈');
  const exactSide = beforeApprox.split('=').pop();
  const last = approx.length ? approx[approx.length - 1] : exactSide;
  return { exact: cleanTail(exactSide), last: cleanTail(last.split('=').pop()) };
}

// ---------- comparisons ----------
function hasDecimal(s) { return /\d\.\d/.test(s) || /\d,\d/.test(s); }
function decimalComma(s) { return s.replace(/(\d),(\d)/g, '$1.$2'); }
function stripThousands(s) { return s.replace(/(\d) (?=\d{3}(?!\d))/g, '$1'); }
function asRational(s) {
  try { return evalRational(parseExpr(stripThousands(decimalComma(s)))); } catch { return null; }
}
function asFloat(s, env = {}) {
  try { const v = evalFloat(parseExpr(stripThousands(decimalComma(s)), Object.keys(env)), env); return Number.isFinite(v) ? v : null; } catch { return null; }
}
function closeRel(a, b, tol) { return Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)); }
function sameValue(cand, key, kind, tol = 1e-12) {
  // kind: 'exact' | 'closed'
  if (kind === 'exact') {
    const want = rationalFromString(key) ?? asRational(key);
    const got = asRational(cand);
    return !!(got && want && req(got, want));
  }
  if (hasDecimal(cand) && !hasDecimal(key)) return false; // closed form demanded
  const w = asFloat(key), g = asFloat(cand);
  return w !== null && g !== null && closeRel(g, w, tol);
}
function digitsAgree(candStr, keyStr, digits) {
  const c = parseDecimal(stripThousands(decimalComma(candStr)).replace(/\s+/g, ''));
  const k = parseDecimal(keyStr);
  if (!c || !k) return false;
  // |c - k| <= 0.5 * 10^(e - digits + 1) where 10^e <= |k| < 10^(e+1); allow 1 unit in the last place
  const diff = rsub(c, k);
  const absk = rat(babs(k.n), k.d);
  if (absk.n === 0n) return babs(diff.n) * 10n ** BigInt(digits) <= diff.d;
  let e = absk.n.toString().length - absk.d.toString().length;
  // adjust so 10^e <= |k|
  const pow = (x) => (x >= 0 ? rat(10n ** BigInt(x)) : rat(1n, 10n ** BigInt(-x)));
  while (req(rsub(absk, pow(e)), rat(0n)) === false && rsub(absk, pow(e)).n < 0n) e--;
  while (rsub(absk, pow(e + 1)).n >= 0n) e++;
  const tol = pow(e - digits + 1);
  const d = rat(babs(diff.n), diff.d);
  return rsub(tol, d).n >= 0n;
}
export function splitList(s) {
  let t = s.trim();
  t = t.replace(/\\(begin|end)\s*\{[pbvBV]?matrix\}/g, ' ');
  t = t.replace(/\\\\/g, ',').replace(/&/g, ',');
  t = normalize(t);
  t = t.replace(/^.*∈/, '').replace(/^.*?\bL\s*=\s*/, '');
  t = t.replace(/\s+(og|and|or|eller)\s+/gi, ',');
  t = t.trim();
  const tail = t.split('=').length === 2 && /=\s*([([].*[)\]])$/.exec(t);
  if (tail) t = tail[1];
  // strip one level of enclosing brackets
  if (/^[([⟨]/.test(t) && /[)\]⟩]$/.test(t)) t = t.slice(1, -1);
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of t) {
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if ((ch === ',' || ch === ';') && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  // a ± b (or a ∓ b) stands for two values
  const vals = parts.map((p) => cleanTail(p.split('=').pop().split('≈')[0])).filter((p) => p.length);
  return vals.flatMap((v) => (/[±∓]/.test(v) ? [v.replace(/[±∓]/, '+'), v.replace(/[±∓]/, '-')] : [v]));
}
function listCandidate(final) {
  // many answers are "$x = 1$ og $x = 2$": join the math spans
  return stripProse(final).join(' , ');
}

// ---------- main ----------
export function check(task, text, opts = {}) {
  const c = task.check ?? {};
  const final = extractFinal(text);
  const seg = segments(final);
  try {
    switch (c.type) {
      case 'exact': {
        const pass = sameValue(seg.exact, String(task.answer), 'exact');
        return { pass, got: seg.exact };
      }
      case 'closed': {
        const pass = sameValue(seg.exact, String(task.answer), 'closed', c.tol ?? 1e-12);
        return { pass, got: seg.exact };
      }
      case 'numeric': {
        const digits = c.digits ?? 6;
        for (const cand of [seg.last, seg.exact]) {
          if (digitsAgree(cand, String(task.answer), digits)) return { pass: true, got: cand };
        }
        if (digits <= 12) {
          const w = Number(task.answer);
          for (const cand of [seg.exact, seg.last]) {
            if (hasDecimal(cand)) continue; // a short decimal must pass the digit test above
            const g = asFloat(cand);
            if (g !== null && closeRel(g, w, 10 ** -(digits))) return { pass: true, got: cand };
          }
        }
        return { pass: false, got: seg.last };
      }
      case 'set':
      case 'tuple': {
        const keys = task.answer.map(String);
        const kind = c.kind ?? 'exact';
        const got = splitList(listCandidate(final));
        if (got.length !== keys.length) return { pass: false, got, detail: `expected ${keys.length} values` };
        if (c.type === 'tuple') {
          return { pass: keys.every((k, i) => sameValue(got[i], k, kind, c.tol ?? 1e-12)), got };
        }
        const used = new Array(got.length).fill(false);
        for (const k of keys) {
          const i = got.findIndex((g, j) => !used[j] && sameValue(g, k, kind, c.tol ?? 1e-12));
          if (i < 0) return { pass: false, got };
          used[i] = true;
        }
        return { pass: true, got };
      }
      case 'expr': {
        const vars = c.vars ?? ['x'];
        let cand = seg.exact.replace(/\+\s*[Cc]\s*$/, '');
        const key = String(task.answer);
        const pts = c.points ?? [[0.37], [1.21], [2.53], [-0.71], [3.14159], [0.05]];
        const diffs = [];
        for (const pt of pts) {
          const env = Object.fromEntries(vars.map((v, i) => [v, pt[i] ?? pt[0]]));
          const w = asFloat(key, env), g = asFloat(cand, env);
          if (w === null) continue; // outside the key's domain
          if (g === null) return { pass: false, got: cand, detail: 'could not evaluate' };
          diffs.push([g - w, w]);
        }
        if (diffs.length < 3) return { pass: false, got: cand, detail: 'too few sample points' };
        const tol = c.tol ?? 1e-9;
        const shift = c.upToConstant ? diffs[0][0] : 0;
        const pass = diffs.every(([d, w]) => Math.abs(d - shift) <= tol * Math.max(1, Math.abs(w)));
        return { pass, got: cand };
      }
      case 'object':
        return { pass: opts.pageResult === true, got: opts.pageResult, detail: 'page check' };
      default:
        return { pass: false, got: final, detail: `unknown check type ${c.type}` };
    }
  } catch (err) {
    return { pass: false, got: final, detail: String(err.message ?? err) };
  }
}
