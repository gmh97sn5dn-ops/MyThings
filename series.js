/* Which appointments are one series, so that they share notes and to-dos. Rules only, no screen or storage code.
   1. The calendar says so: they have the same number (uid). A single one that was moved or renamed keeps it.
   2. Otherwise the same title in the same calendar, if at least two are at the same time of day. Then those at other times belong to it, too.
   Two series the calendar keeps apart are one here if title and usual time are the same, for example after someone set the meeting up again.
   A series is known by several keys. Notes are saved under all of them, so that they are found again when one of the keys changes. */
const BLANK = /^(busy|beschäftigt|belegt|gebucht|privat|private|private appointment|privater termin)?$/; // says nothing about the appointment
const part = /\|\d{4}-\d\d-\d\d(T[\d:]+Z?)?$/, plain = s => s.trim().toLowerCase().replace(/\s+/g, ' ');
/* The key for an appointment that the calendar itself repeats. Google adds "_R<date>" when only the later ones are changed. */
export const repeatKey = id => part.test(id) ? 'u:' + id.replace(part, '').replace(/_R\d{8}(T\d{6}Z?)?(?=@|$)/, '') : null;
const time = e => { if (e.allDay) return null; const d = new Date(e.start); return d.getHours() * 60 + d.getMinutes() };
function usual(list) { // the most frequent time of day, and how often it occurs
  const n = new Map(); for (const e of list) { const t = time(e); if (t !== null) n.set(t, (n.get(t) ?? 0) + 1) }
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [null, 0];
}
/* list = [{id, cal, title, start, allDay}] with the calendar's own titles. Returns a Map: id -> {keys, ids} */
export function findSeries(list) {
  const out = new Map(), units = new Map(), titles = new Map(), push = (map, k, x) => { if (!map.has(k)) map.set(k, []); map.get(k).push(x) };
  for (const e of list) { const k = repeatKey(e.id); if (k) push(units, k, e); else if (!e.allDay && !BLANK.test(plain(e.title))) push(titles, e.cal + '|' + plain(e.title), e) }
  const groups = new Map(); // title -> [{keys, list, at}]
  for (const [k, l] of units) { const [at] = usual(l), name = new Map(); for (const e of l) name.set(plain(e.title), (name.get(plain(e.title)) ?? 0) + 1); const title = [...name].sort((a, b) => b[1] - a[1])[0][0], g = { keys: [k], list: l, at }, id = BLANK.test(title) ? k : l[0].cal + '|' + title, twin = at === null ? null : groups.get(id)?.find(x => x.at === at); if (twin) { twin.keys.push(k); twin.list.push(...l) } else push(groups, id, g) }
  for (const [k, l] of titles) {
    const all = (groups.get(k) ?? []).filter(g => g.at !== null);
    if (all.length) for (const e of l) { const t = time(e), g = all.reduce((a, b) => Math.abs(b.at - t) < Math.abs(a.at - t) ? b : a); g.list.push(e); if (!g.keys.includes('t:' + k) && all.length === 1) g.keys.push('t:' + k) }
    else { const [at, n] = usual(l); if (n > 1) push(groups, k, { keys: ['t:' + k], list: l, at }) }
  }
  for (const [k, l] of groups) for (const g of l) { const keys = [...g.keys, ...(g.at === null || k.startsWith('u:') ? [] : [`t:${k}@${g.at}`])].sort(), ids = g.list.map(e => e.id); for (const id of ids) out.set(id, { keys, ids }) }
  return out;
}
export const shares = (a, b) => !!a && !!b && a.some(k => b.includes(k));
/* The notes of a series: what was written last under one of its keys, or else the notes its appointments had before 0.15 */
export function seriesNotes(meta, keys, ids = []) {
  const saved = keys.map(k => meta['series:' + k]).filter(x => x?.v).sort((a, b) => a.updated < b.updated ? 1 : -1)[0];
  return saved ? saved.v.notes : [...new Set(ids.map(id => meta['ev:' + id]?.v?.notes?.trim()).filter(Boolean))].join('\n\n');
}
