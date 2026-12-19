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
        if (!seenColon && tok.endsWith(':')) seenColon = true;
        out += tok;
      }
    }
    return out;
  }

  root.ChordParser = { LABEL_RE, parseBook, isChord, isChordLine, transposeLine, transposeChord, norm };
  if (typeof module !== 'undefined') module.exports = root.ChordParser;
})(typeof window !== 'undefined' ? window : globalThis);
