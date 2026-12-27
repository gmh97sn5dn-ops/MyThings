/* Fetches your published calendars and saves the appointments encrypted, one file per calendar.
   Runs in this private repository (see .github/workflows/calendars.yml).
   Addresses come from repository secrets whose names start with CAL_, for example CAL_WORK.
   Nothing about a calendar is printed, because logs are kept. */
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { createHmac, webcrypto as wc } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ICAL from './ical.js';

const DAY = 864e5, b64 = u => Buffer.from(u).toString('base64');
const p2 = n => String(n).padStart(2, '0'), ymd = t => `${t.year}-${p2(t.month)}-${p2(t.day)}`;

export function appointments(text, name, now = new Date(), back = 7, ahead = 180) {
  const root = new ICAL.Component(ICAL.parse(text)), from = +now - back * DAY, to = +now + ahead * DAY, out = [];
  ICAL.TimezoneService.reset();
  for (const z of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(z);
  const all = root.getAllSubcomponents('vevent').map(c => new ICAL.Event(c));
  const known = new Set(all.filter(e => !e.isRecurrenceException()).map(e => e.uid));
  // named time zones without a definition in the file: let the platform work them out
  const ms = (t, prop) => {
    const tz = prop?.getParameter('tzid');
    if (t.zone === ICAL.Timezone.localTimezone && tz) try { return zoned(t, tz) } catch { }
    return +t.toJSDate();
  };
  const add = (e, start, end, rid) => {
    if (e.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const allDay = start.isDate, prop = e.component.getFirstProperty('dtstart');
    const a = allDay ? +new Date(ymd(start) + 'T00:00') : ms(start, prop), b = end ? (allDay ? +new Date(ymd(end) + 'T00:00') : ms(end, prop)) : a;
    if (b < from || a > to) return;
    out.push({ id: [name, e.uid, rid].filter(Boolean).join('|'), title: e.summary || 'Busy', start: allDay ? ymd(start) : new Date(a).toISOString(), end: allDay ? (end ? ymd(end) : '') : new Date(b).toISOString(), allDay });
  };
  for (const e of all) {
    if (e.isRecurrenceException()) { if (!known.has(e.uid)) add(e, e.startDate, e.endDate, e.recurrenceId.toString()); continue }
    if (!e.isRecurring()) { add(e, e.startDate, e.endDate); continue }
    const it = e.iterator(); let n;
    for (let i = 0; i < 20000 && (n = it.next()); i++) {
      // stop only well after the window, because a single appointment can be moved forward from later
      if (+n.toJSDate() > to + 31 * DAY) break;
      const d = e.getOccurrenceDetails(n); add(d.item, d.startDate, d.endDate, n.toString());
    }
  }
  return out.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.id < b.id ? -1 : 1);
}
function zoned(t, tz) {
  const want = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second), f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  let at = want; for (let i = 0; i < 3; i++) { const o = Object.fromEntries(f.formatToParts(at).map(p => [p.type, +p.value])); at += want - Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) }
  return at;
}
export async function sealFor(pub, value) {
  const rsa = await wc.subtle.importKey('jwk', pub, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const raw = wc.getRandomValues(new Uint8Array(32)), iv = wc.getRandomValues(new Uint8Array(12)), key = await wc.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  return { key: b64(await wc.subtle.encrypt({ name: 'RSA-OAEP' }, rsa, raw)), iv: b64(iv), data: b64(await wc.subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.from(JSON.stringify(value)))) };
}
async function load(url) {
  const u = new URL(url.trim().replace(/^webcals?:/i, 'https:')); if (u.protocol !== 'https:') throw Error('address');
  const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Error('answer ' + r.status);
  const t = await r.text(); if (!/^\s*BEGIN:VCALENDAR/.test(t.replace(/^\uFEFF/, ''))) throw Error('not a calendar'); return t.replace(/^\uFEFF/, '');
}
export async function main(secrets, dir) {
  let me; try { me = JSON.parse(await readFile(dir + 'public-key.json', 'utf8')) } catch { console.log('Connect the app to this repository first.'); return 0 }
  if (me.tz) process.env.TZ = me.tz; // for appointments without a time zone
  await mkdir(dir + 'calendars', { recursive: true });
  const cals = Object.entries(secrets).filter(([k, v]) => k.startsWith('CAL_') && v), keep = new Set(cals.map(([k]) => k + '.json')); let bad = 0, n = 0;
  for (const f of await readdir(dir + 'calendars')) if (f.endsWith('.json') && !keep.has(f)) await rm(dir + 'calendars/' + f);
  for (const [k, url] of cals) {
    n++;
    try {
      const name = k.slice(4).toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
      const value = { name, events: appointments(await load(url), k) }, file = `${dir}calendars/${k}.json`;
      const mark = createHmac('sha256', url).update(JSON.stringify([me.pub.n, value])).digest('hex'); // tells whether anything changed, readable by no one
      let old; try { old = JSON.parse(await readFile(file, 'utf8')).mark } catch { }
      if (old !== mark) await writeFile(file, JSON.stringify({ mark, ...await sealFor(me.pub, value) }));
      console.log(`Calendar ${n}: read`);
    } catch (e) { bad++; console.log(`Calendar ${n}: could not be read (${/^(answer \d+|address|not a calendar)$/.test(e.message) ? e.message : 'error'}). The last version is kept.`) }
  }
  return bad;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const bad = await main(JSON.parse(process.env.SECRETS || '{}'), './'); if (bad) await writeFile('/tmp/calendar-failed', '1') }
