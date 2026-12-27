/* Encryption, the same method as MyDocMan: PBKDF2 (600,000 rounds) and AES-GCM, built into the browser.
   A "lock" is {key,salt,iter}. The key can be used but not read out. The passphrase itself is never stored. */
const APP = 'mythings', ITER = 600000, enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = buf => { const u = new Uint8Array(buf), p = []; for (let i = 0; i < u.length; i += 32768) p.push(String.fromCharCode.apply(null, u.subarray(i, i + 32768))); return btoa(p.join('')) };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aad = (salt, iter) => enc.encode(JSON.stringify([APP, 1, salt, iter]));
export async function makeLock(passphrase, salt = b64(crypto.getRandomValues(new Uint8Array(16))), iter = ITER) {
  iter = Math.min(Number(iter), 1e7);
  const raw = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, salt, iter };
}
export async function seal(value, lock) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // a new one for every save
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(lock.salt, lock.iter) }, lock.key, enc.encode(JSON.stringify(value)));
  return { app: APP, version: 1, encrypted: true, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: lock.iter, salt: lock.salt }, cipher: { name: 'AES-GCM', iv: b64(iv) }, data: b64(data) };
}
export function check(box) {
  if (box?.app !== APP || !box.encrypted || !box.kdf?.salt) throw Error('This is not a MyThings file.');
  if (box.version > 1) throw Error('This file was made by a newer version of MyThings.');
  return box;
}
export async function open(box, lock) {
  check(box);
  try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.cipher.iv), additionalData: aad(box.kdf.salt, box.kdf.iterations) }, lock.key, unb64(box.data)))) }
  catch { throw Error('That passphrase does not open your tasks.') }
}
export const lockFor = (passphrase, box) => makeLock(passphrase, check(box).kdf.salt, box.kdf.iterations);

/* Appointments: the calendar job may only lock them, with the public key. The private key is inside your encrypted data. */
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
export async function newPair() {
  const p = await crypto.subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  return { pub: await crypto.subtle.exportKey('jwk', p.publicKey), priv: await crypto.subtle.exportKey('jwk', p.privateKey) };
}
export async function openCalendar(box, priv) {
  const rsa = await crypto.subtle.importKey('jwk', priv, RSA, false, ['decrypt']);
  const raw = await crypto.subtle.decrypt(RSA, rsa, unb64(box.key)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data))));
}
