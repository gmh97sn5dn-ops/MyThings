import * as vault from './vault.js'; import * as kv from './store.js'; import * as cloud from './sync.js'; import * as m from './model.js'; import { check } from './crypto.js'; import { calendarName } from './appointments.js'; import { readTasks, isJson } from './import.js'; import * as handover from './receive.js'; import { shares, repeatKey } from './series.js'; import * as crm from './crm.js'; import * as funnel from './funnel.js'; import { VERSION } from './version.js';
const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg'), narrow = matchMedia('(max-width:700px)');
function h(tag, a = {}, ...kids) { // text is always inserted as text, never as HTML
  const e = document.createElement(tag);
  for (const [k, x] of Object.entries(a)) if (x == null || x === false) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), x); else if (k === 'value' || k === 'checked') e[k] = x; else e.setAttribute(k, x === true ? '' : x);
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); if (tag === 'select' && a.value != null) e.value = a.value; return e;
}
const ICON = { inbox: 'M3 13l3-9h12l3 9v7H3zM3 13h5l1.500 3h5L16 13h5', today: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800', diary: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4', planned: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 3', projects: 'M3 6h7l2 3h9v10H3z', funnels: 'M3 5h18l-7 8v6l-4 2v-8z', next: 'M9 5l7 7-7 7', done: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8 12l3 3 5-6', search: 'M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 1 0 0-13M15.300 15.300L20 20', back: 'M15 5l-7 7 7 7', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H8', lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 5v4h4V5zM7 15v4h4v-4z', menu: 'M4 7h16M4 12h16M4 17h16', todos: 'M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M12 6.500h8M12 12.500h8M12 18.500h8', note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.500 9h7M8.500 13h3', paste: 'M9 5H6v15h12V5h-3M9 3h6v4H9zM9 12h6M9 16h4', refresh: 'M19 12a7 7 0 1 1-2-4.900M19 4v4h-4', clip: 'M19 11l-7.500 7.500a4 4 0 0 1-6-6L13 5a3 3 0 0 1 4 4l-7 7', link: 'M4 5h16v15H4zM4 10h16M9 15h6' };
function icon(name, size = 26) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[name]); s.append(p); return s }
const btn = (text, onclick, cls = '', type = 'button') => h('button', { type, class: 'btn ' + cls, onclick }, text);
let toastTimer; function toast(text, action, run) { clearTimeout(toastTimer); const box = $('#toast'); try { box.hidePopover(); box.showPopover() } catch { } // above an open dialog
  $('#toast').replaceChildren(text, ...(action ? [h('button', { type: 'button', onclick: () => { $('#toast').replaceChildren(); run() } }, action)] : [])); toastTimer = setTimeout(() => $('#toast').replaceChildren(), action ? 8000 : 4000) }
const OWNER = /^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1];
const VIEWS = { inbox: 'Inbox', today: 'Today', diary: 'Diary', planned: 'Planned', projects: 'Projects', funnels: 'Funnels', done: 'Done', search: 'Search' };
const ui = { ...funnel.start, q: '', view: 'inbox', sel: null, open: false, menu: false, picked: new Set(), tag: '', draft: '', newProject: false, ev: null, from: null, far: false, todo: null };

/* ---------- choosing a file, login ---------- */
const gate = (...kids) => { if (dlg.open) dlg.close(); app.replaceChildren(h('div', { class: 'gate' }, ...kids)); knock() };
function knock() { const n = handover.count(), box = $('.gate'); if (!n || !box) return; $('#waiting')?.remove(); box.append(h('p', { id: 'waiting', role: 'status' }, `${n === 1 ? '1 task' : n + ' tasks'} from MyDocMan ${n === 1 ? 'is' : 'are'} waiting. Open your file to add ${n === 1 ? 'it' : 'them'}.`)) }
const field = (label, a) => h('label', { class: 'f' }, label, h('input', { class: 'field', required: true, ...a }));
const pass = (label, name, auto) => field(label, { type: 'password', name, autocomplete: auto });
const userField = (value, a) => field('User name', { type: 'text', name: 'username', autocomplete: 'username', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value, ...a });
const show = () => h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: e => { for (const i of e.target.form.querySelectorAll('[autocomplete$=password]')) i.type = e.target.checked ? 'text' : 'password' } }), 'Show password');
const keepBox = () => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'keep', checked: true }), 'Stay logged in for 1 hour');
function form(kids, submit, text, cls = '') { // runs submit once at a time and shows what went wrong
  const err = h('div', { class: 'err', role: 'alert', hidden: true }), go = btn(text, null, cls || 'dark', 'submit');
  const f = h('form', { onsubmit: async e => { e.preventDefault(); if (go.disabled) return; go.disabled = true; err.hidden = true; try { await submit(Object.fromEntries(new FormData(f)), f) } catch (x) { err.textContent = x.message; err.hidden = false } finally { go.disabled = false } } }, kids, err, go);
  return f;
}
const twoPass = x => { if ([...x.p1].length < 10) throw Error('Please use at least 10 characters.'); if (x.p1 !== x.p2) throw Error('The two passwords are not the same.') };
const back = to => btn('Back', to, 'plain');
const repoFields = () => [field('Private repository', { name: 'repo', placeholder: 'name/MyThings-data', value: OWNER ? OWNER + '/MyThings-data' : '', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }), field('Access key', { name: 'token', type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' })];
const fileRow = (f, open, del) => h('div', { class: 'file' }, h('button', { type: 'button', class: 'btn', onclick: open }, h('b', {}, f.name), f.user && h('span', {}, f.user)), h('button', { type: 'button', class: 'ic', 'aria-label': 'Delete ' + f.name, onclick: del }, icon('trash')));
async function start() { // the first screen
  const files = await vault.files();
  gate(h('div', {}, h('h1', {}, 'MyThings'), files.length > 0 && [h('p', {}, files.length > 1 ? 'Which file do you want to open?' : 'Open your file, or create another one.'), files.map(f => fileRow(f, () => login(f.box, start), () => askDelete(f, 'from this device', 'Changes that were not synced are lost. A copy on GitHub stays there: delete it under "Files on GitHub".', async () => { await vault.removeFile(f.id); await start() })))],
    btn('Create a new file', createFile), btn('Files on GitHub', github), btn('Open a backup file', () => { const i = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => { try { login(check(JSON.parse(await i.files[0].text())), start) } catch (e) { toast(e instanceof SyntaxError ? 'This is not a MyThings file.' : e.message) } } }); i.click() }, 'plain')));
}
function askDelete(f, where, note, run) { dialog(`Delete “${f.name}”?`, h('p', {}, `The file and all its tasks are deleted ${where}. This cannot be undone. `, note), form([], async () => { await run(); if (dlg.open) dlg.close(); toast(`“${f.name}” was deleted.`) }, 'Delete for good', 'red')) }
function createFile() {
  gate(form([h('h1', {}, 'Create a new file'), field('Name of the file', { name: 'name', placeholder: 'For example: Private', maxlength: 40 }), userField(''), pass('Password', 'p1', 'new-password'), pass('Password again', 'p2', 'new-password'), show(), h('p', {}, 'At least 10 characters. The password encrypts the file. Nobody can reset it, so keep it in your password manager.'), keepBox()], async x => {
    const name = x.name.trim(), user = x.username.trim(); if (!name || !user) throw Error('Please enter a name for the file and a user name.'); twoPass(x);
    if ((await vault.files()).some(f => f.name.toLowerCase() === name.toLowerCase())) throw Error('A file with this name is already on this device.');
    await vault.create(name, user, x.p1, !!x.keep); navigator.storage?.persist?.(); started();
  }, 'Create'), back(start)); $('[name=name]').focus();
}
function login(box, to, conf) {
  const b = check(box), f = form([icon('lock', 40), h('h1', {}, b.name), userField(b.user, { required: !!b.user }), pass('Password', 'p1', 'current-password'), show(), keepBox()], async x => { await vault.login(box, x.username, x.p1, !!x.keep, conf); navigator.storage?.persist?.(); started() }, 'Log in');
  gate(h('div', {}, f, btn(to === start ? 'Other files' : 'Back', to, 'plain'))); f.p1.focus();
}
function github() {
  gate(form([h('h1', {}, 'Files on GitHub'), h('p', {}, 'Open a file that you already use on another device, or delete one.'), ...repoFields()], async x => listRemote(await cloud.look(x.repo, x.token, true)), 'Show files'), back(start));
}
function listRemote({ conf, files }) {
  const again = async () => listRemote(await cloud.look(conf.repo, conf.token, true));
  gate(h('div', {}, h('h1', {}, 'Files on GitHub'), files.length ? files.map(f => fileRow(f, () => login(f.box, () => listRemote({ conf, files }), { ...conf, sent: f.path !== 'data.json' }), () => askDelete(f, 'from GitHub', 'On a device that has this file, the copy there stays until you delete it there.', async () => { await cloud.removeRemote(conf, f.path); await again() }))) : h('p', {}, 'There are no files in this repository.'), back(start)));
}
async function locked(id) {
  up = false;
  if (dlg.open) dlg.close(); $('#toast').replaceChildren(); cloud.forget(); Object.assign(ui, funnel.start, { q: '', view: 'inbox', sel: null, open: false, menu: false, draft: '', tag: '', ev: null, from: null, far: false, todo: null }); ui.picked.clear(); app.replaceChildren();
  const f = (await vault.files()).find(x => x.id === id); f ? login(f.box, start) : start();
}
let up = false; // logged in, and what other devices added is known
async function started() { cloud.readCalendars(); draw(); await cloud.sync(); if (!vault.v) return; up = true; offerTasks(); if (cloud.stale()) refresh(true) }
async function refresh(quiet) {
  const show = () => { if (!vault.v) return; if (dlg.open && $('#calendars')) $('#calendars').replaceChildren(...calendarSettings()); outside() };
  const run = cloud.refresh(); if (!quiet) toast('Reading your calendars. This takes about a minute.'); show(); const me = vault.v, bad = await run; if (!me || vault.v !== me) return; show();
  if (bad.length) toast(bad.join(' ')); else if (!quiet) toast('Calendars are up to date.');
}

/* ---------- drawing ---------- */
const now = () => new Date(), task = () => vault.v.data.items[ui.sel], typing = () => document.activeElement?.matches?.('#entry input:not([type=checkbox]),#entry textarea,#list input.t,.add input') && !!document.activeElement.value;
let waiting = false;
const outside = () => { if (!vault.v) return; if (typing()) waiting = true; else draw() }; // news from other devices never interrupts typing
document.addEventListener('focusout', () => setTimeout(() => { if (waiting && vault.v && !typing()) { waiting = false; draw() } }, 300));
function draw() {
  if (!vault.v) return; if (ui.sel && !task()) { ui.sel = null; ui.open = false } if (ui.ev && !cloud.eventOf(ui.ev)) { ui.ev = null; ui.open = false } if (ui.co && !vault.meta('co:' + ui.co)) { ui.co = null; ui.open = false } if (ui.stages && !F.funnel()) ui.stages = false;
  if (!$('.shell')) app.replaceChildren(h('div', { class: 'shell' }, h('nav', { 'aria-label': 'Main menu' }), h('main', {}, h('header'), h('section', { id: 'list', 'aria-label': 'List' }), h('div', { class: 'bottom' }), h('section', { id: 'entry', 'aria-label': 'Entry' }))));
  $('.shell').onclick = e => { if (ui.menu && !e.target.closest('nav,header')) { ui.menu = false; nav() } };
  nav(); head(); list(); entry();
}
function nav() {
  $('.shell').classList.toggle('menu', ui.menu);
  const go = v => () => { Object.assign(ui, { q: '', view: v, menu: false, open: false, from: null, far: false, stages: false }); ui.picked.clear(); draw(); $('#list').scrollTop = 0; if (v === 'search') $('[type=search]').focus() };
  $('nav').replaceChildren(...Object.entries(VIEWS).map(([v, name]) => h('button', { type: 'button', 'aria-current': ui.view === v ? 'page' : null, onclick: go(v) }, icon(v, 30), name)),
    h('button', { type: 'button', class: 'low', onclick: () => { ui.menu = false; nav(); settings() } }, icon('settings', 28), 'Settings', cloud.state.bad && h('span', { class: 'sync' }, 'Sync problem')),
    h('button', { type: 'button', onclick: () => vault.lock() }, icon('lock', 28), 'Lock'));
}
const today = () => { const d = now(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
/* One field for new tasks: typing adds one, pasting several (or one copied from another app) shows a preview */
const addForm = () => {
  const i = h('input', { 'aria-label': 'New task', placeholder: 'New task, or paste a list', value: ui.draft, enterkeyhint: 'done', autocomplete: 'off', oninput: () => { ui.draft = i.value; vault.busy() }, onpaste: e => {
    const t = (e.clipboardData?.getData('text/plain') ?? '').trim(); if (!t.includes('\n') && !/^[-*•]\s*\[.?\]/.test(t) && !isJson(t)) return; e.preventDefault(); openTasks(t);
  } });
  return h('form', { class: 'add', onsubmit: e => {
    e.preventDefault(); const t = i.value.trim(); if (!t) return; ui.draft = i.value = ''; const id = vault.add(t), here = ['inbox', 'today'].includes(ui.view); if (ui.view === 'today') vault.edit(id, { date: today() });
    if (here && !narrow.matches) { ui.sel = id; ui.ev = ui.co = null; entry() } else if (!here) toast('Added to the inbox.'); list(); head(true);
  } }, h('div', { class: 'new' }, i, h('button', { type: 'button', class: 'ic', 'aria-label': 'Paste tasks from another app', title: 'Paste tasks from another app', onclick: () => pasteTasks() }, icon('paste', 20))), btn('Add', null, 'dark', 'submit'));
};
const searchForm = () => { // stands in the place of the "new task" field
  const i = h('input', { type: 'search', 'aria-label': 'Search', placeholder: 'Search', value: ui.q, enterkeyhint: 'search', autocomplete: 'off', oninput: () => { ui.q = i.value; vault.busy(); list(); head(true); $('#list').scrollTop = 0 } });
  return h('form', { class: 'add', role: 'search', onsubmit: e => { e.preventDefault(); i.blur() } }, i);
};
const companyForm = () => {
  const i = h('input', { 'aria-label': 'New company or person', placeholder: 'New company or person', value: ui.company, enterkeyhint: 'done', autocomplete: 'off', oninput: () => { ui.company = i.value; vault.busy() } });
  return h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const t = i.value.trim(); if (!t) return; ui.company = i.value = ''; F.add(t) } }, h('div', { class: 'new' }, i), btn('Add', null, 'dark', 'submit'));
};
function shown() {
  const all = [vault.v.data, cloud.state.events, now()], group = (name, list) => list.length ? [{ name, rows: list.map(company => ({ company })) }] : [], where = (gs, name) => { const i = gs.findIndex(g => g.name.startsWith(name)); return i < 0 ? gs.length : i };
  if (ui.view === 'funnels') return [];
  if (ui.view === 'search') { const gs = m.search(ui.q, ...all); gs.splice(gs[0]?.name.startsWith('To-dos') ? 1 : 0, 0, ...group('Companies and people', crm.search(ui.q, ...all))); return gs }
  const gs = m.groups(ui.view, ...all, ui.tag, ui.far); if (ui.view === 'today' && !ui.tag) gs.splice(where(gs, 'Appointments'), 0, ...group('Keep in touch', crm.quiet(...all))); return gs;
}
function head(keep) { // keep: leave the "new task" field alone while someone types in it
  const find = ui.view === 'search', board = ui.view === 'funnels', n = shown().flatMap(g => g.rows).filter(r => find || r.task).length, count = board ? F.count() : find ? (ui.q.trim() ? n + ' found' : '') : n + (n === 1 ? ' task' : ' tasks'); if (keep && $('header .n')) return void ($('header .n').textContent = count);
  const tags = m.tags(vault.v.data), mob = narrow.matches; if (ui.tag && !tags.includes(ui.tag)) ui.tag = '';
  const all = o => () => { const ids = [...ui.picked]; ui.picked.clear(); ids.forEach(id => vault.edit(id, o(id))); draw() };
  $('header').replaceChildren(...(ui.picked.size ? [h('div', { class: 'bulk' }, h('b', {}, ui.picked.size + ' selected'),
    [...ui.picked].every(id => vault.v.data.items[id]?.done) ? btn('Not done', all(() => ({ done: '' }))) : [btn('Done', all(id => ({ done: vault.v.data.items[id].done || new Date().toISOString() }))), btn('Today', all(id => { const { ev } = vault.v.data.items[id]; return { date: today(), time: '', ev: ev && { ...ev, ...m.timing(0, 'date') } } })), btn('Urgent', all(() => ({ urgent: true }))),
    h('select', { class: 'field', 'aria-label': 'Move to project', onchange: e => { const p = e.target.value; all(() => ({ project: p === ' ' ? '' : p }))() } }, h('option', { value: '' }, 'Move to …'), h('option', { value: ' ' }, 'No project'), m.projects(vault.v.data).map(p => h('option', {}, p)))],
    btn('Delete', () => { const back = [...ui.picked].map(id => vault.remove(id)); ui.picked.clear(); draw(); toast(back.length + ' deleted.', 'Undo', () => { back.forEach(f => f?.()); draw() }) }), btn('Cancel', () => { ui.picked.clear(); draw() }, 'plain'))]
    : [mob && h('button', { type: 'button', class: 'ic', 'aria-label': 'Open menu', onclick: () => { ui.menu = !ui.menu; nav() } }, icon('menu', 28)), h('h1', {}, VIEWS[ui.view]), board && !mob && F.tabs(), h('span', { class: 'n' }, count), board && F.funnel() && F.editStages(),
    ['today', 'diary'].includes(ui.view) && cloud.ready() && cloud.sources().length > 0 && h('button', { type: 'button', class: `ic ${cloud.reading() ? 'busy' : ''}`, 'aria-label': cloud.reading() ? 'Reading calendars …' : 'Refresh calendars', title: 'Refresh calendars', disabled: cloud.reading(), onclick: () => refresh() }, icon('refresh', 22)),
    !find && !board && tags.length > 0 && h('select', { class: 'field', 'aria-label': 'Show tag', value: ui.tag, onchange: e => { ui.tag = e.target.value; list(); head(true) } }, h('option', { value: '' }, 'All tags'), tags.map(t => h('option', {}, t))), !mob && newForm()].filter(Boolean)));
  if (mob) { const i = $('.bottom input'), f = newForm(); if (!f || !i || i.getAttribute('aria-label') !== f.querySelector('input').getAttribute('aria-label') || i.value !== f.querySelector('input').value) $('.bottom').replaceChildren(...(f ? [f] : [])); $('.bottom').hidden = !f } else { $('.bottom').replaceChildren(); $('.bottom').hidden = true }
}
const newForm = () => ui.view === 'search' ? searchForm() : ui.view === 'funnels' ? F.funnel() && companyForm() : addForm();
const finish = id => { const t = vault.v.data.items[id]; vault.edit(id, { done: t.done ? '' : new Date().toISOString() }); if (ui.sel === id) { ui.open = false; if (!t.done) ui.sel = null } draw(); toast(t.done ? 'Back on the list.' : 'Done.', 'Undo', () => { vault.edit(id, { done: t.done }); draw() }) };
function list() {
  const box = $('#list'); if (ui.drag) return; const top = box.scrollTop, mob = narrow.matches; if (ui.view === 'funnels') { const left = $('.board')?.scrollLeft ?? 0, along = $('#list .steps')?.scrollLeft ?? 0; box.replaceChildren(...F.board().filter(Boolean)); box.scrollTop = top; if ($('.board')) $('.board').scrollLeft = left; if ($('#list .steps')) $('#list .steps').scrollLeft = along; return }
  const gs = shown(), names = new Map(crm.companies(vault.v.data).map(c => [c.id, c.name]));
  const row = r => {
    if (r.company) return F.row(r.company);
    if (r.event) {
      const e = r.event, open = todos(e.id).filter(t => !t.done).length;
      return h('button', { type: 'button', class: `row event ${!mob && ui.ev === e.id ? 'on' : ''}`, 'data-ev': e.id, onclick: () => selectEvent(e.id) }, dot(e.color, e.cal), h('span', { class: 'w' }, ui.view === 'search' && m.dayName(m.eventStart(e), now()) + ', ', hours(e)), h('span', { class: 't' }, e.title), open > 0 && sign('todos', open + (open === 1 ? ' to-do' : ' to-dos')), e.mine && sign('note', 'My notes'), e.missing && h('small', {}, 'Not in the calendar any more'));
    }
    const t = r.task, by = m.byText(r.due, now()), when = m.dueText(r.due, now()).replace(ui.view === 'today' ? /^Today ?/ : '', '') || (t.urgent ? 'Urgent' : ''), info = [names.get(t.co), ui.view !== 'projects' && t.project, ...t.tags].filter(Boolean).join(' · '), icons = [t.ev && icon('link', 18), t.links.length > 0 && icon('clip', 18)];
    return h('div', { class: `row ${r.status} ${!mob && !ui.ev && !ui.co && ui.sel === t.id ? 'on' : ''}`, 'data-id': t.id },
      h('label', { class: 'box' }, h('input', { type: 'checkbox', 'aria-label': 'Select ' + t.title, checked: ui.picked.has(t.id), onchange: e => { ui.picked[e.target.checked ? 'add' : 'delete'](t.id); head() } })),
      mob ? h('button', { type: 'button', class: 'open', onclick: () => openTask(t.id) }, h('b', {}, t.title), (when || info || t.ev || t.links.length > 0) && h('span', {}, when && h('i', {}, when), by && h('i', {}, by), info, icons))
        : [h('input', { class: 't', 'aria-label': 'Task title', value: t.title, onfocus: () => select(t.id), oninput: e => { vault.edit(t.id, { title: e.target.value }); const o = $('#entry .title'); if (o && ui.sel === t.id) o.value = e.target.value }, onkeydown: e => { if (e.key === 'Enter') e.target.blur() } }), h('span', { class: 'is' }, icons), h('span', { class: 'm' }, info), by && h('span', { class: 'by' }, by), h('span', { class: 'd' }, when)],
      h('button', { type: 'button', class: 'ic', 'aria-label': (t.done ? 'Not done: ' : 'Mark done: ') + t.title, onclick: () => finish(t.id) }, icon(t.done ? 'undo' : 'done', 24)));
  };
  const EMPTY = { inbox: 'Nothing in the inbox.', today: 'Nothing for today.', diary: 'No tasks with a date and no appointments.', planned: 'No tasks with a date yet.', projects: 'No projects yet. Choose a task and give it a project.', done: 'Nothing done yet.', search: ui.q.trim() ? 'Nothing found.' : 'Searches to-dos, done to-dos, appointments and the entries of your funnels, with their notes.' };
  const later = ui.view === 'diary' && !ui.far && [...cloud.state.events.values()].some(e => m.daysFrom(m.eventStart(e), now()) > 60) && btn('Show later appointments', () => { ui.far = true; list() }, 'plain');
  box.replaceChildren(...(gs.some(g => g.rows.length) ? gs.flatMap(g => [g.name && h('h2', {}, g.name, g.project && [btn('Rename', () => rename(g.name), 'plain'), vault.meta('funnel:' + g.name) && btn('Funnel', () => { Object.assign(ui, { view: 'funnels', funnel: g.name, stage: '', co: null, stages: false }); ui.picked.clear(); draw() }, 'plain')]), ...g.rows.map(row)]).filter(Boolean) : [h('p', { class: 'empty' }, ui.tag && ui.view !== 'search' ? 'No tasks with this tag here.' : EMPTY[ui.view])]), ...(later ? [later] : [])); box.scrollTop = top;
}
const mark = () => { for (const r of document.querySelectorAll('.row')) r.classList.toggle('on', !narrow.matches && (ui.co ? r.dataset.co === ui.co : ui.ev ? r.dataset.ev === ui.ev : !!ui.sel && r.dataset.id === ui.sel)) };
function select(id) { if (ui.sel === id && !ui.ev && !ui.co) return; Object.assign(ui, { sel: id, ev: null, co: null, stages: false, from: null, newProject: false }); mark(); entry() }
function openTask(id, from = null) { Object.assign(ui, { sel: id, ev: null, co: null, stages: false, from, open: true, newProject: false }); mark(); if (ui.view === 'funnels') list(); entry() } // from: the appointment, or {co: company}, to go back to
function selectEvent(id) { if (ui.ev !== id) ui.todo = null; Object.assign(ui, { sel: null, ev: id, co: null, stages: false, from: null, open: true }); mark(); entry() }
function rename(old) { dialog('Rename project', form([h('label', { class: 'f' }, 'Name', h('input', { class: 'field', name: 'n', value: old, required: true }))], x => { const n = x.n.trim(); if (!n) return; for (const [id, t] of Object.entries(vault.v.data.items)) if (t.project === old) vault.edit(id, { project: n }); vault.put(crm.renameProject(vault.v.data, old, n)); if (ui.funnel === old) ui.funnel = n; dlg.close(); draw() }, 'Rename')) }

function entry() {
  if (ui.stages && ui.view === 'funnels') return F.stagesEntry(); if (ui.co) return F.companyEntry(); if (ui.ev) return eventEntry();
  const box = $('#entry'), t = task(), id = ui.sel, mob = narrow.matches; box.hidden = mob && !(ui.open && t);
  if (!t) return void box.replaceChildren(h('p', { class: 'empty' }, ui.view === 'funnels' ? F.funnel() ? 'Choose an entry above, or add a company or person.' : '' : 'Choose a task or an appointment in the list to see and edit it here.'));
  const set = (o, redraw) => { vault.edit(id, o); list(); head(true); if (redraw) entry() }, top = ($('#entry .body') ?? box).scrollTop, events = cloud.state.events, d = m.due(t, events);
  const title = h(mob ? 'textarea' : 'input', { class: 'title', 'aria-label': 'Title', rows: mob ? 1 : null, value: t.title, oninput: e => { const v = e.target.value.replace(/\n/g, ' '); vault.edit(id, { title: v }); const o = document.querySelector(`.row[data-id="${id}"] .t,.row[data-id="${id}"] .open b`); if (o) o.matches('input') ? o.value = v : o.textContent = v; grow(e.target) } });
  const projects = m.projects(vault.v.data), known = m.tags(vault.v.data), soon = [...events.values()].map(e => ({ e, at: m.eventStart(e) })).filter(x => x.at > now() || x.e.id === t.ev?.id).sort((a, b) => a.at - b.at);
  const project = ui.newProject ? h('input', { class: 'field', 'aria-label': 'New project', placeholder: 'Name of the new project', onkeydown: e => { if (e.key === 'Enter') e.target.blur() }, onblur: e => { if (!ui.newProject) return; ui.newProject = false; const n = e.target.value.trim(); if (n) set({ project: n }, true); else entry() } })
    : h('select', { class: 'field', value: t.project, onchange: e => { if (e.target.value === ' ') { ui.newProject = true; entry(); $('[aria-label="New project"]').focus() } else set({ project: e.target.value }) } }, h('option', { value: '' }, 'None'), [...new Set([...projects, t.project])].filter(Boolean).map(p => h('option', {}, p)), h('option', { value: ' ' }, 'New project …'));
  const people = crm.companies(vault.v.data).filter(c => c.project === t.project || c.id === t.co).sort((a, b) => a.name.localeCompare(b.name));
  const newTag = h('input', { class: 'field', 'aria-label': 'New tag', placeholder: 'New tag', autocapitalize: 'off', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); addTag(true) } }, onblur: () => addTag(false) });
  const addTag = focus => { const n = newTag.value.trim().replace(/,+$/, ''); newTag.value = ''; if (n && !task()?.tags.includes(n)) { set({ tags: [...task().tags, n] }, true); head(); if (focus) $('[aria-label="New tag"]').focus() } };
  const a = h('div', { class: 'a' }, h('label', { class: 'f' }, 'Project', project), h('div', { class: 'f' }, 'Tags', h('div', { class: 'chips' }, [...new Set([...known, ...t.tags])].map(n => h('button', { type: 'button', class: 'chip tag', 'aria-pressed': String(t.tags.includes(n)), onclick: () => { const c = task().tags; set({ tags: c.includes(n) ? c.filter(x => x !== n) : [...c, n] }, true) } }, n))), newTag),
    people.length > 0 && h('label', { class: 'f' }, 'Company or person', h('select', { class: 'field', value: vault.meta('co:' + t.co) ? t.co : '', onchange: e => set({ co: e.target.value }, true) }, h('option', { value: '' }, 'None'), people.map(c => h('option', { value: c.id }, c.name)))),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: t.urgent, onchange: e => set({ urgent: e.target.checked }) }), 'Urgent'));
  const evLabel = (e, at) => `${m.dayName(at, now())}${e.allDay ? '' : ' ' + m.clock(at)}: ${e.title}`;
  const link = x => { if (!x) return null; const was = task(); return { ...m.linkTo(x), ...(was.ev ? m.timing(...Object.values(m.offset(was.ev))) : was.date ? m.timing(0, 'date') : m.timing(-1, 'day')) } };
  const b = h('div', { class: 'b' },
    (events.size > 0 || t.ev) && h('label', { class: 'f' }, 'Linked appointment', h('select', { class: 'field', value: t.ev?.id ?? '', onchange: e => set({ ev: link(events.get(e.target.value)) }, true) }, h('option', { value: '' }, 'None'), t.ev && !events.has(t.ev.id) && h('option', { value: t.ev.id }, t.ev.title), soon.map(({ e, at }) => h('option', { value: e.id }, evLabel(e, at))))),
    t.ev && [whenFields({ ...m.offset(t.ev), date: t.date, time: t.time }, ({ n, unit, date, time }) => { const fixed = unit === 'date', still = fixed && m.offset(task().ev).unit === 'date', o = { ev: { ...task().ev, ...m.timing(n, unit) } }; if (still) Object.assign(o, { date, time }); else if (fixed && !task().date && d) o.date = localDay(d.at); set(o, !still) }),
      h('div', { class: 'foot' }, d && m.offset(t.ev).unit !== 'date' && h('span', {}, 'Due ', h('b', {}, m.dueText(d, now()))), btn('Open appointment', () => { selectEvent(t.ev.id) }, 'plain')),
      (!events.has(t.ev.id) || events.get(t.ev.id).missing) && events.size > 0 && m.eventStart({ start: t.ev.at, allDay: t.ev.allDay }) > now() && h('div', { class: 'note' }, 'This appointment is no longer in your calendar. The last known time is kept.')],
    !t.ev && dateFields(t, (o, redraw) => set(o, redraw)),
    h('label', { class: 'f' }, 'Deadline', h('input', { class: 'field', type: 'date', value: t.deadline ?? '', onchange: e => set({ deadline: e.target.value }) })));
  const c = h('div', { class: 'c' }, h('label', { class: 'f' }, 'Notes', h('textarea', { class: 'field', rows: 3, value: t.notes, oninput: e => vault.edit(id, { notes: e.target.value }) })),
    h('div', { class: 'chips' }, t.links.map((l, i) => h('span', { class: 'chip' }, icon('clip', 16), h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.name), h('button', { type: 'button', 'aria-label': 'Remove link ' + l.name, onclick: () => set({ links: task().links.filter((_, j) => j !== i) }, true) }, '×'))), btn('Add Drive or iCloud link', () => addLink(id), 'plain')));
  const other = t.prev && h('div', { class: 'note' }, `Two devices changed this task. The other version is “${t.prev.title}”. `, btn('Use the other one', () => { const { prev, updated, ...mine } = task(); const { updated: _, ...p } = prev; vault.edit(id, { ...p, prev: undefined }); draw() }, 'plain'), btn('Keep this one', () => { vault.edit(id, { prev: undefined }); draw() }, 'plain'));
  const del = btn('Delete task', () => { const undo = vault.remove(id); ui.open = false; draw(); toast('Deleted.', 'Undo', () => { undo?.(); draw() }) }, 'plain'), ok = btn(t.done ? 'Not done' : 'Done', () => finish(id), 'dark'), cols = h('div', { class: 'cols' }, a, b, c), foot = h('div', { class: 'foot' }, del, vault.meta('co:' + t.co) && btn('Open ' + vault.meta('co:' + t.co).name, () => F.open(t.co), 'plain'));
  if (mob) box.replaceChildren(h('div', { class: 'bar' }, h('button', { type: 'button', class: 'ic', 'aria-label': ui.from?.co ? 'Back to the entry' : ui.from ? 'Back to the appointment' : 'Back to the list', onclick: () => { if (ui.from?.co && vault.meta('co:' + ui.from.co)) return F.open(ui.from.co); if (ui.from && !ui.from.co) return selectEvent(ui.from); ui.open = false; draw() } }, icon('back', 28)), h('span', {}, VIEWS[ui.view]), ok), h('div', { class: 'body' }, title, other || '', cols, foot));
  else box.replaceChildren(h('div', { class: 'head' }, title, ok), other || '', cols, foot);
  grow(title);
  ($('#entry .body') ?? box).scrollTop = box.dataset.id === id ? top : 0; box.dataset.id = id;
}
const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hours = e => { if (e.allDay) return 'All day'; const a = new Date(e.start), b = m.eventEnd(e) ?? a; return m.clock(a) + (b > a ? '–' + (localDay(a) === localDay(b) ? '' : m.dayName(b, now()) + ' ') + m.clock(b) : '') };
const span = e => { // when an appointment is; for all-day ones the calendar names the day after the last one as the end
  const a = m.eventStart(e), b = m.eventEnd(e) ?? a, last = new Date(b.getFullYear(), b.getMonth(), b.getDate() - 1), day = m.dayName(a, now()); if (!e.allDay) return day + ' ' + hours(e); return last > a ? `${day} – ${m.dayName(last, now())}` : day + ', all day';
};
const grow = e => { if (!e.matches('textarea')) return; e.style.height = 'auto'; e.style.height = e.scrollHeight + 1 + 'px' }; // as high as its text
const dateFields = (x, change) => h('div', { class: 'two' }, h('label', { class: 'f' }, 'Date', h('input', { class: 'field', type: 'date', value: x.date, onchange: e => { const v = e.target.value, box = e.target.closest('.two').querySelector('[type=time]'); change(v ? { date: v } : { date: '', time: '' }); box.disabled = !v; if (!v) box.value = '' } })), h('label', { class: 'f' }, 'Time', h('input', { class: 'field', type: 'time', value: x.time, disabled: !x.date, onchange: e => change({ time: e.target.value }) })));
/* Before or after an appointment, or on a fixed date: x = {n,unit,date,time} */
function whenFields(x, change) {
  const mode = x.unit === 'date' ? 'date' : x.n < 0 ? 'before' : x.n > 0 ? 'after' : 'start', count = Math.abs(x.n) || 1, unit = m.UNITS.includes(x.unit) && x.n ? x.unit : 'day', go = o => change({ ...x, ...o });
  return [h('label', { class: 'f' }, 'Due', h('select', { class: 'field', 'aria-label': 'Due', value: mode, onchange: e => { const v = e.target.value; go(v === 'date' ? { n: 0, unit: 'date' } : v === 'start' ? { n: 0, unit: 'hour' } : { n: v === 'before' ? -count : count, unit }) } }, [['before', 'Before the appointment'], ['start', 'At the start'], ['after', 'After the appointment'], ['date', 'On a fixed date']].map(([v, s]) => h('option', { value: v }, s)))),
    x.n !== 0 && h('div', { class: 'two' }, h('input', { class: 'field', type: 'number', inputmode: 'numeric', min: 1, max: 999, 'aria-label': 'How many', value: count, onchange: e => go({ n: Math.sign(x.n) * Math.min(999, Math.max(1, Math.round(Number(e.target.value)) || 1)) }) }), h('select', { class: 'field', 'aria-label': 'Unit', value: unit, onchange: e => go({ unit: e.target.value }) }, m.UNITS.map(u => h('option', { value: u }, count === 1 ? u : u + 's')))),
    x.unit === 'date' && dateFields(x, o => { Object.assign(x, o); go(o) })];
}
const dot = (color, name) => h('span', { class: `dot ${color ?? 'grey'}`, role: 'img', 'aria-label': name || 'Calendar', title: name });
/* The colours to choose from, as small round buttons */
function swatches(name, now, pick) { const box = h('div', { class: 'swatches', role: 'group', 'aria-label': `Colour for ${name}` }, cloud.COLORS.map(c => h('button', { type: 'button', 'aria-label': c, 'aria-pressed': String(c === now), onclick: e => { for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); pick(c) } }, h('span', { class: 'dot ' + c })))); return box }
const sign = (name, text) => h('span', { class: 'sign', role: 'img', 'aria-label': text, title: text }, icon(name, 17));
/* The to-dos of an appointment. In a series they show on every one of its appointments; finished ones there only for the rest of the day. */
function todos(id) {
  const keys = cloud.eventOf(id)?.series, events = cloud.state.events, recent = t => !t.done || localDay(new Date(t.done)) === today();
  return m.tasks(vault.v.data).filter(t => t.ev && (t.ev.id === id || keys && recent(t) && !events.get(t.ev.id)?.apart && (shares(t.ev.series, keys) || keys.includes(repeatKey(t.ev.id)))));
}
const linked = text => text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((s, i) => i % 2 ? h('a', { href: s, target: '_blank', rel: 'noopener noreferrer' }, s) : s);
/* An appointment in the bottom frame. Everything typed here stays in MyThings; the calendar itself is never changed. */
function eventEntry() {
  const box = $('#entry'), id = ui.ev, e = cloud.eventOf(id), mob = narrow.matches, top = ($('#entry .body') ?? box).scrollTop; box.hidden = mob && !(ui.open && e); if (!e) return;
  const src = e.source ?? e, info = h('div', { class: 'info' }), rows = h('div', {});
  const change = o => { cloud.changeEvent(id, o); list(); show() }; // only the parts below change, so that typing is never interrupted
  const show = () => {
    const own = cloud.eventOf(id).title !== src.title;
    info.replaceChildren(dot(e.color, src.cal), ...[span(src), src.place, src.cal, own && `In the calendar: ${src.title}`].filter(Boolean).flatMap((s, i) => [i ? ' · ' : '', ...linked(s)]), own ? btn('Use this title', () => { change({ title: null }); title.value = src.title; grow(title) }, 'plain') : '');
    rows.replaceChildren(...todos(id).map(t => ({ t, d: m.due(t, cloud.state.events) })).sort((p, q) => !!p.t.done - !!q.t.done || (p.d?.at ?? 9e15) - (q.d?.at ?? 9e15)).map(({ t, d }) => h('div', { class: `todo ${m.status(t, d, now())}` }, h('label', { class: 'box' }, h('input', { type: 'checkbox', 'aria-label': 'Done: ' + t.title, checked: !!t.done, onchange: () => finish(t.id) })), h('button', { type: 'button', onclick: () => openTask(t.id, id) }, h('span', { class: t.done ? 'gone' : null }, t.title), h('b', {}, [m.dueText(d, now()), m.byText(d, now())].filter(Boolean).join(', '))))));
  };
  const title = h(mob ? 'textarea' : 'input', { class: 'title', 'aria-label': 'Title', rows: mob ? 1 : null, value: e.title, oninput: x => { change({ title: x.target.value.replace(/\n/g, ' ').trim() }); grow(x.target) }, onblur: x => { if (!x.target.value.trim()) x.target.value = src.title } });
  const gone = e.missing && m.eventStart(e) > now() && h('div', { class: 'note' }, 'This appointment is no longer in your calendar. ', e.source && btn('Remove my copy', () => { vault.setMeta('ev:' + id, null); vault.busy(); vault.on.change(); cloud.readCalendars(); ui.open = false; ui.ev = null; draw() }, 'plain'));
  const todo = ui.todo ??= { title: '', n: -1, unit: 'day', date: '', time: '' }, input = h('input', { class: 'field', 'aria-label': 'New to-do', placeholder: 'New to-do for this appointment', autocomplete: 'off', value: todo.title, oninput: x => { todo.title = x.target.value; vault.busy() } });
  const add = x => { x.preventDefault(); const t = todo.title.trim(); if (!t) return input.focus(); if (todo.unit === 'date' && !todo.date) return toast('Please choose a date.'); const n = vault.add(t); vault.edit(n, { ev: { ...m.linkTo(cloud.eventOf(id)), ...m.timing(todo.n, todo.unit) }, ...(todo.unit === 'date' && { date: todo.date, time: todo.time }) }); todo.title = input.value = ''; list(); head(true); show(); if (!mob) input.focus() };
  const b = h('div', { class: 'b' }, h('div', { class: 'f' }, 'To-dos', rows), h('form', { class: 'stack', onsubmit: add }, input, whenFields(todo, o => { const still = o.unit === 'date' && todo.unit === 'date'; Object.assign(todo, o); if (!still) entry() }), btn('Add to-do', null, 'dark', 'submit')));
  const c = h('div', { class: 'c' }, h('label', { class: 'f' }, e.series ? 'My notes for the whole series' : 'My notes', h('textarea', { class: 'field', rows: mob ? 5 : 7, value: e.mine ?? '', oninput: x => change({ notes: x.target.value }) })), src.notes && h('div', { class: 'f' }, 'Notes from the calendar', h('div', { class: 'text' }, linked(src.notes))));
  const apart = on => () => { cloud.setApart(id, on); draw() }, group = e.series ? h('div', { class: 'info series' }, icon('refresh', 15), e.count > 1 ? `Part of a series. Notes and to-dos show on all ${e.count} appointments.` : 'Part of a series. Notes and to-dos show on all its appointments.', cloud.state.events.has(id) && btn('Keep this one separate', apart(true), 'plain')) : e.apart && h('div', { class: 'info series' }, 'Kept separate from its series.', btn('Share notes and to-dos again', apart(false), 'plain'));
  const cols = h('div', { class: 'cols event-cols' }, b, c); show();
  if (mob) box.replaceChildren(h('div', { class: 'bar' }, h('button', { type: 'button', class: 'ic', 'aria-label': 'Back to the list', onclick: () => { ui.open = false; ui.ev = null; draw() } }, icon('back', 28)), h('span', {}, VIEWS[ui.view])), h('div', { class: 'body' }, title, info, group || '', gone || '', cols));
  else box.replaceChildren(title, info, group || '', gone || '', cols);
  grow(title);
  ($('#entry .body') ?? box).scrollTop = box.dataset.id === id ? top : 0; box.dataset.id = id;
}
function addLink(id) {
  dialog('Add a link', h('p', {}, 'In Google Drive or iCloud Drive, share the file and copy its link. Who can open the file is decided there.'), form([h('label', { class: 'f' }, 'Link', h('input', { class: 'field', name: 'url', type: 'url', placeholder: 'https://…', autocapitalize: 'off', required: true })), h('label', { class: 'f' }, 'Name', h('input', { class: 'field', name: 'name', placeholder: 'For example: Receipts 2026' }))], x => {
    const { url, place } = crm.readLink(x.url), name = x.name.trim(); vault.edit(id, { links: [...vault.v.data.items[id].links, { url, name: name ? `${name} (${place})` : `File (${place})` }] }); dlg.close(); draw();
  }, 'Add'));
}

/* ---------- tasks from another app ---------- */
function openTasks(text) { let found = []; try { found = readTasks(text) } catch (e) { toast(e.message) } found.length ? previewTasks(text, found) : pasteTasks(text) }
function pasteTasks(text = '') {
  const area = h('textarea', { class: 'field', rows: 8, name: 'text', 'aria-label': 'Copied tasks', placeholder: '- [ ] 27.12.2026 Water the plants\n- [ ] 27.12.2026 Call the plumber (15.01.2027)', value: text });
  dialog('Paste tasks', h('p', {}, 'Best from Things: the JSON export. It holds notes, checklists and more. Paste it here or open the file.'), h('p', {}, 'Copied text works too. In a list, a date in brackets at the end is the deadline; the date in front is only the day of copying and is left out. You see a preview before anything is added.'), form([area], x => { const found = readTasks(x.text); if (!found.length) throw Error('There are no tasks in this text.'); previewTasks(x.text, found) }, 'Show preview'),
    btn('Open a file', () => { const i = h('input', { type: 'file', accept: '.json,.txt,.md,application/json,text/plain', onchange: async () => { const f = i.files[0]; if (f) openTasks(await f.text()) } }); i.click() })); area.focus();
}
function offerTasks() { // from MyDocMan
  if (!up || !vault.v || !handover.count()) return; if (dlg.open) return dlg.addEventListener('close', () => setTimeout(offerTasks), { once: true });
  const list = handover.take(); let found = []; try { found = readTasks(JSON.stringify(list)) } catch { } if (!found.length) return handover.answer(list, []);
  previewTasks('', found, ids => vault.v ? handover.answer(list, ids) : handover.giveBack(list));
}
function previewTasks(text, found, closed) { // closed: gets the ids of the tasks that are in MyThings afterwards
  let added = [];
  // The id finds tasks that were renamed or are done. Without it, the title counts, but tasks with different dates are different ones.
  const mine = m.tasks(vault.v.data), ids = new Set(mine.map(t => t.things).filter(Boolean)), seen = mine.filter(t => !t.done), dates = t => [t.date, t.deadline].filter(Boolean);
  const title = t => t.title.trim().toLowerCase(), same = (a, b) => title(a) === title(b) && (a.things && b.things ? dates(a).length > 0 && (a.date ?? '') === (b.date ?? '') && (a.deadline ?? '') === (b.deadline ?? '') // two ids: the same task from two apps
    : !dates(a).length || !dates(b).length || dates(a).some(d => dates(b).includes(d)));
  const rows = found.map(t => { const before = !!t.things && ids.has(t.things), twice = before || seen.some(x => same(x, t)); seen.push(t); if (t.things) ids.add(t.things); return { t, twice, note: before ? 'Imported before' : twice ? 'Already in MyThings' : t.done ? 'Already done' : '', box: h('input', { type: 'checkbox', checked: !twice && !t.done, onchange: () => count() }) } });
  const go = () => $('dialog form [type=submit]'), count = () => { const n = rows.filter(r => r.box.checked).length; go().textContent = n === 1 ? 'Add 1 task' : `Add ${n} tasks`; go().disabled = !n };
  const list = h('div', {}, rows.map(({ t, note, box }) => h('label', { class: 'found' }, box, h('span', {}, h('b', {}, t.title), h('small', {}, [m.dueText(m.due(t, cloud.state.events), now()), m.byText(m.due(t, cloud.state.events), now()), t.project, ...t.tags, note].filter(Boolean).join(' · ')), t.notes && h('small', { class: 'text' }, t.notes)))));
  const dated = found.some(t => t.date || t.deadline), names = h('datalist', { id: 'projects' }, m.projects(vault.v.data).map(p => h('option', { value: p })));
  if (closed) dlg.addEventListener('close', () => closed([...rows.filter(r => r.twice).map(r => r.t.things), ...added]), { once: true });
  dialog(closed ? 'Add these tasks from MyDocMan?' : 'Add these tasks?', form([list, dated && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'dates', checked: true }), 'Keep the dates'), h('label', { class: 'f' }, 'Project for all (optional)', h('input', { class: 'field', name: 'project', list: 'projects', autocomplete: 'off' }), names), h('label', { class: 'f' }, 'Tag for all (optional)', h('input', { class: 'field', name: 'tag', autocapitalize: 'off', autocomplete: 'off' }))], x => {
    const tag = x.tag.trim(), project = x.project.trim(), ids = vault.addAll(rows.filter(r => r.box.checked).map(({ t }) => ({ title: t.title, notes: t.notes, date: x.dates ? t.date : '', deadline: x.dates ? t.deadline : '', project: project || t.project, tags: [...new Set([...t.tags, tag])].filter(Boolean), done: t.done ? t.finished || new Date().toISOString() : '', time: x.dates && t.date ? t.time ?? '' : '', created: t.created, ...(t.things && { things: t.things }) })));
    added = rows.filter(r => r.box.checked).map(r => r.t.things); dlg.close(); draw(); toast(ids.length === 1 ? '1 task was added.' : ids.length + ' tasks were added.', 'Undo', () => { ids.forEach(id => vault.remove(id)); draw() });
  }, 'Add'), !closed && btn('Change the text', () => pasteTasks(text), 'plain')); count();
}

/* ---------- settings ---------- */
function dialog(title, ...kids) { dlg.replaceChildren(h('h1', {}, title), h('div', { class: 'stack' }, kids.flat(9).filter(Boolean)), h('div', { class: 'foot' }, btn('Close', () => dlg.close(), 'plain'))); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0 }
const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const KEY = 'https://github.com/settings/personal-access-tokens/new?name=MyThings&description=Syncs+MyThings+between+my+devices&expires_in=365&contents=write&secrets=write&workflows=write&gists=write';
function settings() {
  const conf = vault.v.conf, feed = vault.meta('feed'), wait = f => async e => { const b = e.target; b.disabled = true; try { await f() } catch (x) { toast(x.message) } b.disabled = false; if (vault.v && dlg.open) settings() };
  const copy = t => navigator.clipboard.writeText(t).then(() => toast('Copied.'), () => toast('Copying is not possible here.'));
  const look = h('div', { class: 'choice', role: 'group', 'aria-label': 'Appearance' }, [['dark', 'Dark'], ['light', 'Light']].map(([v, name]) => h('button', { type: 'button', 'aria-pressed': String(theme.get() === v), onclick: e => { theme.set(v); for (const b of look.children) b.setAttribute('aria-pressed', String(b === e.target)) } }, name)));
  dialog('Settings',
    h('h2', {}, 'Appearance on this device'), look,
    h('h2', {}, 'Sync between your devices'),
    conf ? [h('p', {}, `Connected to ${conf.repo}. `, h('b', {}, cloud.state.text)), cloud.state.gone && h('div', { class: 'foot' }, btn('Upload it again', wait(async () => { await vault.setConf({ ...conf, base: {}, sent: false }); await cloud.sync() }))), cloud.state.box && form([pass('New password', 'p1', 'current-password'), show()], async x => { await cloud.adopt(cloud.state.box, x.p1); await cloud.sync(); draw(); settings() }, 'Continue with it'), h('div', { class: 'foot' }, btn('Sync now', wait(cloud.sync)), btn('Disconnect this device', wait(async () => { await vault.setConf(null); cloud.state.text = ''; cloud.state.bad = cloud.state.gone = false; cloud.state.box = null }), 'plain'))]
      : [h('ol', {}, h('li', {}, out(KEY, 'Create an access key on GitHub'), '. Under "Repository access", choose "Only select repositories" and then MyThings-data. The permissions are already filled in: Contents, Secrets, Workflows and Gists.'), h('li', {}, 'Copy the key and paste it here. Keep it in your password manager for your other devices.')),
      form(repoFields(), async x => { const r = await cloud.look(x.repo, x.token); await vault.setConf(r.conf); await cloud.sync(); if (cloud.state.bad) toast(cloud.state.text); if (vault.v) { draw(); settings() } }, 'Connect')],
    h('h2', {}, 'Calendars shown in MyThings'), h('div', { id: 'calendars', class: 'stack' }, calendarSettings()),
    h('h2', {}, 'Your tasks in other calendars'),
    !conf ? h('p', {}, 'Connect your repository first.') : feed ? [h('p', {}, 'Subscribe to this address in Apple Calendar or Google Calendar. Google may take up to a day to show changes. Anyone who has the address can read the shortened titles and times.'), h('code', {}, feed.url), h('div', { class: 'foot' }, btn('Copy address', () => copy(feed.url)), btn('Switch off', wait(async () => { await cloud.stopFeed() }), 'plain'))]
      : [h('p', {}, 'Creates an address with the shortened titles and times of your planned tasks. It is not encrypted: anyone who has the address can read it. Notes, links, projects and tags are never included.'), h('div', { class: 'foot' }, btn('Create address', wait(cloud.startFeed)))],
    h('h2', {}, 'This file'),
    h('p', {}, h('b', {}, vault.v.lock.name), vault.v.lock.user && `, user name ${vault.v.lock.user}`),
    h('div', { class: 'foot' }, btn('Change password', () => dialog('Change password', h('p', {}, 'Your other devices ask for the new one at their next sync. Older backups still open with the old one.'), form([pass('Current password', 'p0', 'current-password'), pass('New password', 'p1', 'new-password'), pass('New password again', 'p2', 'new-password'), show()], async x => { twoPass(x); await cloud.changePassword(x.p0, x.p1); dlg.close(); toast('Password changed.') }, 'Change'))), btn('Save encrypted backup', backup),
      btn('Delete this file', () => askDelete(vault.v.lock, conf ? 'from GitHub and from this device' : 'from this device', conf ? 'Your calendar link stops working. Other devices keep their copy until you delete it there.' : '', async () => { await cloud.removeEverywhere(); await locked() }), 'plain')),
    h('p', { class: 'n' }, 'MyThings ' + VERSION));
}
function calendarSettings() {
  const conf = vault.v.conf, list = cloud.calendars(vault.v.data), all = [...cloud.sources().map(s => ({ ...s, ...list.find(k => k.id === s.id) })), ...list.filter(k => !cloud.sources().some(s => s.id === k.id))];
  const colors = cloud.colorsOf(vault.v.data), rows = all.map(k => h('div', { class: 'cal' }, h('span', {}, h('b', {}, k.name), k.read ? `, ${k.events.length} appointments, read ${m.dayName(new Date(k.read), now())} ${m.clock(new Date(k.read))}` : cloud.reading() ? ', being read' : ', not read yet', cloud.failed.has(k.id) && `. Last attempt: ${cloud.failed.get(k.id)}`), swatches(k.name, colors[k.id], c => cloud.setColor(k.id, c)), btn('Remove', () => { cloud.dropCalendar(k.id); settings() }, 'plain')));
  const file = btn('Open a calendar file', () => { const i = h('input', { type: 'file', accept: '.ics,text/calendar', onchange: async () => { try { const t = await i.files[0].text(), name = calendarName(t) || i.files[0].name.replace(/\.ics$/i, ''); cloud.keepCalendar('file-' + name, name, t); settings() } catch { toast('This calendar could not be read.') } } }); i.click() }, 'plain');
  if (!conf) return [...rows, h('p', {}, 'Connect your repository first. Until then, you can open calendar files.'), h('div', { class: 'foot' }, file)];
  if (!cloud.ready()) return [...rows, h('p', {}, 'Google and Apple do not let web pages read calendar links. Your private repository can do it for MyThings: when you refresh, GitHub reads your calendars and hands them back encrypted.'),
    h('ol', {}, h('li', {}, out('https://github.com/settings/personal-access-tokens', 'Open your access key on GitHub'), ' and choose Edit. Under "Repository permissions", add Secrets and Workflows, both "Read and write", and save. The key itself stays the same.'), h('li', {}, 'Come back and set it up here. This is needed only once, not on every device.')),
    form([], async () => { await cloud.setUp(); if (!vault.v) return; if (cloud.sources().length) { refresh(true); settings() } else addCalendar() }, 'Set up'), h('div', { class: 'foot' }, file)];
  return [...rows, h('div', { class: 'foot' }, btn('Add a calendar', addCalendar), cloud.sources().length > 0 && h('button', { type: 'button', class: 'btn', disabled: cloud.reading(), onclick: () => refresh() }, cloud.reading() ? 'Reading …' : 'Refresh now'), file)];
}
function addCalendar() {
  let color = cloud.freeColor(Object.values(cloud.colorsOf(vault.v.data)));
  dialog('Add a calendar', h('p', {}, 'Google: open the calendar settings on a computer, choose the calendar and copy "Secret address in iCal format". Apple: share the calendar as a public calendar and copy its link.'), form([field('Name', { name: 'name', placeholder: 'For example: Work', maxlength: 40 }), field('Address', { name: 'url', placeholder: 'https:// or webcal://', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }), h('div', { class: 'f' }, 'Colour in the Diary', swatches('this calendar', color, c => { color = c }))], async x => {
    const name = x.name.trim(), url = x.url.trim().replace(/^webcals?:/i, 'https:'); if (!/^https:\/\/\S+$/.test(url)) throw Error('Please paste an address that starts with https:// or webcal://'); 
    cloud.addSource(name, url, color); settings(); refresh();
  }, 'Add'), h('p', {}, 'The address is kept in your encrypted file. It reaches GitHub encrypted, and only the job that reads the calendar opens it.'));
}
async function backup() {
  await vault.save(); const f = new File([JSON.stringify((await kv.get('file:' + vault.v.lock.id)).box)], `mythings-${vault.v.lock.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => { });
  const u = URL.createObjectURL(f); h('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}

const F = funnel.screens({ h, btn, icon, form, dialog, toast, vault, cloud, ui, now, today, localDay, narrow, $, dlg, draw, list, head, entry, openTask, selectEvent, grow, linked, VIEWS });

/* ---------- running ---------- */
let later; vault.on.change = () => { clearTimeout(later); later = setTimeout(cloud.sync, 2500) };
vault.on.outside = () => { cloud.readCalendars(); outside() }; vault.on.lock = locked; vault.on.error = t => toast(t);
cloud.state.on = () => { if (vault.v && $('nav')) nav() };
narrow.addEventListener('change', () => draw());
let day = new Date().getDate(), minute = 0;
function tick() { if (!vault.v) return; if (Date.now() >= vault.v.until) return void vault.lock(); if (++minute % 12 === 0) { if (!document.hidden && minute % 36 === 0) { cloud.sync(); if (cloud.stale()) refresh(true) } if (!typing() && !dlg.open) { list(); if (day !== (day = new Date().getDate())) entry() } } }
setInterval(tick, 5000);
document.addEventListener('visibilitychange', () => { if (document.hidden) return; tick(); if (vault.v) vault.reload().catch(() => { }).then(cloud.sync).then(() => { if (vault.v && cloud.stale()) refresh(true) }) });
addEventListener('online', () => cloud.sync());
addEventListener('keydown', e => { if (e.key === 'Escape' && ui.menu) { ui.menu = false; nav() } });
if ('serviceWorker' in navigator) {
  const offer = w => { if (navigator.serviceWorker.controller) { $('#toast').replaceChildren('A new version is ready.', h('button', { type: 'button', onclick: async () => { await vault.v?.saving; w.postMessage('update') } }, 'Update now')); clearTimeout(toastTimer) } };
  let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { if (r.waiting) offer(r.waiting); r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w) }) }) }).catch(() => { });
}
handover.listen(() => { knock(); offerTasks() });
try { if (await vault.resume()) await started(); else await start() } catch (e) { gate(h('div', {}, h('h1', {}, 'MyThings'), h('p', {}, 'This browser does not allow MyThings to store data. Private windows often block it.'))) }
