// Page-side object checks for the GeoSmart eval. run.mjs evaluates this function in the page: (spec) => { pass, detail }.
// It looks at the real objects in the live construction, so any reasonable way of drawing the answer passes:
// a tangent drawn as Tangent(1, f), as the line y = 2x - 1 or as the function t(x) = 2x - 1 all pass the same check.
// Spec kinds (numbers are strings "p/q", integers or decimals):
//   { kind: 'point', at: [x, y] | [x, y, z] }   a point object at these coordinates
//   { kind: 'line', abc: [a, b, c] }            the line a x + b y = c: a line, ray, segment, function or curve containing 5 probe points spread along it
//   { kind: 'circle', center: [x, y], r2 }      a circle, conic, locus or implicit curve containing 8 probe points of this circle
//   { kind: 'plane', abcd: [a, b, c, d] }       a plane a x + b y + c z = d (4 probe points)
//   { kind: 'all', of: [spec, ...] }            every sub-spec passes
//   { kind: 'family', values: [v, ...], each: [spec, ...] }  some free number (a slider) that, set to values[i], makes each[i] pass
// Only visible objects count. Loci are sampled by GeoGebra, so they get a looser tolerance.
(spec) => {
  const A = window.ggbApplet;
  const T = 'gsEvalTmp';
  const num = (s) => { const m = /^\s*(-?[\d.]+)\s*\/\s*([\d.]+)\s*$/.exec(String(s)); return m ? Number(m[1]) / Number(m[2]) : Number(s); };
  const f = (x) => (Math.abs(x) < 5e-15 ? '0' : x.toFixed(14));
  const pt = (p) => '(' + p.map(f).join(', ') + ')';
  const typeOf = (n) => { try { return String(A.getObjectType(n) || '').toLowerCase(); } catch (e) { return ''; } };
  // Shown at all, and shown in Graphics 1, Graphics 2 or the 3D view (-1). If this GeoGebra cannot tell per view, shown counts.
  const visible = (n) => {
    try {
      if (A.getVisible(n) === false) return false;
      const per = [1, 2, -1].map((v) => { try { return A.getVisible(n, v); } catch (e) { return undefined; } });
      return per.some((x) => typeof x !== 'boolean') || per.some(Boolean);
    } catch (e) { return true; }
  };
  // Evaluate a GeoGebra expression through a temporary object.
  function value(expr) {
    let v = NaN;
    try {
      A.evalCommand(T + '=' + expr);
      if (A.exists(T) && A.isDefined(T)) v = A.getValue(T);
    } catch (e) { /* NaN */ }
    try { if (A.exists(T)) A.deleteObject(T); } catch (e) { /* ignore */ }
    return v;
  }
  const names = () => A.getAllObjectNames().filter((n) => n !== T);
  const CURVES = /^(line|ray|segment|function|circle|ellipse|hyperbola|parabola|conic|doubleline|locus|implicitcurve|implicitpoly|curvecartesian|polyline|arc|conicpart)$/;
  const LOOSE = /^(locus|implicitcurve|implicitpoly|curvecartesian|polyline)$/;
  // Largest distance from the probe points to object n (NaN when GeoGebra cannot measure it).
  function maxDist(n, probes) {
    let worst = 0;
    for (const p of probes) {
      let d = value(`Distance(${pt(p)}, ${n})`);
      if (!Number.isFinite(d)) d = value(`Distance(${pt(p)}, ClosestPoint(${n}, ${pt(p)}))`);
      if (!Number.isFinite(d)) return NaN;
      worst = Math.max(worst, d);
    }
    return worst;
  }
  // A curve that contains every probe point. Functions are evaluated directly.
  function curveThrough(probes, scale, linear) {
    const seen = [];
    for (const n of names()) {
      const t = typeOf(n);
      if (!CURVES.test(t) || !visible(n)) continue;
      let err;
      if (t === 'function') {
        if (linear === 'vertical') continue;
        err = 0;
        for (const [x, y] of probes) { const v = value(`${n}(${f(x)})`); err = Number.isFinite(v) ? Math.max(err, Math.abs(v - y)) : Infinity; }
      } else err = maxDist(n, probes);
      const tol = (LOOSE.test(t) ? 1e-2 : 1e-6) * scale;
      seen.push(`${n}:${t}:${Number.isFinite(err) ? err.toExponential(1) : 'n/a'}`);
      if (err <= tol) return { pass: true, detail: `${n} (${t})` };
    }
    return { pass: false, detail: seen.length ? 'closest: ' + seen.slice(0, 8).join(' ') : 'no visible curves' };
  }
  function check(s) {
    switch (s.kind) {
      case 'point': {
        const want = s.at.map(num);
        const seen = [];
        for (const n of names()) {
          if (!/^point/.test(typeOf(n)) || !visible(n)) continue;
          const got = [A.getXcoord(n), A.getYcoord(n), want.length === 3 ? A.getZcoord(n) : 0].slice(0, want.length);
          seen.push(`${n}${pt(got)}`);
          if (got.every((v, i) => Math.abs(v - want[i]) <= 1e-6 * Math.max(1, Math.abs(want[i])))) return { pass: true, detail: n };
        }
        return { pass: false, detail: `no point at ${pt(want)}; points: ${seen.slice(0, 8).join(' ') || 'none'}` };
      }
      case 'line': {
        const [a, b, c] = s.abc.map(num);
        const nn = Math.hypot(a, b);
        const p0 = [(a * c) / (nn * nn), (b * c) / (nn * nn)];
        const u = [-b / nn, a / nn];
        const probes = [-3.7, -1.2, 0, 0.8, 2.9].map((t) => [p0[0] + t * u[0], p0[1] + t * u[1]]);
        return curveThrough(probes, Math.max(1, Math.hypot(...p0)), Math.abs(b) < 1e-12 ? 'vertical' : 'yes');
      }
      case 'circle': {
        const [cx, cy] = s.center.map(num);
        const r = Math.sqrt(num(s.r2));
        const probes = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [cx + r * Math.cos(0.3 + (k * Math.PI) / 4), cy + r * Math.sin(0.3 + (k * Math.PI) / 4)]);
        return curveThrough(probes, Math.max(1, r), 'no');
      }
      case 'plane': {
        const [a, b, c, d] = s.abcd.map(num);
        const n = [a, b, c];
        const nn = Math.hypot(...n);
        const p0 = n.map((x) => (x * d) / (nn * nn));
        const e = Math.abs(a) <= Math.abs(b) && Math.abs(a) <= Math.abs(c) ? [1, 0, 0] : Math.abs(b) <= Math.abs(c) ? [0, 1, 0] : [0, 0, 1];
        const cross = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
        const unit = (x) => { const l = Math.hypot(...x); return x.map((v) => v / l); };
        const u = unit(cross(n, e)), v = unit(cross(n, u));
        const probes = [[0, 0], [2.3, -1.1], [-1.7, 0.4], [0.9, 2.6]].map(([s1, t1]) => p0.map((x, i) => x + s1 * u[i] + t1 * v[i]));
        const seen = [];
        for (const name of names()) {
          const t = typeOf(name);
          if (!/plane/.test(t) || !visible(name)) continue;
          const err = maxDist(name, probes);
          seen.push(`${name}:${t}:${Number.isFinite(err) ? err.toExponential(1) : 'n/a'}`);
          if (err <= 1e-6 * Math.max(1, Math.hypot(...p0))) return { pass: true, detail: name };
        }
        return { pass: false, detail: seen.length ? 'closest: ' + seen.join(' ') : 'no visible planes' };
      }
      case 'all': {
        const parts = s.of.map(check);
        return { pass: parts.every((p) => p.pass), detail: parts.map((p) => (p.pass ? 'ok ' : 'NO ') + p.detail).join(' | ') };
      }
      case 'family': {
        const tried = [];
        for (const n of names()) {
          if (typeOf(n) !== 'numeric') continue;
          const orig = A.getValue(n);
          let ok = true, why = '';
          for (let i = 0; i < s.values.length && ok; i++) {
            const v = num(s.values[i]);
            try { A.setValue(n, v); } catch (e) { ok = false; why = 'cannot set'; break; }
            if (Math.abs(A.getValue(n) - v) > 1e-9) { ok = false; why = `stays ${A.getValue(n)}`; break; }
            const r = check(s.each[i]);
            if (!r.pass) { ok = false; why = `at ${s.values[i]}: ${r.detail}`; }
          }
          try { A.setValue(n, orig); } catch (e) { /* ignore */ }
          tried.push(`${n}: ${why}`);
          if (ok) return { pass: true, detail: `slider ${n}` };
        }
        return { pass: false, detail: tried.length ? tried.slice(0, 4).join(' | ') : 'no free numbers' };
      }
      default:
        return { pass: false, detail: 'unknown kind ' + s.kind };
    }
  }
  try { A.setErrorDialogsActive(false); } catch (e) { /* ignore */ }
  try { return check(spec); }
  catch (e) { return { pass: false, detail: 'check threw: ' + String(e && e.message || e) }; }
  finally { try { A.setErrorDialogsActive(true); } catch (e) { /* ignore */ } }
}
