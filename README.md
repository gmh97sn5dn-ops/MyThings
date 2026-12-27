# MyThings

A slim getting-things-done app for one person: inbox, diary, planned tasks and projects. It runs in the browser on Mac, iPad and iPhone, and offline once it has been opened.

**App:** https://gmh97sn5dn-ops.github.io/MyThings/

## Where your data is

- This repository holds only the app's code, never any tasks.
- Each file has a name, a user name and a password. Its tasks, notes, links, appointments and calendar addresses are encrypted with the password (PBKDF2 with 600,000 rounds, AES-GCM) before they are stored on the device or in the private repository `MyThings-data`. The file name and user name stay readable, so that you can choose a file. There is no way to reset the password.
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
| `relay/` | The calendar relay |

`ical.js` is [ical.js](https://github.com/kewisch/ical.js) 2.2.1, licence MPL-2.0.

## Calendar relay

Google and Apple do not let web pages read calendar links. `relay/` is a small Cloudflare Worker that fetches them for the app. It runs in your own Cloudflare account and stores no addresses and no appointments. It answers only with the right key, only to the app's own site, and only with calendars. The key and the addresses are in your encrypted file. The app's settings lead through the setup:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gmh97sn5dn-ops/MyThings/tree/main/relay)

## Releasing

Set the same version in `version.js` and `sw.js`. Tests: `node --test tests/*.test.mjs` and, with Playwright installed, `node tests/app.mjs`.
