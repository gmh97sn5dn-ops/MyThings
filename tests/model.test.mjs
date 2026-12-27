// node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import * as m from '../model.js'; import * as c from '../crypto.js';
import { appointments, calendarName, plain } from '../appointments.js';
const T = (o, updated = '2027-01-01T00:00:00.000Z') => ({ ...m.newTask('x'), updated, ...o });
const now = new Date('2027-01-04T09:00');
test('due, linked and status', () => {
  const ev = new Map([['a', { id: 'a', title: 'Tax', start: new Date('2027-01-06T10:00').toISOString() }]]);
  const t = T({ ev: { id: 'a', at: new Date('2027-01-05T10:00').toISOString(), off: 24 } });
  assert.equal(m.dueText(m.due(t, ev), now), 'Tomorrow 10:00');           // follows the moved appointment
  const gone = m.due(t, new Map()); assert.equal(m.dueText(gone, now), 'Today 10:00'); assert.equal(gone.missing, true);
  assert.equal(m.status(t, gone, now), 'soon');
  const day = T({ date: '2027-01-04' }); assert.equal(m.status(day, m.due(day, ev), now), 'soon');
  const late = T({ date: '2027-01-03' }); assert.equal(m.status(late, m.due(late, ev), now), 'late');
  assert.equal(m.status(T({ date: '2027-01-03', done: 'x' }), m.due(late, ev), now), '');
});
test('before, after and fixed dates', () => {
  const e = { id: 'a', title: 'Trip', start: new Date('2027-03-31T10:00').toISOString(), end: new Date('2027-03-31T12:00').toISOString(), allDay: false }, h = { id: 'h', title: 'Fair', start: '2027-05-10', end: '2027-05-13', allDay: true }, ev = new Map([['a', e], ['h', h]]);
  const at = (x, n, unit, o) => { const d = m.due(T({ ev: { ...m.linkTo(x), ...m.timing(n, unit) }, ...o }), ev); return d && m.dueText(d, now) };
  assert.equal(at(e, -2, 'hour'), 'Wed 31 Mar 08:00'); assert.equal(at(e, -1, 'month'), 'Sun 28 Feb 10:00'); assert.equal(at(e, 1, 'month'), 'Fri 30 Apr 12:00'); assert.equal(at(e, 30, 'minute'), 'Wed 31 Mar 12:30');
  assert.equal(at(e, -1, 'week'), 'Wed 24 Mar 10:00'); // the same time of day, although the clocks change in between
  assert.equal(at(h, -2, 'month'), 'Wed 10 Mar'); assert.equal(at(h, 1, 'day'), 'Thu 13 May'); assert.equal(at(h, 0, 'hour'), 'Mon 10 May'); assert.equal(at(h, 2, 'hour'), 'Thu 13 May 02:00');
  assert.equal(at(e, 0, 'date', { date: '2027-02-01' }), 'Mon 1 Feb'); assert.equal(at(e, 0, 'date'), null);
  assert.deepEqual([24, 336, 12, 0].map(off => m.offset({ off })), [{ n: -1, unit: 'day' }, { n: -2, unit: 'week' }, { n: -12, unit: 'hour' }, { n: 0, unit: 'hour' }]); assert.equal(m.timing(-2, 'day').off, 48);
});
test('planned date and deadline', () => {
  const show = o => { const t = T(o), d = m.due(t, new Map()); return [m.dueText(d, now), m.byText(d, now), m.status(t, d, now)] }, d = m.blank();
  assert.deepEqual(show({ date: '2027-03-09', time: '09:00', deadline: '2027-03-23' }), ['Tue 9 Mar 09:00', 'by Tue 23 Mar', '']); assert.deepEqual(show({ deadline: '2027-01-20' }), ['By Wed 20 Jan', '', '']);
  assert.deepEqual(show({ date: '2027-01-02', deadline: '2027-01-20' }), ['Sat 2 Jan', 'by Wed 20 Jan', 'soon']); assert.equal(show({ date: '2027-01-04', deadline: '2027-01-03' })[2], 'late'); assert.deepEqual(show({ date: '2027-01-20', deadline: '2027-01-20' }), ['Wed 20 Jan', '', '']);
  d.items.a = T({ title: 'a', date: '2027-01-02', deadline: '2027-01-20' }); assert.deepEqual(m.groups('diary', d, new Map(), now).map(g => g.name), ['Today']); assert.equal(m.calendarFile(d, new Map()).match(/SUMMARY:(a|Deadline: a)\r/g).length, 2);
});
test('own title and notes for an appointment', () => {
  const e = { id: 'a', title: 'Call', start: '2027-01-05T10:00:00.000Z', place: 'Room 1' }, r = m.withOwn(e, { title: 'My call', notes: 'n', place: 'x', start: '2027-01-05T12:00:00.000Z' });
  assert.deepEqual([r.title, r.mine, r.place, r.start, r.source], ['My call', 'n', 'Room 1', e.start, e]); assert.equal(m.withOwn(e, { notes: 'n' }).title, 'Call'); assert.equal(m.withOwn(e), e);
});
test('notes written as HTML', () => { assert.equal(plain('<p>Bring&nbsp;ID &amp; form</p><ul><li>one</li></ul><a href="https://x.y/a">Map</a> <a href="https://z.y">https://z.y</a>'), 'Bring ID & form\n\n- one\nMap (https://x.y/a) https://z.y'); assert.equal(plain('a < b & c'), 'a < b & c') });
test('merge: later wins, both changed keeps the other version, deletes travel', () => {
  const a = m.blank(), b = m.blank(), at = s => `2027-01-01T00:00:0${s}.000Z`;
  a.items.t = T({ title: 'mine' }, at(2)); b.items.t = T({ title: 'theirs' }, at(3)); const base = { t: at(1) };
  let r = m.merge(a, b, base); assert.equal(r.items.t.title, 'theirs'); assert.equal(r.items.t.prev.title, 'mine');
  assert.equal(m.merge(a, b, { t: at(2) }).items.t.prev, undefined);
  assert.deepEqual(m.merge(r, r), r); assert.equal(m.differs(r, r), false);
  a.gone.t = at(4); delete a.items.t; r = m.merge(a, b); assert.equal(r.items.t, undefined); assert.equal(r.gone.t, at(4));
  b.items.t.updated = at(5); r = m.merge(a, b); assert.ok(r.items.t); assert.equal(r.gone.t, undefined);
});
test('calendar file', () => {
  const d = m.blank(); d.items.a = T({ title: 'Ask, about; the ' + 'ü'.repeat(60), date: '2027-01-31', notes: 'SECRET', links: [{ url: 'https://x' }] }); d.items.b = T({ title: 'no date' }); d.items.c = T({ title: 'x', date: '2027-01-05', time: '10:00' });
  const s = m.calendarFile(d, new Map()); assert.ok(!/SECRET|https|no date/.test(s)); assert.match(s, /DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201/); assert.match(s, /SUMMARY:Ask\\, about\\; the /);
  for (const l of s.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75); assert.equal(m.shorten('a'.repeat(50)).length, 30);
  assert.equal(appointments(s, 'X', now).length, 2);
});
test('encryption', async () => {
  const l = { ...await c.makeLock('Grüne Tasse 42'), id: 'a', name: 'Private', user: 'Anna' }, v = { a: 'ä' }, x = await c.seal(v, l), y = await c.seal(v, l); assert.notEqual(x.data, y.data); assert.notEqual(x.cipher.iv, y.cipher.iv);
  assert.deepEqual((await c.login(x, ' anna ', 'Gru\u0308ne Tasse 42')).data, v); assert.equal(l.key.extractable, false);
  await assert.rejects(c.login(x, 'Anna', 'wrong password'), /not correct/); await assert.rejects(c.login(x, 'Bert', 'Grüne Tasse 42'), /not correct/);
  await assert.rejects(c.open({ ...x, user: 'Bert' }, l), /not correct/); // the readable part cannot be changed unnoticed
  assert.throws(() => c.check({ ...x, version: 3 }), /newer/);
});
test('appointments: repeats, moved and cancelled ones, time zones', () => {
  const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:w
DTSTART;TZID=Europe/Berlin:20261207T090000
DTEND;TZID=Europe/Berlin:20261207T100000
RRULE:FREQ=WEEKLY;BYDAY=MO
EXDATE;TZID=Europe/Berlin:20270111T090000
SUMMARY:Weekly
END:VEVENT
BEGIN:VEVENT
UID:w
RECURRENCE-ID;TZID=Europe/Berlin:20270118T090000
DTSTART;TZID=Europe/Berlin:20270119T140000
DTEND;TZID=Europe/Berlin:20270119T150000
SUMMARY:Weekly moved
END:VEVENT
BEGIN:VEVENT
UID:h
DTSTART;VALUE=DATE:20270106
DTEND;VALUE=DATE:20270107
SUMMARY:Holiday
END:VEVENT
BEGIN:VEVENT
UID:x
DTSTART:20270108T074500Z
DTEND:20270108T084500Z
STATUS:CANCELLED
SUMMARY:Off
END:VEVENT
END:VCALENDAR`.replace(/\n/g, '\r\n');
  const e = appointments(ics, 'CAL_WORK', now, 0, 25);
  assert.deepEqual(e.map(x => [x.title, x.start]), [['Weekly', '2027-01-04T08:00:00.000Z'], ['Holiday', '2027-01-06'], ['Weekly moved', '2027-01-19T13:00:00.000Z'], ['Weekly', '2027-01-25T08:00:00.000Z']]);
  assert.equal(e[2].id, 'CAL_WORK|w|2027-01-18T09:00:00');
  assert.equal(calendarName(ics.replace('VERSION:2.0', 'X-WR-CALNAME:Work')), 'Work');
});
test('today: to-dos first, then appointments', () => {
  const d = m.blank(), day = n => `2027-01-0${n}`, ev = new Map([['x', 4], ['y', 5]].map(([id, n]) => [id, { id, title: id, start: new Date(day(n) + 'T00:30').toISOString(), end: new Date(day(n) + 'T23:30').toISOString() }]));
  ev.set('trip', { id: 'trip', title: 'trip', start: day(3), end: day(6), allDay: true });
  Object.entries({ late: { date: day(2) }, now: { date: day(4) }, running: { date: day(2), deadline: day(9) }, last: { date: day(6), deadline: day(4) }, next: { date: day(5) }, none: {}, done: { date: day(4), done: 'x' } }).forEach(([k, o]) => { d.items[k] = T({ title: k, ...o }) });
  assert.deepEqual(m.groups('today', d, ev, now).map(g => [g.name, ...g.rows.map(r => r.task?.title ?? r.event.title)]), [['Overdue', 'late'], ['To-dos', 'running', 'now', 'last'], ['Appointments', 'trip', 'x']]);
  assert.deepEqual(m.groups('today', m.blank(), new Map(), now), []);
});
test('search', () => {
  const d = m.blank(), ev = new Map([['b', { id: 'b', title: 'Café visit', start: '2027-01-09', allDay: true }], ['a', { id: 'a', title: 'Lunch', place: 'Cafe Nord', start: '2027-01-06', allDay: true }], ['z', { id: 'z', title: 'cafe', start: '2027-01-01', end: '2027-01-02', allDay: true }]]);
  Object.entries({ one: { notes: 'Meet in the CAFÉ' }, two: { tags: ['cafe'], done: '2027-01-01T10:00:00.000Z' }, three: { project: 'Garden' } }).forEach(([k, o]) => { d.items[k] = T({ title: k, ...o }) });
  const find = (q, most) => m.search(q, d, ev, now, most).map(g => [g.name, ...g.rows.map(r => r.task?.title ?? r.event.id)]);
  assert.deepEqual(find('cafe'), [['To-dos', 'one'], ['Appointments', 'a', 'b', 'z'], ['Done', 'two']]); assert.deepEqual(find(' café MEET '), [['To-dos', 'one']]); assert.deepEqual(find('gard'), [['To-dos', 'three']]);
  assert.deepEqual(find('cafe', 2)[1], ['Appointments (first 2 of 3)', 'a', 'b']); assert.deepEqual([find(' '), find('nothing')], [[], []]);
});
test('views', () => {
  const d = m.blank(); d.items.a = T({ title: 'late', date: '2027-01-02' }); d.items.b = T({ title: 'p', project: 'Flat', tags: ['phone'] });
  const ev = new Map([['e', { id: 'e', title: 'Dentist', start: new Date('2027-01-04T15:30').toISOString(), end: new Date('2027-01-04T16:30').toISOString() }], ['o', { id: 'o', title: 'over', start: '2027-01-01', end: '2027-01-02', allDay: true }]]);
  assert.deepEqual(m.groups('diary', d, ev, now).map(g => [g.name, g.rows.length]), [['Overdue', 1], ['Today', 1]]);
  assert.deepEqual(m.groups('inbox', d, ev, now)[0].rows.map(r => r.task.title), ['late']); assert.equal(m.groups('projects', d, ev, now, 'phone')[0].name, 'Flat'); assert.equal(m.groups('projects', d, ev, now, 'z').length, 0);
});
