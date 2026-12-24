// User management. Run through ./martelo user ...
const crypto = require('node:crypto'), db = require('./db');
const [cmd, ...rest] = process.argv.slice(2), name = rest.join(' ').trim(), q = (...a) => db.pool.query(...a);
const word = () => Array.from({ length: 12 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[crypto.randomInt(31)]).join('').replace(/(.{4})(?=.)/g, '$1-');
const one = async () => { const u = (await q('select id, name from users where lower(name)=lower($1)', [name])).rows[0]; if (!u) throw new Error(`no user called "${name}"`); return u; };
const run = {
  async add() {
    if (!name || name.length > 60) throw new Error('usage: user add NAME');
    const p = word(); await q('insert into users(name,pass) values ($1,$2)', [name, await db.hash(p)]).catch(e => { throw e.code === '23505' ? new Error('that name is taken') : e; });
    console.log(`name:     ${name}\npassword: ${p}`);
  },
  async passwd() { const u = await one(), p = word(); await db.setPass(u.id, p); console.log(`name:     ${u.name}\npassword: ${p}\n(signed out everywhere)`); },
  async disable() { const u = await one(); await q('update users set active=false where id=$1', [u.id]); await q('delete from logins where user_id=$1', [u.id]); console.log(`${u.name}: disabled`); },
  async enable() { const u = await one(); await q('update users set active=true where id=$1', [u.id]); console.log(`${u.name}: enabled`); },
  async list() { for (const u of (await q('select name, active, (select max(seen) from logins where user_id=u.id) seen from users u order by id')).rows) console.log(`${u.active ? ' ' : 'x'} ${u.name}\t${u.seen ? 'last seen ' + u.seen.toISOString().slice(0, 16).replace('T', ' ') : 'not signed in'}`); },
  async epoch() { await q("update meta set v=gen_random_uuid()::text where k='epoch'"); console.log('every phone will send all it has on its next sync'); }
};
(async () => {
  try { if (!Object.hasOwn(run, cmd || '')) throw new Error('usage: user add|passwd|disable|enable|list [NAME]'); await db.migrate(); await run[cmd](); }
  catch (e) { console.error('error:', e.message); process.exitCode = 1; } finally { await db.pool.end(); }
})();
