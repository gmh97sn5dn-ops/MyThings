/* Reads calendar files (iCalendar). Runs in the browser; the text comes from the clipboard or a file. */
import ICAL from './ical.js';
const DAY = 864e5;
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

/* Several calendars in one text, one after the other. Each is known by the name written inside it. */
export function readText(text, now = new Date()) {
  const parts = text.match(/BEGIN:VCALENDAR[\s\S]*?END:VCALENDAR/g) ?? [], out = new Map();
  for (const p of parts) {
    const name = String(new ICAL.Component(ICAL.parse(p)).getFirstPropertyValue('x-wr-calname') || 'Calendar').trim() || 'Calendar';
    if (name === 'MyThings') continue; // your own tasks, coming back through the calendar link
    out.set(name, [...(out.get(name) ?? []), ...appointments(p, name, now)]);
  }
  return out;
}
