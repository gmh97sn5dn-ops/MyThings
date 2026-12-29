/* The data and all rules about it. No screen, storage or network code here.
   data = { format, version, items:{id:task}, gone:{id:time}, meta:{key:{v,updated}} } */
const HOUR = 36e5, DAY = 24 * HOUR;
export const blank = () => ({ format: 'mythings', version: 1, items: {}, gone: {}, meta: {} });
export const uid = () => crypto.randomUUID();
export const newTask = title => ({ title, notes: '', project: '', tags: [], date: '', time: '', deadline: '', ev: null, urgent: false, links: [], done: '', created: new Date().toISOString() });
// Every change gets a later time than the one before, even if the clock was set back
export const stamp = old => new Date(Math.max(Date.now(), old ? Date.parse(old) + 1 : 0)).toISOString();

export const eventStart = e => e.allDay ? new Date(e.start + 'T00:00') : new Date(e.start);
export const eventEnd = e => !e.end ? null : e.allDay ? new Date(e.end + 'T00:00') : new Date(e.end); // all-day: the midnight after the last day
/* Tasks tied to an appointment: ev = {id,title,at,end,allDay,n,unit,off}. The title and times are the last known ones, used when the
   appointment is no longer in the calendar. Due n units before (below 0) or after (above 0) it; unit "date" means the task's own date.
   Before 0.5 there was only "off", the hours before. It is still written, so that a device with an older version can read the task. */
const HOURS = { minute: 1 / 60, hour: 1, day: 24, week: 168, month: 730, date: 0 };
export const UNITS = ['minute', 'hour', 'day', 'week', 'month'];
export const timing = (n, unit) => ({ n, unit, off: n ? -n * HOURS[unit] : 0 });
export const offset = ev => ev.unit ? { n: ev.n, unit: ev.unit } : ev.off && ev.off % 168 === 0 ? { n: -ev.off / 168, unit: 'week' } : ev.off && ev.off % 24 === 0 ? { n: -ev.off / 24, unit: 'day' } : { n: -ev.off || 0, unit: 'hour' };
export const linkTo = e => ({ id: e.id, title: e.title, at: e.start, end: e.end || '', allDay: !!e.allDay, series: e.series });
function shift(d, n, unit) { // days, weeks and months keep the time of day; the 31st becomes the last day of a shorter month
  if (unit === 'minute' || unit === 'hour') return new Date(+d + n * HOURS[unit] * HOUR);
  const r = new Date(d); if (unit !== 'month') { r.setDate(r.getDate() + n * (unit === 'week' ? 7 : 1)); return r }
  r.setDate(1); r.setMonth(r.getMonth() + n); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r;
}
/* When is a task planned, and by when must it be done? Returns {at, allDay, missing, deadline}. "only": there is just a deadline.
   Tasks from before 0.9 have no "deadline". */
export function due(t, events) {
  const d = planned(t, events), end = t.deadline ? new Date(t.deadline + 'T23:59:59') : null;
  return !end ? d : d ? { ...d, deadline: end } : { at: end, allDay: true, deadline: end, only: true };
}
function planned(t, events) {
  if (t.ev && t.ev.unit !== 'date') {
    const e = events.get(t.ev.id) ?? { start: t.ev.at, end: t.ev.end, allDay: t.ev.allDay, missing: true }, { n, unit } = offset(t.ev), missing = !!e.missing;
    const start = eventStart(e), end = eventEnd(e) ?? start, whole = e.allDay && !(n && (unit === 'minute' || unit === 'hour'));
    if (!whole) return { at: shift(n > 0 ? end : start, n, unit), missing };
    const at = shift(n > 0 && end > start ? shift(end, -1, 'day') : start, n, unit); at.setHours(23, 59, 59); return { at, allDay: true, missing };
  }
  if (!t.date) return null;
  return t.time ? { at: new Date(t.date + 'T' + t.time) } : { at: new Date(t.date + 'T23:59:59'), allDay: true };
}
/* Your own title and notes for an appointment, laid over the one from the calendar. Time and place are always the calendar's. */
export const withOwn = (e, o) => o ? { ...e, source: e, title: o.title || e.title, mine: o.notes ?? '' } : e;
export function status(t, d, now) {
  if (t.done) return '';
  if (d && (d.deadline ?? d.at) < now) return 'late'; // with a deadline, a task is late only after it
  return t.urgent || (d && Math.min(d.at, d.deadline ?? d.at) - now <= DAY) ? 'soon' : '';
}
const midnight = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
export const daysFrom = (d, now) => midnight(d) - midnight(now);
export function dayName(d, now) {
  const k = daysFrom(d, now);
  if (k === 0) return 'Today'; if (k === 1) return 'Tomorrow'; if (k === -1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}
export const clock = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
export const dueText = (d, now) => d ? (d.only ? 'By ' : '') + dayName(d.at, now) + (d.allDay ? '' : ' ' + clock(d.at)) : '';

export const byText = (d, now) => d?.deadline && !d.only && midnight(d.deadline) !== midnight(d.at) ? 'by ' + dayName(d.deadline, now) : '';

export const tasks = data => Object.entries(data.items).map(([id, t]) => ({ id, ...t }));
const names = list => [...new Set(list)].filter(Boolean).sort((a, b) => a.localeCompare(b));
export const projects = data => names([...Object.values(data.items).filter(t => !t.done).map(t => t.project), ...Object.entries(data.meta).filter(([k, x]) => k.startsWith('funnel:') && x.v).map(([k]) => k.slice(7))]);
export const tags = data => names(Object.values(data.items).filter(t => !t.done).flatMap(t => t.tags));

/* The list for one view: [{name, rows:[{task,due,status}|{event}]}] */
export function groups(view, data, events, now, tag = '', far = false) { // far: appointments more than 60 days ahead, too
  const all = tasks(data).filter(t => !tag || t.tags.includes(tag)), live = all.filter(t => !t.done);
  const row = t => { const d = due(t, events); return { task: t, due: d, status: status(t, d, now) } };
  const newest = (a, b) => a.task.created < b.task.created ? 1 : -1;
  const soonest = (a, b) => (a.due?.at ?? 9e15) - (b.due?.at ?? 9e15) || newest(a, b);
  if (view === 'inbox') return [{ name: '', rows: live.filter(t => !t.project).map(row).sort(newest) }];
  if (view === 'done') return [{ name: '', rows: all.filter(t => t.done).sort((a, b) => a.done < b.done ? 1 : -1).slice(0, 300).map(row) }];
  if (view === 'projects') return names(live.map(t => t.project)).map(name => ({ name, project: true, rows: live.filter(t => t.project === name).map(row).sort(soonest) }));
  const rows = live.map(row).filter(r => r.due).map(r => ({ at: r.due.at, ...r }));
  if (view === 'diary' || view === 'today') for (const e of events.values()) {
    const at = eventStart(e), k = daysFrom(at, now);
    // an appointment is shown until it is over; one that lasts several days is shown today until then
    const end = eventEnd(e) ?? at;
    if ((k > 60 && !far) || (k < 0 && end <= now)) continue;
    rows.push({ at: k < 0 ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : at, event: e });
  }
  if (view === 'today') { // to-dos first, the overdue ones on top; then the day's appointments
    const todo = rows.filter(r => r.task && (r.status === 'late' || daysFrom(r.at, now) <= 0 || (r.due.deadline && daysFrom(r.due.deadline, now) <= 0))).sort(soonest), late = r => r.status === 'late';
    return [{ name: 'Overdue', rows: todo.filter(late) }, { name: 'To-dos', rows: todo.filter(r => !late(r)) },
      { name: 'Appointments', rows: rows.filter(r => r.event && daysFrom(r.at, now) === 0).sort((a, b) => a.at - b.at) }].filter(g => g.rows.length);
  }
  const out = [];
  for (const r of rows.sort((a, b) => a.at - b.at)) {
    const name = r.status === 'late' ? 'Overdue' : dayName(r.due?.deadline && r.at < now ? now : r.at, now); // planned earlier, but there is still time: today
    let g = out.find(x => x.name === name); if (!g) out.push(g = { name, rows: [] });
    g.rows.push(r);
  }
  return out.sort((a, b) => (b.name === 'Overdue') - (a.name === 'Overdue'));
}

/* Search: every word must occur, in any order; capitals and accents don't matter. The groups are like those of a view. */
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function finder(text) { const words = plain(text).split(/\s+/).filter(Boolean); return words.length ? (...parts) => { const s = plain(parts.filter(Boolean).join('\n')); return words.every(w => s.includes(w)) } : null }
export function search(text, data, events, now, most = 100) {
  const has = finder(text); if (!has) return [];
  const found = tasks(data).filter(t => has(t.title, t.notes, t.project, ...t.tags, ...t.links.map(l => l.name))).map(t => { const d = due(t, events); return { task: t, due: d, status: status(t, d, now) } });
  const over = e => (eventEnd(e) ?? eventStart(e)) < now, dates = [...events.values()].filter(e => has(e.title, e.source?.title, e.mine, e.place, e.notes, e.cal)).sort((a, b) => over(a) - over(b) || (eventStart(a) - eventStart(b)) * (over(a) ? -1 : 1)); // what comes next is first
  const first = new Set(), next = dates.filter(e => { const k = e.series?.join(); if (!k) return true; if (first.has(k)) return false; first.add(k); return true }); // of a series only the next one
  const group = (name, rows) => ({ name: rows.length > most ? `${name} (first ${most} of ${rows.length})` : name, rows: rows.slice(0, most) });
  return [group('To-dos', found.filter(r => !r.task.done).sort((a, b) => (a.due?.at ?? 9e15) - (b.due?.at ?? 9e15) || (a.task.created < b.task.created ? 1 : -1))),
    group('Appointments', next.map(event => ({ event }))), group('Done', found.filter(r => r.task.done).sort((a, b) => a.task.done < b.task.done ? 1 : -1))].filter(g => g.rows.length);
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

/* The calendar file other calendar apps subscribe to: shortened titles and times, nothing else. It is not encrypted, so to-dos of companies stay out. */
export const shorten = (s, n = 30) => { const c = [...s.trim()]; return c.length <= n ? c.join('') : c.slice(0, n - 1).join('').trimEnd() + '…' };
export function calendarFile(data, events) {
  const esc = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, ' ');
  const utc = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), day = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const fold = line => { // at most 75 bytes per line, never cutting a character in two
    let out = '', n = 0; for (const c of line) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { out += '\r\n '; n = 1 } out += c; n += b } return out };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MyThings//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:MyThings', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const t of tasks(data).filter(t => !t.done && !t.co).sort((a, b) => a.id < b.id ? -1 : 1)) {
    const d = due(t, events); if (!d) continue;
    const entry = (id, title, at, allDay) => {
      lines.push('BEGIN:VEVENT', `UID:${id}@mythings`, 'DTSTAMP:' + utc(new Date(t.updated)));
      if (allDay) lines.push('DTSTART;VALUE=DATE:' + day(at), 'DTEND;VALUE=DATE:' + day(new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1)));
      else lines.push('DTSTART:' + utc(at), 'DTEND:' + utc(new Date(+at + HOUR / 2)));
      lines.push('SUMMARY:' + esc(shorten(title)), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    };
    if (!d.only) entry(t.id, t.title, d.at, d.allDay); if (d.deadline) entry(t.id + '-deadline', 'Deadline: ' + t.title, d.deadline, true);
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
