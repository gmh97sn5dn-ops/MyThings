/* The data and all rules about it. No screen, storage or network code here.
   data = { format, version, items:{id:task}, gone:{id:time}, meta:{key:{v,updated}} } */
const HOUR = 36e5, DAY = 24 * HOUR;
export const blank = () => ({ format: 'mythings', version: 1, items: {}, gone: {}, meta: {} });
export const uid = () => crypto.randomUUID();
export const newTask = title => ({ title, notes: '', project: '', tags: [], date: '', time: '', ev: null, urgent: false, links: [], done: '', created: new Date().toISOString() });
// Every change gets a later time than the one before, even if the clock was set back
export const stamp = old => new Date(Math.max(Date.now(), old ? Date.parse(old) + 1 : 0)).toISOString();

export const eventStart = e => e.allDay ? new Date(e.start + 'T00:00') : new Date(e.start);
/* When is a task due? ev = {id,title,at,allDay,off}: linked to an appointment, "off" hours before it.
   at is the last known start, used when the appointment is no longer in the calendar. */
export function due(t, events) {
  if (t.ev) {
    const e = events.get(t.ev.id), at = e ? eventStart(e) : eventStart({ start: t.ev.at, allDay: t.ev.allDay });
    return { at: new Date(at - t.ev.off * HOUR), missing: !e };
  }
  if (!t.date) return null;
  return t.time ? { at: new Date(t.date + 'T' + t.time) } : { at: new Date(t.date + 'T23:59:59'), allDay: true };
}
export function status(t, d, now) {
  if (t.done) return '';
  if (d && d.at < now) return 'late';
  return t.urgent || (d && d.at - now <= DAY) ? 'soon' : '';
}
const midnight = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
export const daysFrom = (d, now) => midnight(d) - midnight(now);
export function dayName(d, now) {
  const k = daysFrom(d, now);
  if (k === 0) return 'Today'; if (k === 1) return 'Tomorrow'; if (k === -1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}
export const clock = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
export const dueText = (d, now) => d ? dayName(d.at, now) + (d.allDay ? '' : ' ' + clock(d.at)) : '';

export const tasks = data => Object.entries(data.items).map(([id, t]) => ({ id, ...t }));
const names = list => [...new Set(list)].filter(Boolean).sort((a, b) => a.localeCompare(b));
export const projects = data => names(Object.values(data.items).filter(t => !t.done).map(t => t.project));
export const tags = data => names(Object.values(data.items).filter(t => !t.done).flatMap(t => t.tags));

/* The list for one view: [{name, rows:[{task,due,status}|{event}]}] */
export function groups(view, data, events, now, tag = '') {
  const all = tasks(data).filter(t => !tag || t.tags.includes(tag)), live = all.filter(t => !t.done);
  const row = t => { const d = due(t, events); return { task: t, due: d, status: status(t, d, now) } };
  const newest = (a, b) => a.task.created < b.task.created ? 1 : -1;
  const soonest = (a, b) => (a.due?.at ?? 9e15) - (b.due?.at ?? 9e15) || newest(a, b);
  if (view === 'inbox') return [{ name: '', rows: live.filter(t => !t.project).map(row).sort(newest) }];
  if (view === 'done') return [{ name: '', rows: all.filter(t => t.done).sort((a, b) => a.done < b.done ? 1 : -1).slice(0, 300).map(row) }];
  if (view === 'projects') return names(live.map(t => t.project)).map(name => ({ name, project: true, rows: live.filter(t => t.project === name).map(row).sort(soonest) }));
  const rows = live.map(row).filter(r => r.due).map(r => ({ at: r.due.at, ...r }));
  if (view === 'diary') for (const e of events.values()) {
    const at = eventStart(e), k = daysFrom(at, now);
    // an appointment is shown until it is over; one that lasts several days is shown today until then
    const end = e.end ? (e.allDay ? new Date(e.end + 'T00:00') : new Date(e.end)) : at;
    if (k > 60 || (k < 0 && end <= now)) continue;
    rows.push({ at: k < 0 ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : at, event: e });
  }
  const out = [];
  for (const r of rows.sort((a, b) => a.at - b.at)) {
    const name = r.status === 'late' ? 'Overdue' : dayName(r.at, now);
    let g = out.find(x => x.name === name); if (!g) out.push(g = { name, rows: [] });
    g.rows.push(r);
  }
  return out.sort((a, b) => (b.name === 'Overdue') - (a.name === 'Overdue'));
}

/* Bringing two copies together. For each task the later change counts.
   base = {id:updated} at the last sync: if both sides changed since then, the earlier version is kept in "prev". */
const same = (a, b) => { const f = ({ updated, prev, ...x }) => JSON.stringify(Object.entries(x).sort(([p], [q]) => p < q ? -1 : 1)); return f(a) === f(b) };
export function merge(mine, theirs, base = {}) {
  const out = { ...blank(), gone: { ...theirs.gone } };
  for (const [id, at] of Object.entries(mine.gone)) if (!(out.gone[id] >= at)) out.gone[id] = at;
  for (const id of new Set([...Object.keys(mine.items), ...Object.keys(theirs.items)])) {
    const a = mine.items[id], b = theirs.items[id];
    let t = !a ? b : !b ? a : a.updated === b.updated ? (JSON.stringify(a) >= JSON.stringify(b) ? a : b) : a.updated > b.updated ? a : b;
    if (a && b && base[id] && a.updated !== b.updated && a.updated !== base[id] && b.updated !== base[id] && !same(a, b)) {
      const { prev, ...lost } = t === a ? b : a;
      t = { ...t, prev: lost, updated: stamp(t.updated) };
    }
    if (out.gone[id] >= t.updated) continue;
    delete out.gone[id]; out.items[id] = t;
  }
  for (const k of new Set([...Object.keys(mine.meta), ...Object.keys(theirs.meta)])) {
    const a = mine.meta[k], b = theirs.meta[k]; out.meta[k] = !a ? b : !b ? a : a.updated > b.updated ? a : b;
  }
  return out;
}
const marks = d => JSON.stringify([d.items, d.gone, d.meta].map(o => Object.entries(o).map(([k, v]) => k + ' ' + (v.updated ?? v)).sort()));
export const differs = (a, b) => marks(a) !== marks(b);
export const baseOf = d => Object.fromEntries(Object.entries(d.items).map(([id, t]) => [id, t.updated]));

/* The calendar file other calendar apps subscribe to: shortened titles and times, nothing else */
export const shorten = (s, n = 30) => { const c = [...s.trim()]; return c.length <= n ? c.join('') : c.slice(0, n - 1).join('').trimEnd() + '…' };
export function calendarFile(data, events) {
  const esc = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, ' ');
  const utc = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), day = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const fold = line => { // at most 75 bytes per line, never cutting a character in two
    let out = '', n = 0; for (const c of line) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { out += '\r\n '; n = 1 } out += c; n += b } return out };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MyThings//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:MyThings', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const t of tasks(data).filter(t => !t.done).sort((a, b) => a.id < b.id ? -1 : 1)) {
    const d = due(t, events); if (!d) continue;
    lines.push('BEGIN:VEVENT', 'UID:' + t.id + '@mythings', 'DTSTAMP:' + utc(new Date(t.updated)));
    if (d.allDay) lines.push('DTSTART;VALUE=DATE:' + day(d.at), 'DTEND;VALUE=DATE:' + day(new Date(d.at.getFullYear(), d.at.getMonth(), d.at.getDate() + 1)));
    else lines.push('DTSTART:' + utc(d.at), 'DTEND:' + utc(new Date(+d.at + HOUR / 2)));
    lines.push('SUMMARY:' + esc(shorten(t.title)), 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
