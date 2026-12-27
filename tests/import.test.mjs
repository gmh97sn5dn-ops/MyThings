// node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { readTasks } from '../import.js';
const short = t => [t.title, [t.date, t.deadline].filter(Boolean).join(' by '), t.notes, t.project, t.tags.join(), t.done];
test('tasks copied from Things', () => {
  assert.deepEqual(readTasks('- [ ] 27.12.2026 Reply to Kim re offer (04.12.2026)\r\n- [ ] 27.12.2026 Plan – talk to Lee ca 20.1.2026\n- [x] Old one\n- [ ] 31.02.2026 no such day\n').map(short),
    [['Reply to Kim re offer', '2026-12-04', '', '', '', false], ['Plan – talk to Lee ca 20.1.2026', '', '', '', '', false], ['Old one', '', '', '', '', true], ['31.02.2026 no such day', '', '', '', '', false]]);
});
test('notes, checklists, projects and tags', () => {
  assert.deepEqual(readTasks('# Garden\n- [ ] 2027-01-03 Buy seeds (5.1.2027) #shop #spring\n  Ask for a receipt\n\n  - [ ] Carrots\n- [ ] Fix issue #12\nA line below\n## House\n* Paint').map(short),
    [['Buy seeds', '2027-01-05', 'Ask for a receipt\n\n- [ ] Carrots', 'Garden', 'shop,spring', false], ['Fix issue #12', '', 'A line below', 'Garden', '', false], ['Paint', '', '', 'House', '', false]]);
  assert.deepEqual(readTasks('One\n\nTwo\n  more').map(t => [t.title, t.notes]), [['One', ''], ['Two', 'more']]); assert.deepEqual(readTasks(' \n'), []);
});
test('one task with its details', () => {
  const now = new Date('2026-12-27T20:00'), one = 'Reply to Kim (Example Ltd) re pilot\n\nKim asks for a partner. Decide first:\n- take part\n- hand over\n\nThen propose a call.\n\n', read = s => readTasks(s, now).map(short);
  assert.deepEqual(read(one + 'When: Today\nDeadline: 4. Dec 2026\n'), [['Reply to Kim (Example Ltd) re pilot', '2026-12-27 by 2026-12-04', 'Kim asks for a partner. Decide first:\n- take part\n- hand over\n\nThen propose a call.', '', '', false]]);
  assert.deepEqual(read('A\n\nWhen: Tomorrow\nTags: home, phone\nProject: Garden\n\nB\nNote: keep this\nDeadline: Fri, 8 Jan\n\nC\nWhen: Someday'), [['A', '2026-12-28', '', 'Garden', 'home,phone', false], ['B', '2027-01-08', 'Note: keep this', '', '', false], ['C', '', '', '', '', false]]);
  assert.deepEqual(['5. März 2027', 'Mar 5, 2027', '05.03.2027', '2027-03-05', 'Fr., 5. März'].map(d => readTasks('T\nDeadline: ' + d, now)[0].deadline), Array(5).fill('2027-03-05'));
  assert.deepEqual(read('T\nWhen: Today\nDeadline: when Kim calls'), [['T', '2026-12-27', '', '', '', false], ['Deadline: when Kim calls', '', '', '', '', false]]);
  assert.deepEqual(read('- [ ] 27.12.2026 A\n  Deadline: 1 Feb 2027\n- [ ] B'), [['A', '2027-02-01', '', '', '', false], ['B', '', '', '', '', false]]);
});
test('the JSON export from Things', () => {
  const now = new Date('2026-12-27T20:00'), todo = (id, attributes) => ({ attributes, id, type: 'to-do' }), exp = (name, list) => `// ${list.length} items from "${name}" list in Things (snapshot from 2026-12-27T20:00:00Z)\n` + JSON.stringify(list, null, 2);
  const [a, b, c] = readTasks(exp('Inbox', [todo('A1', { 'creation-date': '2026-12-18T08:59:42Z', notes: 'Page 12 "quoted" {x}\n[y]', title: 'Water the plants' }),
    todo('B2', { title: 'Clean up (5.1.2027)', tags: ['High', 'home'], when: '2027-01-08@9:30', list: 'House', 'checklist-items': [{ type: 'checklist-item', attributes: { title: 'Kitchen' } }, { type: 'checklist-item', attributes: { title: 'Bath', completed: true } }] }),
    todo('C3', { title: 'Old', completed: true, 'completion-date': '2026-12-01T10:00:00Z', deadline: '2026-12-04', when: 'today' })]), now);
  assert.deepEqual([a.title, a.notes, a.created, a.things, a.project, a.date], ['Water the plants', 'Page 12 "quoted" {x}\n[y]', '2026-12-18T08:59:42.000Z', 'A1', '', '']);
  assert.deepEqual([b.title, b.date, b.time, b.project, b.tags, b.notes], ['Clean up (5.1.2027)', '2027-01-08', '09:30', 'House', ['High', 'home'], '- [ ] Kitchen\n- [x] Bath']);
  assert.deepEqual([c.done, c.finished, c.date, c.deadline, c.notes], [true, '2026-12-01T10:00:00.000Z', '2026-12-27', '2026-12-04', '']);
  const p = readTasks(exp('Garden', [{ type: 'project', id: 'P', attributes: { title: 'Garden', notes: 'Goal', items: [todo('1', { title: 'Seeds' }), { type: 'heading', attributes: { title: 'Spring' } }, todo('2', { title: 'Dig', when: 'next full moon' })] } }, todo('3', { title: 'Loose' })]), now);
  assert.deepEqual(p.map(t => [t.title, t.project, t.notes]), [['Garden', 'Garden', 'Goal'], ['Seeds', 'Garden', ''], ['Dig', 'Garden', 'Heading: Spring\n\nWhen: next full moon'], ['Loose', 'Garden', '']]);
  assert.equal(readTasks('[{"type":"to-do","id":"1","attributes":{"title":"A","notes":"one\ntwo \\"q\\""}}]')[0].notes, 'one\ntwo "q"'); assert.throws(() => readTasks('[{"type":"to-do","attributes":{"tit'), /cut off/); assert.deepEqual(readTasks('[ ] plain').map(t => t.title), ['plain']);
});
