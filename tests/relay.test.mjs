// node --test tests/*.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import relay, { address } from '../relay/worker.js';
const APP = 'https://gmh97sn5dn-ops.github.io', env = { RELAY_KEY: 'k'.repeat(48) }, ICS = 'BEGIN:VCALENDAR\r\nX:ü\r\n' + 'A'.repeat(200000) + '\r\nEND:VCALENDAR';
const ask = (url, { origin = APP, key = env.RELAY_KEY, method = 'POST' } = {}) => relay.fetch(new Request('https://r.workers.dev/', { method, headers: { Origin: origin, Authorization: 'Bearer ' + key }, body: method === 'POST' ? JSON.stringify({ url }) : undefined }), env);
const web = { 'https://calendar.google.com/a.ics': () => new Response(ICS), 'https://p1.icloud.com/x': () => new Response(null, { status: 301, headers: { Location: 'https://calendar.google.com/a.ics' } }), 'https://bad.com/in': () => new Response(null, { status: 302, headers: { Location: 'http://10.0.0.1/' } }), 'https://site.com/': () => new Response('<html>'), 'https://gone.com/': () => new Response('', { status: 404 }), 'https://loop.com/': () => new Response(null, { status: 302, headers: { Location: 'https://loop.com/' } }) };
test('relay', async t => {
  t.mock.method(globalThis, 'fetch', async u => web[String(u)]?.() ?? assert.fail('unexpected ' + u));
  for (const u of ['https://calendar.google.com/a.ics', 'webcal://p1.icloud.com/x']) { const r = await ask(u); assert.equal(r.status, 200); assert.equal(await r.text(), ICS); assert.equal(r.headers.get('access-control-allow-origin'), APP) }
  assert.equal((await ask('https://calendar.google.com/a.ics', { key: 'x' })).status, 401); assert.equal((await ask('https://calendar.google.com/a.ics', { origin: 'https://evil.com' })).status, 403);
  assert.equal((await ask('', { method: 'OPTIONS' })).status, 204); assert.equal((await ask('', { method: 'GET' })).status, 405); assert.equal((await ask('')).status, 422);
  assert.equal((await ask('https://site.com/')).status, 422); for (const u of ['https://gone.com/', 'https://bad.com/in', 'https://loop.com/']) assert.equal((await ask(u)).status, 502);
  assert.equal((await relay.fetch(new Request('https://r/', { method: 'POST', headers: { Origin: APP, Authorization: 'Bearer ' }, body: '{}' }), {})).status, 401);
  for (const u of ['http://a.com/', 'https://10.0.0.1/', 'https://localhost/', 'https://a.com:8443/', 'https://u:p@a.com/', 'file:///x', '']) assert.equal(address(u), null);
});
