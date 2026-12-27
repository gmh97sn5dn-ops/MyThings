/* Keeps your devices together through your private GitHub repository. Only encrypted data leaves this device,
   except for the calendar link (shortened titles and times), if you switch it on.
   files/<id>.json   one file with its tasks and appointments, encrypted. Its name and user name are readable.
   calendars/        requests and answers of the calendar job (fetcher.js), encrypted */
import { gh, why, put, list, blob } from './github.js'; import * as fetcher from './fetcher.js'; import * as kv from './store.js'; import * as c from './crypto.js'; import * as vault from './vault.js';
import { appointments } from './appointments.js'; import { merge, differs, baseOf, blank, calendarFile, uid, withOwn, linkTo } from './model.js';
export const state = { text: '', bad: false, box: null, gone: false, on() { }, events: new Map() };
const tell = (text, bad = false) => { state.text = text; state.bad = bad; state.on() };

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
  try { const files = await list(conf), names = path === FIRST ? [FIRST, 'public-key.json'] : [path, ...fetcher.paths(path.slice(6, -5))]; for (const p of names) if (files.has(p)) await gh(conf, `/repos/${conf.repo}/contents/${p}`, { method: 'DELETE', body: { message: 'Delete file', sha: files.get(p) } }); if (path !== FIRST) await fetcher.dropSecret(conf, path.slice(6, -5)) } catch (e) { throw Error(why(e)) }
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
/* Appointments are kept as meta "cal:<id>" = {name, read, events, texts}. Places and notes are in "texts", once each, because repeated
   appointments share them; "text" is the number of an appointment's entry. Tasks move along with their appointment.
   Your own title and notes are kept apart, as meta "ev:<appointment>" (see withOwn in model.js), so a refresh never touches them.
   "last" is the appointment as the calendar last had it, for when it is gone from there. */
export const calendars = d => Object.entries(d.meta).filter(([k, x]) => k.startsWith('cal:') && x.v).map(([k, x]) => ({ id: k.slice(4), ...x.v })).sort((a, b) => a.name.localeCompare(b.name));
/* Each calendar has a colour, without red and yellow, which mean overdue and urgent. Chosen ones are in meta "colors" = {<id>: name};
   the others get the first free one. */
export const COLORS = ['blue', 'green', 'violet', 'cyan', 'pink', 'grey'];
export function colorsOf(d) {
  const chosen = d.meta.colors?.v ?? {}, ids = [...new Set([...(d.meta.sources?.v ?? []).map(s => s.id), ...calendars(d).map(k => k.id)])], out = {};
  for (const id of ids) if (COLORS.includes(chosen[id])) out[id] = chosen[id];
  for (const id of ids) out[id] ??= freeColor(Object.values(out)); return out;
}
export const freeColor = used => COLORS.find(c => !used.includes(c)) ?? COLORS[used.length % COLORS.length];
export function setColor(id, color) { vault.setMeta('colors', { ...vault.meta('colors'), [id]: color }); readCalendars(); vault.busy(); vault.on.outside(); vault.on.change() }
export function readCalendars() {
  const me = vault.v, events = new Map(); if (!me) return; const all = calendars(me.data), colors = colorsOf(me.data), own = id => me.data.meta['ev:' + id]?.v;
  for (const k of all) for (const { text, ...e } of k.events) { const [place = '', notes = ''] = k.texts?.[text] ?? []; events.set(e.id, withOwn({ ...e, place, notes, cal: k.name, color: colors[k.id] }, own(e.id))) }
  for (const [key, { v: o }] of Object.entries(me.data.meta)) if (key.startsWith('ev:') && o && !events.has(key.slice(3)) && all.some(k => key.startsWith(`ev:${k.id}|`))) events.set(key.slice(3), withOwn({ ...o.last, color: colors[all.find(k => key.startsWith(`ev:${k.id}|`)).id], missing: true }, o));
  state.events = events;
  for (const [id, t] of Object.entries(me.data.items)) { const e = t.ev && !t.done && events.get(t.ev.id); if (e && (e.start !== t.ev.at || (e.end || '') !== (t.ev.end ?? '') || e.title !== t.ev.title)) vault.edit(id, { ev: { ...t.ev, ...linkTo(e) } }) }
}
/* An appointment, also one that is only known from a task that is tied to it */
export function eventOf(id) {
  const e = state.events.get(id); if (e || !vault.v) return e; const t = Object.values(vault.v.data.items).find(t => t.ev?.id === id);
  return t && { id, title: t.ev.title, start: t.ev.at, end: t.ev.end ?? '', allDay: t.ev.allDay, place: '', notes: '', cal: '', missing: true };
}
export function changeEvent(id, patch) { // patch: title or notes; empty = as in the calendar
  const e = eventOf(id); if (!e) return; const { missing, color, ...last } = e.source ?? e, { title, notes } = { ...vault.meta('ev:' + id), ...patch }, own = { ...(title && title !== last.title && { title }), ...(notes && { notes }) };
  vault.setMeta('ev:' + id, Object.keys(own).length ? { ...own, last } : null); readCalendars(); vault.busy(); vault.on.change();
}
export function keepCalendar(id, name, text, mark) { // a calendar file as text
  let events; const texts = [], known = new Map();
  try {
    events = appointments(text, id).map(({ place, notes, ...e }) => {
      if (!place && !notes) return e; const key = JSON.stringify([place, notes]); if (!known.has(key)) known.set(key, texts.push([place, notes]) - 1); return { ...e, text: known.get(key) };
    });
  } catch { throw Error(name + ': this calendar could not be read.') }
  vault.setMeta('cal:' + id, { name, read: new Date().toISOString(), events, texts, mark });
  for (const [k, { v: o }] of Object.entries(vault.v.data.meta)) if (k.startsWith(`ev:${id}|`) && o) { const e = events.find(e => e.id === k.slice(3)); if (e) { const { text: n, ...rest } = e, [place = '', notes = ''] = texts[n] ?? [], last = { ...rest, place, notes, cal: name }; if (JSON.stringify(last) !== JSON.stringify(o.last)) vault.setMeta(k, { ...o, last }) } }
  readCalendars(); vault.on.outside(); vault.on.change();
}
/* Your calendar addresses are part of the encrypted data: "sources" = [{id,name,url}]. Google and Apple do not let web pages
   read calendar links, so a job in your private repository fetches them (fetcher.js). "job" = {repo,key,version} is its setup,
   "asked" the time of the last request from any device. */
export const sources = () => vault.meta('sources') ?? [];
const jobOf = me => { const job = me.data.meta.job?.v; return me.conf && job?.repo === me.conf.repo.toLowerCase() ? job : null };
export const ready = () => !!jobOf(vault.v);
export async function setUp() {
  const me = vault.v, key = await fetcher.install(me.conf, me.lock.id); if (vault.v !== me) return;
  vault.setMeta('job', { repo: me.conf.repo.toLowerCase(), key, version: fetcher.VERSION }); if (vault.meta('relay')) vault.setMeta('relay', null); vault.on.change();
}
export function addSource(name, url, color) { const id = uid(); vault.setMeta('sources', [...sources(), { id, name, url }]); setColor(id, color); vault.on.change() }
export const failed = new Map(); // calendar id: what went wrong last time
let fetching = null, more = false; export const reading = () => !!fetching;
export function refresh() { // reads all calendars; one that fails keeps its last appointments
  const me = vault.v; if (!me || !jobOf(me) || !sources().length) return Promise.resolve([]);
  if (fetching) { more = true; return fetching } // a calendar may have been added meanwhile
  return fetching = fetchAll(me).catch(e => [e.message]).finally(() => { fetching = null }).then(bad => { if (more && vault.v === me) { more = false; if (stale(true)) return refresh() } more = false; return bad });
}
async function fetchAll(me) {
  let job = jobOf(me); const open = () => vault.v === me, wanted = sources(); vault.setMeta('asked', new Date().toISOString());
  if (job.version < fetcher.VERSION) { await fetcher.installJob(me.conf); if (!open()) return []; job = { ...job, version: fetcher.VERSION }; vault.setMeta('job', job) }
  const results = await fetcher.ask(me.conf, me.lock.id, job.key, wanted.map(s => ({ id: s.id, url: s.url, mark: vault.meta('cal:' + s.id)?.mark })), open);
  if (!open()) return []; if (!results) { await sync(); return [] } // another device asked meanwhile, and shares what it gets
  const bad = [];
  for (const s of wanted) {
    if (!sources().some(x => x.id === s.id)) continue; const r = results[s.id], old = vault.meta('cal:' + s.id); failed.delete(s.id);
    try { if (r?.text) keepCalendar(s.id, s.name, r.text, r.mark); else if (r?.same && old) vault.setMeta('cal:' + s.id, { ...old, read: new Date().toISOString() }); else throw Error(r?.error === 'not a calendar' ? 'there is no calendar at this address.' : 'the calendar did not answer.') }
    catch (e) { const text = e.message.replace(s.name + ': ', ''); failed.set(s.id, text); bad.push(s.name + ': ' + text) }
  }
  vault.on.change(); return bad;
}
/* Time to read again: once an hour at most, because each request uses about a minute of GitHub's free time. "never" = only calendars that were never read */
export const stale = never => ready() && sources().some(s => { const read = vault.meta('cal:' + s.id)?.read; return never ? !read && !failed.has(s.id) : !read || Date.now() - Date.parse(read) > 36e5 }) && (never || !(Date.now() - Date.parse(vault.meta('asked')) < 36e5));
export function dropCalendar(id) { vault.setMeta('sources', sources().filter(s => s.id !== id)); vault.setMeta('cal:' + id, null); failed.delete(id); readCalendars(); vault.on.outside(); vault.on.change() }
export function forget() { failed.clear(); state.events = new Map(); state.gone = false; last = ''; state.box = null; state.text = ''; state.bad = false }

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
