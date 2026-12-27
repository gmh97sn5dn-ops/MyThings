// node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { readTasks } from '../import.js';
const short = t => [t.title, t.date, t.notes, t.project, t.tags.join(), t.done];
test('tasks copied from Things', () => {
  assert.deepEqual(readTasks('- [ ] 27.12.2026 Reply to Kim re offer (04.12.2026)\r\n- [ ] 27.12.2026 Plan – talk to Lee ca 20.1.2026\n- [x] Old one\n- [ ] 31.02.2026 no such day\n').map(short),
    [['Reply to Kim re offer', '2026-12-04', '', '', '', false], ['Plan – talk to Lee ca 20.1.2026', '', '', '', '', false], ['Old one', '', '', '', '', true], ['31.02.2026 no such day', '', '', '', '', false]]);
});
test('notes, checklists, projects and tags', () => {
  assert.deepEqual(readTasks('# Garden\n- [ ] 2027-01-03 Buy seeds (5.1.2027) #shop #spring\n  Ask for a receipt\n\n  - [ ] Carrots\n- [ ] Fix issue #12\nA line below\n## House\n* Paint').map(short),
    [['Buy seeds', '2027-01-05', 'Ask for a receipt\n\n- [ ] Carrots', 'Garden', 'shop,spring', false], ['Fix issue #12', '', 'A line below', 'Garden', '', false], ['Paint', '', '', 'House', '', false]]);
  assert.deepEqual(readTasks('One\n\nTwo\n  more').map(t => [t.title, t.notes]), [['One', ''], ['Two', 'more']]); assert.deepEqual(readTasks(' \n'), []);
});
