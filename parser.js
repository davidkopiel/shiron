// Shared parser: turns pdf.js text content into songs with monospace-aligned lines.
(function (root) {
  const ZW = /[\u200B\u200C\u200D\uFEFF]/g;
  const NOTE = '[A-G](?:#|b)?';
  const CHORD_RE = new RegExp('^\\(?' + NOTE + '(?:[a-zA-Z0-9#b+°º\\-\\(\\)/]*)?(?:/' + NOTE + '[0-9]*)?\\)?[,.]?$');
  const QUAL_OK = /^(m|M|maj|min|dim|aug|sus|add|°|º|[0-9]|#|b|\+|-|\(|\)|\/|[A-G])*$/;

  function isChord(tok) {
    if (!CHORD_RE.test(tok)) return false;
    const core = tok.replace(/^\(|\)$|[,.]$/g, '');
    const m = core.match(new RegExp('^' + NOTE + '(.*?)(?:/' + NOTE + '[0-9]*)?$'));
    if (!m) return false;
    return QUAL_OK.test(m[1]);
  }
  const FILLER = /^(%|\||\|\||x\d+|\d+x|-|–|\(|\)|\/|:|\^|\*|~|>|<|\.\.\.|\[|\]|\(\*\)|\/[A-G][#b]?)$/i;
  function isChordLine(text) {
    const toks = text.trim().split(/[\s^]+/).filter(Boolean);
    if (!toks.length) return false;
    let chords = 0, other = 0;
    for (const t of toks) {
      if (isChord(t)) chords++;
      else if (!FILLER.test(t)) other++;
    }
    if (!chords) return false;
    if (!other) return true;
    return chords >= 3 && chords / (chords + other) >= 0.6 && /^\(?[A-G]/.test(toks[0]);
  }
  const LABEL_RE = /^\(?(Tom|Intro|Introdução|Solo|Riff|Final|Passagem|Base|Ponte|Interlúdio)\)?\s*:/i;

  // pdf.js items for one page -> array of lines [{y, items:[{x,w,s}]}]
  function pageLines(items) {
    const lines = [];
    for (const it of items) {
      const s = (it.str || '').replace(ZW, '');
      if (!s.trim()) continue;
      const x = it.transform[4], y = it.transform[5];
      let line = lines.find(l => Math.abs(l.y - y) < 3);
      if (!line) { line = { y, items: [] }; lines.push(line); }
      line.items.push({ x, w: it.width, s });
    }
    lines.sort((a, b) => b.y - a.y);
    lines.forEach(l => l.items.sort((a, b) => a.x - b.x));
    return lines;
  }

  function lineText(l) { return l.items.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim(); }

  // Convert one line to a monospace string using x positions.
  function toMono(l, left, cw) {
    let out = '', prevEnd = -1e9;
    for (const it of l.items) {
      const s = it.s;
      const glued = /^\S/.test(s) && Math.abs(it.x - prevEnd) < cw * 0.35 && /\S$/.test(out);
      prevEnd = it.x + it.w;
      if (glued) {
        const m0 = s.match(/^\S+/)[0];
        out += m0;
        const rest = s.slice(m0.length);
        const per0 = s.length ? it.w / s.length : cw;
        const re0 = /\S+/g; let mm;
        while ((mm = re0.exec(rest))) {
          const x = it.x + (m0.length + mm.index) * per0;
          let col = Math.max(0, Math.round((x - left) / cw));
          if (col <= out.length) col = out.length + 1;
          out = out.padEnd(col, ' ') + mm[0];
        }
        continue;
      }
      const per = s.length ? it.w / s.length : cw;
      const re = /\S+/g; let m;
      while ((m = re.exec(s))) {
        const x = it.x + m.index * per;
        let col = Math.max(0, Math.round((x - left) / cw));
        if (out.length && col <= out.length) col = out.length + (out.endsWith(' ') ? 0 : 1);
        out = out.padEnd(col, ' ') + m[0];
      }
    }
    return out;
  }

  function norm(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(ZW, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // pages: array of arrays of pdf.js items (index 0 = page 1)
  function parseBook(pages) {
    const allLines = []; // {page, text, line}
    const widths = [];
    let left = Infinity;
    pages.forEach((items, pi) => {
      for (const l of pageLines(items)) {
        const t = lineText(l);
        if (/^Licensed to /i.test(t)) continue;
        if (/^\d{1,3}$/.test(t)) continue;
        allLines.push({ page: pi + 1, text: t, line: l });
        left = Math.min(left, l.items[0].x);
        for (const it of l.items) if (it.s.length > 12) widths.push(it.w / it.s.length);
      }
    });
    widths.sort((a, b) => a - b);
    const cw = widths.length ? widths[Math.floor(widths.length / 2)] : 5.5;

    // Table of contents
    const toc = [];
    let inToc = false, pending = '';
    for (const L of allLines) {
      if (L.text === 'Sumário') { inToc = true; continue; }
      if (!inToc) continue;
      if (toc.length && L.page >= toc[0].page) break;
      const m = L.text.match(/^(.*?)\s*(\d{1,3})$/);
      if (!m) { pending += (pending ? ' ' : '') + L.text; continue; }
      let label = m[1].trim(), page = +m[2];
      if (pending) { label = pending + ' ' + label; pending = ''; }
      const prev = toc[toc.length - 1];
      const SEP = /\s[-–]\s|[-–]$/;
      if (prev && prev.page === page && !SEP.test(label)) {
        if (/[-–]$/.test(prev.label)) prev.label += ' ' + label;
        else if (!SEP.test(prev.label)) prev.label += ' - ' + label;
        continue;
      }
      if (label) toc.push({ label, page });
    }
    toc.forEach(e => {
      e.label = e.label.replace(/\s+/g, ' ').trim();
      const m = e.label.match(/^(.*?)\s+[-–]\s+(.*)$/);
      e.title = m ? m[1].trim() : e.label; e.artist = m ? m[2].trim() : '';
    });

    // locate each song's first line
    const starts = toc.map(e => {
      const key = norm(e.title).slice(0, 14);
      let idx = allLines.findIndex(L => L.page >= e.page && L.page <= e.page + 1 && norm(L.text).startsWith(key));
      if (idx < 0) idx = allLines.findIndex(L => L.page >= e.page);
      return idx;
    });
    const songs = [];
    toc.forEach((e, i) => {
      const s = starts[i];
      if (s < 0) return;
      let end = allLines.length;
      for (let j = i + 1; j < starts.length; j++) if (starts[j] > s) { end = starts[j]; break; }
      const body = [];
      let key = '';
      let prevY = null, prevPage = null;
      for (let k = s + 1; k < end; k++) {
        const L = allLines[k];
        if (prevPage === L.page && prevY - L.line.y > 26) body.push({ t: '', kind: 'gap' });
        prevY = L.line.y; prevPage = L.page;
        const mono = toMono(L.line, left, cw);
        const km = L.text.match(/^Tom\s*:\s*(\S+)/i);
        if (km) key = km[1];
        let kind = 'lyric';
        if (LABEL_RE.test(L.text)) kind = 'label';
        else if (isChordLine(L.text)) kind = 'chord';
        body.push({ t: mono, kind });
      }
      while (body.length && body[body.length - 1].kind === 'gap') body.pop();
      const ind = Math.min(...body.filter(b => b.t.trim()).map(b => b.t.match(/^ */)[0].length), 99);
      if (ind && ind < 99) body.forEach(b => { b.t = b.t.slice(ind); });
      songs.push({ id: i, title: e.title, artist: e.artist, page: e.page, key, lines: body });
    });
    return { songs, cw };
  }

  // ---------- transposition ----------
  const SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  const IDX = { C:0,'B#':0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,Fb:4,F:5,'E#':5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11 };
  function tNote(n, st, flats) {
    const i = IDX[n]; if (i === undefined) return n;
    return (flats ? FLAT : SHARP)[((i + st) % 12 + 12) % 12];
  }
  function transposeChord(tok, st, flats) {
    if (!st) return tok;
    return tok.replace(/(^|\/|\()([A-G](?:#|b)?)/g, (m, p, n) => p + tNote(n, st, flats));
  }
  // transpose a mono line, keeping columns aligned as well as possible
  function transposeLine(text, st, flats, labelOnly) {
    if (!st) return text;
    let out = '', debt = 0;
    const re = /(\s+)|([^\s^]+|\^)/g; let m, seenColon = !labelOnly;
    while ((m = re.exec(text))) {
      if (m[1]) {
        let sp = m[1].length - debt; debt = 0;
        if (sp < 1) { debt = 1 - sp; sp = 1; }
        out += ' '.repeat(sp);
      } else {
        let tok = m[2];
        if (seenColon && isChord(tok)) {
          const nt = transposeChord(tok, st, flats);
          debt += nt.length - tok.length; if (debt < 0) { out += ' '.repeat(-debt); debt = 0; }
          tok = nt;
        }
        if (!seenColon && /[:\]]$/.test(tok)) seenColon = true;
        out += tok;
      }
    }
    return out;
  }

  // Copied text can carry characters nobody sees, or letters that only look Latin; either one hides a chord.
  // Two invisible marks are ours: "this line is chords" and "this line is words", set by hand in the app.
  const IS_CHORDS = '\u2063', IS_WORDS = '\u2064', ALIKE = { '\u0410': 'A', '\u0412': 'B', '\u0421': 'C', '\u0415': 'E', '\u0391': 'A', '\u0392': 'B', '\u0395': 'E', '\u266f': '#', '\u266d': 'b', '\uff03': '#' };
  function visible(t, keepMarks) {
    return t.replace(/[\p{Cf}\u034f\ufffc\ufe00-\ufe0f]/gu, c => keepMarks && (c === IS_CHORDS || c === IS_WORDS) ? c : '')
      .replace(/[\u115f\u1160\u3164\u2800\p{Zs}]/gu, ' ').replace(/[\u0410\u0412\u0421\u0415\u0391\u0392\u0395\u266f\u266d\uff03]/g, c => ALIKE[c]);
  }
  // ---------- text copied from a chord site ----------
  const TAB = /^\s*[A-Ga-g][#b]?\s?[|:]?[-|\d].*-{3,}|^[\s|]*[-\d|hpbrx~/\\()]*-{5,}[-\d|hpbrx~/\\()\s]*$/;
  const JUNK = /^(cifra ?club|cifra: .*|selo cifra ?club.*|esta cifra foi revisada.*|[\d.,]+( mil| mi)?( de)? (exibi[cç][oõ]es|acessos|visualiza[cç][oõ]es).*|exibi[cç][oõ]es.*|adicionar [aà].*|favoritar.*|favoritos|imprimir|baixar.*|compartilhar.*|tamanho.*|(auto )?rolagem.*|restaurar|simplificar.*|ocultar .*|exibir .*|mostrar .*|entrar|cadastr.*|buscar.*|videoaula.*|assine.*|parte \d+ de \d+|menu|in[ií]cio|afinador|metr[oô]nomo|dicion[aá]rio.*|editar.*|enviar.*|corrigir.*|vers[aã]o.*|viol[aã]o( e guitarra)?|cavaco|cavaquinho|ukulele|teclado|baixo|guitarra)$/i;
  const TAIL = /^(composi[cç][aã]o( de)?\b|colabora[cç][aã]o e revis[aã]o|coment[aá]rios|outros v[ií]deos|aprenda a tocar|mais acessad|m[uú]sicas relacionadas|voc[eê] tamb[eé]m|artistas relacionados)/i;
  const LEGEND = /^\s*[A-G][^\s=]*\s*[=:]\s*[xX\d][xX\d\s-]{3,}$/;
  function cleanPaste(raw) {
    let L = visible(raw.replace(/\r/g, '')).replace(/\t/g, '    ').split('\n').map(l => l.replace(/\s+$/, ''));
    const res = { title: '', artist: '', key: '', tabs: 0, junk: 0 };
    const isTom = l => /^\s*tom\s*:/i.test(l);
    const starts = l => isTom(l) || /^\s*\[[^\]]+\]/.test(l) || LABEL_RE.test(l.trim()) || isChordLine(l) || TAB.test(l);
    const first = L.findIndex(starts);
    if (first < 0) return { ...res, text: raw.trim() }; // no chords here: leave it as it came
    // what comes before the music: site buttons, then usually title and artist
    const head = L.slice(0, first).filter(l => l.trim()), names = head.filter(l => !JUNK.test(l.trim())).map(l => l.trim());
    const site = names.length < head.length || isTom(L[first]);
    if (names.length && names.length <= 2 && site && names.every(n => n.length < 80)) {
      const one = names.length === 1 ? names[0].split(/\s+[-–—]\s+/) : names;
      res.title = one[0]; res.artist = one[1] || ''; L = L.slice(first);
    } else L = L.filter((l, i) => i >= first || !JUNK.test(l.trim()));
    let music = 0; const end = L.findIndex(l => { if (isChordLine(l)) music++; return music > 1 && TAIL.test(l.trim()); });
    if (end > 0) { res.junk += L.length - end; L = L.slice(0, end); }
    const out = [], heads = new Set(); // only headings that were in [brackets] may be dropped later
    for (let l of L) {
      const t = l.trim();
      if (TAB.test(l) && !isChordLine(l)) { res.tabs++; continue; }
      if (t && (JUNK.test(t) || LEGEND.test(l))) { res.junk++; continue; }
      const s = l.match(/^\s*\[([^\]]+)\]\s*(.*)$/);
      if (s && !s[2]) heads.add(out.length);
      if (s) l = s[1].replace(/^tab\s*[-–]\s*/i, '').trim() + ':' + (s[2] ? ' ' + s[2] : '');
      if (!l.trim() && (!out.length || !out[out.length - 1].trim())) continue;
      out.push(l);
    }
    // a heading whose tab was removed has nothing left under it
    for (let i = out.length - 1; i >= 0; i--) if (heads.has(i)) { let j = i + 1; while (j < out.length && !out[j].trim()) j++; if (j === out.length || heads.has(j)) for (let q = i; q < j; q++) out[q] = null; }
    for (let i = out.length - 1; i >= 0; i--) if (out[i] === null) out.splice(i, 1);
    while (out.length && !out[out.length - 1].trim()) out.pop();
    const k = out.find(isTom), shape = k && k.match(/acordes no tom d[eo]\s+([A-G][#b]?m?)/i); // with a capo the written chords are in another key
    res.key = shape ? shape[1] : k ? (k.match(/:\s*([A-G][#b]?m?)/) || [])[1] || '' : '';
    if (shape) out[out.indexOf(k)] = 'Tom: ' + res.key;
    return { ...res, text: out.join('\n') };
  }
  // most likely key, from how well the chords fit each scale and where the song starts and ends
  function guessKey(lines) {
    const seq = lines.filter(isChordLine).flatMap(l => l.replace(/ˆ/g, '^').split(/[\s^]+/)).filter(isChord).map(c => { const m = c.match(/^\(?([A-G][#b]?)(.*)/); return { n: m[1], r: IDX[m[1]], min: /^m(?!aj)/.test(m[2]), dim: /[º°]|dim|m7\(b5\)/.test(m[2]), dom: /^7(?!M)/.test(m[2]) }; });
    if (seq.length < 4) return '';
    const MAJ = { 0: 'M', 2: 'm', 4: 'm', 5: 'M', 7: 'D', 9: 'm' }, MIN = { 0: 'm', 3: 'M', 5: 'm', 7: 'D', 8: 'M', 10: 'M' };
    let best = null;
    for (let r = 0; r < 12; r++) for (const [min, sc] of [[false, MAJ], [true, MIN]]) {
      let s = 0;
      seq.forEach((c, i) => {
        const d = (c.r - r + 12) % 12, q = sc[d], fit = q === 'm' ? c.min : q && !c.min && !c.dim;
        if (fit) s += d === 0 && !c.dom ? 2.2 : q === 'D' && c.dom ? 1.8 : 1;
        const nx = seq[i + 1]; if (nx && q === 'D' && c.dom && nx.r === r && nx.min === min) s += 2;
      });
      const home = c => c.r === r && c.min === min && !c.dom;
      if (home(seq[seq.length - 1])) s += seq.length * 0.12; if (home(seq[0])) s += seq.length * 0.12;
      if (!best || s > best.s) best = { s, r, min };
    }
    const seen = seq.find(c => c.r === best.r); return (seen ? seen.n : FLAT[best.r]) + (best.min ? 'm' : '');
  }

  root.ChordParser = { visible, IS_CHORDS, IS_WORDS, cleanPaste, guessKey, LABEL_RE, parseBook, isChord, isChordLine, transposeLine, transposeChord, norm };
  if (typeof module !== 'undefined') module.exports = root.ChordParser;
})(typeof window !== 'undefined' ? window : globalThis);
