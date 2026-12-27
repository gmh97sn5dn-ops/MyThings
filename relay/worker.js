/* MyThings calendar relay. Google and Apple do not let web pages read calendar links; this small program may.
   It stores and logs nothing: the app sends an address, the relay fetches that calendar and passes it on.
   Only someone who knows RELAY_KEY can use it, only from the app's own site, and only for calendars. */
const APP = 'https://gmh97sn5dn-ops.github.io';
const digest = s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
async function same(a, b) { const [x, y] = (await Promise.all([digest(a), digest(b)])).map(d => new Uint8Array(d)); let n = 0; for (let i = 0; i < x.length; i++) n |= x[i] ^ y[i]; return n === 0 }
export function address(text) { // only ordinary https addresses
  let u; try { u = new URL(String(text).trim().replace(/^webcals?:/i, 'https:')) } catch { return null }
  return u.protocol === 'https:' && !u.port && !u.username && /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) ? u : null;
}
export default {
  async fetch(req, env) {
    const head = { 'Access-Control-Allow-Origin': APP, Vary: 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, no = status => new Response(null, { status, headers: head });
    if (req.headers.get('Origin') !== APP) return no(403);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
    if (req.method !== 'POST') return no(405);
    if (!env.RELAY_KEY || env.RELAY_KEY.length < 20 || !await same(req.headers.get('Authorization') ?? '', 'Bearer ' + env.RELAY_KEY)) return no(401);
    let u; try { u = address((await req.json()).url) } catch { } if (!u) return no(422);
    try {
      let r; for (let i = 0; ; i++) { r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(25000) }); if (r.status < 300 || r.status > 399) break; u = i < 5 && address(new URL(r.headers.get('Location') ?? '', u)); if (!u) return no(502) }
      if (!r.ok || !r.body) return no(502);
      const reader = r.body.getReader(); let first = new Uint8Array(0);
      while (first.length < 64) { const { value, done } = await reader.read(); if (done) break; const b = new Uint8Array(first.length + value.length); b.set(first); b.set(value, first.length); first = b }
      if (!/^\uFEFF?\s*BEGIN:VCALENDAR/.test(new TextDecoder('utf-8', { ignoreBOM: true }).decode(first.slice(0, 64)))) { await reader.cancel(); return no(422) }
      const out = new ReadableStream({ start: c => c.enqueue(first), async pull(c) { const { value, done } = await reader.read(); if (done) c.close(); else c.enqueue(value) }, cancel: () => reader.cancel() });
      return new Response(out, { headers: { ...head, 'Content-Type': 'text/calendar; charset=utf-8' } });
    } catch { return no(502) }
  }
};
