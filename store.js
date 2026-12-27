/* Storage in this browser (IndexedDB). Everything about your tasks is encrypted before it gets here. */
let db;
const ready = () => db ??= new Promise((ok, no) => { const r = indexedDB.open('mythings', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error) } });
const run = async (mode, f) => { const tx = (await ready()).transaction('kv', mode), r = f(tx.objectStore('kv')); return new Promise((ok, no) => { tx.oncomplete = () => ok(r?.result); tx.onabort = tx.onerror = () => no(tx.error) }) };
export const get = k => run('readonly', s => s.get(k));
export const put = (k, v) => run('readwrite', s => s.put(v, k));
export const del = k => run('readwrite', s => s.delete(k));
export const keys = () => run('readonly', s => s.getAllKeys());
