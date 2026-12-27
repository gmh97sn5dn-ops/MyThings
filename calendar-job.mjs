/* Reads your calendars. MyThings installs this in your private repository, where GitHub runs it after each request.
   Request and answer are encrypted with a key that only your MyThings file and the repository's secret have.
   Nothing about a calendar is printed, because GitHub keeps the logs. */
const { NAME, KEY, TOKEN, GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_REF_NAME } = process.env, enc = new TextEncoder(), b64 = u => Buffer.from(u).toString('base64');
const stop = text => { console.log(text); process.exit(1) };
if (!/^MYTHINGS_[0-9A-Z_]+$/.test(NAME ?? '')) stop('This is not a request from MyThings.');
if (!KEY) stop('The key is missing. Set up the calendars in MyThings again.');
const gh = async (path, body) => {
  const r = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/contents/${path}` + (body ? '' : '?ref=' + encodeURIComponent(GITHUB_REF_NAME)), { method: body ? 'PUT' : 'GET', headers: { Authorization: 'Bearer ' + TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body: body && JSON.stringify({ ...body, branch: GITHUB_REF_NAME }) });
  return { status: r.status, ...(r.ok ? await r.json() : {}) };
};
const key = await crypto.subtle.importKey('raw', Buffer.from(KEY, 'base64'), 'AES-GCM', false, ['encrypt', 'decrypt']);
const gcm = (iv, kind) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(kind + ' ' + NAME) });

const DAY = 864e5, day = n => new Date(Date.now() + n * DAY).toISOString().slice(0, 10).replace(/-/g, '');
/* Keeps only what MyThings shows: titles, times, places and notes, without past appointments, guests and alarms */
const WANTED = /^(UID|SUMMARY|LOCATION|DESCRIPTION|STATUS|DTSTART|DTEND|DURATION|RRULE|RDATE|EXDATE|RECURRENCE-ID)[;:]/i;
function slim(text) {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0'], oldest = day(-10), inside = []; let part;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const [, step, name] = /^(BEGIN|END):(\S+)/i.exec(line)?.map(s => s.toUpperCase()) ?? [];
    if (step === 'BEGIN') { inside.push(name); if (inside.length === 2) part = [] }
    if (inside[1] === 'VTIMEZONE' || (inside[1] === 'VEVENT' && inside.length === 2 && (step || WANTED.test(line)))) part.push(line);
    if (step !== 'END') continue;
    if (inside.length === 2 && part.length) {
      const find = k => part.find(l => new RegExp(`^${k}[;:]`, 'i').test(l)), last = /:(\d{8})/.exec(find('DTEND') ?? find('DTSTART'))?.[1];
      if (name === 'VTIMEZONE' || find('RRULE') || find('RDATE') || find('RECURRENCE-ID') || find('DURATION') || !(last < oldest)) out.push(...part);
    }
    inside.pop();
  }
  return [...out, 'END:VCALENDAR', ''].join('\r\n');
}
async function read({ url, mark }) {
  let r; try { r = await fetch(url, { signal: AbortSignal.timeout(60000) }) } catch { return { error: 'does not answer' } }
  if (!r.ok || !r.url.startsWith('https:')) return { error: 'does not answer' };
  let text; try { text = (await r.text()).replace(/^\uFEFF/, '') } catch { return { error: 'does not answer' } }
  if (!/^\s*BEGIN:VCALENDAR/i.test(text)) return { error: 'not a calendar' };
  text = slim(text); const now = b64(await crypto.subtle.digest('SHA-256', enc.encode(day(0) + text))); // sent again at least once a day, because the days shown move on
  return now === mark ? { same: true } : { text, mark: now };
}

const box = await gh(`calendars/${NAME}.request.json`); if (!box.content) stop('There is no request.');
let ask; try { const { iv, data } = JSON.parse(Buffer.from(box.content, 'base64')); ask = JSON.parse(Buffer.from(await crypto.subtle.decrypt(gcm(Buffer.from(iv, 'base64'), 'request'), key, Buffer.from(data, 'base64')))) } catch { stop('The request does not fit the key. Set up the calendars in MyThings again.') }
const results = Object.fromEntries(await Promise.all(ask.calendars.map(async c => [c.id, await read(c)])));
const zipped = await new Response(new Blob([JSON.stringify({ id: ask.id, results })]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(), iv = crypto.getRandomValues(new Uint8Array(12));
const content = b64(JSON.stringify({ iv: b64(iv), data: b64(await crypto.subtle.encrypt(gcm(iv, 'answer'), key, zipped)) })), file = `calendars/${NAME}.json`;
for (let i = 0; ; i++) { // again if a device saved something at the same moment
  const r = await gh(file, { message: 'Calendars read', content, sha: (await gh(file)).sha });
  if (r.status < 300) break; if (i > 5) stop('The answer could not be saved: ' + r.status); await new Promise(r => setTimeout(r, 1000 + 1000 * i));
}
console.log('Done.');
