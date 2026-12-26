// The band's server: static app files, login, and one sync endpoint. Runs behind Caddy, which adds HTTPS.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const APP = process.env.APP_DIR || path.join(__dirname, 'app');
const db = require('./db'), { merge, stable, upgrade } = require(path.join(APP, 'merge.js'));
const PORT = +process.env.PORT || 3000, SECURE = process.env.INSECURE_COOKIE !== '1', BOOK_KEY = process.env.BOOK_KEY || '';

// ---------- static files: read once at start, so only what is found here can ever be served ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.gz': 'application/octet-stream', '.bin': 'application/octet-stream' };
const files = new Map();
for (const dir of ['', 'data', 'ocr']) for (const f of fs.readdirSync(path.join(APP, dir), { withFileTypes: true })) {
  const type = TYPES[path.extname(f.name)]; if (!f.isFile() || !type || f.name.startsWith('.')) continue;
  const body = fs.readFileSync(path.join(APP, dir, f.name));
  files.set('/' + (dir ? dir + '/' : '') + f.name, { type, body, gz: /text|manifest/.test(type) ? zlib.gzipSync(body) : null, etag: '"' + crypto.createHash('sha1').update(body).digest('hex') + '"', priv: dir === 'data' });
}
files.set('/config.js', { type: TYPES['.js'], body: Buffer.from('window.MARTELO_SERVER = true;\n'), etag: '"cfg1"' });
files.set('/', files.get('/index.html'));
const HEAD = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Robots-Tag': 'noindex',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' data: blob: https://fonts.googleapis.com https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; frame-src https://www.youtube.com https://open.spotify.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

// ---------- helpers ----------
class Oops extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const send = (res, code, obj, extra) => { res.writeHead(code, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };
const cookie = req => (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith('martelo='))?.slice(8);
const setCookie = (t, age) => ({ 'Set-Cookie': `martelo=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${SECURE ? '; Secure' : ''}` });
async function body(req, max) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Oops(415, 'json only');
  const a = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Oops(413, 'too large'); a.push(c); }
  let o = null; try { o = JSON.parse(Buffer.concat(a)); } catch (e) {}
  if (!o || typeof o !== 'object') throw new Oops(400, 'bad json');
  return o;
}
const str = (v, max) => { if (typeof v !== 'string' || !v || v.length > max) throw new Oops(400, 'bad field'); return v; };

// ten wrong passwords from one address, or for one name, lock it for fifteen minutes
const fails = new Map(), WAIT = 15 * 60e3;
const blocked = ks => ks.some(k => { const f = fails.get(k); return f && f.n >= 10 && Date.now() - f.t < WAIT; });
const failed = ks => ks.forEach(k => { const f = fails.get(k); fails.set(k, { n: f && Date.now() - f.t < WAIT ? f.n + 1 : 1, t: Date.now() }); });
setInterval(() => { for (const [k, f] of fails) if (Date.now() - f.t > WAIT) fails.delete(k); }, 60e3).unref();

// ---------- documents ----------
const IDS = { session: /^ses_[a-z0-9]{4,40}$/, setlist: /^set_[a-z0-9]{4,40}$/, song: /^song_\d{1,12}$/, link: /^link_[a-z0-9_-]{1,90}$/ };
function clean(d) {
  if (!d || typeof d !== 'object' || !Object.hasOwn(IDS, d.kind) || !IDS[d.kind].test(d.id) || Buffer.byteLength(JSON.stringify(d)) > 200e3) return null;
  for (const k of ['place', 'notes', 'name', 'title', 'artist', 'key', 'text', 'yt', 'sp', 'by']) if (d[k] !== undefined && typeof d[k] !== 'string') return null;
  if (d.kind === 'session' && !/^\d{4}-\d\d-\d\d$/.test(d.date)) return null;
  const now = Date.now() + 5 * 60e3; // a phone with a wrong clock must not win every later edit
  if (d.updated > now) d.updated = now;
  for (const k in d.f || {}) if (d.f[k] > now) d.f[k] = now;
  return JSON.parse(JSON.stringify(upgrade(d)).replace(/(?<!\\)((?:\\\\)*)\\u0000/g, '$1')); // Postgres refuses NUL in json
}
async function sync(user, b) {
  const docs = Array.isArray(b.docs) ? b.docs : [];
  if (docs.length > 500) throw new Oops(413, 'too many');
  return db.tx(async c => {
    await c.query('select pg_advisory_xact_lock(7002)'); // one sync at a time keeps revisions in commit order
    const refused = [], sent = [];
    for (const raw of docs) {
      const d = clean(raw), old = d && (await c.query('select kind, data from docs where id=$1', [d.id])).rows[0];
      if (!d || (old && old.kind !== d.kind)) { refused.push(String(raw?.id).slice(0, 100)); continue; }
      const m = old ? merge(old.data, d) : d; sent.push(d.id);
      if (!old && m.kind === 'song' && !m.by) m.by = user.name; // who brought the song
      if (!old || stable(m) !== stable(old.data)) await c.query("insert into docs(id,kind,data,rev,changed_by) values ($1,$2,$3,nextval('doc_rev'),$4) on conflict (id) do update set data=excluded.data, rev=excluded.rev, changed_by=excluded.changed_by, changed=now()", [d.id, d.kind, m, user.name]);
    }
    const epoch = (await c.query("select v from meta where k='epoch'")).rows[0].v;
    const since = b.epoch === epoch && Number.isSafeInteger(b.since) && b.since > 0 ? b.since : 0;
    const rows = (await c.query('select data from docs where rev > $1 or id = any($2)', [since, sent])).rows;
    const rev = Number((await c.query('select coalesce(max(rev),0) r from docs')).rows[0].r);
    return { epoch, rev, docs: rows.map(r => r.data), refused };
  });
}

// ---------- routes ----------
async function api(req, res, p) {
  if (p === '/api/health') { await db.pool.query('select 1'); return send(res, 200, { ok: true }); }
  const post = req.method === 'POST', site = req.headers['sec-fetch-site'];
  if (post && site && site !== 'same-origin' && site !== 'none') throw new Oops(403, 'cross-site');
  if (p === '/api/login' && post) {
    const b = await body(req, 2000), name = str(b.name, 60).trim(), pass = str(b.password, 200);
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim(), ks = ['ip:' + ip, 'n:' + name.toLowerCase()];
    if (blocked(ks)) throw new Oops(429, 'wait');
    const u = await db.login(name, pass); if (!u) { failed(ks); throw new Oops(401, 'wrong'); }
    ks.forEach(k => fails.delete(k));
    return send(res, 200, { name: u.name, admin: u.admin, key: BOOK_KEY, members: await db.names() }, setCookie(u.token, 31536000));
  }
  const token = cookie(req), user = await db.who(token); if (!user) throw new Oops(401, 'login');
  if (p === '/api/me') return send(res, 200, { name: user.name, admin: user.admin, key: BOOK_KEY, members: await db.names() });
  if (p === '/api/sync' && post) { const r = await sync(user, await body(req, 8e6)); return send(res, 200, { ...r, admin: user.admin, members: await db.names() }); }
  if (p === '/api/logout' && post) { await db.logout(token); return send(res, 200, {}, setCookie('', 0)); }
  if (p === '/api/password' && post) {
    const b = await body(req, 2000), next = str(b.next, 200), ks = ['pw:' + user.id];
    if (next.length < 8) throw new Oops(400, 'short');
    if (blocked(ks)) throw new Oops(429, 'wait');
    if (!await db.checkPass(user.id, str(b.old, 200))) { failed(ks); throw new Oops(403, 'wrong'); }
    await db.setPass(user.id, next, token); return send(res, 200, {});
  }
  if (p === '/api/users') {
    if (!user.admin) throw new Oops(403, 'admin only');
    let made = null;
    if (post) {
      const b = await body(req, 2000);
      try {
        if (b.do === 'add') { const name = str(b.name, 60).trim().replace(/\s+/g, ' '); if (!name) throw new Oops(400, 'bad field'); made = { name, password: await db.addUser(name) }; }
        else {
          const u = (await db.people()).find(x => x.id === b.id); if (!u) throw new Oops(404, 'no such user');
          if (u.id === user.id) throw new Oops(409, 'yourself'); // your own password is changed with the old one, in your card
          if (b.do === 'passwd') made = { name: u.name, password: await db.newPass(u.id) };
          else if (['active', 'admin'].includes(b.do)) await db.setFlag(u.id, b.do, b.on === true);
          else throw new Oops(400, 'bad action');
        }
        console.log(`admin: ${user.name} ${b.do}${b.on === undefined ? '' : '=' + (b.on === true)} ${made ? made.name : '#' + b.id}`);
      } catch (e) { throw e instanceof db.Refused ? new Oops(409, e.message) : e; }
    } else if (req.method !== 'GET') throw new Oops(405, 'method');
    return send(res, 200, { users: (await db.people()).map(u => ({ ...u, me: u.id === user.id })), made });
  }
  throw new Oops(404, 'not found');
}
async function handle(req, res) {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { throw new Oops(400, 'bad url'); }
  if (p.startsWith('/api/')) return api(req, res, p);
  const f = files.get(p); if (!f || !['GET', 'HEAD'].includes(req.method)) throw new Oops(404, 'not found');
  if (f.priv && !await db.who(cookie(req))) throw new Oops(403, 'login');
  const h = { ...HEAD, 'Content-Type': f.type, ETag: f.etag, 'Cache-Control': f.priv ? 'private, no-cache' : p.startsWith('/ocr/') ? 'public, max-age=604800' : 'no-cache', Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, h); return res.end(); }
  const gz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''); if (gz) h['Content-Encoding'] = 'gzip';
  const out = gz ? f.gz : f.body; h['Content-Length'] = out.length;
  res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : out);
}
const server = http.createServer((req, res) => handle(req, res).catch(e => {
  const known = e instanceof Oops; if (!known) console.error(req.method, req.url.split('?')[0], e.message);
  if (res.headersSent) return res.destroy();
  send(res, known ? e.code : 500, { error: known ? e.message : 'server' });
}));
db.migrate().then(() => server.listen(PORT, () => console.log(`martelo: ${files.size} files, port ${PORT}${BOOK_KEY ? '' : ' (BOOK_KEY is missing: the songbook will stay locked)'}`)))
  .catch(e => { console.error('cannot start:', e.message); process.exit(1); });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => db.pool.end().then(() => process.exit(0))); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
