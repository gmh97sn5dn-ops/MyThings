/* Reads tasks that were copied from another app as text, for example from Things: "- [ ] 27.12.2026 Title (15.01.2027)".
   The date in front is only the day of copying and is left out. A date in brackets at the end is the due date. All other dates
   stay in the title. Lines below a task that belong to it become its notes.
   The other form is one task with its details: the title, the notes, and lines such as "When: Today" and "Deadline: 15. Jan 2027".
   A task has one date here, so the deadline counts; a different day under "When" is then kept in the notes. Returns [{title, date, notes, project, tags, done}].
   Things' JSON export holds more: see readJson. */
const TASK = /^(?:[-*•–]\s*)?\[([ xX✓]?)\]\s*(.*)$|^[-*•–]\s+(.*)$/, DAY = '(?:(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})|(\\d{4})-(\\d{2})-(\\d{2}))', FIRST = new RegExp(`^${DAY}\\s+(?=\\S)`), LAST = new RegExp(`\\s*\\(${DAY}\\)$`);
function take(pattern, s) { // [date, the text without it]; an impossible date stays in the text
  const x = pattern.exec(s); if (!x) return ['', s]; const [y, m, d] = (x[1] ? [x[3], x[2], x[1]] : [x[4], x[5], x[6]]).map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? [t.toISOString().slice(0, 10), s.replace(pattern, '')] : ['', s];
}
const MONTHS = ['jan', 'feb', 'mar|mär|mrz', 'apr', 'may|mai', 'jun', 'jul', 'aug', 'sep', 'oct|okt', 'nov', 'dec|dez'].map(m => new RegExp(`^(${m})`, 'i'));
const LABEL = /^(when|wann|deadline|frist|tags?|etiketten|project|projekt)\s*:\s*(\S.*)$/i, iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
function day(s, now) { // a day in words as a date; '' = no date; null = not understood
  s = s.trim(); const at = n => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  if (/^(today|(this )?evening|tonight|heute( abend)?)$/i.test(s)) return at(0); if (/^(tomorrow|morgen)$/i.test(s)) return at(1); if (/^(anytime|someday|jederzeit|irgendwann)$/i.test(s)) return '';
  s = s.replace(/^\p{L}{2,}\.?,?\s+(?=\d)/u, w => MONTHS.some(m => m.test(w)) ? w : ''); // a weekday in front
  const plain = take(new RegExp(`^${DAY}$`), s)[0]; if (plain) return plain;
  const x = /^(\d{1,2})\.?\s+(\p{L}+)\.?,?(?:\s+(\d{4}))?$/u.exec(s) ?? /^(\p{L}+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/u.exec(s); if (!x) return null;
  const [d, name] = /^\d/.test(x[1]) ? [Number(x[1]), x[2]] : [Number(x[2]), x[1]], m = MONTHS.findIndex(r => r.test(name)); if (m < 0) return null;
  let t = new Date(x[3] ? Number(x[3]) : now.getFullYear(), m, d); if (!x[3] && iso(t) < iso(now)) t = new Date(now.getFullYear() + 1, m, d); // without a year: the next one
  return t.getDate() === d && t.getMonth() === m ? iso(t) : null;
}
function detail(task, line, now) { // "When: …" and the like; false = an ordinary line
  const x = LABEL.exec(line); if (!x) return false; const k = x[1].toLowerCase();
  if (/^(tag|etik)/.test(k)) { task.tags = [...new Set([...task.tags, ...x[2].split(',').map(t => t.trim().replace(/^#/, ''))])].filter(Boolean); return true }
  if (/^proj/.test(k)) { task.project = x[2].trim(); return true }
  const d = day(x[2], now); if (d === null) return false; if (/^w/.test(k)) task.when = d; else task.date = d; return true;
}
function finish({ when, ...t }) { // when and deadline become one date
  let notes = t.notes.trim(); if (when && t.date && when !== t.date) notes += (notes ? '\n\n' : '') + 'Planned for: ' + when.split('-').reverse().join('.'); return { ...t, notes, date: t.date || when || '' };
}
function detailed(lines, now) { // the details end a task; the next line begins another one
  const out = []; let task = null, ended = false, gap = false;
  for (const line of lines) {
    const s = line.trim(); if (!s) { gap = true; continue }
    if (/^[-–—_*]{3,}$/.test(s)) { task = null; continue }
    if (task && detail(task, s, now)) ended = true;
    else if (!task || ended) { out.push(task = { title: s, date: '', notes: '', project: '', tags: [], done: false }); ended = false }
    else task.notes += (!task.notes ? '' : gap ? '\n\n' : '\n') + line.trimEnd();
    gap = false;
  }
  return out;
}
/* The JSON export: [{type, id, attributes}], after a comment that names the list. The fields are those of Things' URL scheme
   (https://culturedcode.com/things/help/url-scheme). Checklists and headings go into the notes, because tasks have none here.
   These tasks also have {time, created, finished, things: the id in Things}. */
const BUILT_IN = /^(inbox|today|upcoming|anytime|someday|logbook|trash|tomorrow|deadlines|eingang|heute|geplant|jederzeit|irgendwann|logbuch|papierkorb|morgen)$/i;
export const isJson = text => /^\s*(\/\/[^\n]*\n\s*)*(\[\s*\{|\{\s*")/.test(text);
function parse(text) {
  const t = text.replace(/^\s*(\/\/[^\n]*\n\s*)*/, ''); try { return JSON.parse(t) } catch { }
  try { return JSON.parse(t.replace(/"(?:[^"\\]|\\[^])*"/g, s => s.replace(/[\u0000-\u001f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')))) } catch { throw Error('This JSON could not be read. It may have been cut off while copying.') } // line breaks inside a text
}
function readJson(text, now) {
  const all = [parse(text)].flat(), out = [], str = x => typeof x === 'string' ? x.trim() : '', moment = x => { const d = new Date(str(x)); return isNaN(d) ? '' : d.toISOString() };
  const from = /items? from "(.+)" list/i.exec(text.slice(0, text.search(/[[{]/)))?.[1] ?? '', list = BUILT_IN.test(from) ? '' : from;
  const tagsOf = a => (Array.isArray(a.tags) ? a.tags : str(a.tags).split(',')).map(t => str(t?.title ?? t?.attributes?.title ?? t)).filter(Boolean);
  const add = (item, project, heading) => {
    const a = item.attributes ?? {}, title = str(a.title).replace(/\s*\n\s*/g, ' '), type = item.type ?? 'to-do'; if (type === 'heading') return title;
    const [on, time = ''] = str(a.when).split('@'), when = on ? day(on, now) ?? '' : '', deadline = a.deadline ? day(str(a.deadline), now) ?? '' : '';
    const mine = type === 'project' ? title : project || str(a.list) || str(a.project) || str(a.area) || list, checks = (a['checklist-items'] ?? []).map(c => c.attributes ?? c).filter(c => str(c.title)).map(c => `- [${c.completed || c.canceled ? 'x' : ' '}] ${str(c.title)}`);
    const lost = [on && !when && !/^(anytime|someday)$/i.test(on) && 'When: ' + a.when, a.deadline && !deadline && 'Deadline: ' + a.deadline].filter(Boolean); // not understood: kept as text
    const notes = [str(a.notes), checks.join('\n'), (heading || str(a.heading)) && 'Heading: ' + (heading || str(a.heading)), ...lost].filter(Boolean).join('\n\n');
    if (title && (type === 'to-do' || (type === 'project' && (notes || when || deadline)))) { // a project becomes a task only if it says something itself
      const clock = /^\d{1,2}:\d{2}$/.test(time) && (!deadline || deadline === when) ? time.padStart(5, '0') : '';
      out.push({ ...finish({ title, when, date: deadline, notes, project: mine, tags: [...new Set(tagsOf(a))], done: !!(a.completed || a.canceled) }), time: clock, created: moment(a['creation-date']), finished: moment(a['completion-date']), things: str(item.id) });
    }
    let under = ''; for (const x of Array.isArray(a.items) ? a.items : []) under = add(x, mine, under) ?? under;
  };
  let under = ''; for (const x of all) if (x && typeof x === 'object') under = add(x, '', under) ?? under;
  return out;
}
export function readTasks(text, now = new Date()) {
  if (isJson(text)) return readJson(text, now);
  const lines = text.replace(/\r\n?/g, '\n').split('\n'), out = [], listed = lines.some(l => TASK.test(l.trim())); let project = '', task = null, base = 0, gap = false;
  const first = lines.find(l => l.trim())?.trim() ?? ''; if (!TASK.test(first) && !/^#{1,6}\s/.test(first) && lines.some(l => detail({ tags: [] }, l.trim(), now))) return detailed(lines, now).map(finish);
  for (const line of lines) {
    const s = line.trim(), indent = line.length - line.trimStart().length, x = TASK.exec(s), heading = /^#{1,6}\s+(.+)$/.exec(s);
    if (!s) { gap = true; continue }
    if (heading) { project = heading[1].trim(); task = null; continue }
    if ((x || !listed) && !(task && indent > base)) {
      const [, title] = take(FIRST, (x ? x[2] ?? x[3] : s).trim()); if (!title) continue; base = indent;
      const tags = [], rest = title.replace(/(?:\s+#[\p{L}][\p{L}\p{N}_-]*)+$/u, t => { tags.push(...t.trim().split(/\s+/).map(w => w.slice(1))); return '' });
      const [day, short] = take(LAST, rest); out.push(task = { title: short || rest, date: day, notes: '', project, tags: [...new Set(tags)], done: !!x?.[1]?.trim() });
    } else if (task && detail(task, s, now)) gap = false;
    else if (task) task.notes += (!task.notes ? '' : gap ? '\n\n' : '\n') + s;
    else project = s.replace(/:$/, ''); // a line above the first task
    gap = false;
  }
  return out.map(finish);
}
