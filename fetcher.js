/* Reads calendar links through a job in your private repository, because Google and Apple do not let web pages do it.
   calendars/MYTHINGS_<file>.request.json   the calendar addresses; saving it starts the job
   calendars/MYTHINGS_<file>.json           the answer
   Both are encrypted with a random key. It is kept in your encrypted file and as a secret of the repository, which only the job can read. */
import { gh, why, put, list, blob } from './github.js'; import { b64, unb64 } from './crypto.js'; import { uid } from './model.js';
export const VERSION = 1; // raise it when calendar-job.mjs or the workflow below changes
const WORKFLOW = '.github/workflows/mythings-calendars.yml', enc = new TextEncoder();
const nameOf = id => 'MYTHINGS_' + id.toUpperCase().replace(/[^0-9A-Z]/g, '_'); // also the name of the secret
const requestOf = id => `calendars/${nameOf(id)}.request.json`, answerOf = id => `calendars/${nameOf(id)}.json`;
export const paths = id => [requestOf(id), answerOf(id)];
const pause = ms => new Promise(r => setTimeout(r, ms));

/* The commit message of a request is the name of its secret, so the job gets only the key that it needs */
export const workflow = job => `# Installed by MyThings. It reads your calendars when the app asks for it.
name: Read calendars
on:
  push:
    paths: ['calendars/*.request.json']
permissions:
  contents: write
jobs:
  read:
    if: startsWith(github.event.head_commit.message, 'MYTHINGS_')
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Read calendars
        env:
          NAME: \${{ github.event.head_commit.message }}
          KEY: \${{ secrets[github.event.head_commit.message] }}
          TOKEN: \${{ github.token }}
        run: |
          node --input-type=module - <<'END_OF_JOB'
${job.trimEnd().split('\n').map(l => l && '          ' + l).join('\n')}
          END_OF_JOB
`;
const needs = (e, permission) => Error([403, 404].includes(e.status) ? `The access key needs the permission "${permission}: Read and write".` : why(e));
async function save(conf, path, text, message) { // again if another device saved something at the same moment
  for (let i = 0; ; i++) try { return (await put(conf, path, text, (await list(conf)).get(path), message)).content.sha } catch (e) { if (![409, 422].includes(e.status) || i > 3) throw e; await pause(300 * (i + 1)) }
}
export async function installJob(conf) {
  const r = await fetch('calendar-job.mjs'); if (!r.ok) throw Error('The calendar job could not be loaded. Please try again.'); const text = workflow(await r.text());
  try { const sha = (await list(conf)).get(WORKFLOW); if (sha && await gh(conf, `/repos/${conf.repo}/git/blobs/${sha}`, { raw: true }) === text) return } catch (e) { throw Error(why(e)) }
  try { await save(conf, WORKFLOW, text, 'Install the calendar job') } catch (e) { throw needs(e, 'Workflows') }
}
export async function install(conf, id) { // returns the new key
  const { sealedBox } = await import('./nacl.js'), key = b64(crypto.getRandomValues(new Uint8Array(32))), secrets = `/repos/${conf.repo}/actions/secrets/`;
  try { const theirs = await gh(conf, secrets + 'public-key'); await gh(conf, secrets + nameOf(id), { method: 'PUT', body: { encrypted_value: b64(sealedBox(enc.encode(key), unb64(theirs.key))), key_id: theirs.key_id } }) } catch (e) { throw needs(e, 'Secrets') }
  await installJob(conf); return key;
}
export async function dropSecret(conf, id) { try { await gh(conf, `/repos/${conf.repo}/actions/secrets/${nameOf(id)}`, { method: 'DELETE' }) } catch { } } // without its file the key opens nothing

const gcm = (iv, kind, id) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(kind + ' ' + nameOf(id)) });
/* calendars = [{id, url, mark}]. Returns {<id>: {text, mark} | {same} | {error}}, or null if another device asked after us or the file was locked */
export async function ask(conf, id, secret, calendars, open) {
  const key = await crypto.subtle.importKey('raw', unb64(secret), 'AES-GCM', false, ['encrypt', 'decrypt']), me = uid(), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(gcm(iv, 'request', id), key, enc.encode(JSON.stringify({ id: me, calendars }))); let mine;
  try { mine = await save(conf, requestOf(id), JSON.stringify({ iv: b64(iv), data: b64(data) }), nameOf(id)) } catch (e) { throw Error(why(e)) }
  const until = Date.now() + 5 * 60000; let seen;
  for (let last = false; !last;) {
    await pause(4000); if (!open()) return null; last = Date.now() > until;
    try {
      const files = await list(conf), sha = files.get(answerOf(id));
      if (sha && sha !== seen) { const a = await blob(conf, sha), r = await read(a, key, id); seen = sha; if (r?.id === me) return r.results }
      if (files.get(requestOf(id)) !== mine) return null;
    } catch (e) { if (e.status) throw Error(why(e)) } // no connection for a moment: try again
  }
  throw Error('GitHub did not read the calendars. Look under "Actions" in your private repository for the reason.');
}
async function read(a, key, id) {
  try { const zipped = await crypto.subtle.decrypt(gcm(unb64(a.iv), 'answer', id), key, unb64(a.data)); return await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).json() } catch { return null } // from an earlier key
}
