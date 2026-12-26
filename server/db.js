// Postgres: schema (created on start), users, sessions, documents.
const { Pool } = require('pg');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const pool = new Pool({ max: 5, connectionTimeoutMillis: 5000 }); // reads PGHOST, PGUSER, PGPASSWORD, PGDATABASE
pool.on('error', e => console.error('db:', e.message));

const SCHEMA = `
create table if not exists meta (k text primary key, v text not null);
insert into meta values ('epoch', gen_random_uuid()::text) on conflict do nothing;
create table if not exists users (
  id serial primary key, name text not null, pass text not null, active boolean not null default true, created timestamptz not null default now());
alter table users add column if not exists admin boolean not null default false;
create unique index if not exists users_name on users (lower(name));
create table if not exists logins (
  token bytea primary key, user_id int not null references users on delete cascade, seen timestamptz not null default now());
create sequence if not exists doc_rev;
create table if not exists docs (
  id text primary key, kind text not null, data jsonb not null, rev bigint not null, changed_by text, changed timestamptz not null default now());
create index if not exists docs_rev on docs (rev);`;

async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('begin'); const r = await fn(c); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}
async function migrate() {
  for (let i = 0; ; i++) {
    try { await pool.query('select 1'); break; } catch (e) { if (i > 30) throw e; await new Promise(r => setTimeout(r, 1000)); }
  }
  await tx(async c => { await c.query('select pg_advisory_xact_lock(7001)'); await c.query(SCHEMA);
    // songs from before "who added it" existed: the last person to send them is the best we know (it can be corrected in the editor)
    await c.query("update docs set data = data || jsonb_build_object('by', changed_by), rev = nextval('doc_rev') where kind='song' and not data ? 'by' and changed_by is not null"); });
}

async function hash(p) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + (await scrypt(p, salt, 32)).toString('hex'); }
const DUMMY = hash('x'); // an unknown name takes the same time as a wrong password
async function verify(p, stored) { const [s, h] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(h, 'hex'), await scrypt(p, Buffer.from(s, 'hex'), 32)); }
const sha = t => crypto.createHash('sha256').update(t).digest();

async function login(name, pass) {
  const u = (await pool.query('select * from users where lower(name)=lower($1) and active', [name])).rows[0];
  const ok = await verify(pass, u ? u.pass : await DUMMY);
  if (!u || !ok) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query('insert into logins(token,user_id) values ($1,$2)', [sha(token), u.id]);
  await pool.query("delete from logins where seen < now() - interval '365 days'");
  return { token, id: u.id, name: u.name, admin: u.admin };
}
async function who(token) {
  if (!token) return null;
  return (await pool.query("update logins l set seen=now() from users u where l.token=$1 and u.id=l.user_id and u.active and l.seen > now() - interval '365 days' returning u.id, u.name, u.admin", [sha(token)])).rows[0] || null;
}
const logout = token => pool.query('delete from logins where token=$1', [sha(token)]);
const names = async () => (await pool.query('select name from users where active order by id')).rows.map(r => r.name);
async function setPass(id, pass, keep) {
  await pool.query('update users set pass=$2 where id=$1', [id, await hash(pass)]);
  await pool.query('delete from logins where user_id=$1 and token is distinct from $2', [id, keep ? sha(keep) : null]);
}
async function checkPass(id, pass) { return verify(pass, (await pool.query('select pass from users where id=$1', [id])).rows[0].pass); }

// ---------- managing members (used by the admin screen and by ./martelo user) ----------
class Refused extends Error {}
const word = () => Array.from({ length: 12 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[crypto.randomInt(31)]).join('').replace(/(.{4})(?=.)/g, '$1-');
const people = async () => (await pool.query('select id, name, active, admin, (select max(seen) from logins where user_id=u.id) seen from users u order by id')).rows;
async function addUser(name) {
  const p = word();
  try { await pool.query('insert into users(name,pass) values ($1,$2)', [name, await hash(p)]); } catch (e) { throw e.code === '23505' ? new Refused('taken') : e; }
  return p;
}
async function newPass(id) { const p = word(); await setPass(id, p); return p; }
// the band can never be left without an active admin
async function setFlag(id, col, on) {
  if (!['active', 'admin'].includes(col)) throw new Error('bad column');
  await tx(async c => {
    await c.query('select pg_advisory_xact_lock(7003)');
    const u = (await c.query('select * from users where id=$1', [id])).rows[0];
    if (!on && u.admin && u.active && (await c.query('select 1 from users where admin and active and id<>$1', [id])).rowCount === 0) throw new Refused('last admin');
    if (col === 'admin' && on && !u.active) throw new Refused('disabled');
    await c.query(`update users set ${col}=$2 where id=$1`, [id, on]);
    if (col === 'active' && !on) await c.query('delete from logins where user_id=$1', [id]);
  });
}

module.exports = { Refused, people, addUser, newPass, setFlag, pool, migrate, tx, hash, login, who, logout, names, setPass, checkPass };
