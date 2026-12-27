/* The open tasks: changing, saving and locking them. "v" exists only while MyThings is unlocked. */
import * as kv from './store.js'; import * as c from './crypto.js'; import { blank, merge, stamp, uid, newTask } from './model.js';
const HOUR = 36e5; export let v = null;
export const on = { change() { }, outside() { }, lock() { }, error() { } };
const alone = f => navigator.locks ? navigator.locks.request('mythings-save', f) : f();

export const exists = async () => !!await kv.get('data');
const session = () => v.keep ? kv.put('session', { until: v.until, lock: v.lock }) : kv.del('session');
let noted = 0;
export function busy() { if (!v) return; v.until = Date.now() + HOUR; if (Date.now() - noted > 30000) { noted = Date.now(); session().catch(() => { }) } } // using it restarts the hour
async function begin(data, lock, rev, keep, conf) { v = { data, lock, rev, keep, conf, until: Date.now() + HOUR, dirty: false, saving: null }; await session().catch(() => { }) }

export async function create(passphrase, keep, data = blank()) { const lock = await c.makeLock(passphrase); await kv.wipe(); await begin(data, lock, '', keep, null); await save() }
export async function unlock(passphrase, keep) {
  const s = await kv.get('data'), lock = await c.lockFor(passphrase, s.box), data = await c.open(s.box, lock);
  await begin(data, lock, s.rev, keep, await readConf(lock));
}
export async function resume() { // within the hour, without the passphrase
  const s = await kv.get('session'), d = await kv.get('data'); if (!s || !d) return false;
  if (!(Date.now() < s.until && s.until - Date.now() <= HOUR)) { await kv.del('session'); return false }
  try { await begin(await c.open(d.box, s.lock), s.lock, d.rev, true, await readConf(s.lock)); v.until = s.until; return true } catch { await kv.del('session'); return false }
}
const readConf = async lock => { const b = await kv.get('conf'); try { return b ? await c.open(b, lock) : null } catch { return null } };
export async function setConf(conf, me = v) { me.conf = conf; if (conf) await kv.put('conf', await c.seal(conf, me.lock)); else { await kv.del('conf'); await kv.del('cals') } }

export function save(me = v) {
  me.dirty = true;
  return me.saving ??= (async () => {
    try {
      while (me.dirty) await alone(async () => {
        me.dirty = false; const s = await kv.get('data'); let news = false;
        if (s && me.rev && s.rev !== me.rev) { // another window saved in the meantime
          if (s.box.kdf.salt !== me.lock.salt) throw Error('The passphrase was changed in another window. Please lock and unlock again.');
          me.data = merge(me.data, await c.open(s.box, me.lock)); news = true;
        }
        const rev = uid(); await kv.put('data', { rev, box: await c.seal(me.data, me.lock) }); me.rev = rev; if (news && v === me) on.outside();
      });
    } catch (e) { me.dirty = true; on.error('Could not save on this device: ' + e.message) } finally { me.saving = null }
  })();
}
export async function reload() { // another window may have changed something
  const me = v; if (!me || me.saving) return; const s = await kv.get('data');
  if (s && s.rev !== me.rev && s.box.kdf.salt === me.lock.salt) { const d = await c.open(s.box, me.lock); if (v !== me || me.saving) return; me.data = merge(me.data, d); me.rev = s.rev; on.outside() }
}
export async function lock() { const me = v; if (!me) return; if (me.saving) await me.saving; if (v !== me) return; v = null; await kv.del('session').catch(() => { }); on.lock() }
/* Switches to another passphrase. Used after changing it, here or on another device. */
export async function relock(newLock, me = v) { await me.saving; me.lock = newLock; me.rev = ''; await save(me); await setConf(me.conf, me); if (v === me) await session() }

const changed = () => { busy(); save(); on.change() };
export function add(title, more = {}) { const id = uid(); v.data.items[id] = { ...newTask(title), ...more, updated: stamp() }; changed(); return id }
export function edit(id, patch) { const t = v.data.items[id]; if (!t) return; v.data.items[id] = { ...t, ...patch, updated: stamp(t.updated) }; changed() }
export function remove(id) { const t = v.data.items[id]; if (!t) return; delete v.data.items[id]; v.data.gone[id] = stamp(t.updated); changed(); return () => { if (v) { v.data.items[id] = { ...t, updated: stamp(v.data.gone[id]) }; delete v.data.gone[id]; changed() } } }
export const meta = k => v?.data.meta[k]?.v;
export function setMeta(k, x) { v.data.meta[k] = { v: x, updated: stamp(v.data.meta[k]?.updated) }; save() }
