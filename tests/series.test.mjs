import test from 'node:test'; import assert from 'node:assert/strict'; import { findSeries, repeatKey, seriesNotes, shares } from '../series.js';
let n = 0; const E = (title, start, o = {}) => ({ id: 'C|u' + ++n, cal: 'C', title, start: o.allDay ? start : new Date(start).toISOString(), allDay: false, ...o });
const groups = list => { const f = findSeries(list), seen = new Set(), out = []; for (const e of list) { const s = f.get(e.id); if (s && !seen.has(s.keys.join())) { seen.add(s.keys.join()); out.push(s.ids.map(i => list.findIndex(x => x.id === i)).sort((a, b) => a - b)) } } return out };
const R = (uid, title, day, time = '09:00') => E(title, `${day}T${time}`, { id: `C|${uid}|${day}T09:00:00` });
test('series named by the calendar', () => {
  assert.deepEqual(groups([R('a', 'Jour fixe', '2027-01-04'), R('a', 'Jour fixe', '2027-01-11', '15:00'), R('a', 'Moved and renamed', '2027-01-18', '16:00'), R('b', 'Jour fixe', '2027-01-05', '13:00'), R('b', 'Jour fixe', '2027-01-12', '13:00')]), [[0, 1, 2], [3, 4]]); // two different ones stay apart
  assert.deepEqual(groups([R('a', 'Jour fixe', '2027-01-04'), R('a', 'Jour fixe', '2027-01-11'), R('new', 'Jour fixe', '2027-01-18'), E('jour  fixe', '2027-01-25T14:00')]), [[0, 1, 2, 3]]); // set up again, and a loose one
  assert.equal(repeatKey('C|x_R20270118T080000@google.com|2027-01-25T09:00:00'), repeatKey('C|x@google.com|2027-01-04')); assert.equal(repeatKey('C|x'), null); assert.equal(groups([R('p', 'Busy', '2027-01-04'), R('q', 'Busy', '2027-01-05')]).length, 2);
});
test('series known by title and time', () => {
  assert.deepEqual(groups([E('Sync', '2027-01-04T10:00'), E('sync ', '2027-01-11T10:00'), E('Sync', '2027-01-18T15:00'), E('Other', '2027-01-04T10:00')]), [[0, 1, 2]]);
  assert.deepEqual(groups([E('Sync', '2027-01-04T10:00'), E('Sync', '2027-01-11T11:00')]), []); assert.deepEqual(groups([E('Busy', '2027-01-04T10:00'), E('Busy', '2027-01-05T10:00'), E('Leave', '2027-01-04', { allDay: true }), E('Leave', '2027-02-04', { allDay: true }), E('Sync', '2027-01-04T10:00'), E('Sync', '2027-01-11T10:00', { cal: 'D' })]), []);
});
test('notes are found again', () => {
  const a = [R('a', 'Sync', '2027-01-04'), R('a', 'Sync', '2027-01-11')], b = [R('z', 'Sync', '2027-02-01'), R('z', 'Sync', '2027-02-08')], keys = l => findSeries(l).get(l[0].id).keys, M = (notes, updated) => ({ v: { notes }, updated });
  const meta = Object.fromEntries(keys(a).map(k => ['series:' + k, M('new', '2')])); assert.ok(shares(keys(a), keys(b))); assert.equal(seriesNotes(meta, keys(b)), 'new'); // set up again under another number
  const old = { ['ev:' + a[0].id]: M('one', '1'), ['ev:' + a[1].id]: M('two', '1') }, ids = a.map(e => e.id); assert.equal(seriesNotes(old, keys(a), ids), 'one\n\ntwo'); old['series:' + keys(a)[0]] = M('', '3'); assert.equal(seriesNotes(old, keys(a), ids), '');
});
