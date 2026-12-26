// Projeto do Martelo – sessions, setlists, hall of fame, tuner, Spotify, video recorder.
(function () {
const A = window.App;
const { $, esc } = A;
const h = (s) => esc(s == null ? '' : s);
const ls = {
  get(k, d) { try { const v = localStorage.getItem('martelo.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('martelo.' + k, JSON.stringify(v)); } catch (e) {} }
};
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtDate = s => { const [y, m, d] = s.split('-'); return `${+d}.${+m}.${y.slice(2)}`; };
const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ================= data store (local copy + optional shared Supabase) =================
// Every change carries its own time stamp, so two phones editing the same session merge instead of overwriting.
const LIVE = !!window.MARTELO_SERVER || /(\.github\.io|^localhost|^127\.0\.0\.1)$/.test(location.hostname); // camera, mic and sync are blocked in the Claude preview
const DEV = ls.get('dev', null) || (() => { const d = uid('d'); ls.set('dev', d); return d; })();
const { merge, stable, upgrade } = window.Merge;
const SERVER = !!window.MARTELO_SERVER;
const Store = {
  docs: {}, status: 'local', busy: Promise.resolve(), dirty: new Set(), since: 0, epoch: '', user: null, ok: true,
  async load() {
    this.docs = (await A.dbGet('martelo-docs')) || {};
    Object.values(this.docs).forEach(upgrade);
    const st = await A.dbGet('martelo-sync');
    this.dirty = new Set(st ? st.dirty : Object.keys(this.docs)); this.since = st?.since || 0; this.epoch = st?.epoch || '';
    // songs added before they became shared documents
    for (const x of (await A.dbGet('mysongs')) || []) { const id = 'song_' + x.id; if (!this.docs[id]) { const t = Date.now(); this.docs[id] = { id, kind: 'song', title: x.title, artist: x.artist || '', key: x.key || '', text: x.text, updated: t, f: { title: t, artist: t, key: t, text: t } }; this.dirty.add(id); } }
    await this.saveLocal();
    this.user = SERVER ? ls.get('user', null) : null; this.admin = ls.get('admin', false);
    this.pull().then(refresh); // in the background: a slow network must not hold up the songbook
    addEventListener('online', () => this.pull().then(refresh));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.pull().then(refresh); });
    setInterval(() => { if (!document.hidden && openSession()) this.pull().then(refresh); }, 10000);
  },
  async saveLocal() {
    const a = await A.dbSet('martelo-docs', this.docs), b = await A.dbSet('martelo-sync', { dirty: [...this.dirty], since: this.since, epoch: this.epoch });
    return (this.ok = a !== false && b !== false);
  },
  // send what changed here, take what changed there; both sides merge the same way
  pull() {
    if (!this.user) return Promise.resolve();
    const run = async () => {
      try {
        for (let round = 0; round < 6; round++) {
          const ids = [...this.dirty].filter(id => this.docs[id]).slice(0, 200), before = {}; ids.forEach(id => before[id] = stable(this.docs[id]));
          const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
          let r; try { r = await fetch('api/sync', { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ since: this.since, epoch: this.epoch, docs: ids.map(id => this.docs[id]) }) }); if (r.ok) r = await r.json(); else { this.status = r.status === 401 ? 'login' : 'offline'; return; } } finally { clearTimeout(t); }
          // the server was rebuilt or restored from a backup: give it everything this phone has
          if (this.epoch && (r.epoch !== this.epoch || r.rev < this.since)) Object.keys(this.docs).forEach(id => this.dirty.add(id));
          for (const id of [...ids, ...r.refused]) if (r.refused.includes(id)) this.dirty.delete(id);
          for (const d of r.docs) {
            const mine = this.docs[d.id];
            if (!mine) { this.docs[d.id] = upgrade(d); this.changed = true; continue; }
            const m = merge(mine, d), was = stable(mine), now = stable(m);
            if (now !== was) { Object.keys(mine).forEach(x => delete mine[x]); Object.assign(mine, m); this.changed = true; }
            if (now === stable(d)) this.dirty.delete(d.id); else this.dirty.add(d.id);
          }
          this.since = r.rev; this.epoch = r.epoch; this.status = 'synced';
          this.admin = !!r.admin; ls.set('admin', this.admin);
          if (r.members) ls.set('accounts', r.members);
          if (r.members) ls.set('members', [...new Set([...r.members, ...ls.get('members', [])])]);
          await this.saveLocal();
          if (!this.dirty.size) return;
        }
      } catch (e) { this.status = 'offline'; }
    };
    return (this.busy = this.busy.then(run, run));
  },
  list(kind) { return Object.values(this.docs).filter(d => d.kind === kind && !d.deleted); },
  get(id) { const d = this.docs[id]; return d && !d.deleted ? d : undefined; },
  async put(doc, ...fields) {
    doc.updated = Date.now(); doc.f = doc.f || {}; fields.forEach(k => doc.f[k] = doc.updated);
    this.docs[doc.id] = doc; this.dirty.add(doc.id); await this.saveLocal(); this.pull().then(refresh);
    return doc;
  },
  async del(id) { const d = this.docs[id]; if (d) { d.deleted = true; await this.put(d, 'deleted'); } }
};

// ================= songs added by the band =================
const songList = () => Store.list('song').map(d => ({ id: +d.id.slice(5), title: d.title || '', artist: d.artist || '', key: d.key || '', text: d.text || '', by: d.by || '', mine: true, page: 0 })).sort((a, b) => a.id - b.id);
async function saveSong(s) {
  const id = 'song_' + s.id, d = Store.docs[id] || { id, kind: 'song', ...(Store.user ? { by: Store.user } : {}) }; if (s.by) d.by = s.by;
  Object.assign(d, { title: s.title, artist: s.artist, key: s.key, text: s.text }); delete d.deleted;
  await Store.put(d, 'title', 'artist', 'key', 'text', 'deleted'); A.setMine(songList()); return Store.ok;
}
async function delSong(id) { await Store.del('song_' + id); A.setMine(songList()); }

// redraw after a sync, but never under someone's fingers
let redraw = null;
function refresh() {
  if (!Store.changed || document.querySelector('.sheetbg') || document.activeElement?.matches?.('input,textarea')) return;
  Store.changed = false; A.setMine(songList()); if (redraw) { const y = scrollY; redraw(); scrollTo(0, y); }
}
const bottles = s => Math.max(0, Object.values(s.cnt || {}).reduce((a, c) => a + (c.n || 0), 0));
const attend = s => Object.keys(s.att || {}).filter(m => s.att[m].on);
const plays = s => (s.plays || []).filter(p => !p.gone);

// ================= styles + views =================
const css = `
.tabbar{position:fixed;bottom:0;inset-inline:0;z-index:20;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));background:var(--panel);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
.tabbar a{display:grid;place-items:center;gap:2px;min-height:58px;color:var(--mute);text-decoration:none;font-size:12px}
.tabbar a b{font-size:20px;font-weight:400;line-height:1}
.tabbar a.on{color:var(--acc2);font-weight:700}
body.withtabs #list{padding-bottom:90px}
.view{padding:0 0 110px}
.vhead{background:var(--acc2);color:#fff6ea;padding:22px 16px 20px}
.vhead h2{margin:0;font-size:clamp(28px,8vw,40px);line-height:1.05;font-weight:800}
.vhead p{margin:6px 0 0;opacity:.9}
.card{background:var(--panel);border:1px solid var(--line);border-radius:18px;margin:14px 12px;padding:14px}
.card h3{margin:0 0 10px;font-size:18px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.big{background:var(--acc);color:light-dark(#fff,#1a0f14);font-weight:700;font-size:17px;min-height:52px;padding:0 20px;border-radius:14px}
.ghost{background:var(--chip)}
.fld{width:100%;min-height:46px;border-radius:12px;border:1px solid var(--line);background:var(--bg);padding:0 12px;font-size:16px}
.chipset{display:flex;flex-wrap:wrap;gap:6px}
.chipset button{min-height:38px;font-size:14px}
.chipset button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.arak{display:flex;align-items:center;gap:12px}
.arak .n{font:800 44px/1 Rubik,sans-serif;min-width:60px;text-align:center}
.bottles{font-size:24px;direction:ltr;overflow-wrap:anywhere;line-height:1.2}
.plays{list-style:none;margin:0;padding:0}
.plays li{display:flex;gap:8px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.plays li:last-child{border:0}
.plays .t{flex:1;direction:ltr;text-align:left}
.plays .t b{display:block;font-weight:500}.plays .t small{color:var(--mute)}
.stars{direction:ltr;color:var(--acc);font-size:15px;white-space:nowrap}
.hist a{display:flex;justify-content:space-between;gap:8px;padding:12px 0;border-bottom:1px solid var(--line);color:inherit;text-decoration:none}
.hist a:last-child{border:0}
.muted{color:var(--mute);font-size:14px}
.sbar{position:sticky;bottom:84px;margin:18px 10px 0;background:var(--acc2);color:#fff;border-radius:16px;padding:10px 12px;display:flex;align-items:center;gap:8px}
.sbar span{flex:1;font-size:14px}
.lrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.lrow b{flex:1 0 76px;direction:ltr;text-align:right}.lrow a,.lrow button{display:inline-grid;place-items:center;min-height:48px;padding:0 14px;border-radius:12px;background:var(--chip);color:inherit;text-decoration:none;font-size:16px}.lrow .big{background:var(--acc);color:light-dark(#fff,#1a0f14)}
#player{position:relative;padding:10px 12px 0}#player iframe{display:block;width:100%;border:0;border-radius:14px}#plx{position:absolute;top:16px;left:18px;z-index:2;opacity:.9}
button:disabled{opacity:.35}
.plays .stars{color:var(--acc);font-weight:700;padding:0 10px}
.sbar button{background:#fff6ea;color:#7a1730;font-weight:700}
.sbar button.done{background:transparent;color:#fff;border:1px solid #fff8}
.sheetbg{position:fixed;inset:0;background:#0007;z-index:40;display:grid;align-items:end}
.sheetbox{background:var(--panel);border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));display:grid;gap:14px}
.sheetbox h3{margin:0;font-size:20px;direction:ltr;text-align:left}
.rate{display:grid;gap:6px}
.rate .st{display:flex;gap:4px;direction:ltr}
.rate .st button{font-size:28px;background:none;color:var(--line);min-width:48px;padding:0}
.rate .st button.on{color:var(--acc)}
.bars .b{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;margin:8px 0}
.bars .b span{direction:ltr;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bars .b i{grid-column:1/-1;height:10px;border-radius:6px;background:var(--acc);display:block}
.bars .b em{font-style:normal;font-weight:700;color:var(--acc2)}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 12px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:12px}
.kpi b{display:block;font-size:34px;line-height:1.1;font-weight:800;color:var(--acc2)}
.kpi span{font-size:14px;color:var(--mute)}
.set li{display:flex;align-items:center;gap:6px;padding:8px 0;border-bottom:1px solid var(--line)}
.set li .t{flex:1;direction:ltr;text-align:left}
.set li button{min-width:40px;min-height:40px;padding:0}
.set li.played .t{opacity:.45;text-decoration:line-through}
.wheel{font:800 22px/1.2 Rubik,sans-serif;text-align:center;min-height:60px;display:grid;place-items:center;direction:ltr;color:var(--acc2)}
.tuner{display:grid;gap:10px;justify-items:center;text-align:center}
.tuner .note{font:800 72px/1 Rubik,sans-serif}
.tuner .hz{color:var(--mute);direction:ltr}
.meter{position:relative;width:100%;height:46px;border-radius:12px;background:var(--chip);overflow:hidden}
.meter i{position:absolute;top:6px;bottom:6px;width:6px;border-radius:3px;background:var(--acc);left:calc(50% - 3px);transition:left .08s}
.meter:after{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;background:var(--ink);opacity:.4}
.meter.ok i{background:#2e9e5b}
.strings{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;width:100%}
.strings button{font-weight:700}
.strings button.on{background:var(--acc2);color:#fff}
video.cam{width:100%;border-radius:14px;background:#000;max-height:60vh;object-fit:cover}
.rec{background:#c8371e;color:#fff;font-weight:800}
.recdot{display:inline-block;width:10px;height:10px;border-radius:50%;background:#fff;margin-inline-end:6px;animation:bl 1s infinite}
@keyframes bl{50%{opacity:.2}}
iframe.spot{width:100%;height:380px;border:0;border-radius:14px}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

const views = {
  session: `<section id="v-session" class="view hide"></section>`,
  setlist: `<section id="v-setlist" class="view hide"></section>`,
  fame: `<section id="v-fame" class="view hide"></section>`,
  more: `<section id="v-more" class="view hide"></section>`,
};
const song = document.getElementById('song');
song.insertAdjacentHTML('afterend', Object.values(views).join(''));
document.body.insertAdjacentHTML('beforeend', `<nav class="tabbar hide" id="tabbar">
  <a href="#" data-v="list"><b>♫</b>שירון</a>
  <a href="#session" data-v="session"><b>🔥</b>ישיבה</a>
  <a href="#setlist" data-v="setlist"><b>☰</b>סט‑ליסט</a>
  <a href="#fame" data-v="fame"><b>🏆</b>היכל התהילה</a>
  <a href="#more" data-v="more"><b>⋯</b>עוד</a>
</nav>`);
$('sheet').insertAdjacentHTML('afterend', '<div id="sbar"></div>');

function setTab(v) {
  const showTabs = ['list', 'session', 'setlist', 'fame', 'more'].includes(v);
  $('tabbar').classList.toggle('hide', !showTabs);
  document.body.classList.toggle('withtabs', showTabs);
  document.querySelectorAll('#tabbar a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
}

// ================= session =================
const openSession = () => Store.list('session').filter(s => s.open).sort((a, b) => a.id < b.id ? 1 : -1)[0]; // two opened at once: every phone picks the same one
const members = () => {
  const set = new Set(ls.get('members', []));
  Store.list('session').forEach(s => Object.keys(s.att || {}).forEach(m => set.add(m)));
  return [...set];
};
const avg = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
const raters = p => Object.values(p.r || {}).filter(r => r.flow || r.sound);
function playScore(p) { return avg(raters(p).map(r => avg([r.flow, r.sound].filter(Boolean)))); }
const scoreTxt = p => raters(p).length ? `★ ${playScore(p).toFixed(1)}` : 'דרג';

function renderSession() {
  const s = openSession();
  const el = $('v-session');
  if (!s) {
    redraw = renderSession;
    const past = Store.list('session').sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated);
    el.innerHTML = `<div class="vhead"><h2>ישיבה</h2><p>ערק, מנגל ופגודה. פותחים ישיבה ומתעדים מה ניגנו.</p></div>
      <div class="card"><div class="row"><button class="big" id="newses">🔥 פתח ישיבה חדשה</button></div>
        <p class="muted" style="margin:10px 0 0">${syncNote()}</p></div>
      <div class="card"><h3>ישיבות קודמות</h3><div class="hist">${past.length ? past.map(p => `<a href="#ses-${h(p.id)}"><span>${fmtDate(p.date)}${p.place ? ' · ' + h(p.place) : ''}</span><span class="muted">${plays(p).length} שירים · ${bottles(p)} 🍾</span></a>`).join('') : '<p class="muted">עוד אין ישיבות.</p>'}</div></div>`;
    $('newses').onclick = async () => {
      await Store.put({ id: uid('ses'), kind: 'session', date: today(), place: ls.get('lastPlace', ''), v: 2, att: {}, cnt: {}, notes: '', plays: [], open: true }, 'date', 'place', 'open');
      renderSession();
    };
    return;
  }
  sessionDetail(el, s, true);
}
function sessionDetail(el, s, live) {
  const ms = members();
  el.innerHTML = `<div class="vhead"><h2>${live ? 'ישיבה פתוחה' : 'ישיבה'} · ${fmtDate(s.date)}</h2><p>${live ? 'כל שיר שתסמן "ניגנו" בעמוד השיר יירשם כאן.' : h(s.place || '')}</p></div>
  <div class="card"><h3>איפה ומתי</h3><div class="row"><input class="fld" id="splace" placeholder="איפה? (אצל מי)" value="${h(s.place)}" style="flex:1 1 140px"><input class="fld" id="sdate" type="date" value="${h(s.date)}" style="flex:0 1 160px"></div></div>
  <div class="card"><h3>מי הגיע</h3><div class="chipset" id="smem">${ms.map(m => `<button data-m="${h(m)}" aria-pressed="${!!s.att?.[m]?.on}">${h(m)}</button>`).join('')}</div>
    <div class="row" style="margin-top:8px"><input class="fld" id="newm" placeholder="שם חדש" style="flex:1"><button id="addm" class="ghost">הוסף</button></div></div>
  <div class="card"><h3>ערק</h3><div class="arak"><button id="bdn2" class="ghost" aria-label="פחות">−</button><span class="n" id="bn">${bottles(s)}</span><button id="bup2" class="ghost" aria-label="עוד בקבוק">+</button><span class="bottles">${'🍾'.repeat(Math.min(8, bottles(s)))}</span></div><p class="muted" style="margin:8px 0 0">מי שנוהג – מים ושתייה קלה 🙂</p></div>
  <div class="card"><h3>ניגנו (${plays(s).length})</h3><ul class="plays">${plays(s).map(p => `<li><div class="t"><b>${h(p.title)}</b><small>${h(p.artist || '')}</small></div><button class="ghost stars" data-rate="${h(p.key)}">${scoreTxt(p)}</button></li>`).join('') || '<li class="muted">עוד לא ניגנו כלום. פתח שיר ולחץ "✓ ניגנו".</li>'}</ul>
    <div class="row" style="margin-top:10px"><a class="big" style="display:inline-grid;place-items:center;text-decoration:none" href="#">+ לשירון</a></div></div>
  <div class="card"><h3>הערות</h3><textarea class="fld" id="snotes" style="min-height:90px;padding:10px" placeholder="רגעים מהערב, מי שרף את הבשר…">${h(s.notes)}</textarea></div>
  <div class="card"><h3>סיכום הערב</h3><p class="muted" style="margin:0 0 10px">טקסט מוכן לקבוצת הוואטסאפ: מי היה, מה ניגנו ומה היה שיר הערב.</p><button class="ghost" id="sumcp">העתק סיכום</button></div>
  <div class="card row">${live ? '<button class="big" id="closeses">סיים ישיבה</button>' : '<button class="ghost" id="reopen">פתח מחדש</button>'}<button class="ghost" id="delses">מחק</button></div>`;
  const save = (...f) => Store.put(s, ...f), again = () => { const y = scrollY; sessionDetail(el, s, live); scrollTo(0, y); };
  redraw = () => { if (s.deleted) location.hash = 'session'; else if (live && !s.open) renderSession(); else again(); };
  $('splace').onchange = e => { s.place = e.target.value; ls.set('lastPlace', s.place); save('place'); };
  $('sdate').onchange = e => { s.date = e.target.value || s.date; save('date'); };
  $('snotes').onchange = e => { s.notes = e.target.value; save('notes'); };
  const setM = (m, on) => { (s.att ||= {})[m] = { on, u: Date.now() }; save(); };
  $('smem').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m, on = !s.att?.[m]?.on; setM(m, on); b.setAttribute('aria-pressed', on); };
  const addM = () => { const n = $('newm').value.trim(); if (!n) return; ls.set('members', [...new Set([...ls.get('members', []), n])]); setM(n, true); again(); };
  $('addm').onclick = addM; $('newm').onkeydown = e => { if (e.key === 'Enter') addM(); };
  const setB = d => { if (bottles(s) + d < 0) return; const c = (s.cnt ||= {})[DEV] || { n: 0 }; s.cnt[DEV] = { n: c.n + d, u: Date.now() }; save(); again(); };
  $('bup2').onclick = () => setB(1); $('bdn2').onclick = () => setB(-1);
  el.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => rateSheet(s, b.dataset.rate, again));
  $('sumcp').onclick = async e => { const b = e.target, t = summary(s); try { await navigator.clipboard.writeText(t); b.textContent = '✓ הועתק, אפשר להדביק'; } catch (_) { const x = document.createElement('textarea'); x.className = 'fld'; x.style.cssText = 'min-height:160px;padding:10px'; x.value = t; b.replaceWith(x); x.select(); } };
  if (live) $('closeses').onclick = async () => { s.open = false; await save('open'); location.hash = 'ses-' + s.id; };
  else $('reopen').onclick = async () => { const o = openSession(); if (o && o !== s) { o.open = false; await Store.put(o, 'open'); } s.open = true; await save('open'); location.hash = 'session'; };
  $('delses').onclick = async e => { const b = e.target; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'בטוח? לחץ שוב'; return; } await Store.del(s.id); location.hash = 'session'; renderSession(); };
}
function summary(s) {
  const ps = plays(s), best = ps.filter(playScore).sort((a, b) => playScore(b) - playScore(a))[0], who = attend(s), b = bottles(s);
  return [`🔥 הפרויקט של מחטלו · ${fmtDate(s.date)}${s.place ? ' · ' + s.place : ''}`,
    who.length && `היינו: ${who.join(', ')}`, b && `🍾 ערק: ${b === 1 ? 'בקבוק אחד' : b + ' בקבוקים'}`,
    best && `🌟 שיר הערב: ${best.title} (${playScore(best).toFixed(1)})`,
    ps.length && `\n🎶 ניגנו ${ps.length === 1 ? 'שיר אחד' : ps.length + ' שירים'}:\n` + ps.map((p, i) => `${i + 1}. ${p.title}${playScore(p) ? ' ★' + playScore(p).toFixed(1) : ''}`).join('\n'),
    s.notes && `\n${s.notes}`].filter(Boolean).join('\n');
}
function syncNote() {
  if (!SERVER) return 'נשמר רק בטלפון הזה.';
  if (Store.status === 'login') return '⚠ צריך להתחבר מחדש. מה שרשמת נשמר בטלפון. <a href="#login" style="color:inherit">התחבר</a>';
  if (Store.status === 'offline') return '⚠ אין חיבור לשרת. הכול נשמר בטלפון ויישלח כשיחזור.';
  return Store.status === 'synced' ? "✓ מסונכרן עם כל החבר'ה" : 'מתחבר…';
}

// rating bottom sheet: each player rates for himself, the app shows the average
function rateSheet(s, key, done) {
  const find = () => plays(s).find(p => p.key === key); if (!find()) return;
  let me = ls.get('me', ''); const mine = () => find()?.r?.[me || DEV] || {};
  let v = { flow: mine().flow || 0, sound: mine().sound || 0 };
  const wrap = document.createElement('div'); wrap.className = 'sheetbg';
  const paint = () => {
    const row = (k, label) => `<div class="rate"><span>${label}</span><div class="st" data-k="${k}">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}" class="${v[k] >= n ? 'on' : ''}" aria-label="${n} מתוך 5" aria-pressed="${v[k] === n}">★</button>`).join('')}</div></div>`;
    const names = [...new Set([...attend(s), ...(me ? [me] : [])])], n = raters(find() || {}).length;
    wrap.innerHTML = `<div class="sheetbox" role="dialog" aria-label="דירוג"><h3>${h(find()?.title)}</h3>${names.length ? `<div class="rate"><span>מי מדרג?</span><div class="chipset">${names.map(m => `<button data-me="${h(m)}" aria-pressed="${m === me}">${h(m)}</button>`).join('')}</div></div>` : ''}${row('flow', 'איך זה זרם?')}${row('sound', 'איך זה נשמע?')}${n ? `<span class="muted">ממוצע עד עכשיו: ${playScore(find()).toFixed(1)} (${n === 1 ? 'מדרג אחד' : n + ' מדרגים'})</span>` : ''}<div class="row"><button class="big" data-ok>שמור</button><button class="ghost" data-rm>הסר מהישיבה</button></div></div>`;
  };
  paint(); document.body.appendChild(wrap);
  wrap.onclick = async e => {
    const t = e.target, m = t.closest('[data-me]'), n = t.closest('[data-n]'), p = find();
    if (t === wrap || !p) wrap.remove();
    else if (m) { me = m.dataset.me; ls.set('me', me); v = { flow: mine().flow || 0, sound: mine().sound || 0 }; paint(); }
    else if (n) { v[n.parentNode.dataset.k] = +n.dataset.n; paint(); }
    else if (t.closest('[data-ok]')) { if (v.flow || v.sound) { (p.r ||= {})[me || DEV] = { ...v, u: Date.now() }; await Store.put(s); } wrap.remove(); done && done(); }
    else if (t.closest('[data-rm]')) { p.gone = true; p.u = Date.now(); await Store.put(s); wrap.remove(); done && done(); }
  };
}

// bar inside the song page
function onSong(cur) {
  redraw = () => { if (location.hash === '#s' + cur.id) onSong(cur); };
  const bar = $('sbar'), s = openSession(), set = activeSet(), k = A.keyOf(cur);
  const i = set ? set.items.findIndex(x => A.byKey(x) === cur) : -1, pos = i >= 0 ? `${h(set.name)} · ${i + 1}/${set.items.length}` : '';
  const p = s && plays(s).find(x => x.key === k || A.byKey(x.key) === cur);
  bar.innerHTML = s ? `<div class="sbar"><span>${pos || 'ישיבה פתוחה'}</span>${p ? `<button class="done" id="sbrate">✓ ${scoreTxt(p)}</button>` : '<button id="sbplay">✓ ניגנו</button>'}</div>` : pos ? `<div class="sbar"><span>${pos}</span></div>` : '';
  if ($('sbplay')) $('sbplay').onclick = async () => {
    const old = (s.plays || []).find(x => x.key === k);
    if (old) { old.gone = false; old.u = Date.now(); } else (s.plays ||= []).push({ key: k, title: cur.title, artist: cur.artist, at: Date.now(), u: Date.now(), r: {} });
    await Store.put(s); onSong(cur); rateSheet(s, k, () => onSong(cur));
  };
  if ($('sbrate')) $('sbrate').onclick = () => rateSheet(s, p.key, () => onSong(cur));
}

// ================= play along with the original =================
const linkId = s => 'link_' + A.keyOf(s).replace(/[^a-z0-9]+/g, '-').slice(0, 80);
const ytId = u => (String(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})(?![\w-])/) || [])[1];
const spId = u => (String(u).match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})/) || [])[1];
function closePlayer() { $('player').replaceChildren(); $('player').classList.add('hide'); }
function playHere(kind, id) {
  A.mic(false); // stops the batucada
  $('player').innerHTML = `<button class="ghost" id="plx" aria-label="סגור את הנגן">✕</button>` + (kind === 'yt'
    ? `<iframe title="YouTube" style="aspect-ratio:16/9" src="https://www.youtube.com/embed/${id}?playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
    : `<iframe title="Spotify" style="height:152px" src="https://open.spotify.com/embed/track/${id}" allow="autoplay; encrypted-media; fullscreen"></iframe>`);
  $('player').classList.remove('hide'); $('plx').onclick = closePlayer; scrollTo(0, 0);
}
function listenSheet(cur, st) {
  const doc = Store.get(linkId(cur)) || {}, yt = ytId(doc.yt), sp = spId(doc.sp), q = encodeURIComponent((cur.title + ' ' + cur.artist).replace(/\//g, ' '));
  const wrap = document.createElement('div'); wrap.className = 'sheetbg';
  const row = (name, id, kind, url, find) => `<div class="lrow"><b>${name}</b>${id && LIVE ? `<button class="big" data-here="${kind}">▶ נגן כאן</button>` : ''}<a class="ghost" href="${id ? url : find}" target="_blank" rel="noopener">${id ? 'פתח באפליקציה' : 'חפש את השיר'}</a></div>`;
  wrap.innerHTML = `<div class="sheetbox" role="dialog" aria-label="לנגן עם המקור"><h3>${h(cur.title)}</h3>
    ${row('YouTube', yt, 'yt', 'https://www.youtube.com/watch?v=' + yt, 'https://www.youtube.com/results?search_query=' + q)}
    ${row('Spotify', sp, 'sp', 'https://open.spotify.com/track/' + sp, 'https://open.spotify.com/search/' + q)}
    ${st ? '<p class="muted" style="margin:0">שינית את הטון, וההקלטה בדרך כלל בטון המקורי. "טון מקורי" נמצא תחת ⋯.</p>' : ''}
    <div><label class="muted" for="lurl">מצאת ביצוע טוב? הדבק קישור, ובפעם הבאה הוא ינגן ישר מכאן${SERVER ? " אצל כל החבר'ה" : ''}.</label><div class="row" style="margin-top:6px;flex-wrap:nowrap"><input class="fld" id="lurl" type="url" dir="ltr" placeholder="youtu.be/…  /  open.spotify.com/track/…"><button class="ghost" data-save>שמור</button></div><p class="muted" id="lmsg" role="status" style="margin:6px 0 0"></p></div>
    <button class="ghost" data-x>סגור</button></div>`;
  document.body.appendChild(wrap);
  wrap.onclick = async e => {
    const t = e.target, here = t.closest('[data-here]');
    if (t === wrap || t.closest('[data-x]')) return wrap.remove();
    if (here) { wrap.remove(); return playHere(here.dataset.here, here.dataset.here === 'yt' ? yt : sp); }
    if (t.closest('a')) return A.mic(false);
    if (t.closest('[data-save]')) {
      const u = $('lurl').value, y = ytId(u), p = spId(u);
      if (!y && !p) { $('lmsg').textContent = 'צריך קישור לסרטון ביוטיוב או לשיר (track) בספוטיפיי.'; return; }
      const d = Store.docs[linkId(cur)] || { id: linkId(cur), kind: 'link', key: A.keyOf(cur) }; delete d.deleted;
      if (y) d.yt = 'https://youtu.be/' + y; else d.sp = 'https://open.spotify.com/track/' + p;
      await Store.put(d, y ? 'yt' : 'sp', 'deleted'); wrap.remove(); listenSheet(cur, st);
    }
  };
}

// ================= setlists =================
const activeSet = () => { const id = ls.get('activeSet', null); return (id && Store.get(id)) || null; };
function renderSetlist(editId) {
  const el = $('v-setlist');
  const sets = Store.list('setlist').sort((a, b) => b.updated - a.updated);
  const cur = editId ? Store.get(editId) : activeSet() || sets[0];
  const ses = openSession();
  const played = new Set(ses ? plays(ses).map(p => p.key) : []);
  redraw = () => renderSetlist(cur && Store.get(cur.id) ? cur.id : undefined);
  el.innerHTML = `<div class="vhead"><h2>סט‑ליסט</h2><p>בונים את הערב מראש, או נותנים לגלגל להחליט.</p></div>
  <div class="card"><h3>🎡 גלגל מזל</h3><div class="wheel" id="wheel">?</div>
    <div class="chipset" id="wsrc"><button data-w="set" aria-pressed="${ls.get('wsrc', 'fav') === 'set'}">מהסט</button><button data-w="fav" aria-pressed="${ls.get('wsrc', 'fav') === 'fav'}">מהמועדפים</button><button data-w="all" aria-pressed="${ls.get('wsrc', 'fav') === 'all'}">מכל השירון</button></div>
    <div class="row" style="margin-top:10px"><button class="big" id="spin">סובב!</button></div></div>
  <div class="card"><h3>הסטים שלנו</h3><div class="chipset">${sets.map(x => `<button data-set="${h(x.id)}" aria-pressed="${cur && x.id === cur.id}">${h(x.name)} · ${x.items.length}</button>`).join('')}<button id="newset" class="ghost">＋ סט חדש</button></div></div>
  ${cur ? `<div class="card"><div class="row"><input class="fld" id="setname" value="${h(cur.name)}" style="flex:1"><button class="${activeSet() && activeSet().id === cur.id ? 'big' : 'ghost'}" id="useset">${activeSet() && activeSet().id === cur.id ? '✓ פעיל' : 'הפעל'}</button></div>
    <ul class="plays set" id="setitems" style="margin-top:8px">${cur.items.map((k, i) => { const s = A.byKey(k); return `<li class="${played.has(k) ? 'played' : ''}"><a class="t" href="${s ? '#s' + s.id : '#'}" style="color:inherit;text-decoration:none"><b>${i + 1}. ${h(s ? s.title : k)}</b> <small class="muted">${h(s?.artist || '')}</small></a><button class="ghost" data-up="${i}" aria-label="למעלה"${i ? '' : ' disabled'}>↑</button><button class="ghost" data-rm="${i}" aria-label="הסר">✕</button></li>`; }).join('') || '<li class="muted">ריק. הוסף שירים מהחיפוש למטה.</li>'}</ul>
    <input class="fld" id="setq" placeholder="הוסף שיר: חפש…" style="margin-top:10px"><ul class="plays" id="setres"></ul>
    <div class="row" style="margin-top:10px"><button class="ghost" id="delset">מחק סט</button></div></div>` : ''}`;
  // wheel
  el.querySelector('#wsrc').onclick = e => { const b = e.target.closest('[data-w]'); if (!b) return; ls.set('wsrc', b.dataset.w); el.querySelectorAll('#wsrc button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  $('spin').onclick = () => {
    const src = ls.get('wsrc', 'fav');
    let pool = src === 'set' && activeSet() ? activeSet().items.map(A.byKey).filter(Boolean) : src === 'fav' ? A.songs().filter(s => A.isFav(s)) : A.songs();
    const notPlayed = pool.filter(s => !played.has(A.keyOf(s))); if (notPlayed.length) pool = notPlayed;
    if (!pool.length) pool = A.songs();
    const w = $('wheel'); let n = 0; const total = 18 + Math.floor(Math.random() * 8);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const tick = () => {
      n++; const s = n >= total ? pick : pool[Math.floor(Math.random() * pool.length)];
      w.textContent = s.title;
      if (n < total) setTimeout(tick, 40 + n * n * 0.6);
      else { w.innerHTML = `<a href="#s${s.id}" style="color:inherit">${h(s.title)} ›</a>`; }
    };
    tick();
  };
  el.querySelectorAll('[data-set]').forEach(b => b.onclick = () => renderSetlist(b.dataset.set));
  $('newset').onclick = async () => { const s = await Store.put({ id: uid('set'), kind: 'setlist', name: 'סט ' + fmtDate(today()), items: [] }, 'name', 'items'); if (!activeSet()) ls.set('activeSet', s.id); renderSetlist(s.id); };
  if (!cur) return;
  $('setname').onchange = e => { cur.name = e.target.value || cur.name; Store.put(cur, 'name'); };
  $('useset').onclick = () => { const on = activeSet() && activeSet().id === cur.id; ls.set('activeSet', on ? null : cur.id); renderSetlist(cur.id); };
  $('setitems').onclick = async e => {
    const up = e.target.closest('[data-up]'), rm = e.target.closest('[data-rm]');
    if (up) { const i = +up.dataset.up; if (i > 0) { [cur.items[i - 1], cur.items[i]] = [cur.items[i], cur.items[i - 1]]; await Store.put(cur, 'items'); renderSetlist(cur.id); } }
    if (rm) { cur.items.splice(+rm.dataset.rm, 1); await Store.put(cur, 'items'); renderSetlist(cur.id); }
  };
  $('setq').oninput = e => {
    const qw = A.norm(e.target.value).split(' ').filter(Boolean);
    const res = qw.length ? A.songs().filter(s => { const t = A.norm(s.title + ' ' + s.artist); return qw.every(w => t.includes(w)); }).slice(0, 8) : [];
    $('setres').innerHTML = res.map(s => `<li><div class="t"><b>${h(s.title)}</b><small>${h(s.artist)}</small></div><button class="ghost" data-add="${s.id}">＋</button></li>`).join('');
  };
  $('setres').onclick = async e => { const b = e.target.closest('[data-add]'); if (!b) return; const s = A.byId(b.dataset.add); const k = A.keyOf(s); if (!cur.items.includes(k)) { cur.items.push(k); await Store.put(cur, 'items'); } const q = $('setq').value; renderSetlist(cur.id); $('setq').value = q; $('setq').dispatchEvent(new Event('input')); };
  $('delset').onclick = async e => { const b = e.target; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'בטוח? לחץ שוב'; return; } if (activeSet()?.id === cur.id) ls.set('activeSet', null); await Store.del(cur.id); renderSetlist(); };
}
// next/prev follow the active setlist
function nextInSet(cur, d) {
  const set = activeSet(); if (!set) return null;
  const i = set.items.findIndex(k => A.byKey(k) === cur); if (i < 0) return null;
  for (let j = i + d; j >= 0 && j < set.items.length; j += d) { const s = A.byKey(set.items[j]); if (s) return s; }
  return cur; // the end of the set: stay, instead of jumping into the songbook
}

// ================= hall of fame =================
function renderFame() {
  const el = $('v-fame');
  const ses = Store.list('session');
  const year = String(new Date().getFullYear());
  redraw = renderFame;
  const all = ses.flatMap(s => plays(s).map(p => ({ ...p, date: s.date })));
  const cnt = {}, score = {};
  all.forEach(p => { cnt[p.key] = (cnt[p.key] || 0) + 1; const v = playScore(p); if (v) (score[p.key] ||= []).push(v); });
  const name = k => { const s = A.byKey(k); return s ? s.title : (all.find(p => p.key === k)?.title || k); };
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const best = Object.entries(score).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length, v.length]).sort((a, b) => b[1] - a[1] || b[2] - a[2]).slice(0, 8);
  const att = {}; ses.forEach(s => attend(s).forEach(m => att[m] = (att[m] || 0) + 1));
  const attTop = Object.entries(att).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const bottlesYear = ses.filter(s => s.date.startsWith(year)).reduce((a, s) => a + bottles(s), 0);
  const last = ses.sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastBest = last && plays(last).filter(playScore).sort((a, b) => playScore(b) - playScore(a))[0];
  const bars = (rows, max, fmt) => rows.length ? `<div class="bars">${rows.map(([k, v, extra]) => `<div class="b"><span>${h(k)}</span><em>${fmt(v, extra)}</em><i style="width:${Math.max(4, v / max * 100)}%"></i></div>`).join('')}</div>` : '<p class="muted">עוד אין נתונים – צריך כמה ישיבות.</p>';
  el.innerHTML = `<div class="vhead"><h2>היכל התהילה</h2><p>${ses.length ? `${ses.length === 1 ? 'ישיבה אחת' : ses.length + ' ישיבות'} מאז ${fmtDate(ses.map(s => s.date).sort()[0])}` : 'כאן יופיעו הסטטיסטיקות אחרי הישיבה הראשונה.'}</p></div>
  <div class="kpis"><div class="kpi"><b>${ses.length}</b><span>ישיבות</span></div><div class="kpi"><b>${all.length}</b><span>שירים נוגנו</span></div><div class="kpi"><b>${Object.keys(cnt).length}</b><span>שירים שונים</span></div><div class="kpi"><b>${bottlesYear}</b><span>בקבוקי ערק ב‑${year}</span></div></div>
  ${lastBest ? `<div class="card"><h3>🌟 שיר הערב האחרון (${fmtDate(last.date)})</h3><b dir="ltr">${h(lastBest.title)}</b> <span class="stars">★ ${playScore(lastBest).toFixed(1)}</span></div>` : ''}
  <div class="card"><h3>הכי מנוגנים</h3>${bars(top.map(([k, v]) => [name(k), v]), top[0]?.[1] || 1, v => v + '×')}</div>
  <div class="card"><h3>הכי זורמים ונשמעים</h3>${bars(best.map(([k, v, n]) => [name(k), v, n]), 5, (v, n) => v.toFixed(1) + ' ★ · ' + n)}</div>
  <div class="card"><h3>נוכחות</h3>${bars(attTop, attTop[0]?.[1] || 1, v => v)}</div>`;
}

// ================= more: tuner, spotify, recorder =================
const SPOTIFY = 'https://open.spotify.com/playlist/7lU8wYYb24tQa9uTiLGlc5';
const STRINGS = [['D', 293.66], ['G', 392.0], ['B', 493.88], ['D', 587.33]]; // cavaquinho DGBD
function renderMore() {
  const el = $('v-more');
  const pl = ls.get('spotify', SPOTIFY);
  const id = (pl.match(/playlist\/([A-Za-z0-9]+)/) || [])[1];
  redraw = null;
  el.innerHTML = `<div class="vhead"><h2>עוד</h2><p>טיונר, פלייליסט, הקלטה וגיבוי.</p></div>${LIVE ? '' : '<div class="card"><b>גרסת תצוגה</b><p class="muted" style="margin:4px 0 0">הטיונר, המצלמה, נגן ספוטיפיי והסנכרון חסומים כאן, ויעבדו רק באתר ב‑GitHub.</p></div>'}
  <div class="card"><h3>🎵 הפלייליסט שלנו</h3>${id && LIVE ? `<iframe class="spot" src="https://open.spotify.com/embed/playlist/${id}?utm_source=generator&theme=0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>` : ''}
    <div class="row" style="margin-top:8px"><a class="big" style="display:inline-grid;place-items:center;text-decoration:none" href="${h(pl)}" target="_blank" rel="noopener">פתח בספוטיפיי</a><button class="ghost" id="chpl">החלף פלייליסט</button></div></div>
  <div class="card"><h3>🎚 טיונר לקבקיניו (D G B D)</h3><div class="tuner"><div class="note" id="tnote">–</div><div class="hz" id="thz">לחץ התחל וכוון מיתר</div><div class="meter" id="tmeter"><i id="tneedle"></i></div>
    <div class="strings" id="tstr">${STRINGS.map(([n, f], i) => `<button data-i="${i}">${n}${i === 3 ? '′' : ''}</button>`).join('')}</div>
    <button class="big" id="tgo">התחל</button></div></div>
  <div class="card"><h3>🎥 הקלטה לאינסטגרם</h3><video class="cam hide" id="cam" playsinline muted></video>
    <div class="row" style="margin-top:10px"><button class="big" id="camon">פתח מצלמה</button><button class="rec hide" id="recbtn">● הקלט</button><button class="ghost hide" id="flip">🔄</button></div>
    <div class="row hide" id="recdone" style="margin-top:10px"><button class="big" id="share">שתף לאינסטגרם / וואטסאפ</button><a class="ghost" id="dl" style="display:inline-grid;place-items:center;min-height:44px;padding:0 12px;border-radius:12px;background:var(--chip);color:inherit;text-decoration:none">שמור</a></div>
    <p class="muted" id="recmsg" style="margin:8px 0 0">מצלמים, ואז "שתף" פותח את חלון השיתוף – בוחרים Instagram ← סטורי/ריל.</p></div>
  <div class="card"><h3>💾 גיבוי והעברה</h3><p class="muted" style="margin:0 0 8px">ישיבות, סטים, מועדפים והשירים שהוספת. מעתיקים כאן ומדביקים בטלפון או בדפדפן אחר.</p>
    <div class="row"><button class="ghost" id="bkcopy">העתק גיבוי</button><button class="ghost" id="bkload">שחזר מהתיבה</button></div>
    <textarea class="fld" id="bktext" dir="ltr" aria-label="טקסט הגיבוי" style="min-height:70px;margin-top:8px;padding:10px"></textarea><p class="muted" id="bkmsg" role="status" style="margin:6px 0 0"></p></div>
  ${SERVER && Store.admin ? `<div class="card"><h3>👥 חברי הלהקה</h3><form class="row" id="uadd" style="flex-wrap:nowrap"><input class="fld" id="uname" placeholder="שם של חבר חדש" aria-label="שם של חבר חדש" maxlength="60" autocomplete="off"><button class="big">הוסף</button></form><div id="umade"></div><p class="muted" id="umsg" role="status" style="margin:6px 0 0"></p><ul class="plays" id="ulist"></ul></div>` : ''}
  ${SERVER ? `<div class="card"><h3>👤 ${h(Store.user || '')}</h3><p class="muted" style="margin:0 0 10px">${syncNote()}</p>
    <form id="pwform"><input class="fld" type="text" autocomplete="username" value="${h(Store.user || '')}" hidden><input class="fld" id="pwold" type="password" autocomplete="current-password" placeholder="סיסמה נוכחית" aria-label="סיסמה נוכחית" dir="ltr" style="margin-bottom:6px"><input class="fld" id="pwnew" type="password" autocomplete="new-password" minlength="8" placeholder="סיסמה חדשה, 8 תווים לפחות" aria-label="סיסמה חדשה" dir="ltr">
    <div class="row" style="margin-top:8px"><button class="ghost">החלף סיסמה</button><button type="button" class="ghost" id="logout">התנתק</button><span class="muted" id="pwmsg" role="status"></span></div></form></div>` : ''}`;
  $('chpl').onclick = () => { const u = (window.prompt ? null : null); const inp = document.createElement('input'); inp.className = 'fld'; inp.placeholder = 'הדבק קישור לפלייליסט'; inp.value = pl; $('chpl').replaceWith(inp); inp.focus(); inp.onchange = () => { if (/open\.spotify\.com\/playlist\//.test(inp.value)) { ls.set('spotify', inp.value.trim()); renderMore(); } }; };
  setupTuner(); setupRecorder();
  $('bkcopy').onclick = async () => {
    const t = JSON.stringify({ app: 'martelo', docs: Store.docs, members: ls.get('members', []), ...A.backup() });
    $('bktext').value = t; $('bktext').select();
    try { await navigator.clipboard.writeText(t); $('bkmsg').textContent = '✓ הגיבוי הועתק. שמור אותו בהודעה לעצמך.'; } catch (e) { $('bkmsg').textContent = 'הגיבוי בתיבה. סמן והעתק ידנית.'; }
  };
  $('bkload').onclick = async () => {
    let d; try { d = JSON.parse($('bktext').value); if (d.app !== 'martelo') throw 0; } catch (e) { $('bkmsg').textContent = 'זה לא גיבוי תקין. הדבק את כל הטקסט שהועתק.'; return; }
    for (const [k, x] of Object.entries(d.docs || {})) if (x && x.id === k && x.kind) Store.docs[k] = Store.docs[k] ? merge(Store.docs[k], x) : upgrade(x);
    ls.set('members', [...new Set([...ls.get('members', []), ...(d.members || [])])]);
    Object.keys(d.docs || {}).forEach(k => Store.docs[k] && Store.dirty.add(k)); await Store.saveLocal(); A.setMine(songList()); const n = await A.restore(d); Store.pull();
    $('bkmsg').textContent = `✓ שוחזר: ${Store.list('session').length} ישיבות, ${n} שירים חדשים.`;
  };
  if (SERVER && Store.admin) setupMembers();
  if (SERVER) {
    $('pwform').onsubmit = async e => {
      e.preventDefault(); const say = t => { $('pwmsg').textContent = t; };
      if ($('pwnew').value.length < 8) return say('הסיסמה החדשה קצרה מדי.');
      try { const r = await A.api('password', { old: $('pwold').value, next: $('pwnew').value }); say(r.ok ? '✓ הוחלפה' : r.status === 403 ? 'הסיסמה הנוכחית לא נכונה.' : r.status === 429 ? 'יותר מדי ניסיונות. נסה בעוד רבע שעה.' : 'לא הצליח. נסה שוב.'); if (r.ok) { $('pwold').value = $('pwnew').value = ''; } } catch (_) { say('אין חיבור לשרת.'); }
    };
    $('logout').onclick = async e => {
      await Store.pull();
      if (Store.dirty.size && e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = 'בכל זאת התנתק'; $('pwmsg').textContent = 'יש דברים שעוד לא נשלחו לשרת, והם יימחקו מהטלפון.'; return; }
      try { await A.api('logout', {}); } catch (_) { $('pwmsg').textContent = 'אין חיבור לשרת.'; return; }
      Store.user = null; ls.set('user', null); ls.set('admin', false); ls.set('me', ''); await A.wipe(); location.replace(location.pathname);
    };
  }
}

// ---------- members: only an admin sees this, and the server checks it again on every request ----------
function setupMembers() {
  const WHY = { taken: 'השם הזה כבר תפוס.', 'last admin': 'חייב להישאר לפחות מנהל אחד.', disabled: 'המשתמש חסום. אפשר אותו קודם.', 'admin only': 'אין לך הרשאת מנהל.', login: 'צריך להתחבר מחדש.' };
  let users = [], openId = null;
  const say = t => { $('umsg').textContent = t; };
  const ago = t => { if (!t) return 'עוד לא נכנס'; const d = Math.floor((Date.now() - new Date(t)) / 864e5); return d < 1 ? 'נראה היום' : d === 1 ? 'נראה אתמול' : `נראה לפני ${d} ימים`; };
  const paint = () => {
    $('ulist').innerHTML = users.map(u => `<li style="flex-wrap:wrap"><div style="flex:1"><b style="font-weight:500">${h(u.name)}</b> <span class="muted">${[u.me && 'זה אתה', u.admin && 'מנהל', !u.active && 'חסום'].filter(Boolean).join(' · ')}</span><br><small class="muted">${ago(u.seen)}</small></div>${u.me ? '' : `<button class="ghost" data-open="${+u.id}" aria-expanded="${openId === u.id}">ניהול</button>`}
      ${openId === u.id ? `<div class="chipset" style="flex-basis:100%"><button data-do="passwd">סיסמה חדשה</button><button data-do="active" data-on="${!u.active}">${u.active ? 'חסום' : 'בטל חסימה'}</button>${u.active ? `<button data-do="admin" data-on="${!u.admin}">${u.admin ? 'הסר ניהול' : 'הפוך למנהל'}</button>` : ''}</div>` : ''}</li>`).join('');
  };
  const call = async (b, ok) => {
    try {
      const r = b ? await A.api('users', b) : await fetch('api/users'), d = await r.json();
      if (!r.ok) { say(WHY[d.error] || 'לא הצליח. נסה שוב.'); return false; }
      users = d.users; say(ok || ''); paint(); if (d.made) made(d.made); return true;
    } catch (e) { say('אין חיבור לשרת.'); return false; }
  };
  const made = m => {
    const text = `היי ${m.name}, זו הכניסה לאפליקציה של הפרויקט של מחטלו:\n${location.origin}\nשם: ${m.name}\nסיסמה: ${m.password}\nאחרי הכניסה אפשר להחליף סיסמה תחת "עוד".`;
    $('umade').innerHTML = `<div style="background:var(--bg);border-radius:12px;padding:12px;margin-top:10px"><b>${h(m.name)}</b><br>סיסמה: <b dir="ltr" style="font-family:'JetBrains Mono',monospace">${h(m.password)}</b><p class="muted" style="margin:4px 0 8px">היא מוצגת רק עכשיו.</p><button class="ghost" id="ucopy" style="background:var(--chip)">העתק הודעה לשליחה</button></div>`;
    $('ucopy').onclick = async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = '✓ הועתק, הדבק בוואטסאפ'; } catch (_) { e.target.textContent = 'לא הצלחתי להעתיק, העתק ידנית'; } };
  };
  $('uadd').onsubmit = async e => { e.preventDefault(); const name = $('uname').value.trim(); if (!name) return; $('umade').replaceChildren(); if (await call({ do: 'add', name }, '✓ נוסף')) $('uname').value = ''; };
  $('ulist').onclick = async e => {
    const o = e.target.closest('[data-open]'), b = e.target.closest('[data-do]');
    if (o) { openId = openId === +o.dataset.open ? null : +o.dataset.open; return paint(); }
    if (!b) return;
    if (b.dataset.sure !== '1' && (b.dataset.do === 'passwd' || b.dataset.on === 'false' || b.dataset.do === 'admin')) { b.dataset.sure = '1'; b.textContent = 'בטוח? לחץ שוב'; return; }
    $('umade').replaceChildren();
    await call(b.dataset.do === 'passwd' ? { do: 'passwd', id: openId } : { do: b.dataset.do, id: openId, on: b.dataset.on === 'true' }, '✓ עודכן');
  };
  call();
}

let tun = null;
function setupTuner() {
  let target = null;
  $('tstr').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; target = +b.dataset.i; $('tstr').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
  $('tgo').onclick = async () => {
    if (tun) { stopTuner(); $('tgo').textContent = 'התחל'; return; }
    if (rec) { rec.stop(); rec = null; }
    A.mic(true);
    const ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); // inside the tap, or Safari keeps it silent
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const an = ctx.createAnalyser(); an.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      tun = { stream, ctx, raf: 0 };
      $('tgo').textContent = 'עצור';
      const loop = () => {
        if (!tun) return; tun.raf = requestAnimationFrame(loop);
        const now = performance.now(); if (now - (tun.t || 0) < 70) return; tun.t = now;
        an.getFloatTimeDomainData(buf);
        const f = pitch(buf, ctx.sampleRate);
        if (f > 60 && f < 1400) {
          let i = target;
          if (i == null) { let bd = 1e9; STRINGS.forEach(([, sf], j) => { const d = Math.abs(1200 * Math.log2(f / sf)); if (d < bd) { bd = d; i = j; } }); }
          const cents = 1200 * Math.log2(f / STRINGS[i][1]);
          $('tnote').textContent = STRINGS[i][0];
          $('thz').textContent = f.toFixed(1) + ' Hz · ' + (cents > 0 ? '+' : '') + cents.toFixed(0) + ' סנט';
          const c = Math.max(-50, Math.min(50, cents));
          $('tneedle').style.left = `calc(${50 + c}% - 3px)`;
          $('tmeter').classList.toggle('ok', Math.abs(cents) < 5);
        }
      };
      loop();
    } catch (e) { ctx.close(); A.mic(false); $('thz').textContent = 'אין גישה למיקרופון. אשר הרשאה בדפדפן.'; }
  };
}
function stopTuner() { if (!tun) return; cancelAnimationFrame(tun.raf); tun.stream.getTracks().forEach(t => t.stop()); tun.ctx.close(); tun = null; A.mic(false); }
// autocorrelation pitch detector
function pitch(b, sr) {
  let rms = 0; for (const v of b) rms += v * v; rms = Math.sqrt(rms / b.length); if (rms < 0.01) return -1;
  const n = b.length, maxLag = Math.floor(sr / 60), minLag = Math.floor(sr / 1400);
  let best = -1, bv = 0; const c = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag; lag++) { let s = 0; for (let i = 0; i < n - lag; i++) s += b[i] * b[i + lag]; c[lag] = s; }
  let mx = 0; for (let lag = minLag; lag <= maxLag; lag++) if (c[lag] > mx) mx = c[lag];
  for (let lag = minLag; lag <= maxLag; lag++) if (c[lag] > mx * 0.9 && c[lag] >= c[lag - 1] && c[lag] >= c[lag + 1]) { best = lag; bv = c[lag]; break; }
  if (best < 0) return -1;
  const a = c[best - 1], m = c[best], z = c[best + 1], sh = (a - z) / (2 * (a - 2 * m + z) || 1);
  return sr / (best + sh);
}

let rec = null;
function setupRecorder() {
  let facing = 'environment', stream = null, chunks = [], mr = null, blob = null, t0 = 0, tm = 0;
  const open = async () => {
    if (tun) { stopTuner(); $('tgo').textContent = 'התחל'; }
    A.mic(true);
    try {
      stream?.getTracks().forEach(t => t.stop());
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const v = $('cam'); v.classList.remove('hide'); v.srcObject = stream; v.muted = true; v.controls = false; await v.play();
      $('camon').classList.add('hide'); $('recbtn').classList.remove('hide'); $('flip').classList.remove('hide'); $('recdone').classList.add('hide');
      rec = { stop: () => { if (mr?.state === 'recording') mr.stop(); stream?.getTracks().forEach(t => t.stop()); A.mic(false); } };
    } catch (e) { $('recmsg').textContent = 'אין גישה למצלמה. אשר הרשאה בדפדפן.'; }
  };
  $('camon').onclick = open;
  $('flip').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; open(); };
  $('recbtn').onclick = () => {
    if (!window.MediaRecorder) { $('recmsg').textContent = 'הדפדפן הזה לא תומך בהקלטה. צלם במצלמה הרגילה.'; return; }
    if (mr && mr.state === 'recording') { mr.stop(); return; }
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    chunks = []; mr = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 5e6 } : undefined);
    mr.ondataavailable = e => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      clearInterval(tm);
      blob = new Blob(chunks, { type: mr.mimeType || 'video/mp4' });
      const url = URL.createObjectURL(blob), v = $('cam');
      stream.getTracks().forEach(t => t.stop()); A.mic(false); v.srcObject = null; v.src = url; v.muted = false; v.controls = true;
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const name = 'martelo-' + today() + '.' + ext;
      $('dl').href = url; $('dl').download = name;
      $('recbtn').classList.add('hide'); $('flip').classList.add('hide'); $('camon').classList.remove('hide'); $('camon').textContent = 'צלם שוב';
      $('recdone').classList.remove('hide'); $('recmsg').textContent = '';
      $('share').onclick = async () => {
        const file = new File([blob], name, { type: blob.type });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'הפרויקט של מחטלו' }); } catch (e) {} }
        else $('recmsg').textContent = 'הדפדפן לא תומך בשיתוף ישיר – לחץ "שמור" והעלה מהגלריה.';
      };
    };
    mr.start(1000); $('flip').classList.add('hide'); t0 = Date.now();
    $('recbtn').innerHTML = '<span class="recdot"></span>0:00 · עצור';
    tm = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $('recbtn').innerHTML = `<span class="recdot"></span>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · עצור`; }, 500);
  };
}

// ================= routing hook =================
let from = '';
function route(hash) {
  if (!/^#s\d/.test(hash)) from = '';
  const m = hash.match(/^#(session|setlist|fame|more)$/), ms = hash.match(/^#ses-(.+)$/);
  if (!m && !ms) { if (tun) stopTuner(); if (rec) { rec.stop(); rec = null; } return false; }
  if (tun) stopTuner(); if (rec) { rec.stop(); rec = null; }
  from = hash.slice(1); A.stopAll();
  if (ms) { const s = Store.get(ms[1]); if (!s) return false; A.show('v-session'); setTab('session'); sessionDetail($('v-session'), s, s.open); scrollTo(0, 0); return true; }
  const v = m[1];
  A.show('v-' + v); setTab(v); scrollTo(0, 0);
  if (v !== 'more') Store.pull().then(refresh);
  if (v === 'session') renderSession(); else if (v === 'setlist') renderSetlist(); else if (v === 'fame') renderFame(); else renderMore();
  return true;
}
window.Proj = { listen: listenSheet, closePlayer, songList, saveSong, delSong,
  who: () => Store.user || '', accounts: () => ls.get('accounts', []),
  async signIn(r) { ls.set('user', r.name); ls.set('accounts', r.members); if (!ls.get('me', '')) ls.set('me', r.name); ls.set('members', [...new Set([...r.members, ...ls.get('members', [])])]); Store.user = r.name; Store.admin = !!r.admin; ls.set('admin', Store.admin); Store.status = 'local'; await Store.pull(); Store.changed = false; A.setMine(songList()); }, Store, merge, stable, backTo: () => from, route, onSong, nextInSet, setTab, ready: Store.load() };
})();
