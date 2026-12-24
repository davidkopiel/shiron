// User management. Run through ./martelo user ...
const db = require('./db');
const [cmd, ...rest] = process.argv.slice(2), name = rest.join(' ').trim();
const one = async () => { const u = (await db.people()).find(u => u.name.toLowerCase() === name.toLowerCase()); if (!u) throw new Error(`no user called "${name}"`); return u; };
const flag = (col, on, text) => async () => { const u = await one(); await db.setFlag(u.id, col, on); console.log(`${u.name}: ${text}`); };
const run = {
  async add() { if (!name || name.length > 60) throw new Error('usage: user add NAME'); console.log(`name:     ${name}\npassword: ${await db.addUser(name)}`); },
  async passwd() { const u = await one(); console.log(`name:     ${u.name}\npassword: ${await db.newPass(u.id)}\n(signed out everywhere)`); },
  disable: flag('active', false, 'disabled'), enable: flag('active', true, 'enabled'),
  admin: flag('admin', true, 'is now an admin'), unadmin: flag('admin', false, 'is no longer an admin'),
  async list() { for (const u of await db.people()) console.log(`${u.active ? ' ' : 'x'} ${u.name}${u.admin ? ' (admin)' : ''}\t${u.seen ? 'last seen ' + u.seen.toISOString().slice(0, 16).replace('T', ' ') : 'not signed in'}`); },
  async epoch() { await db.pool.query("update meta set v=gen_random_uuid()::text where k='epoch'"); console.log('every phone will send all it has on its next sync'); }
};
const WHY = { taken: 'that name is taken', 'last admin': 'this is the only admin; make someone else an admin first', disabled: 'this user is disabled; enable it first' };
(async () => {
  try { if (!Object.hasOwn(run, cmd || '')) throw new Error('usage: user add|passwd|disable|enable|admin|unadmin|list [NAME]'); await db.migrate(); await run[cmd](); }
  catch (e) { console.error('error:', WHY[e.message] || e.message); process.exitCode = 1; } finally { await db.pool.end(); }
})();
