/* The open tasks: changing, saving and locking them. "v" exists only while MyThings is unlocked. */
import * as kv from './store.js'; import * as c from './crypto.js'; import { blank, merge, stamp, uid, newTask } from './model.js';
const HOUR = 36e5; export let v = null;
export const on = { change() { }, outside() { }, lock(id) { }, error() { } };
const alone = f => navigator.locks ? navigator.locks.request('mythings-save', f) : f();

/* The files on this device: "file:<id>" = {rev, box}, "conf:<id>" = its GitHub connection, both encrypted.
   Name and user name are readable, so that you can choose a file before logging in. */
export async function files() {
  const old = await kv.get('data'); // from before 0.3
  if (old) { await kv.put('file:first', old); const conf = await kv.get('conf'); if (conf) await kv.put('conf:first', conf); for (const k of ['data', 'conf', 'cals', 'session']) await kv.del(k) }
  const out = []; for (const k of await kv.keys()) if (k.startsWith('file:')) { const s = await kv.get(k), b = c.check(s.box); out.push({ id: b.id, name: b.name, user: b.user, box: s.box }) }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
export async function removeFile(id) { if (v?.lock.id === id) { const me = v; v = null; await me.saving } for (const k of ['file:', 'conf:']) await kv.del(k + id); if ((await kv.get('session'))?.lock.id === id) await kv.del('session') }
const session = () => v.keep ? kv.put('session', { until: v.until, lock: v.lock }) : kv.del('session');
let noted = 0;
export function busy() { if (!v) return; v.until = Date.now() + HOUR; if (Date.now() - noted > 30000) { noted = Date.now(); session().catch(() => { }) } } // using it restarts the hour
async function begin(data, lock, rev, keep, conf) { v = { data, lock, rev, keep, conf, until: Date.now() + HOUR, dirty: false, saving: null }; await session().catch(() => { }) }

export async function create(name, user, password, keep) { const lock = { ...await c.makeLock(password), id: uid(), name, user }; await begin(blank(), lock, '', keep, null); await save() }
/* Logs in to a file: one on this device, or one that comes from GitHub or a backup and is then kept here */
export async function login(box, user, password, keep, conf) {
  const { lock, data } = await c.login(box, user, password), here = await kv.get('file:' + lock.id);
  if (here && here.box.kdf.salt === lock.salt) return begin(await c.open(here.box, lock), lock, here.rev, keep, conf ?? await readConf(lock));
  await begin(data, lock, '', keep, conf ?? null); await save(); if (conf) await setConf(conf);
}
export async function resume() { // within the hour, without the password
  const s = await kv.get('session'); if (!s?.lock.id) return false; const d = await kv.get('file:' + s.lock.id); if (!d) return false;
  if (!(Date.now() < s.until && s.until - Date.now() <= HOUR)) { await kv.del('session'); return false }
  try { await begin(await c.open(d.box, s.lock), s.lock, d.rev, true, await readConf(s.lock)); v.until = s.until; return true } catch { await kv.del('session'); return false }
}
const readConf = async lock => { const b = await kv.get('conf:' + lock.id); try { return b ? await c.open(b, lock) : null } catch { return null } };
export async function setConf(conf, me = v) { me.conf = conf; if (conf) await kv.put('conf:' + me.lock.id, await c.seal(conf, me.lock)); else await kv.del('conf:' + me.lock.id) }

export function save(me = v) {
  me.dirty = true;
  return me.saving ??= (async () => {
    try {
      while (me.dirty) await alone(async () => {
        me.dirty = false; const s = await kv.get('file:' + me.lock.id); let news = false;
        if (!s && me.rev) { if (v === me) { v = null; on.lock(me.lock.id) } return } // deleted in another window
        if (s && me.rev && s.rev !== me.rev) { // another window saved in the meantime
          if (s.box.kdf.salt !== me.lock.salt) throw Error('The password was changed in another window. Please lock and unlock again.');
          me.data = merge(me.data, await c.open(s.box, me.lock)); news = true;
        }
        const rev = uid(); await kv.put('file:' + me.lock.id, { rev, box: await c.seal(me.data, me.lock) }); me.rev = rev; if (news && v === me) on.outside();
      });
    } catch (e) { me.dirty = true; on.error('Could not save on this device: ' + e.message) } finally { me.saving = null }
  })();
}
export async function reload() { // another window may have changed something
  const me = v; if (!me || me.saving) return; const s = await kv.get('file:' + me.lock.id);
  if (s && s.rev !== me.rev && s.box.kdf.salt === me.lock.salt) { const d = await c.open(s.box, me.lock); if (v !== me || me.saving) return; me.data = merge(me.data, d); me.rev = s.rev; on.outside() }
}
export async function lock() { const me = v; if (!me) return; if (me.saving) await me.saving; if (v !== me) return; v = null; await kv.del('session').catch(() => { }); on.lock(me.lock.id) }
/* Switches to another password. Used after changing it, here or on another device. */
export async function relock(newLock, me = v) { await me.saving; const { id, name, user } = me.lock; me.lock = { id, name, user, ...newLock }; me.rev = ''; await save(me); await setConf(me.conf, me); if (v === me) await session() }

const changed = () => { busy(); save(); on.change() };
export function add(title) { const id = uid(); v.data.items[id] = { ...newTask(title), updated: stamp() }; changed(); return id }
export function addAll(list) { // keeps their order, although the inbox shows the newest first
  const now = Date.now(), ids = list.map((x, i) => { const id = uid(); v.data.items[id] = { ...newTask(x.title), ...x, created: x.created || new Date(now - i).toISOString(), updated: stamp() }; return id }); changed(); return ids;
}
export function edit(id, patch) { const t = v.data.items[id]; if (!t) return; v.data.items[id] = { ...t, ...patch, updated: stamp(t.updated) }; changed() }
export function remove(id) { const t = v.data.items[id]; if (!t) return; delete v.data.items[id]; v.data.gone[id] = stamp(t.updated); changed(); return () => { if (v) { v.data.items[id] = { ...t, updated: stamp(v.data.gone[id]) }; delete v.data.gone[id]; changed() } } }
export const meta = k => v?.data.meta[k]?.v;
export const newId = uid;
export function put(pairs) { for (const [k, x] of pairs) v.data.meta[k] = { v: x, updated: stamp(v.data.meta[k]?.updated) }; changed() } // several at once: [[key, value]]
export function setMeta(k, x) { v.data.meta[k] = { v: x, updated: stamp(v.data.meta[k]?.updated) }; save() }
