import test from 'node:test'; import assert from 'node:assert/strict'; import * as crm from '../crm.js'; import * as m from '../model.js';
const now = new Date('2027-01-11T10:00:00'), none = new Map(), T = o => ({ ...m.newTask('t'), updated: '2027-01-01T00:00:00.000Z', ...o }), M = v => ({ v, updated: '2027-01-01T00:00:00.000Z' });
function data() {
  const d = m.blank(); d.meta['funnel:M&A'] = M({ stages: crm.KITS.ma[1], quiet: 14 });
  const co = (id, stage, more = {}) => { d.meta['co:' + id] = M({ name: id, project: 'M&A', stage, who: '', events: [], created: '2027-01-10T09:00:00.000Z', ...more }) }, old = '2026-11-01T09:00:00.000Z';
  co('Late', 's2'); d.items.l = T({ title: 'Call back', co: 'Late', date: '2027-01-08' }); co('Empty', 's1'); co('Quiet', 's4', { created: old }); d.items.q = T({ title: 'Read', co: 'Quiet', date: '2027-01-20' }); d.meta['log:Quiet|1'] = M({ day: '2026-12-21', kind: 'Email', text: 'Request list sent' });
  co('Good', 's3', { created: old, who: 'Zoë Lindt' }); d.items.g = T({ title: 'Second', co: 'Good', date: '2027-01-14' }); d.items.g0 = T({ title: 'First', co: 'Good', date: '2027-01-12' }); d.items.g1 = T({ title: 'Sent the NDA', co: 'Good', done: '2027-01-07T09:00:00.000Z' }); d.meta['doc:Good|1'] = M({ day: '2027-01-02', name: 'Profile', place: 'Drive', url: 'https://drive.google.com/x', to: 'Zoë' });
  co('Dropped', 's7', { created: old }); return d;
}
test('what needs attention', () => {
  const d = data(), by = Object.fromEntries(crm.overview(d, none, now).map(c => [c.id, c]));
  assert.deepEqual(Object.fromEntries(Object.entries(by).map(([k, c]) => [k, crm.line(c, now)])), { Late: 'Overdue: Call back', Good: 'Tomorrow: First', Quiet: 'Quiet for 21 days', Dropped: 'Nothing planned', Empty: 'No next step' });
  assert.deepEqual(crm.quiet(d, none, now).map(c => c.id).sort(), ['Empty', 'Quiet']); assert.deepEqual(by.Good.log.map(l => [l.day, l.kind, l.text]), [['2027-01-07', 'Done', 'Sent the NDA']]); assert.equal(by.Good.docs.length, 1);
  d.meta['co:Quiet'].v.events = [{ id: 'e', title: 'Visit', at: '2027-01-09', end: '', allDay: true }]; assert.equal(crm.quiet(d, none, now).some(c => c.id === 'Quiet'), false); // a past appointment is a contact
  d.meta['co:Empty'].v.stage = 'gone'; assert.equal(crm.overview(d, none, now).find(c => c.id === 'Empty').step.id, 's1');
});
test('search, stages, links, renaming', () => {
  const d = data(), find = q => crm.search(q, d, none, now).map(c => c.id); assert.deepEqual([find('zoe'), find('request list'), find('profile'), find('')], [['Good'], ['Quiet'], ['Good'], []]);
  const s = crm.newStage(crm.KITS.ma[1]); assert.deepEqual([s[5].id, s[5].name, s[6].name], ['s8', 'New stage', 'Closed']);
  assert.equal(crm.readLink('message://%3Cabc%40example.com%3E', true).place, 'Mail'); assert.equal(crm.readLink('https://www.icloud.com/x').place, 'iCloud'); for (const bad of ['javascript:alert(1)', 'http://x.de', 'message://x', '']) assert.throws(() => crm.readLink(bad)); assert.throws(() => crm.readLink('javascript:alert(1)', true));
  for (const [k, v] of crm.renameProject(d, 'M&A', 'Deals')) d.meta[k] = M(v); assert.deepEqual(crm.funnels(d).map(f => f.name), ['Deals']); assert.ok(crm.overview(d, none, now).every(c => c.funnel)); assert.deepEqual(m.projects(d), ['Deals']); assert.equal(crm.allOf(d, 'Good').length, 2);
});
test('additions on two devices are both kept, and to-dos of companies stay out of the calendar link', () => {
  const a = data(), b = structuredClone(a); a.meta['log:Good|a'] = M({ day: '2027-01-11', kind: 'Call', text: 'a' }); b.meta['log:Good|b'] = M({ day: '2027-01-11', kind: 'Call', text: 'b' }); assert.equal(crm.overview(m.merge(a, b), none, now).find(c => c.id === 'Good').log.length, 3);
  a.items.x = T({ title: 'Dentist', date: '2027-01-12' }); const ics = m.calendarFile(a, none); assert.match(ics, /Dentist/); assert.doesNotMatch(ics, /First|Second|Call back/);
});
