/* Keeps your devices together through your private GitHub repository. Only encrypted data leaves this device,
   except for the calendar link (shortened titles and times), if you switch it on.
   files/<id>.json   one file with its tasks and appointments, encrypted. Its name and user name are readable. */
import * as kv from './store.js'; import * as c from './crypto.js'; import * as vault from './vault.js';
import { appointments } from './appointments.js'; import { merge, differs, baseOf, blank, calendarFile } from './model.js';
export const state = { text: '', bad: false, box: null, gone: false, on() { }, events: new Map() };
const tell = (text, bad = false) => { state.text = text; state.bad = bad; state.on() };
export async function gh(conf, path, { method = 'GET', body, raw } = {}) {
  const r = await fetch('https://api.github.com' + path, { method, cache: 'no-store', signal: AbortSignal.timeout(60000), headers: { Authorization: 'Bearer ' + conf.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw Object.assign(Error('GitHub answered ' + r.status), { status: r.status });
  return raw ? r.text() : r.status === 204 ? null : r.json();
}
const why = e => ({ 401: 'GitHub does not accept this access key. It may have expired.', 403: 'The access key is not allowed to do this. It needs "Contents: Read and write".', 404: 'Repository not found, or the access key does not cover it.' })[e.status] || (e.status || !(e instanceof TypeError || /Abort|Timeout/.test(e.name)) ? e.message : 'No connection to GitHub right now.');
const put = (conf, path, text, sha, message) => gh(conf, `/repos/${conf.repo}/contents/${path}`, { method: 'PUT', body: { message, content: c.b64(new TextEncoder().encode(text)), sha } });
const list = async conf => { try { return new Map((await gh(conf, `/repos/${conf.repo}/git/trees/HEAD?recursive=1`)).tree.filter(x => x.type === 'blob').map(x => [x.path, x.sha])) } catch (e) { if (e.status === 409) return new Map(); throw e } }; // 409: still empty
const blob = async (conf, sha) => JSON.parse(await gh(conf, `/repos/${conf.repo}/git/blobs/${sha}`, { raw: true }));

/* First step of connecting: checks the key. "files" are the MyThings files that are already there. */
const FIRST = 'data.json'; // the only file before 0.3
export async function look(repo, token, withFiles) {
  const conf = { repo: repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, ''), token: token.trim(), base: {}, sent: false };
  if (!/^[\w.-]+\/[\w.-]+$/.test(conf.repo) || !conf.token) throw Error('Enter the repository as owner/name, and the access key.');
  try {
    if (!(await gh(conf, '/repos/' + conf.repo)).private) throw Error('This repository is public. Please make it private first.');
    const files = []; if (withFiles) for (const [path, sha] of await list(conf)) if (path === FIRST || /^files\/[\w-]+\.json$/.test(path)) { const box = await blob(conf, sha); let b; try { b = c.check(box) } catch { continue } files.push({ path, sha, box, id: b.id, name: b.name, user: b.user }) }
    return { conf, files };
  } catch (e) { throw Error(why(e)) }
}
export async function removeRemote(conf, path) {
  try { const files = await list(conf), names = path === FIRST ? [FIRST, 'public-key.json'] : [path]; for (const p of names) if (files.has(p)) await gh(conf, `/repos/${conf.repo}/contents/${p}`, { method: 'DELETE', body: { message: 'Delete file', sha: files.get(p) } }) } catch (e) { throw Error(why(e)) }
}
const pathOf = me => `files/${me.lock.id}.json`;
/* Deletes the open file for good: its calendar link, the copy on GitHub and the one on this device */
export async function removeEverywhere() { const me = vault.v; if (me.conf) { if (vault.meta('feed')) try { await gh(me.conf, '/gists/' + vault.meta('feed').id, { method: 'DELETE' }) } catch (e) { if (e.status !== 404) throw Error(why(e)) } await removeRemote(me.conf, pathOf(me)) } await vault.removeFile(me.lock.id) }
let running = null, again = false;
export function sync() {
  if (!vault.v?.conf) return Promise.resolve();
  if (running) { again = true; return running }
  const me = vault.v;
  return running = run(me).catch(e => { if (vault.v === me) tell(why(e), true) }).finally(() => { running = null; if (again) { again = false; return sync() } });
}
const open = me => vault.v === me && me.conf;
async function run(me) {
  tell('Syncing …');
  for (let i = 0; ; i++) {
    const conf = me.conf, files = await list(conf), path = pathOf(me), sha = files.get(path); let theirs = null;
    state.gone = !sha && conf.sent; if (state.gone) return tell('This file was deleted from GitHub on another device.', true);
    if (sha) {
      const box = c.check(await blob(conf, sha));
      if (box.kdf.salt !== me.lock.salt) { state.box = box; return tell('The password was changed on another device.', true) }
      theirs = await c.open(box, me.lock);
    }
    state.box = null; if (!open(me)) return;
    // from here to "sent" without a pause, so that nothing typed meanwhile gets lost
    const before = me.data; me.data = merge(me.data, theirs ?? blank(), conf.base); const news = differs(before, me.data), send = !theirs || differs(theirs, me.data), sent = structuredClone(me.data);
    if (news) { vault.save(me); readCalendars(); vault.on.outside() }
    if (send) try { await put(conf, path, JSON.stringify(await c.seal(sent, me.lock)), sha, 'Update tasks') } catch (e) { if ([409, 422].includes(e.status) && i < 4) continue; throw e } // another device was faster
    if (!open(me)) return; conf.base = baseOf(sent); conf.sent = true; await vault.setConf(conf, me);
    await publish(me); if (!open(me)) return;
    return tell('Synced at ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  }
}
/* Appointments are kept as meta "cal:<id>" = {name, read, events}. Tasks move along with their appointment. */
export const calendars = d => Object.entries(d.meta).filter(([k, x]) => k.startsWith('cal:') && x.v).map(([k, x]) => ({ id: k.slice(4), ...x.v })).sort((a, b) => a.name.localeCompare(b.name));
export function readCalendars() {
  const me = vault.v, events = new Map(); if (!me) return;
  for (const k of calendars(me.data)) for (const e of k.events) events.set(e.id, { ...e, cal: k.name });
  state.events = events;
  for (const [id, t] of Object.entries(me.data.items)) { const e = t.ev && !t.done && events.get(t.ev.id); if (e && (e.start !== t.ev.at || e.title !== t.ev.title)) vault.edit(id, { ev: { ...t.ev, at: e.start, allDay: !!e.allDay, title: e.title } }) }
}
export function keepCalendar(id, name, text) { // a calendar file as text
  let events; try { events = appointments(text, id) } catch { throw Error(name + ': this calendar could not be read.') }
  vault.setMeta('cal:' + id, { name, read: new Date().toISOString(), events }); readCalendars(); vault.on.outside(); vault.on.change();
}
/* Your calendar addresses and the relay are part of the encrypted data: "sources" = [{id,name,url}], "relay" = {url,key}.
   Google and Apple do not let web pages read calendar links, so the relay (relay/worker.js) fetches them. It stores nothing. */
export const sources = () => vault.meta('sources') ?? [];
export async function fetchCalendar(url, relay = vault.meta('relay')) {
  if (!relay?.url) throw Error('Set up the calendar relay first.'); let r;
  try { r = await fetch(relay.url, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(40000), headers: { Authorization: 'Bearer ' + relay.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }) } catch { throw Error('The calendar relay does not answer.') }
  if (r.ok) return r.text();
  throw Error({ 401: 'The relay does not accept this key.', 422: 'There is no calendar at this address.', 502: 'The calendar did not answer.' }[r.status] ?? 'The calendar relay answered ' + r.status + '.');
}
export async function testRelay(relay) { try { await fetchCalendar('', relay) } catch (e) { if (!/no calendar at this address/.test(e.message)) throw e } } // no address: a working relay says there is no calendar
let fetching = null;
export function refresh() { // reads all calendars; one that fails keeps its last appointments
  const me = vault.v; if (!me || !vault.meta('relay')?.url || !sources().length) return Promise.resolve([]);
  return fetching ??= Promise.all(sources().map(async s => { try { const t = await fetchCalendar(s.url); if (vault.v === me && sources().some(x => x.id === s.id)) keepCalendar(s.id, s.name, t) } catch (e) { return s.name + ': ' + e.message.replace(s.name + ': ', '') } })).then(l => l.filter(Boolean)).finally(() => { fetching = null });
}
export const stale = () => sources().some(s => { const read = vault.meta('cal:' + s.id)?.read; return !read || Date.now() - Date.parse(read) > 36e5 });
export function dropCalendar(id) { vault.setMeta('sources', sources().filter(s => s.id !== id)); vault.setMeta('cal:' + id, null); readCalendars(); vault.on.outside(); vault.on.change() }
export function forget() { state.events = new Map(); state.gone = false; last = ''; state.box = null; state.text = ''; state.bad = false }

/* The calendar link: a file at an unguessable address (a "secret gist") that calendar apps can subscribe to */
const FILE = 'mythings.ics'; let last = '';
async function publish(me) {
  const feed = me.data.meta.feed?.v; if (!feed) return; const text = calendarFile(me.data, state.events); if (text === last) return;
  try { await gh(me.conf, '/gists/' + feed.id, { method: 'PATCH', body: { files: { [FILE]: { content: text } } } }); last = text } catch (e) { throw Error(e.status ? 'Tasks are synced, but the calendar link could not be updated. The access key needs the "Gists" permission.' : why(e)) }
}
export async function startFeed() {
  const me = vault.v, text = calendarFile(me.data, state.events); let g;
  try { g = await gh(me.conf, '/gists', { method: 'POST', body: { description: 'Calendar', public: false, files: { [FILE]: { content: text } } } }) } catch (e) { throw Error([403, 404].includes(e.status) ? 'The access key needs the "Gists" permission.' : why(e)) }
  last = text; vault.setMeta('feed', { id: g.id, url: `https://gist.githubusercontent.com/${g.owner.login}/${g.id}/raw/${FILE}` }); await sync();
}
export async function stopFeed() { const me = vault.v; try { await gh(me.conf, '/gists/' + vault.meta('feed').id, { method: 'DELETE' }) } catch (e) { if (e.status !== 404) throw Error(why(e)) } vault.setMeta('feed', null); last = ''; await sync() }

/* New password: first in the repository, then here, so that a failed attempt changes nothing */
export async function changePassword(old, next) {
  const me = vault.v, box = (await kv.get('file:' + me.lock.id)).box; await c.open(box, await c.lockFor(old, box));
  await sync(); if (me.conf && state.bad) throw Error(state.text);
  const lock = { ...me.lock, ...await c.makeLock(next) };
  if (me.conf) { try { const files = await list(me.conf); await put(me.conf, pathOf(me), JSON.stringify(await c.seal(me.data, lock)), files.get(pathOf(me)), 'Update tasks') } catch (e) { throw Error('The password was not changed. ' + why(e)) } }
  await vault.relock(lock);
}
/* Takes over the file from the repository, after a new password elsewhere */
export async function adopt(box, password) { const lock = await c.lockFor(password, box), data = await c.open(box, lock); vault.v.data = merge(vault.v.data, data, vault.v.conf?.base); await vault.relock(lock); state.box = null }
