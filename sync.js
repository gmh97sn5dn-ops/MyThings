/* Keeps your devices together through your private GitHub repository. Only encrypted data leaves this device,
   except for the calendar link (shortened titles and times), if you switch it on.
   data.json            your tasks and appointments, encrypted.
   Appointments are part of it. */
import * as kv from './store.js'; import * as c from './crypto.js'; import * as vault from './vault.js';
import { merge, differs, baseOf, blank, calendarFile } from './model.js';
export const state = { text: '', bad: false, box: null, on() { }, events: new Map() };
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

/* First step of connecting: checks the key and returns the encrypted tasks that are already there, if any */
export async function look(repo, token) {
  const conf = { repo: repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, ''), token: token.trim(), base: {} };
  if (!/^[\w.-]+\/[\w.-]+$/.test(conf.repo) || !conf.token) throw Error('Enter the repository as owner/name, and the access key.');
  try {
    if (!(await gh(conf, '/repos/' + conf.repo)).private) throw Error('This repository is public. Please make it private first.');
    const sha = (await list(conf)).get('data.json'); return { conf, box: sha ? c.check(await blob(conf, sha)) : null };
  } catch (e) { throw Error(why(e)) }
}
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
    const conf = me.conf, files = await list(conf), sha = files.get('data.json'); let theirs = null;
    if (sha) {
      const box = c.check(await blob(conf, sha));
      if (box.kdf.salt !== me.lock.salt) { state.box = box; return tell('The passphrase was changed on another device.', true) }
      theirs = await c.open(box, me.lock);
    }
    state.box = null; if (!open(me)) return;
    // from here to "sent" without a pause, so that nothing typed meanwhile gets lost
    const before = me.data; me.data = merge(me.data, theirs ?? blank(), conf.base); const news = differs(before, me.data), send = !theirs || differs(theirs, me.data), sent = structuredClone(me.data);
    if (news) { vault.save(me); readCalendars(); vault.on.outside() }
    if (send) try { await put(conf, 'data.json', JSON.stringify(await c.seal(sent, me.lock)), sha, 'Update tasks') } catch (e) { if ([409, 422].includes(e.status) && i < 4) continue; throw e } // another device was faster
    if (!open(me)) return; conf.base = baseOf(sent); await vault.setConf(conf, me);
    await publish(me); if (!open(me)) return;
    return tell('Synced at ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  }
}
/* Collects the appointments, and moves tasks along with their appointment. They are kept as meta "cal:<name>" = {read, events} */
export const calendars = d => Object.entries(d.meta).filter(([k, x]) => k.startsWith('cal:') && x.v).map(([k, x]) => ({ name: k.slice(4), ...x.v })).sort((a, b) => a.name.localeCompare(b.name));
export function readCalendars() {
  const me = vault.v, events = new Map(); if (!me) return;
  for (const c of calendars(me.data)) for (const e of c.events) events.set(e.id, { ...e, cal: c.name });
  state.events = events;
  for (const [id, t] of Object.entries(me.data.items)) { const e = t.ev && !t.done && events.get(t.ev.id); if (e && (e.start !== t.ev.at || e.title !== t.ev.title)) vault.edit(id, { ev: { ...t.ev, at: e.start, allDay: !!e.allDay, title: e.title } }) }
}
/* Takes in calendars from the clipboard or a file. A calendar with the same name is replaced. */
export async function takeCalendars(text) {
  const { readText } = await import('./appointments.js'); let found;
  try { found = readText(text) } catch { throw Error('This calendar could not be read.') }
  if (!found.size) throw Error('No calendar found. Please run the shortcut first, then paste.');
  if (!vault.v) return []; const read = new Date().toISOString(); for (const [name, events] of found) vault.setMeta('cal:' + name, { read, events });
  readCalendars(); vault.on.outside(); vault.on.change(); return [...found.keys()];
}
export function dropCalendar(name) { vault.setMeta('cal:' + name, null); readCalendars(); vault.on.outside(); vault.on.change() }
export function forget() { state.events = new Map(); state.box = null; state.text = ''; state.bad = false }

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

/* New passphrase: first in the repository, then here, so that a failed attempt changes nothing */
export async function changePassphrase(old, next) {
  const me = vault.v, box = (await kv.get('data')).box; await c.open(box, await c.lockFor(old, box));
  await sync(); if (me.conf && state.bad) throw Error(state.text);
  const lock = await c.makeLock(next);
  if (me.conf) { try { const files = await list(me.conf); await put(me.conf, 'data.json', JSON.stringify(await c.seal(me.data, lock)), files.get('data.json'), 'Update tasks') } catch (e) { throw Error('The passphrase was not changed. ' + why(e)) } }
  await vault.relock(lock);
}
/* Takes over the tasks from the repository: when connecting a device, or after a new passphrase elsewhere */
export async function adopt(box, passphrase) { const lock = await c.lockFor(passphrase, box), data = await c.open(box, lock); vault.v.data = merge(vault.v.data, data, vault.v.conf?.base); await vault.relock(lock); state.box = null }
