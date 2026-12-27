/* Tasks from MyDocMan. Both apps share one web address, so when MyDocMan opens MyThings in the same browser, the two windows can talk:
   MyThings says "ready", MyDocMan sends the tasks in the format of import.js, and MyThings answers which of them it now has.
   Only the window that opened this one is heard. The tasks stay in memory until you add them, never in the address or in storage. */
const pending = new Map(); let from = null;
const say = x => { try { from?.postMessage({ app: 'mythings', ...x }, location.origin) } catch { } };
export function listen(arrived) {
  try { if (window.opener?.location.origin === location.origin) from = window.opener } catch { } if (!from) return; // opened by something else
  addEventListener('message', e => {
    const d = e.data; if (e.origin !== location.origin || e.source !== from || d?.app !== 'mydocman' || d.type !== 'tasks' || !Array.isArray(d.tasks)) return;
    for (const t of d.tasks) if (typeof t?.id === 'string') pending.set(t.id, t); if (pending.size) arrived();
  });
  say({ type: 'ready' });
}
export const count = () => pending.size;
export function take() { const all = [...pending.values()]; pending.clear(); return all }
export const giveBack = list => { for (const t of list) if (!pending.has(t.id)) pending.set(t.id, t) }; // locked before they were added
export const answer = (list, ids) => say({ type: 'added', ids, shown: list.map(t => t.id) });
