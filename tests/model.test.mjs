// node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import * as m from '../model.js'; import * as c from '../crypto.js';
import { appointments, calendarName } from '../appointments.js';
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
test('views', () => {
  const d = m.blank(); d.items.a = T({ title: 'late', date: '2027-01-02' }); d.items.b = T({ title: 'p', project: 'Flat', tags: ['phone'] });
  const ev = new Map([['e', { id: 'e', title: 'Dentist', start: new Date('2027-01-04T15:30').toISOString(), end: new Date('2027-01-04T16:30').toISOString() }], ['o', { id: 'o', title: 'over', start: '2027-01-01', end: '2027-01-02', allDay: true }]]);
  assert.deepEqual(m.groups('diary', d, ev, now).map(g => [g.name, g.rows.length]), [['Overdue', 1], ['Today', 1]]);
  assert.deepEqual(m.groups('inbox', d, ev, now)[0].rows.map(r => r.task.title), ['late']); assert.equal(m.groups('projects', d, ev, now, 'phone')[0].name, 'Flat'); assert.equal(m.groups('projects', d, ev, now, 'z').length, 0);
});
