// Chord tools: parse a chord name, find cavaquinho (D G B D) shapes, draw them, and wrap chord+lyric lines.
(function (root) {
  const IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pc = n => (IDX[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? 11 : 0)) % 12;
  const TUNING = [62, 67, 71, 74]; // D4 G4 B4 D5

  // -> {root, bass, need:[intervals that must sound], opt:[may be dropped, first dropped first]}
  function parse(name) {
    const m = name.replace(/^\(|[,.]$/g, '').replace(/^([^(]*)\)$/, '$1').match(/^([A-G][#b]?)(.*)$/);
    if (!m) return null;
    let q = m[2], bass = null;
    const bm = q.match(/\/([A-G][#b]?)$/);
    if (bm) { bass = pc(bm[1]); q = q.slice(0, bm.index); }
    let third = 4, fifth = 7, sev = null; const ext = new Set();
    if (/[º°]|dim/.test(q)) { third = 3; fifth = 6; sev = 9; q = q.replace(/[º°]7?|dim7?/, ''); }
    if (/^m(?!aj)|^-(?!\d)/.test(q)) { third = 3; q = q.slice(1); }
    if (/7M|maj7|M7|7\+/.test(q)) { sev = 11; q = q.replace(/7M|maj7|M7|7\+/, ''); }
    q = q.replace(/add/g, ' ').replace(/sus2/, () => { third = 2; return ''; }).replace(/sus(4)?/, () => { third = 5; return ''; });
    for (const t of q.match(/[#b]?\d+[#b+\-]?/g) || []) {
      const d = t.replace(/\D/g, ''), up = /[#+]/.test(t), dn = /[b\-]/.test(t);
      if (d === '7') sev = 10;
      else if (d === '5') fifth = up ? 8 : dn ? 6 : 7;
      else if (d === '4') third = up ? third : 5;
      else if (d === '6') ext.add(9);
      else if (d === '9') ext.add(up ? 3 : dn ? 1 : 2);
      else if (d === '11') ext.add(up ? 6 : 5);
      else if (d === '13') ext.add(dn ? 8 : 9);
    }
    if (/^\+|aug/.test(q)) fifth = 8;
    const need = [third], opt = [];
    if (fifth === 7) opt.push(7); else need.push(fifth);
    if (sev != null) need.push(sev);
    ext.forEach(e => need.push(e));
    opt.push(0);
    return { root: pc(m[1]), bass, need: [...new Set(need)], opt };
  }

  const cache = {};
  function shapes(name) {
    if (cache[name]) return cache[name];
    const c = parse(name); if (!c) return (cache[name] = []);
    const need = c.need.slice(), opt = c.opt.slice();
    while (need.length + opt.length > 4 && opt.length) opt.shift();
    while (need.length > 4) need.splice(1, 1);
    const must = new Set([...need, ...opt].map(i => (c.root + i) % 12));
    const okSet = new Set([...c.need, ...c.opt].map(i => (c.root + i) % 12));
    if (c.bass != null) okSet.add(c.bass);
    const out = [], f = [0, 0, 0, 0];
    const cand = TUNING.map(o => { const a = []; for (let k = 0; k <= 13; k++) if (okSet.has((o + k) % 12)) a.push(k); return a; });
    const rec = i => {
      if (i === 4) {
        const pcs = new Set(f.map((k, s) => (TUNING[s] + k) % 12));
        let pen = 0;
        for (const p of must) if (!pcs.has(p)) {
          const iv = (p - c.root + 12) % 12;
          if (opt.includes(iv) && (iv === 0 ? c.need.length > 2 : c.need.length > 1)) pen += iv === 0 ? 2.5 : 1.2; else return;
        }
        if (pcs.size < 3) return;
        const fr = f.filter(Boolean), lo = fr.length ? Math.min(...fr) : 0, hi = fr.length ? Math.max(...fr) : 0;
        if (hi - lo > 3) return;
        const open = 4 - fr.length;
        if (open && hi > 5) return;
        const low = (TUNING[0] + f[0]) % 12;
        const want = c.bass != null ? c.bass : c.root;
        out.push({ f: f.slice(), score: pen + (open && hi > 3 ? 1.5 : 0) + lo * 1.1 + (hi - lo) * 1.3 + fr.length * 0.3 - (low === want ? 1.2 : 0) });
        return;
      }
      for (const k of cand[i]) { f[i] = k; rec(i + 1); }
    };
    rec(0);
    out.sort((a, b) => a.score - b.score);
    // best shape first, then others at clearly different positions
    const pick = [], pos = s => { const a = s.f.filter(Boolean); return a.length ? Math.min(...a) : 0; };
    for (const s of out) { if (pick.length === 3) break; if (pick.every(p => Math.abs(pos(p) - pos(s)) >= 2)) pick.push(s); }
    return (cache[name] = pick.map(s => s.f));
  }
  const midi = f => f.map((k, i) => TUNING[i] + k);

  function svg(f, w) {
    const fr = f.filter(Boolean), hi = Math.max(0, ...fr), lo = fr.length ? Math.min(...fr) : 1;
    const base = hi <= 4 ? 1 : lo, X = i => 22 + i * 16, Y = r => 20 + r * 17;
    let s = `<svg viewBox="0 0 84 96" width="${w}" role="img" aria-label="${f.join(' ')}" direction="ltr">`;
    for (let i = 0; i < 4; i++) s += `<path d="M${X(i)} 20V88" stroke="currentColor" stroke-width="1.2" opacity=".55"/>`;
    for (let r = 0; r <= 4; r++) s += `<path d="M22 ${Y(r)}H70" stroke="currentColor" stroke-width="${r === 0 && base === 1 ? 3.5 : 1}" opacity="${r === 0 && base === 1 ? 1 : .55}"/>`;
    if (base > 1) s += `<text x="15" y="${Y(0) + 13}" font-size="12" text-anchor="end" fill="currentColor">${base}</text>`;
    const same = f.map((k, i) => k === lo ? i : -1).filter(i => i >= 0);
    if (fr.length === 4 && same.length > 1) s += `<path d="M${X(same[0])} ${Y(lo - base) + 8.5}H${X(same[same.length - 1])}" stroke="var(--acc)" stroke-width="11" stroke-linecap="round"/>`;
    f.forEach((k, i) => { s += k ? `<circle cx="${X(i)}" cy="${Y(k - base) + 8.5}" r="6" fill="var(--acc)"/>` : `<circle cx="${X(i)}" cy="11" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/>`; });
    return s + '</svg>';
  }

  // Wrap a chord line together with the lyric under it so both break at the same column.
  function wrapPair(c, l, cols) {
    const n = Math.max(c.length, l.length); c = c.padEnd(n); l = l.padEnd(n);
    const out = [];
    while (c.trimEnd().length > cols || l.trimEnd().length > cols) {
      const cOk = b => c[b - 1] === ' ' || c[b] === ' ' || c[b] === undefined;
      const lOk = b => l[b - 1] === ' ' || l[b] === ' ' || l[b] === undefined;
      let cut = 0;
      for (let b = cols; b > cols * 0.35 && !cut; b--) if (cOk(b) && lOk(b)) cut = b;
      for (let b = cols; b > 1 && !cut; b--) if (cOk(b)) cut = b;
      if (!cut) cut = cols;
      out.push([c.slice(0, cut).trimEnd(), l.slice(0, cut).trimEnd()]);
      c = c.slice(cut); l = l.slice(cut);
      const lead = Math.min(...[c, l].filter(x => x.trim()).map(x => x.search(/\S/)));
      if (isFinite(lead)) { c = c.slice(lead); l = l.slice(lead); } else return out;
    }
    if (c.trim() || l.trim() || !out.length) out.push([c.trimEnd(), l.trimEnd()]);
    return out;
  }

  root.Chords = { parse, shapes, midi, svg, wrapPair, TUNING };
  if (typeof module !== 'undefined') module.exports = root.Chords;
})(typeof window !== 'undefined' ? window : globalThis);
