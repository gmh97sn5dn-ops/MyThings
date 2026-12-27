// node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
import { simulate } from './github.mjs'; import * as f from '../fetcher.js'; import { hash } from '../nacl.js'; import { appointments } from '../appointments.js';
test('BLAKE2b, known value', () => assert.equal(Buffer.from(hash(new TextEncoder().encode('abc'), 64)).toString('hex').slice(0, 32), 'ba80a53f981c4d0d6a2797b69f12f6e9'));
test('calendars through the repository', async t => {
  const g = simulate(); await g.start(); t.after(g.stop); const real = globalThis.fetch, conf = { repo: 'me/MyThings-data', token: 'key' }, id = '1a2b-3c', name = 'MYTHINGS_1A2B_3C'; let busy = 0;
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    if (u === 'calendar-job.mjs') return new Response(await readFile(new URL('../calendar-job.mjs', import.meta.url))); if (!String(u).startsWith('https://api.github.com/')) return real(u, o);
    const p = new URL(u).pathname, b = o.body && JSON.parse(o.body), J = ([status, x]) => new Response(x === null ? '' : JSON.stringify(x), { status }); let x;
    if (p.includes('/git/trees/')) return J([200, { tree: [...g.repo].map(([path, s]) => ({ path, type: 'blob', sha: g.sha(s) })) }]);
    if (x = /blobs\/(\w+)/.exec(p)) return new Response([...g.repo.values()].find(s => g.sha(s) === x[1]));
    if (x = /actions\/secrets\/([\w-]+)/.exec(p)) return J(g.secret(o.method, x[1], b));
    x = /contents\/(.+)/.exec(p); if (busy) { busy--; return J([409, {}]) } return J(g.contents(o.method, x[1], b));
  });
  g.allowed = false; await assert.rejects(f.install(conf, id), /permission "Secrets/); g.allowed = true;
  const key = await f.install(conf, id); assert.equal(g.secrets.get(name), key); assert.equal(g.repo.size, 1);
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10).replace(/-/g, ''), e = (u, a, more = '') => `BEGIN:VEVENT\r\nUID:${u}\r\nDTSTAMP:${Math.random()}\r\nDTSTART:${a}\r\nSUMMARY:Title ${u}\\, a long one\r\n  that goes on\r\nDESCRIPTION:Private note\r\n${more}BEGIN:VALARM\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\nEND:VEVENT\r\n`;
  const make = () => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Work\r\n${e('past', day(-60) + 'T090000Z')}${e('next', day(2) + 'T090000Z', 'LOCATION:Secret place\r\nATTENDEE:mailto:x@y.z\r\n')}${e('week', day(-70) + 'T100000Z', 'RRULE:FREQ=WEEKLY\r\n')}END:VCALENDAR\r\n`;
  const A = 'https://calendar.google.com/secret.ics', B = 'https://example.com/page', C = 'https://example.com/none'; g.web.set(A, make()); g.web.set(B, '<html>'); busy = 2;
  let r = await f.ask(conf, id, key, [{ id: 'a', url: A }, { id: 'b', url: B }, { id: 'c', url: C }], () => true);
  assert.deepEqual([r.b, r.c], [{ error: 'not a calendar' }, { error: 'does not answer' }]); assert.ok(!/ATTENDEE|VALARM|past/.test(r.a.text));
  const l = appointments(r.a.text, 'a'), n = l.find(x => x.id === 'a|next'); assert.deepEqual([n.place, n.notes], ['Secret place', 'Private note']); assert.equal(l.find(x => x.id === 'a|next').title, 'Title next, a long one that goes on'); assert.ok(l.length > 20);
  g.web.set(A, make()); r = await f.ask(conf, id, key, [{ id: 'a', url: A, mark: r.a.mark }], () => true); assert.deepEqual(r, { a: { same: true } });
  assert.ok(![...g.repo.values(), ...g.logs].some(s => /secret\.ics|google|Title next/.test(s))); assert.deepEqual(new Set(g.logs), new Set(['Done.\n']));
  // another device asks a moment later: the first one stops waiting
  const first = f.ask(conf, id, key, [{ id: 'a', url: A }], () => true); await new Promise(r => setTimeout(r, 200)); const second = f.ask(conf, id, key, [{ id: 'a', url: A }], () => true); assert.ok((await second).a.text); await first;
  // a wrong key gives no answer and says so in the log
  g.secrets.set(name, Buffer.alloc(32).toString('base64')); await f.ask(conf, id, key, [], () => false); assert.equal(await g.done, 1); assert.match(g.logs.at(-1), /does not fit the key/);
});
