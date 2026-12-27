// node tests/app.mjs   (needs Playwright; GitHub is simulated)
import { chromium } from 'playwright'; import http from 'node:http'; import { readFile, mkdir } from 'node:fs/promises'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto';
import { sealFor } from '../data-repo/calendars.mjs';
const SHOTS = process.env.SHOTS || '/tmp/shots'; await mkdir(SHOTS, { recursive: true });
const root = new URL('..', import.meta.url).pathname, types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = http.createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname; try { const b = await readFile(root + (p === '/' ? 'index.html' : p.slice(1))); r.writeHead(200, { 'content-type': types[p === '/' ? 'html' : p.split('.').pop()] || 'text/plain' }); r.end(b) } catch { r.writeHead(404); r.end() } }).listen(0);
await new Promise(r => srv.on('listening', r)); const URL0 = `http://localhost:${srv.address().port}/`;
const repo = new Map(), gists = new Map(); let fail = false, puts = 0; const sha = s => createHash('sha1').update(s).digest('hex');
const api = async route => {
  const q = route.request(), p = new URL(q.url()).pathname, m = q.method(), J = (o, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: o === null ? '' : JSON.stringify(o) });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (fail) return route.abort(); if (q.headers().authorization !== 'Bearer key') return J({}, 401); let x;
  if (p === '/repos/me/MyThings-data') return J({ private: true });
  if (p.endsWith('/git/trees/HEAD')) return J({ tree: [...repo].map(([path, t]) => ({ path, type: 'blob', sha: sha(t) })) });
  if (x = /\/git\/blobs\/(\w+)/.exec(p)) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: [...repo.values()].find(t => sha(t) === x[1]) });
  if (x = /\/contents\/(.+)/.exec(p)) { const b = q.postDataJSON(), old = repo.get(x[1]); if (old && b.sha !== sha(old)) return J({}, 409); repo.set(x[1], Buffer.from(b.content, 'base64').toString()); puts++; return J({}) }
  if (p === '/gists') { gists.set('g1', q.postDataJSON()); return J({ id: 'g1', owner: { login: 'me' } }, 201) }
  if (p === '/gists/g1') { if (m === 'DELETE') { gists.delete('g1'); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }) } gists.set('g1', q.postDataJSON()); return J({}) } J({}, 404);
};
const br = await chromium.launch(), errors = []; const NOW = new Date('2027-01-04T09:00:00+01:00');
async function device(opt) { const c = await br.newContext({ timezoneId: 'Europe/Berlin', locale: 'en-GB', serviceWorkers: 'block', ...opt }); await c.route('https://api.github.com/**', api); const p = await c.newPage(); await p.clock.install({ time: NOW }); p.on('pageerror', e => errors.push(e.stack)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) }); await p.goto(URL0); return p }
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` }), PASS = 'correct horse 1';
const wait = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)) } throw Error('timed out: ' + what) };
const row = (p, t) => p.locator('.row').filter({ has: p.getByRole('checkbox', { name: 'Select ' + t, exact: true }) });

const mac = await device({ viewport: { width: 1280, height: 800 } }); await shot(mac, 'welcome');
await mac.getByRole('button', { name: 'Start new' }).click(); await mac.fill('[name=p1]', 'short'); await mac.fill('[name=p2]', 'short'); await mac.getByRole('button', { name: 'Create' }).click(); await mac.getByText('Please use at least 10').waitFor();
await mac.fill('[name=p1]', PASS); await mac.fill('[name=p2]', PASS); await mac.getByRole('button', { name: 'Create' }).click();
const add = async (p, t) => { await p.getByLabel('New task').fill(t); await p.getByLabel('New task').press('Enter') };
for (const t of ['Renew the library card', 'Call the landlord', 'Pay the electricity bill', 'Collect receipts for the tax adviser']) await add(mac, t);
assert.equal(await mac.getByLabel('New task').evaluate(e => e === document.activeElement), true); assert.equal(await mac.locator('.row').count(), 4);
const sel = t => row(mac, t).locator('.t').click();
await sel('Pay the electricity bill'); await mac.getByLabel('Date').fill('2027-01-02'); await mac.getByLabel('Time', { exact: true }).fill('18:00'); assert.match(await row(mac, 'Pay the electricity bill').getAttribute('class'), /late/);
await sel('Call the landlord'); await mac.getByLabel('Urgent').check(); assert.match(await row(mac, 'Call the landlord').getAttribute('class'), /soon/); await mac.getByLabel('New tag').fill('phone'); await mac.getByLabel('New tag').press('Enter'); await mac.getByRole('button', { name: 'phone', pressed: true }).waitFor();
await sel('Renew the library card'); await mac.locator('#entry select').first().selectOption({ label: 'New project …' }); await mac.getByLabel('New project').fill('Town'); await mac.getByLabel('New project').press('Enter'); await wait(async () => await mac.locator('.row').count() === 3, 'moved to project');
// editing the title in the list keeps the focus and shows in the entry
await sel('Collect receipts for the tax adviser'); await mac.keyboard.press('End'); await mac.keyboard.type(' now'); assert.equal(await mac.locator('#entry .title').inputValue(), 'Collect receipts for the tax adviser now'); await mac.getByLabel('Notes').fill('Heating <b>bill</b>');
await mac.getByRole('button', { name: 'Add Drive or iCloud link' }).click(); await mac.fill('[name=url]', 'http://bad'); await mac.fill('[name=name]', 'Receipts'); await mac.locator('dialog').getByRole('button', { name: 'Add' }).click(); await mac.getByText('starts with https').waitFor(); await mac.fill('[name=url]', 'https://drive.google.com/file/d/1'); await mac.locator('dialog').getByRole('button', { name: 'Add' }).click(); await mac.getByRole('link', { name: 'Receipts (Drive)' }).waitFor();
// nothing readable is stored
const stored = await mac.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('mythings'); q.onsuccess = () => r(q.result) }); const s = d.transaction('kv').objectStore('kv'); return JSON.stringify(await new Promise(r => { const q = s.getAll(); q.onsuccess = () => r(q.result) })) }); assert.ok(!/receipts|landlord/i.test(stored)); assert.equal(await mac.evaluate(() => document.cookie), '');
// reopening within the hour, then locked after it
await mac.reload(); await mac.getByRole('heading', { name: 'Inbox' }).waitFor();
// connect
await mac.getByRole('button', { name: 'Settings' }).click(); await shot(mac, 'settings-off'); await mac.fill('[name=repo]', 'https://github.com/me/MyThings-data'); await mac.fill('[name=token]', 'wrong'); await mac.locator('dialog').getByRole('button', { name: 'Connect' }).click(); await mac.getByText('does not accept').waitFor(); await mac.fill('[name=token]', 'key'); await mac.locator('dialog').getByRole('button', { name: 'Connect' }).click(); await mac.getByText('Synced at').waitFor();
assert.ok(repo.has('data.json') && !/receipts/i.test(repo.get('data.json')));
// appointments, as the job would write them
const pub = JSON.parse(repo.get('public-key.json')); assert.equal(pub.tz, 'Europe/Berlin'); assert.ok(!pub.pub.d);
const cal = async start => repo.set('calendars/CAL_FAMILY.json', JSON.stringify({ mark: start, ...await sealFor(pub.pub, { name: 'Family', events: [{ id: 'tax', title: 'Meeting with the tax adviser', start, end: start, allDay: false }, { id: 'den', title: 'Dentist', start: '2027-01-04T14:30:00.000Z', end: '2027-01-04T15:00:00.000Z', allDay: false }] }) }));
await cal('2027-01-06T09:00:00.000Z'); await mac.getByRole('button', { name: 'Sync now' }).click(); await mac.getByText('Family (2 appointments)').waitFor(); await mac.getByRole('button', { name: 'Create address' }).click(); await mac.getByText('gist.githubusercontent.com/me/g1').waitFor(); await shot(mac, 'settings-on'); await mac.getByRole('button', { name: 'Close' }).click();
await sel('Collect receipts for the tax adviser now'); await mac.getByLabel('Linked appointment').selectOption('tax'); await mac.locator('#entry b', { hasText: 'Tomorrow 10:00' }).waitFor(); await shot(mac, 'mac-inbox');
await cal('2027-01-07T09:00:00.000Z'); await mac.clock.runFor(3000); await mac.locator('#entry b', { hasText: 'Wed 6 Jan 10:00' }).waitFor(); await mac.clock.runFor(3000);
await wait(() => /20270106T090000Z/.test(gists.get('g1').files['mythings.ics'].content), 'calendar link'); const ics = gists.get('g1').files['mythings.ics'].content; assert.ok(!/Heating|drive|phone|Town/.test(ics)); assert.match(ics, /SUMMARY:Collect receipts for the tax…/);
await mac.getByRole('button', { name: 'Diary' }).click(); await mac.getByText('Dentist', { exact: true }).waitFor(); await shot(mac, 'mac-diary');
// second device
const ph = await device({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await ph.getByRole('button', { name: 'I already use it' }).click(); await ph.fill('[name=repo]', 'me/MyThings-data'); await ph.fill('[name=token]', 'key'); await ph.fill('[name=p1]', 'wrong wrong wrong'); await ph.getByRole('button', { name: 'Connect' }).click(); await ph.getByText('does not open').waitFor(); await ph.fill('[name=p1]', PASS); await ph.getByRole('button', { name: 'Connect' }).click(); await ph.locator('.row').first().waitFor(); assert.equal(await ph.locator('.row').count(), 3); await shot(ph, 'phone-list');
await wait(async () => { await ph.clock.runFor(1000); return ph.evaluate(() => document.querySelector('nav').textContent.includes('Sync problem') === false) }, 'phone sync');
await ph.getByRole('button', { name: 'Call the landlord' }).filter({ hasText: 'Urgent' }).click(); await shot(ph, 'phone-entry'); await ph.locator('#entry .title').fill('Call the landlord today'); await ph.getByRole('button', { name: 'Back to the list' }).click(); await ph.getByRole('button', { name: 'Open menu' }).click(); await ph.waitForTimeout(100); await shot(ph, 'phone-menu'); await ph.locator('nav').getByText('Projects').click(); await ph.getByRole('heading', { name: 'Town' }).waitFor(); assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth), 390);
await ph.clock.runFor(4000); await wait(() => ph.evaluate(() => true), ''); await ph.waitForTimeout(800);
await mac.getByRole('button', { name: 'Inbox' }).click(); await mac.evaluate(() => dispatchEvent(new Event('online'))); await row(mac, 'Call the landlord today').waitFor();
// both change the same task while apart
fail = true; await sel('Call the landlord today'); await mac.locator('#entry .title').fill('From the Mac'); await mac.clock.runFor(4000); await mac.getByText('Sync problem').waitFor();
await ph.getByRole('button', { name: 'Open menu' }).click(); await ph.locator('nav').getByText('Inbox').click(); await ph.locator('.open', { hasText: 'Call the landlord today' }).click(); await ph.locator('#entry .title').fill('From the phone'); await ph.getByRole('button', { name: 'Back to the list' }).click(); await ph.waitForTimeout(300); fail = false;
await mac.locator('#entry .title').blur(); await mac.evaluate(() => dispatchEvent(new Event('online'))); await mac.waitForTimeout(700); await ph.evaluate(() => dispatchEvent(new Event('online'))); await ph.waitForTimeout(900); await mac.evaluate(() => dispatchEvent(new Event('online'))); await mac.waitForTimeout(900); await mac.clock.runFor(1000);
await mac.locator('.row .t').nth(0).click(); const all = await mac.locator('.row .t').evaluateAll(l => l.map(e => e.value)), won = all.find(t => t.startsWith('From')); assert.ok(won, all.join()); await sel(won); await mac.getByText('Two devices changed this task').waitFor(); await shot(mac, 'conflict'); await mac.getByRole('button', { name: 'Use the other one' }).click(); await row(mac, won === 'From the Mac' ? 'From the phone' : 'From the Mac').waitFor();
// several at once, undo
await row(mac, 'Pay the electricity bill').getByRole('checkbox').check(); await shot(mac, 'bulk'); await mac.locator('.bulk').getByRole('button', { name: 'Delete' }).click(); assert.equal(await mac.locator('.row').count(), 2); await mac.locator('#toast').getByRole('button', { name: 'Undo' }).click(); assert.equal(await mac.locator('.row').count(), 3);
await mac.getByRole('button', { name: 'Mark done: Pay the electricity bill' }).click(); await mac.locator('nav').getByRole('button', { name: 'Done' }).click(); assert.equal(await mac.locator('.row').count(), 1);
// new passphrase
await mac.getByRole('button', { name: 'Settings' }).click(); await mac.getByRole('button', { name: 'Change passphrase' }).click(); await mac.fill('[name=p0]', PASS); await mac.fill('[name=p1]', 'another long one'); await mac.fill('[name=p2]', 'another long one'); await mac.getByRole('button', { name: 'Change', exact: true }).click(); await mac.getByText('Passphrase changed.').waitFor();
await ph.evaluate(() => dispatchEvent(new Event('online'))); await ph.waitForTimeout(700); await ph.getByRole('button', { name: 'Open menu' }).click(); await ph.getByText('Sync problem').click(); await ph.fill('[name=p1]', 'another long one'); await ph.getByRole('button', { name: 'Continue with it' }).click(); await ph.getByText('Synced at').waitFor(); await shot(ph, 'phone-settings');
// lock
await mac.clock.fastForward(61 * 60000); await mac.getByRole('button', { name: 'Unlock' }).waitFor(); assert.ok(!(await mac.content()).includes('landlord')); await mac.reload(); await mac.fill('[name=p1]', PASS); await mac.getByRole('button', { name: 'Unlock' }).click(); await mac.getByText('does not open').waitFor(); await mac.fill('[name=p1]', 'another long one'); await mac.getByRole('button', { name: 'Unlock' }).click(); await mac.getByRole('heading', { name: 'Inbox' }).waitFor(); assert.equal(await mac.locator('.row').count(), 2);
await mac.setViewportSize({ width: 1024, height: 768 }); await mac.getByRole('button', { name: 'Projects' }).click(); await shot(mac, 'ipad'); assert.equal(await mac.evaluate(() => document.documentElement.scrollWidth), 1024);
assert.deepEqual(errors, []); console.log('all browser checks passed'); await br.close(); srv.close();
