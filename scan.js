// Scan a photographed chord sheet, on the device itself (Tesseract, loaded only when needed).
// 1. Even out the light, straighten the page, drop everything that is not letter-sized.
// 2. Read the page in Portuguese for the lyrics and the line layout.
// 3. Cut every chord out of its line, pack them close together, read them again, and snap each to a real chord name.
(function () {
  const P = window.ChordParser;
  const INK = 150;

  // ---------- chord names and the ways they get misread ----------
  const Q = '|m|7|7M|m7|m7M|6|m6|6(9)|m6(9)|9|7(9)|m7(9)|7M(9)|add9|m(add9)|7(4)|7sus4|sus4|4|7(4/9)|7(13)|m7(11)|7(b13)|7(b9)|7(#9)|7(9#)|7(9-)|m7(b5)|7(b5)|º|5+|m5+|m(#5)|7(#5)|7(#11)|7M(#11)|7/9|7/4|7(9/13)|7(b9/13)|7+|m7/9'.split('|');
  const ROOTS = [...'ABCDEFG'].flatMap(r => [r, r + '#', r + 'b']);
  function key(t) {
    t = t.replace(/€C/g, 'C').replace(/[€¢]/g, 'C').replace(/^([A-G])(?:it|ff|tt|Ht|H|ft|¥|##|f(?=[7m]))/, '$1#').replace(/¥|##/g, '#').replace(/mM7/, 'm7').replace(/^([A-G][#b]?)M$/, '$1m').replace(/[°˚]/g, 'º')
      .replace(/^Cc|^cC/, 'C').replace(/^([A-G])\1(?=$|[^A-Ga-z])/, '$1');
    if (/^[a-g](?![a-z]{2})/.test(t)) t = t[0].toUpperCase() + t.slice(1);
    t = t.replace(/^6/, 'G').replace(/^8/, 'B').replace(/^[ÉÊ]/, 'E');
    return t.slice(0, 1) + t.slice(1).replace(/[IT?1l|]/g, '7').replace(/[Ss]/g, '5').replace(/[0oO]/g, 'º').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/6/g, 'b');
  }
  const VOC = new Set(), KV = new Map();
  for (const r of ROOTS) for (const q of Q) VOC.add(r + q);
  for (const r of ROOTS) for (const q of ['', 'm', '7', 'm7', '7M']) for (const b of ROOTS) VOC.add(r + q + '/' + b);
  for (const v of VOC) if (!KV.has(key(v))) KV.set(key(v), v);
  function lev(a, b) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q.push(Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]))); p = q; } return p[b.length]; }
  // -> {t, sure} ; sure: 2 exact, 1 corrected, 0 guess, -1 not a chord
  function snap(raw) {
    const t = raw.replace(/^[^A-Ga-g€¢68ÉÊ%*°]+|[.,:;»~'"“”’‘|]+$/g, '');
    if (/^[%*]+$|^°\/[oº]$|^X$/.test(t)) return { t: '%', sure: 2 };
    if (!t) return { t: '', sure: -1 };
    if (VOC.has(t.replace(/°/g, 'º'))) return { t: t.replace(/°/g, 'º'), sure: 2 };
    const k = key(t); if (KV.has(k)) return { t: KV.get(k), sure: 1 };
    for (let i = 1; i < t.length - 1; i++) for (const n of [1, 2, 0]) { // two chords joined by ^
      if (n && !/^[A^ˆa4~»]+$/.test(t.slice(i, i + n))) continue;
      const a = KV.get(key(t.slice(0, i))), b = t.slice(i + n);
      if (!a || !/^[A-G€]/.test(b)) continue;
      const r = snap(b); if (r.sure > 0 && r.t !== '%') return { t: a + '^' + r.t, sure: 1 };
    }
    if (k.length > 2) { let best = null; for (const [x, v] of KV) if (x[0] === k[0] && Math.abs(x.length - k.length) < 2 && lev(k, x) <= 1 && (!best || x.length < best[0].length)) best = [x, v]; if (best) return { t: best[1], sure: 0 }; }
    return { t, sure: -1 };
  }

  // ---------- engine ----------
  let lib = null, workers = {}, idle = 0, onProg = () => {};
  const at = f => new URL('ocr/' + f, location.href).href;
  async function getWorker(lang) {
    clearTimeout(idle);
    if (workers[lang]) return workers[lang];
    if (!lib) lib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => { lib = null; s.remove(); no(new Error('load')); }; document.head.appendChild(s); });
    await lib;
    const dir = at('').replace(/\/$/, '');
    const w = await Tesseract.createWorker(lang, 1, { workerPath: at('worker.min.js'), corePath: dir, langPath: dir, workerBlobURL: false, errorHandler: () => {}, logger: m => m.status === 'recognizing text' && onProg(m.progress) });
    await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return (workers[lang] = w);
  }
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { Object.values(workers).forEach(w => w.terminate()); workers = {}; }, 60000); };

  // ---------- page clean-up ----------
  function flatten(d, w, h) { // darkest channel over local paper brightness: shadows go, coloured chords turn black
    const S = 32, gw = Math.ceil(w / S), gh = Math.ceil(h / S), g = new Uint8Array(w * h), out = new Uint8Array(w * h);
    let dark = 0, seen = 0; for (let j = 0; j < d.length; j += 4 * 97) { seen++; if (d[j] + d[j + 1] + d[j + 2] < 300) dark++; }
    const neg = dark > seen * 0.6; // a dark-mode screenshot: light letters on black
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = neg ? 255 - Math.max(d[j], d[j + 1], d[j + 2]) : Math.min(d[j], d[j + 1], d[j + 2]);
    let bg = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const a = []; for (let y = gy * S; y < Math.min(h, gy * S + S); y += 3) for (let x = gx * S; x < Math.min(w, gx * S + S); x += 3) a.push(g[y * w + x]);
      a.sort((m, n) => m - n); bg[gy * gw + gx] = a[Math.floor(a.length * 0.85)] || 1;
    }
    for (let n = 0; n < 2; n++) { const o = bg.slice(); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0, q = 0; for (let j = Math.max(0, y - 1); j <= Math.min(gh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(gw - 1, x + 1); i++) { s += bg[j * gw + i]; q++; } o[y * gw + x] = s / q; } bg = o; }
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(gh - 1, y / S - 0.5)), y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), a = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(gw - 1, x / S - 0.5)), x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), b = fx - x0;
        const B = (bg[y0 * gw + x0] * (1 - b) + bg[y0 * gw + x1] * b) * (1 - a) + (bg[y1 * gw + x0] * (1 - b) + bg[y1 * gw + x1] * b) * a;
        out[y * w + x] = Math.max(0, Math.min(255, (g[y * w + x] / Math.max(20, B) - 0.45) * 510));
      }
    }
    return out;
  }
  function tilt(g, w, h) { // the angle at which text rows are sharpest
    const px = [], py = []; for (let y = 0; y < h; y += 2) for (let x = (w * 0.08) | 0; x < w * 0.92; x += 3) if (g[y * w + x] < 110) { px.push(x - w / 2); py.push(y); }
    let best = 0, bs = -1;
    for (let a = -5; a <= 5.01; a += 0.25) {
      const t = Math.tan(a * Math.PI / 180), H = new Float64Array((h >> 2) + 200); for (let i = 0; i < px.length; i++) H[((py[i] - px[i] * t) >> 2) + 90]++;
      let s = 0; for (let i = 1; i < H.length; i++) s += (H[i] - H[i - 1]) ** 2; if (s > bs) { bs = s; best = a; }
    }
    return best;
  }
  function blobs(g, w, h) { // connected ink, 8-way, union-find over runs
    const lab = new Int32Array(w * h), par = [0]; const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (g[i] >= INK) continue;
      let l = 0;
      const look = k => { const q = lab[k]; if (!q) return; const r = find(q); if (!l) l = r; else if (l !== r) { const m = Math.min(l, r); par[Math.max(l, r)] = m; l = m; } };
      if (x) look(i - 1); if (y) { if (x) look(i - w - 1); look(i - w); if (x < w - 1) look(i - w + 1); }
      if (!l) { l = par.length; par.push(l); } lab[i] = l;
    }
    const B = new Map();
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (lab[i]) {
      const r = lab[i] = find(lab[i]); let b = B.get(r); if (!b) B.set(r, b = { id: r, x0: x, x1: x, y0: y, y1: y, n: 0 });
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; b.y1 = y; b.n++;
    }
    const all = [...B.values()], hs = all.map(b => b.y1 - b.y0 + 1).filter((v, i) => all[i].n > 40 && v > 10 && v < 90).sort((a, b) => a - b), H = hs[hs.length >> 1] || 25;
    const ok = all.filter(b => { const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1; return bh <= H * 2.6 && bw <= H * 7 && b.n >= H * H * 0.012 && b.x0 > 1 && b.y0 > 1 && b.x1 < w - 2 && b.y1 < h - 2; });
    return { lab, ok, H };
  }
  const paint = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return [c, x]; };
  function stamp(im, W, HH, g, lab, w, list, dx, dy) { // copy only these blobs (with their soft edge)
    const ids = new Set(list.map(b => b.id));
    for (const b of list) for (let y = b.y0 - 2; y <= b.y1 + 2; y++) for (let x = b.x0 - 2; x <= b.x1 + 2; x++) {
      const i = y * w + x, l = lab[i]; if (l ? !ids.has(l) : g[i] > 250) continue;
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= HH) continue;
      const j = (Y * W + X) * 4; if (g[i] < im[j]) im[j] = im[j + 1] = im[j + 2] = g[i];
    }
  }

  const words = l => l.words.map(w => ({ text: w.text.trim(), conf: w.confidence, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, sym: w.symbols.map(s => s.bbox.x0) })).filter(w => w.text);

  async function read(file, tell) {
    tell(0.02);
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(2.5, 2200 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    let [c, x] = paint(w, h); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
    const a = tilt(flatten(x.getImageData(0, 0, w, h).data, w, h), w, h);
    if (Math.abs(a) > 0.2) { x.save(); x.translate(w / 2, h / 2); x.rotate(-a * Math.PI / 180); x.drawImage(bmp, -w / 2, -h / 2, w, h); x.restore(); }
    bmp.close?.();
    const g = flatten(x.getImageData(0, 0, w, h).data, w, h), { lab, ok, H } = blobs(g, w, h);
    if (ok.length < 8) return null;
    [c, x] = paint(w, h); let im = x.getImageData(0, 0, w, h); stamp(im.data, w, h, g, lab, w, ok, 0, 0); x.putImageData(im, 0, 0);

    onProg = p => tell(0.1 + p * 0.6);
    const por = await getWorker('por'); tell(0.1);
    const lines = (await por.recognize(c)).data.lines.map(l => ({ y0: l.bbox.y0, y1: l.bbox.y1, ws: words(l) })).filter(l => l.ws.length);

    // chord lines: no real words, not a tab of numbers
    const crops = [];
    for (const l of lines) {
      const tt = l.ws.map(v => v.text.replace(/add|sus|dim|maj/g, '')), J = tt.join('');
      if (tt.some(t => /[a-zà-ú]{4,}/.test(t)) || tt.filter(t => /[a-zà-ú]{3}/.test(t)).length > tt.length / 2 || /^\W*(Tom|Intro|Solo|Final|Riff|Base)/i.test(l.ws.map(v => v.text).join(' ')) || (J.match(/\d/g) || []).length > J.length * 0.55) continue;
      const ref = l.ws.filter(v => v.y1 - v.y0 > H * 0.5); if (!ref.length) continue;
      const mem = ok.filter(b => { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; let r = ref[0], d = 1e9; for (const v of ref) { const q = Math.abs((v.x0 + v.x1) / 2 - cx); if (q < d) { d = q; r = v; } } return cy >= r.y0 - H * 0.25 && cy <= r.y1 + H * 0.25; }).sort((m, n) => m.x0 - n.x0);
      l.got = []; let grp = null;
      for (const b of mem) { if (grp && b.x0 - grp.x1 < H * 0.42) { grp.list.push(b); grp.x1 = Math.max(grp.x1, b.x1); } else { grp = { list: [b], x0: b.x0, x1: b.x1, line: l }; l.got.push(grp); } }
      l.got = l.got.filter(q => q.list.some(b => b.y1 - b.y0 + 1 >= H * 0.45));
      l.got.forEach(q => { q.y0 = Math.min(...q.list.map(b => b.y0)); q.y1 = Math.max(...q.list.map(b => b.y1)); crops.push(q); });
    }
    if (crops.length) {
      const RH = Math.round(Math.max(...crops.map(q => q.y1 - q.y0)) + 34), GAP = 28; let X = 30, row = 0, PW = 1560;
      for (const q of crops) { const cw = q.x1 - q.x0 + 1; if (X + cw > PW - 30 && X > 30) { X = 30; row++; } q.px = X; q.py = row * RH + 20; X += cw + GAP; PW = Math.max(PW, cw + 60); }
      const PH = (row + 1) * RH + 20, [pc, px] = paint(PW, PH); im = px.getImageData(0, 0, PW, PH);
      crops.forEach(q => stamp(im.data, PW, PH, g, lab, w, q.list, q.px - q.x0, q.py - q.y0)); px.putImageData(im, 0, 0);
      onProg = p => tell(0.75 + p * 0.25);
      const eng = await getWorker('eng'); tell(0.75);
      const got = (await eng.recognize(pc)).data.lines.flatMap(words);
      for (const q of crops) {
        const cy = q.py + (q.y1 - q.y0) / 2, m = got.filter(v => { const cx = (v.x0 + v.x1) / 2; return Math.abs((v.y0 + v.y1) / 2 - cy) < RH * 0.4 && cx > q.px - 6 && cx < q.px + q.x1 - q.x0 + 6; });
        let t = m.map(v => v.text).join('');
        if (q.x1 - q.x0 < (q.y1 - q.y0) * 1.15 && t.length > 1 && /^[A-Ga-g€]+$/.test(t)) t = (t.replace(/€/g, 'C').match(/[A-G]/) || [t])[0]; // one letter-sized blob is one letter
        q.raw = t;
      }
      // "(b5)" printed a little apart belongs to the chord before it
      for (const l of lines) if (l.got) l.got = l.got.filter((q, i, a) => { let k = i - 1; while (k >= 0 && a[k].gone) k--; const v = a[k]; if (!v || !/^[([{]/.test(q.raw) || q.x0 - v.x1 > H * 1.2 || !/^[A-G€]/i.test(v.raw)) return true; v.raw += q.raw; v.x1 = q.x1; q.gone = true; return false; });
      for (const q of crops) { const s = snap(q.raw); Object.assign(q, { text: s.t, sure: s.sure }); }
      for (const l of lines) if (l.got) {
        const real = l.got.filter(q => q.text), good = real.filter(q => q.sure >= 0).length;
        if (good && good / real.length >= 0.5) { l.chords = true; l.ws = real.map(q => ({ text: q.sure >= 0 ? q.text : q.text, x0: q.x0, x1: q.x1, bad: q.sure < 1, conf: 90 })); }
      }
    }
    rest(); tell(1);
    return compose(lines, w, H);
  }

  function compose(lines, W, H) {
    const cws = lines.filter(l => !l.chords).flatMap(l => l.ws.filter(w => w.text.length > 4).map(w => (w.x1 - w.x0) / w.text.length)).sort((a, b) => a - b), cw = cws[cws.length >> 1] || H * 0.6;
    for (const l of lines) if (!l.chords) while (l.ws.length > 1 && /^[^\wÀ-ú()]{1,2}$|^[1iíS$]$/.test(l.ws[l.ws.length - 1].text) && l.ws[l.ws.length - 1].conf < 75 && !/^\W*Tom/i.test(l.ws[l.ws.length - 2].text)) l.ws.pop();
    const txt = l => l.ws.map(w => w.text).join(' ');
    lines = lines.filter(l => l.ws.length && (l.chords || l.ws.some(w => w.conf > 45)) && !/Licensed to/i.test(txt(l)) && !/^\W?\d{0,3}\W?$/.test(l.chords ? 'C' : txt(l)));
    if (!lines.length) return null;
    const left = Math.min(...lines.map(l => l.ws[0].x0)), out = []; let chords = 0, unsure = 0, title = '', artist = '';
    lines.forEach((l, i) => {
      if (i && l.y0 - lines[i - 1].y1 > H * 1.5) out.push('');
      if (!l.chords) {
        const t = txt(l), m = t.match(/^\W*(Tom|Intro|Introdu[cç][aã]o|Solo|Final|Riff|Base)\s*:?\s*(.*)$/i);
        if (!title && i < 2 && !m && lines.length > 3) { const q = t.split(/\s+[-–—]\s+/); const cl = v => (v || '').replace(/^[^\wÀ-ú(]+|[\s:|.,;]+$/g, ''); title = cl(q[0]); artist = cl(q[1]); return; }
        out.push(m ? m[1] + ': ' + m[2].split(/\s+/).map(v => { const s = snap(v); return s.sure > 0 && !/^\d+$/.test(v) ? s.t : v; }).join(' ') : t); return;
      }
      // place each chord over the letter it was printed above, so any font keeps its alignment
      const next = lines[i + 1], map = []; let end = 0, endCol = 0, s = '';
      if (next && !next.chords && next.y0 - l.y1 < H * 1.5) { let col = 0; next.ws.forEach(v => { (v.sym?.length ? v.sym : [v.x0]).forEach((q, j) => map.push([q, col + Math.min(j, v.text.length - 1)])); col += v.text.length + 1; }); end = next.ws[next.ws.length - 1].x1; endCol = col - 1; }
      for (const v of l.ws) {
        let c = Math.max(0, Math.round((v.x0 - left) / cw));
        if (map.length) { if (v.x0 < end) { c = 0; for (const [q, n] of map) if (q <= v.x0 + cw * 0.5) c = n; } else c = endCol + Math.round((v.x0 - end) / cw); }
        s = s.padEnd(Math.max(c, s.length ? s.length + 1 : 0)) + v.text; if (v.text !== '%') { chords += v.text.split('^').length; if (v.bad) unsure++; }
      }
      out.push(s);
    });
    return { text: out.join('\n').replace(/^\n+/, ''), chords, unsure, title, artist };
  }
  window.Scan = { read, snap };
})();
