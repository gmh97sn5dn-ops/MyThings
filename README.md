# MyThings

A slim getting-things-done app for one person: inbox, today, diary, planned tasks, projects, funnels and a search. It runs in the browser on Mac, iPad and iPhone, and offline once it has been opened.

**App:** https://gmh97sn5dn-ops.github.io/MyThings/

## Where your data is

- This repository holds only the app's code, never any tasks.
- Each file has a name, a user name and a password. Its tasks, notes, links, appointments and calendar addresses are encrypted with the password (PBKDF2 with 600,000 rounds, AES-GCM) before they are stored on the device or in the private repository `MyThings-data`. The file name and user name stay readable, so that you can choose a file. There is no way to reset the password.
- Files stay in Google Drive or iCloud. Only their links are stored.
- The optional calendar link is **not** encrypted. It is a secret gist with shortened titles and times. Anyone who has its address can read it, including earlier versions. To-dos that belong to a company in a funnel are left out.

## Files

| File | Purpose |
|---|---|
| `model.js` | The data and all rules: due times, views, merging, calendar file |
| `crypto.js` | Encryption |
| `vault.js`, `store.js` | Saving and locking on the device |
| `github.js`, `sync.js` | GitHub sync, appointments, calendar link |
| `app.js`, `style.css`, `theme.js` | The screen, dark or light |
| `import.js` | Reading tasks pasted from another app |
| `receive.js` | Taking tasks from MyDocMan when it opens MyThings |
| `crm.js`, `funnel.js` | Funnels: companies, their next steps, interactions and shared documents |
| `sw.js` | Offline use and updates |
| `appointments.js`, `ical.js` | Reading calendar files |
| `series.js` | Recognising repeated appointments, which share notes and to-dos |
| `fetcher.js`, `calendar-job.mjs`, `nacl.js` | Reading calendar links through the private repository |

`ical.js` is [ical.js](https://github.com/kewisch/ical.js) 2.2.1, licence MPL-2.0. `nacl.js` is [TweetNaCl.js](https://github.com/dchest/tweetnacl-js) 1.0.3 (public domain) with BLAKE2b from [blakejs](https://github.com/dcposch/blakejs) 1.2.1 (MIT).

## Reading calendars

Google and Apple do not let web pages read calendar links, so your private repository does it. The app installs a small job there (`calendar-job.mjs`, as a GitHub Actions workflow) and a random key as a repository secret. When you refresh, and once an hour while the app is open, this happens:

1. The app saves the calendar addresses in `calendars/`, encrypted with that key. This starts the job.
2. The job decrypts them, reads the calendars, keeps only titles, times, places and notes, and saves the answer encrypted. It prints nothing about them.
3. The app decrypts the answer and shows the appointments.

Your own title, notes and to-dos for an appointment stay in your MyThings file. They survive a refresh. Time and place always come from the calendar, and the calendar itself is never changed.

While the job runs, GitHub's machine handles the addresses and appointments unencrypted. The access key needs these repository permissions: Contents, Secrets and Workflows (read and write). Each run counts against the free Actions minutes of the account.

If you change `calendar-job.mjs`, raise `VERSION` in `fetcher.js`. The app then updates the job in the private repository.

## Releasing

Set the same version in `version.js` and `sw.js`. Tests: `node --test tests/*.test.mjs` and, with Playwright installed, `node tests/app.mjs`.
