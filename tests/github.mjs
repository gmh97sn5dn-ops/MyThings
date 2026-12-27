/* A small stand-in for GitHub: a repository with secrets, which runs the installed calendar job like GitHub Actions does */
import http from 'node:http'; import { spawn } from 'node:child_process'; import { createHash } from 'node:crypto'; import { nacl, hash } from '../nacl.js';
const sha = s => createHash('sha1').update(s).digest('hex');
export function simulate() {
  const repo = new Map(), secrets = new Map(), web = new Map(), logs = [], pair = nacl.box.keyPair(), me = { repo, secrets, web, logs, sha, allowed: true, runs: 0 };
  const open = b => { const u = Buffer.from(b, 'base64'), pk = u.subarray(0, 32), m = nacl.box.open(new Uint8Array(u.subarray(32)), hash(Buffer.concat([pk, pair.publicKey]), 24), new Uint8Array(pk), pair.secretKey); if (!m) throw Error('bad sealed box'); return Buffer.from(m).toString() };
  me.contents = (method, path, b) => { // [status, body]
    const old = repo.get(path); if (method === 'GET') return old === undefined ? [404, {}] : [200, { sha: sha(old), content: Buffer.from(old).toString('base64').replace(/.{60}/g, '$&\n') }];
    if ((old !== undefined && b.sha !== sha(old)) || (old === undefined && (b.sha || method === 'DELETE'))) return [409, {}];
    if (method === 'DELETE') { repo.delete(path); return [200, {}] }
    const text = Buffer.from(b.content, 'base64').toString(); repo.set(path, text); if (/^calendars\/.*\.request\.json$/.test(path)) me.done = run(b.message); return [200, { content: { sha: sha(text) } }];
  };
  me.secret = (method, name, b) => { if (!me.allowed) return [403, {}]; if (name === 'public-key') return [200, { key: Buffer.from(pair.publicKey).toString('base64'), key_id: '1' }]; if (method === 'DELETE') secrets.delete(name); else secrets.set(name, open(b.encrypted_value)); return [201, null] };
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), send = (s, b) => { r.writeHead(s); r.end(b) };
    if (u.pathname === '/web') { const t = web.get(u.searchParams.get('u')); return send(t === undefined ? 404 : 200, t) }
    let b = ''; for await (const x of q) b += x; const path = u.pathname.split('/contents/')[1]; if (q.headers.authorization !== 'Bearer job') return send(401);
    const [s, o] = me.contents(q.method, path, b && JSON.parse(b)); send(s, JSON.stringify(o));
  });
  me.start = () => new Promise(r => srv.listen(0, r)); me.stop = () => srv.close();
  const mock = 'data:text/javascript,' + encodeURIComponent("const f=globalThis.fetch;globalThis.fetch=async(u,o)=>{if(!String(u).startsWith('https:'))return f(u,o);const r=await f(process.env.GITHUB_API_URL+'/web?u='+encodeURIComponent(u));Object.defineProperty(r,'url',{value:String(u)});return r}");
  function run(message) {
    const file = [...repo].find(([p]) => p.startsWith('.github/workflows/'))?.[1]; if (!file || !message.startsWith('MYTHINGS_')) return;
    const script = file.split('run: |\n')[1].split('\n').map(l => l.slice(10)).join('\n'); me.runs++;
    return new Promise(done => { const p = spawn('bash', ['-e', '-c', script], { env: { PATH: process.env.PATH, NODE_OPTIONS: '--import ' + mock, NAME: message, KEY: secrets.get(message) ?? '', TOKEN: 'job', GITHUB_API_URL: `http://localhost:${srv.address().port}`, GITHUB_REPOSITORY: 'me/MyThings-data', GITHUB_REF_NAME: 'main' } }); let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); p.on('close', code => { logs.push(log); done(code) }) });
  }
  return me;
}
