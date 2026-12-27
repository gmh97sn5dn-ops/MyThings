/* Reads tasks that were copied from another app as text, for example from Things: "- [ ] 27.12.2026 Title (15.01.2027)".
   The date in front is only the day of copying and is left out. A date in brackets at the end is the due date. All other dates
   stay in the title. Lines below a task that belong to it become its notes. Returns [{title, date, notes, project, tags, done}] */
const TASK = /^(?:[-*•–]\s*)?\[([ xX✓]?)\]\s*(.*)$|^[-*•–]\s+(.*)$/, DAY = '(?:(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})|(\\d{4})-(\\d{2})-(\\d{2}))', FIRST = new RegExp(`^${DAY}\\s+(?=\\S)`), LAST = new RegExp(`\\s*\\(${DAY}\\)$`);
function take(pattern, s) { // [date, the text without it]; an impossible date stays in the text
  const x = pattern.exec(s); if (!x) return ['', s]; const [y, m, d] = (x[1] ? [x[3], x[2], x[1]] : [x[4], x[5], x[6]]).map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? [t.toISOString().slice(0, 10), s.replace(pattern, '')] : ['', s];
}
export function readTasks(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n'), out = [], listed = lines.some(l => TASK.test(l.trim())); let project = '', task = null, base = 0, gap = false;
  for (const line of lines) {
    const s = line.trim(), indent = line.length - line.trimStart().length, x = TASK.exec(s), heading = /^#{1,6}\s+(.+)$/.exec(s);
    if (!s) { gap = true; continue }
    if (heading) { project = heading[1].trim(); task = null; continue }
    if ((x || !listed) && !(task && indent > base)) {
      const [, title] = take(FIRST, (x ? x[2] ?? x[3] : s).trim()); if (!title) continue; base = indent;
      const tags = [], rest = title.replace(/(?:\s+#[\p{L}][\p{L}\p{N}_-]*)+$/u, t => { tags.push(...t.trim().split(/\s+/).map(w => w.slice(1))); return '' });
      const [day, short] = take(LAST, rest); out.push(task = { title: short || rest, date: day, notes: '', project, tags: [...new Set(tags)], done: !!x?.[1]?.trim() });
    } else if (task) task.notes += (!task.notes ? '' : gap ? '\n\n' : '\n') + s;
    else project = s.replace(/:$/, ''); // a line above the first task
    gap = false;
  }
  return out;
}
