/* Encryption, the same method as MyDocMan: PBKDF2 (600,000 rounds) and AES-GCM, built into the browser.
   A "lock" is {key,salt,iter} plus the readable head of the file: {id,name,user}.
   The key can be used but not read out. The password itself is never stored. */
const APP = 'mythings', ITER = 600000, enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = buf => { const u = new Uint8Array(buf), p = []; for (let i = 0; i < u.length; i += 32768) p.push(String.fromCharCode.apply(null, u.subarray(i, i + 32768))); return btoa(p.join('')) };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aad = b => enc.encode(JSON.stringify(b.version === 1 ? [APP, 1, b.kdf.salt, b.kdf.iterations] : [APP, 2, b.kdf.salt, b.kdf.iterations, b.id, b.name, b.user])); // protects the readable part against changes
export async function makeLock(password, salt = b64(crypto.getRandomValues(new Uint8Array(16))), iter = ITER) {
  iter = Math.min(Number(iter), 1e7);
  const raw = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, salt, iter };
}
export async function seal(value, lock) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // a new one for every save
  const box = { app: APP, version: 2, id: lock.id, name: lock.name, user: lock.user, encrypted: true, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: lock.iter, salt: lock.salt }, cipher: { name: 'AES-GCM', iv: b64(iv) } };
  return { ...box, data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(box) }, lock.key, enc.encode(JSON.stringify(value)))) };
}
export function check(box) {
  if (box?.app !== APP || !box.encrypted || !box.kdf?.salt) throw Error('This is not a MyThings file.');
  if (box.version > 2) throw Error('This file was made by a newer version of MyThings.');
  return box.version === 1 ? { ...box, id: 'first', name: 'First file', user: '' } : box; // before 0.3 there was only one file, without a name
}
export async function open(box, lock) {
  box = check(box);
  try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.cipher.iv), additionalData: aad(box) }, lock.key, unb64(box.data)))) }
  catch { throw Error('User name or password is not correct.') }
}
export async function lockFor(password, box) { const { id, name, user, kdf } = check(box); return { ...await makeLock(password, kdf.salt, kdf.iterations), id, name, user } }
const plain = s => s.normalize('NFC').trim().toLowerCase();
export async function login(box, user, password) { // returns {lock,data}
  const lock = await lockFor(password, box), data = await open(box, lock);
  if (lock.user && plain(user) !== plain(lock.user)) throw Error('User name or password is not correct.');
  return { lock, data };
}
