// Merging two versions of the same document. The phone and the server run this same file.
(function (root) {
const FIELDS = ['date', 'place', 'notes', 'open', 'deleted', 'name', 'items', 'title', 'artist', 'key', 'text', 'yt', 'sp'];
const stable = v => v && typeof v === 'object' ? (Array.isArray(v) ? '[' + v.map(stable).join() + ']' : '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join() + '}') : JSON.stringify(v);
function upgrade(d) { // documents saved by the first beta
  if (d.kind !== 'session' || d.v === 2) return d;
  d.att = d.att || {}; (d.members || []).forEach(m => d.att[m] ||= { on: true, u: 1 }); delete d.members;
  d.cnt = d.cnt || {}; if (d.bottles) d.cnt.base ||= { n: d.bottles, u: 1 }; delete d.bottles;
  (d.plays || []).forEach(p => { p.r = p.r || {}; if (p.flow || p.sound) p.r['—'] ||= { flow: p.flow || 0, sound: p.sound || 0, u: 1 }; delete p.flow; delete p.sound; p.u = p.u || 1; });
  d.v = 2; return d;
}
const newer = (a, b) => !a ? b : !b ? a : (b.u || 0) > (a.u || 0) || ((b.u || 0) === (a.u || 0) && stable(b) > stable(a)) ? b : a;
const mergeMap = (a = {}, b = {}) => { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = newer(a[k], b[k]); return o; };
function merge(x, y) {
  const a = upgrade(structuredClone(x)), b = upgrade(structuredClone(y));
  const ua = a.updated || 0, ub = b.updated || 0;
  const top = ub > ua || (ub === ua && stable(b) > stable(a)) ? b : a, o = { ...a, ...b, ...top, f: {} };
  // "by" (who added a song) is not a timed field: whichever side knows it wins over a side that does not
  for (const k of FIELDS) {
    const ta = a.f?.[k] || 0, tb = b.f?.[k] || 0, w = ta === tb ? top : ta > tb ? a : b;
    if (w[k] === undefined) delete o[k]; else o[k] = w[k];
    if (ta || tb) o.f[k] = Math.max(ta, tb);
  }
  o.updated = Math.max(ua, ub);
  if (o.kind === 'session') {
    o.att = mergeMap(a.att, b.att); o.cnt = mergeMap(a.cnt, b.cnt);
    const ps = {};
    for (const p of [...(a.plays || []), ...(b.plays || [])]) {
      const q = ps[p.key]; ps[p.key] = q ? { ...newer(q, p), at: Math.min(q.at || Infinity, p.at || Infinity), r: mergeMap(q.r, p.r) } : p;
    }
    o.plays = Object.values(ps).sort((m, n) => (m.at || 0) - (n.at || 0) || (m.key < n.key ? -1 : 1));
  }
  return o;
}
const api = { merge, stable, upgrade };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Merge = api;
})(typeof window !== 'undefined' ? window : globalThis);
