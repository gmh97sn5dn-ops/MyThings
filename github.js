/* Talking to GitHub. "conf" = {repo, token} */
import { b64 } from './crypto.js';
export async function gh(conf, path, { method = 'GET', body, raw } = {}) {
  const r = await fetch('https://api.github.com' + path, { method, cache: 'no-store', signal: AbortSignal.timeout(60000), headers: { Authorization: 'Bearer ' + conf.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw Object.assign(Error('GitHub answered ' + r.status), { status: r.status });
  const text = await r.text(); return raw ? text : text ? JSON.parse(text) : null;
}
export const why = e => ({ 401: 'GitHub does not accept this access key. It may have expired.', 403: 'The access key is not allowed to do this. It needs "Contents: Read and write".', 404: 'Repository not found, or the access key does not cover it.' })[e.status] || (e.status || !(e instanceof TypeError || /Abort|Timeout/.test(e.name)) ? e.message : 'No connection to GitHub right now.');
export const put = (conf, path, text, sha, message) => gh(conf, `/repos/${conf.repo}/contents/${path}`, { method: 'PUT', body: { message, content: b64(new TextEncoder().encode(text)), sha } });
export const list = async conf => { try { return new Map((await gh(conf, `/repos/${conf.repo}/git/trees/HEAD?recursive=1`)).tree.filter(x => x.type === 'blob').map(x => [x.path, x.sha])) } catch (e) { if (e.status === 409) return new Map(); throw e } }; // 409: still empty
export const blob = async (conf, sha) => JSON.parse(await gh(conf, `/repos/${conf.repo}/git/blobs/${sha}`, { raw: true }));
