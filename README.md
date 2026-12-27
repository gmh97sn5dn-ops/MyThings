# MyThings

A slim getting-things-done app for one person: inbox, diary, planned tasks and projects. It runs in the browser on Mac, iPad and iPhone, and offline once it has been opened.

**App:** https://gmh97sn5dn-ops.github.io/MyThings/

## Where your data is

- This repository holds only the app's code, never any tasks.
- Tasks, notes and links are encrypted with your passphrase (PBKDF2 with 600,000 rounds, AES-GCM) before they are stored on the device or in the private repository `MyThings-data`. There is no way to reset the passphrase.
- Files stay in Google Drive or iCloud. Only their links are stored.
- The optional calendar link is **not** encrypted. It is a secret gist with shortened titles and times. Anyone who has its address can read it, including earlier versions.

## Files

| File | Purpose |
|---|---|
| `model.js` | The data and all rules: due times, views, merging, calendar file |
| `crypto.js` | Encryption |
| `vault.js`, `store.js` | Saving and locking on the device |
| `sync.js` | GitHub sync, appointments, calendar link |
| `app.js`, `style.css` | The screen |
| `sw.js` | Offline use and updates |
| `appointments.js`, `ical.js` | Reading calendar files |

Google does not allow web pages to read its calendar links, so an Apple shortcut on your own device fetches them and copies them for MyThings. The addresses stay in that shortcut. The steps are in the app's settings. `ical.js` is [ical.js](https://github.com/kewisch/ical.js) 2.2.1, licence MPL-2.0.

## Releasing

Set the same version in `version.js` and `sw.js`. Tests: `node --test tests/model.test.mjs` and, with Playwright installed, `node tests/app.mjs`.
