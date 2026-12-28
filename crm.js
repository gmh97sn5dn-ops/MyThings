/* Funnels: companies or people on their way through the stages of a project. Rules only, no screen or storage code.
   Everything is kept in "meta", because versions before 0.14 pass on unknown meta entries unchanged:
   "funnel:<project>" = {stages:[{id,name,closed}], quiet}, "co:<id>" = {name, project, stage, who, mail, phone, notes, events, created},
   "log:<company>|<id>" = {day, kind, text, url, at}, "doc:<company>|<id>" = {day, name, place, url, to, at}. Interactions and documents are entries
   of their own, so that two devices can add some at the same time. The next step is an ordinary task with "co" = the company's id. */
import { tasks, due, status, dueText, daysFrom, eventStart, eventEnd, finder } from './model.js';
const stages = (names, closed) => [...names.map(name => ({ name })), ...closed.map(name => ({ name, closed: true }))].map((s, i) => ({ id: 's' + (i + 1), name: s.name, closed: !!s.closed }));
export const KITS = { ma: ['Buying companies', stages(['Target list', 'First contact', 'NDA and talks', 'Due diligence', 'Offer'], ['Closed', 'Dropped'])], sales: ['Selling something', stages(['Contacted', 'Talking', 'Offer'], ['Won', 'Lost'])] };
export const KINDS = { Call: 'What was said?', Meeting: 'What was agreed?', Email: 'One line about the email', Note: 'Note' };
export const QUIET = 14;

const under = (data, start) => Object.entries(data.meta).filter(([k, x]) => k.startsWith(start) && x.v).map(([k, x]) => ({ id: k.slice(start.length), ...x.v }));
export const funnels = data => under(data, 'funnel:').map(({ id, ...f }) => ({ name: id, ...f })).sort((a, b) => a.name.localeCompare(b.name));
export const companies = data => under(data, 'co:');
export const stageOf = (funnel, c) => funnel.stages.find(s => s.id === c.stage) ?? funnel.stages[0];
export const newStage = list => { const s = { id: 's' + (Math.max(0, ...list.map(x => Number(x.id.slice(1)) || 0)) + 1), name: 'New stage', closed: false }, at = list.findIndex(x => x.closed); return at < 0 ? [...list, s] : [...list.slice(0, at), s, ...list.slice(at)] };

/* All companies with what belongs to them: {…company, funnel, step, next, todos, log, docs, sign}.
   "next" is the open to-do that comes first; "sign" = {late, text} says why a company needs attention. */
export function overview(data, events, now) {
  const all = new Map(companies(data).map(c => [c.id, { ...c, events: c.events ?? [], todos: [], log: [], docs: [] }])), byName = new Map(funnels(data).map(f => [f.name, f]));
  for (const t of tasks(data)) if (t.co && all.has(t.co)) { const d = due(t, events); all.get(t.co).todos.push({ task: t, due: d, status: status(t, d, now) }) }
  for (const [start, name] of [['log:', 'log'], ['doc:', 'docs']]) for (const x of under(data, start)) all.get(x.id.split('|')[0])?.[name].push(x);
  const day = s => new Date(s + 'T00:00'), newest = (a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : (a.at ?? '') < (b.at ?? '') ? 1 : -1;
  for (const c of all.values()) {
    c.funnel = byName.get(c.project) ?? null; c.step = c.funnel && stageOf(c.funnel, c); c.docs.sort(newest);
    for (const { task: t } of c.todos) if (t.done) { const at = new Date(t.done); c.log.push({ day: `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`, kind: 'Done', text: t.title, at: t.done, task: t.id }) }
    c.log.sort(newest); c.todos = c.todos.filter(r => !r.task.done).sort((a, b) => (a.due?.at ?? 9e15) - (b.due?.at ?? 9e15) || (a.task.created < b.task.created ? -1 : 1)); c.next = c.todos[0] ?? null;
    const met = c.events.map(e => events.get(e.id) ?? { start: e.at, end: e.end, allDay: e.allDay }).map(e => eventEnd(e) ?? eventStart(e)), last = [new Date(c.created), ...c.log.map(l => day(l.day)), ...met].filter(d => d <= now), ago = -daysFrom(new Date(Math.max(...last)), now);
    c.sign = c.next?.status === 'late' ? { late: true, text: 'Overdue: ' + c.next.task.title } : !c.step || c.step.closed ? null : !c.next ? { text: 'No next step' } : ago >= (c.funnel.quiet ?? QUIET) ? { text: `Quiet for ${ago} days` } : null;
  }
  return [...all.values()].sort((a, b) => (a.next?.due?.at ?? 9e15) - (b.next?.due?.at ?? 9e15) || a.name.localeCompare(b.name));
}
export const line = (c, now) => c.sign ? c.sign.text : c.next ? [dueText(c.next.due, now), c.next.task.title].filter(Boolean).join(': ') : 'Nothing planned';
/* For Today: companies without a next step or without contact for some time. An overdue step is in Today already, as a to-do. */
export const quiet = (data, events, now) => overview(data, events, now).filter(c => c.funnel && c.sign && !c.sign.late);
export function search(text, data, events, now) {
  const has = finder(text); return has ? overview(data, events, now).filter(c => has(c.name, c.who, c.mail, c.phone, c.notes, c.project, ...c.log.map(l => l.text), ...c.docs.map(d => d.name))) : [];
}

/* Changes as [key, value] pairs for "meta" */
export function renameProject(data, old, name) {
  if (old === name) return []; const f = data.meta['funnel:' + old]?.v, out = companies(data).filter(c => c.project === old).map(({ id, ...c }) => ['co:' + id, { ...c, project: name }]);
  if (f) out.push(...(data.meta['funnel:' + name]?.v ? [] : [['funnel:' + name, f]]), ['funnel:' + old, null]); return out;
}
export const allOf = (data, id) => Object.entries(data.meta).filter(([k, x]) => x.v && (k === 'co:' + id || k.startsWith(`log:${id}|`) || k.startsWith(`doc:${id}|`))).map(([k, x]) => [k, x.v]);
/* A pasted link: Drive, iCloud or any other https address. With "mail" also links to a message in Apple Mail. */
export function readLink(text, mail = false) {
  let u; try { u = new URL(text.trim()) } catch { } if (!u || u.protocol !== 'https:' && !(mail && u.protocol === 'message:')) throw Error(mail ? 'Please paste a link that starts with https:// or message://' : 'Please paste a link that starts with https://');
  return { url: u.href, place: u.protocol === 'message:' ? 'Mail' : /(^|\.)icloud\.com$/.test(u.hostname) ? 'iCloud' : /(^|\.)google\.com$/.test(u.hostname) ? 'Drive' : u.hostname };
}
