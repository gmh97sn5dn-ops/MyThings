import * as vault from './vault.js'; import * as kv from './store.js'; import * as cloud from './sync.js'; import * as m from './model.js'; import { check } from './crypto.js'; import { calendarName } from './appointments.js'; import { VERSION } from './version.js';
const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg'), narrow = matchMedia('(max-width:700px)');
function h(tag, a = {}, ...kids) { // text is always inserted as text, never as HTML
  const e = document.createElement(tag);
  for (const [k, x] of Object.entries(a)) if (x == null || x === false) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), x); else if (k === 'value' || k === 'checked') e[k] = x; else e.setAttribute(k, x === true ? '' : x);
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); if (tag === 'select' && a.value != null) e.value = a.value; return e;
}
const ICON = { inbox: 'M3 13l3-9h12l3 9v7H3zM3 13h5l1.500 3h5L16 13h5', diary: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4', planned: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 3', projects: 'M3 6h7l2 3h9v10H3z', done: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8 12l3 3 5-6', back: 'M15 5l-7 7 7 7', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H8', lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 5v4h4V5zM7 15v4h4v-4z', menu: 'M4 7h16M4 12h16M4 17h16', clip: 'M19 11l-7.500 7.500a4 4 0 0 1-6-6L13 5a3 3 0 0 1 4 4l-7 7', link: 'M4 5h16v15H4zM4 10h16M9 15h6' };
function icon(name, size = 26) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[name]); s.append(p); return s }
const btn = (text, onclick, cls = '', type = 'button') => h('button', { type, class: 'btn ' + cls, onclick }, text);
let toastTimer; function toast(text, action, run) { clearTimeout(toastTimer); const box = $('#toast'); try { box.hidePopover(); box.showPopover() } catch { } // above an open dialog
  $('#toast').replaceChildren(text, ...(action ? [h('button', { type: 'button', onclick: () => { $('#toast').replaceChildren(); run() } }, action)] : [])); toastTimer = setTimeout(() => $('#toast').replaceChildren(), action ? 8000 : 4000) }
const OWNER = /^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1];
const VIEWS = { inbox: 'Inbox', diary: 'Diary', planned: 'Planned', projects: 'Projects', done: 'Done' };
const ui = { view: 'inbox', sel: null, open: false, menu: false, picked: new Set(), tag: '', draft: '', newProject: false };

/* ---------- choosing a file, login ---------- */
const gate = (...kids) => { if (dlg.open) dlg.close(); app.replaceChildren(h('div', { class: 'gate' }, ...kids)) };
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
  if (dlg.open) dlg.close(); $('#toast').replaceChildren(); cloud.forget(); Object.assign(ui, { view: 'inbox', sel: null, open: false, menu: false, draft: '', tag: '' }); ui.picked.clear(); app.replaceChildren();
  const f = (await vault.files()).find(x => x.id === id); f ? login(f.box, start) : start();
}
async function started() { cloud.readCalendars(); draw(); await cloud.sync(); if (cloud.stale()) refresh(true) }
async function refresh(quiet) { if (!quiet) toast('Reading your calendars …'); const bad = await cloud.refresh(); if (!vault.v) return; if (bad.length) toast(bad.join(' ')); else if (!quiet) toast('Calendars are up to date.') }

/* ---------- drawing ---------- */
const now = () => new Date(), task = () => vault.v.data.items[ui.sel], typing = () => document.activeElement?.matches?.('#entry input:not([type=checkbox]),#entry textarea,#list input.t,.add input') && !!document.activeElement.value;
let waiting = false;
const outside = () => { if (!vault.v) return; if (typing()) waiting = true; else draw() }; // news from other devices never interrupts typing
document.addEventListener('focusout', () => setTimeout(() => { if (waiting && vault.v && !typing()) { waiting = false; draw() } }, 300));
function draw() {
  if (!vault.v) return; if (ui.sel && !task()) { ui.sel = null; ui.open = false }
  if (!$('.shell')) app.replaceChildren(h('div', { class: 'shell' }, h('nav', { 'aria-label': 'Main menu' }), h('main', {}, h('header'), h('section', { id: 'list', 'aria-label': 'List' }), h('div', { class: 'bottom' }), h('section', { id: 'entry', 'aria-label': 'Entry' }))));
  $('.shell').onclick = e => { if (ui.menu && !e.target.closest('nav,header')) { ui.menu = false; nav() } };
  nav(); head(); list(); entry();
}
function nav() {
  $('.shell').classList.toggle('menu', ui.menu);
  const go = v => () => { Object.assign(ui, { view: v, menu: false, open: false }); ui.picked.clear(); draw(); $('#list').scrollTop = 0 };
  $('nav').replaceChildren(...Object.entries(VIEWS).map(([v, name]) => h('button', { type: 'button', 'aria-current': ui.view === v ? 'page' : null, onclick: go(v) }, icon(v, 30), name)),
    h('button', { type: 'button', class: 'low', onclick: () => { ui.menu = false; nav(); settings() } }, icon('settings', 28), 'Settings', cloud.state.bad && h('span', { class: 'sync' }, 'Sync problem')),
    h('button', { type: 'button', onclick: () => vault.lock() }, icon('lock', 28), 'Lock'));
}
const addForm = () => { const i = h('input', { 'aria-label': 'New task', placeholder: 'New task for the inbox', value: ui.draft, enterkeyhint: 'done', autocomplete: 'off', oninput: () => { ui.draft = i.value; vault.busy() } }); return h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const t = i.value.trim(); if (!t) return; ui.draft = i.value = ''; const id = vault.add(t); if (ui.view === 'inbox' && !narrow.matches) { ui.sel = id; entry() } else if (ui.view !== 'inbox') toast('Added to the inbox.'); list(); head(true) } }, i, btn('Add', null, 'dark', 'submit')) };
function head(keep) { // keep: leave the "new task" field alone while someone types in it
  const n = m.groups(ui.view, vault.v.data, cloud.state.events, now(), ui.tag).flatMap(g => g.rows).filter(r => r.task).length, count = n + (n === 1 ? ' task' : ' tasks'); if (keep && $('header .n')) return void ($('header .n').textContent = count);
  const tags = m.tags(vault.v.data), mob = narrow.matches; if (ui.tag && !tags.includes(ui.tag)) ui.tag = '';
  const all = o => () => { const ids = [...ui.picked]; ui.picked.clear(); ids.forEach(id => vault.edit(id, o(id))); draw() }, today = () => { const d = now(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
  $('header').replaceChildren(...(ui.picked.size ? [h('div', { class: 'bulk' }, h('b', {}, ui.picked.size + ' selected'),
    ui.view === 'done' ? btn('Not done', all(() => ({ done: '' }))) : [btn('Done', all(() => ({ done: new Date().toISOString() }))), btn('Today', all(() => ({ date: today(), time: '', ev: null }))), btn('Urgent', all(() => ({ urgent: true }))),
    h('select', { class: 'field', 'aria-label': 'Move to project', onchange: e => { const p = e.target.value; all(() => ({ project: p === ' ' ? '' : p }))() } }, h('option', { value: '' }, 'Move to …'), h('option', { value: ' ' }, 'No project'), m.projects(vault.v.data).map(p => h('option', {}, p)))],
    btn('Delete', () => { const back = [...ui.picked].map(id => vault.remove(id)); ui.picked.clear(); draw(); toast(back.length + ' deleted.', 'Undo', () => { back.forEach(f => f?.()); draw() }) }), btn('Cancel', () => { ui.picked.clear(); draw() }, 'plain'))]
    : [mob && h('button', { type: 'button', class: 'ic', 'aria-label': 'Open menu', onclick: () => { ui.menu = !ui.menu; nav() } }, icon('menu', 28)), h('h1', {}, VIEWS[ui.view]), h('span', { class: 'n' }, count),
    tags.length > 0 && h('select', { class: 'field', 'aria-label': 'Show tag', value: ui.tag, onchange: e => { ui.tag = e.target.value; list(); head(true) } }, h('option', { value: '' }, 'All tags'), tags.map(t => h('option', {}, t))), !mob && addForm()].filter(Boolean)));
  if (mob) { if (!$('.bottom form') || $('.bottom input').value !== ui.draft) $('.bottom').replaceChildren(addForm()); $('.bottom').hidden = false } else { $('.bottom').replaceChildren(); $('.bottom').hidden = true }
}
const finish = id => { const t = vault.v.data.items[id]; vault.edit(id, { done: t.done ? '' : new Date().toISOString() }); if (ui.sel === id) { ui.open = false; if (!t.done) ui.sel = null } draw(); toast(t.done ? 'Back on the list.' : 'Done.', 'Undo', () => { vault.edit(id, { done: t.done }); draw() }) };
function list() {
  const box = $('#list'), top = box.scrollTop, mob = narrow.matches, gs = m.groups(ui.view, vault.v.data, cloud.state.events, now(), ui.tag);
  const row = r => {
    if (r.event) return h('div', { class: 'row event' }, icon('diary', 20), h('span', { class: 't' }, r.event.title), h('small', {}, r.event.cal), h('span', { class: 'w' }, r.event.allDay ? 'All day' : m.clock(new Date(r.event.start)) + (r.event.end > r.event.start ? '–' + m.clock(new Date(r.event.end)) : '')));
    const t = r.task, when = m.dueText(r.due, now()) || (t.urgent ? 'Urgent' : ''), info = [ui.view !== 'projects' && t.project, ...t.tags].filter(Boolean).join(' · '), icons = [t.ev && icon('link', 18), t.links.length > 0 && icon('clip', 18)];
    return h('div', { class: `row ${r.status} ${!mob && ui.sel === t.id ? 'on' : ''}`, 'data-id': t.id },
      h('label', { class: 'box' }, h('input', { type: 'checkbox', 'aria-label': 'Select ' + t.title, checked: ui.picked.has(t.id), onchange: e => { ui.picked[e.target.checked ? 'add' : 'delete'](t.id); head() } })),
      mob ? h('button', { type: 'button', class: 'open', onclick: () => { ui.sel = t.id; ui.open = true; ui.newProject = false; entry() } }, h('b', {}, t.title), (when || info || t.ev || t.links.length > 0) && h('span', {}, when && h('i', {}, when), info, icons))
        : [h('input', { class: 't', 'aria-label': 'Task title', value: t.title, onfocus: () => select(t.id), oninput: e => { vault.edit(t.id, { title: e.target.value }); const o = $('#entry .title'); if (o && ui.sel === t.id) o.value = e.target.value }, onkeydown: e => { if (e.key === 'Enter') e.target.blur() } }), h('span', { class: 'is' }, icons), h('span', { class: 'm' }, info), h('span', { class: 'd' }, when)],
      h('button', { type: 'button', class: 'ic', 'aria-label': (t.done ? 'Not done: ' : 'Mark done: ') + t.title, onclick: () => finish(t.id) }, icon(t.done ? 'undo' : 'done', 24)));
  };
  const EMPTY = { inbox: 'Nothing in the inbox.', diary: 'No tasks with a date and no appointments.', planned: 'No tasks with a date yet.', projects: 'No projects yet. Choose a task and give it a project.', done: 'Nothing done yet.' };
  const bar = ui.view === 'diary' && cloud.sources().length > 0 && h('div', { class: 'refresh' }, btn('Refresh calendars', () => refresh(), 'plain'));
  box.replaceChildren(...(bar ? [bar] : []), ...(gs.some(g => g.rows.length) ? gs.flatMap(g => [g.name && h('h2', {}, g.name, g.project && btn('Rename', () => rename(g.name), 'plain')), ...g.rows.map(row)]).filter(Boolean) : [h('p', { class: 'empty' }, ui.tag ? 'No tasks with this tag here.' : EMPTY[ui.view])])); box.scrollTop = top;
}
function select(id) { if (ui.sel === id) return; ui.sel = id; ui.newProject = false; for (const r of document.querySelectorAll('.row[data-id]')) r.classList.toggle('on', r.dataset.id === id); entry() }
function rename(old) { dialog('Rename project', form([h('label', { class: 'f' }, 'Name', h('input', { class: 'field', name: 'n', value: old, required: true }))], x => { const n = x.n.trim(); if (!n) return; for (const [id, t] of Object.entries(vault.v.data.items)) if (t.project === old) vault.edit(id, { project: n }); dlg.close(); draw() }, 'Rename')) }

function entry() {
  const box = $('#entry'), t = task(), id = ui.sel, mob = narrow.matches; box.hidden = mob && !(ui.open && t);
  if (!t) return void box.replaceChildren(h('p', { class: 'empty' }, 'Choose a task in the list to see and edit it here.'));
  const set = (o, redraw) => { vault.edit(id, o); list(); head(true); if (redraw) entry() }, top = ($('#entry .body') ?? box).scrollTop, events = cloud.state.events, d = m.due(t, events);
  const title = h(mob ? 'textarea' : 'input', { class: 'title', 'aria-label': 'Title', rows: mob ? 2 : null, value: t.title, oninput: e => { const v = e.target.value.replace(/\n/g, ' '); vault.edit(id, { title: v }); const o = document.querySelector(`.row[data-id="${id}"] .t,.row[data-id="${id}"] .open b`); if (o) o.matches('input') ? o.value = v : o.textContent = v } });
  const projects = m.projects(vault.v.data), known = m.tags(vault.v.data), soon = [...events.values()].map(e => ({ e, at: m.eventStart(e) })).filter(x => x.at > now() || x.e.id === t.ev?.id).sort((a, b) => a.at - b.at);
  const project = ui.newProject ? h('input', { class: 'field', 'aria-label': 'New project', placeholder: 'Name of the new project', onkeydown: e => { if (e.key === 'Enter') e.target.blur() }, onblur: e => { if (!ui.newProject) return; ui.newProject = false; const n = e.target.value.trim(); if (n) set({ project: n }, true); else entry() } })
    : h('select', { class: 'field', value: t.project, onchange: e => { if (e.target.value === ' ') { ui.newProject = true; entry(); $('[aria-label="New project"]').focus() } else set({ project: e.target.value }) } }, h('option', { value: '' }, 'None'), [...new Set([...projects, t.project])].filter(Boolean).map(p => h('option', {}, p)), h('option', { value: ' ' }, 'New project …'));
  const newTag = h('input', { class: 'field', 'aria-label': 'New tag', placeholder: 'New tag', autocapitalize: 'off', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); addTag(true) } }, onblur: () => addTag(false) });
  const addTag = focus => { const n = newTag.value.trim().replace(/,+$/, ''); newTag.value = ''; if (n && !task()?.tags.includes(n)) { set({ tags: [...task().tags, n] }, true); head(); if (focus) $('[aria-label="New tag"]').focus() } };
  const a = h('div', { class: 'a' }, h('label', { class: 'f' }, 'Project', project), h('div', { class: 'f' }, 'Tags', h('div', { class: 'chips' }, [...new Set([...known, ...t.tags])].map(n => h('button', { type: 'button', class: 'chip tag', 'aria-pressed': String(t.tags.includes(n)), onclick: () => { const c = task().tags; set({ tags: c.includes(n) ? c.filter(x => x !== n) : [...c, n] }, true) } }, n))), newTag),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: t.urgent, onchange: e => set({ urgent: e.target.checked }) }), 'Urgent'));
  const evLabel = (e, at) => `${m.dayName(at, now())}${e.allDay ? '' : ' ' + m.clock(at)}: ${e.title}`;
  const OFF = [[0, 'At the start'], [1, '1 hour before'], [2, '2 hours before'], [12, '12 hours before'], [24, '24 hours before'], [48, '2 days before'], [72, '3 days before'], [168, '1 week before'], [336, '2 weeks before']];
  const b = h('div', { class: 'b' },
    (events.size > 0 || t.ev) && h('label', { class: 'f' }, 'Linked appointment', h('select', { class: 'field', value: t.ev?.id ?? '', onchange: e => { const x = events.get(e.target.value); set({ ev: x ? { id: x.id, title: x.title, at: x.start, allDay: !!x.allDay, off: task().ev?.off ?? 24 } : null }, true) } }, h('option', { value: '' }, 'None'), t.ev && !events.has(t.ev.id) && h('option', { value: t.ev.id }, t.ev.title), soon.map(({ e, at }) => h('option', { value: e.id }, evLabel(e, at))))),
    t.ev ? [h('label', { class: 'f' }, 'Due before the appointment', h('select', { class: 'field', value: String(t.ev.off), onchange: e => set({ ev: { ...task().ev, off: Number(e.target.value) } }, true) }, OFF.map(([n, s]) => h('option', { value: String(n) }, s)))), h('div', {}, 'Due ', h('b', {}, m.dueText(d, now()))), d.missing && events.size > 0 && m.eventStart({ start: t.ev.at, allDay: t.ev.allDay }) > now() && h('div', { class: 'note' }, 'This appointment is no longer in your calendar. The last known time is kept.')]
      : [h('div', { class: 'two' }, h('label', { class: 'f' }, 'Date', h('input', { class: 'field', type: 'date', value: t.date, onchange: e => { const v = e.target.value; const was = !!task().date; set(v ? { date: v } : { date: '', time: '' }); $('#entry input[type=time]').disabled = !v; if (!v && was) $('#entry input[type=time]').value = '' } })), h('label', { class: 'f' }, 'Time', h('input', { class: 'field', type: 'time', value: t.time, disabled: !t.date, onchange: e => set({ time: e.target.value }) })))]);
  const c = h('div', { class: 'c' }, h('label', { class: 'f' }, 'Notes', h('textarea', { class: 'field', rows: 3, value: t.notes, oninput: e => vault.edit(id, { notes: e.target.value }) })),
    h('div', { class: 'chips' }, t.links.map((l, i) => h('span', { class: 'chip' }, icon('clip', 16), h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.name), h('button', { type: 'button', 'aria-label': 'Remove link ' + l.name, onclick: () => set({ links: task().links.filter((_, j) => j !== i) }, true) }, '×'))), btn('Add Drive or iCloud link', () => addLink(id), 'plain')));
  const other = t.prev && h('div', { class: 'note' }, `Two devices changed this task. The other version is “${t.prev.title}”. `, btn('Use the other one', () => { const { prev, updated, ...mine } = task(); const { updated: _, ...p } = prev; vault.edit(id, { ...p, prev: undefined }); draw() }, 'plain'), btn('Keep this one', () => { vault.edit(id, { prev: undefined }); draw() }, 'plain'));
  const del = btn('Delete task', () => { const undo = vault.remove(id); ui.open = false; draw(); toast('Deleted.', 'Undo', () => { undo?.(); draw() }) }, 'plain'), ok = btn(t.done ? 'Not done' : 'Done', () => finish(id), 'dark'), cols = h('div', { class: 'cols' }, a, b, c), foot = h('div', { class: 'foot' }, del);
  if (mob) box.replaceChildren(h('div', { class: 'bar' }, h('button', { type: 'button', class: 'ic', 'aria-label': 'Back to the list', onclick: () => { ui.open = false; draw() } }, icon('back', 28)), h('span', {}, VIEWS[ui.view]), ok), h('div', { class: 'body' }, title, other || '', cols, foot));
  else box.replaceChildren(h('div', { class: 'head' }, title, ok), other || '', cols, foot);
  ($('#entry .body') ?? box).scrollTop = box.dataset.id === id ? top : 0; box.dataset.id = id;
}
function addLink(id) {
  dialog('Add a link', h('p', {}, 'In Google Drive or iCloud Drive, share the file and copy its link. Who can open the file is decided there.'), form([h('label', { class: 'f' }, 'Link', h('input', { class: 'field', name: 'url', type: 'url', placeholder: 'https://…', autocapitalize: 'off', required: true })), h('label', { class: 'f' }, 'Name', h('input', { class: 'field', name: 'name', placeholder: 'For example: Receipts 2026' }))], x => {
    let u; try { u = new URL(x.url.trim()) } catch { } if (u?.protocol !== 'https:') throw Error('Please paste a link that starts with https://');
    const place = /(^|\.)icloud\.com$/.test(u.hostname) ? 'iCloud' : /(^|\.)google\.com$/.test(u.hostname) ? 'Drive' : u.hostname, name = x.name.trim(); vault.edit(id, { links: [...vault.v.data.items[id].links, { url: u.href, name: name ? `${name} (${place})` : `File (${place})` }] }); dlg.close(); draw();
  }, 'Add'));
}

/* ---------- settings ---------- */
function dialog(title, ...kids) { dlg.replaceChildren(h('h1', {}, title), h('div', { class: 'stack' }, kids.flat(9).filter(Boolean)), h('div', { class: 'foot' }, btn('Close', () => dlg.close(), 'plain'))); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0 }
const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const KEY = 'https://github.com/settings/personal-access-tokens/new?name=MyThings&description=Syncs+MyThings+between+my+devices&expires_in=365&contents=write&gists=write';
function settings() {
  const conf = vault.v.conf, feed = vault.meta('feed'), wait = f => async e => { const b = e.target; b.disabled = true; try { await f() } catch (x) { toast(x.message) } b.disabled = false; if (vault.v && dlg.open) settings() };
  const copy = t => navigator.clipboard.writeText(t).then(() => toast('Copied.'), () => toast('Copying is not possible here.'));
  dialog('Settings',
    h('h2', {}, 'Sync between your devices'),
    conf ? [h('p', {}, `Connected to ${conf.repo}. `, h('b', {}, cloud.state.text)), cloud.state.gone && h('div', { class: 'foot' }, btn('Upload it again', wait(async () => { await vault.setConf({ ...conf, base: {}, sent: false }); await cloud.sync() }))), cloud.state.box && form([pass('New password', 'p1', 'current-password'), show()], async x => { await cloud.adopt(cloud.state.box, x.p1); await cloud.sync(); draw(); settings() }, 'Continue with it'), h('div', { class: 'foot' }, btn('Sync now', wait(cloud.sync)), btn('Disconnect this device', wait(async () => { await vault.setConf(null); cloud.state.text = ''; cloud.state.bad = cloud.state.gone = false; cloud.state.box = null }), 'plain'))]
      : [h('ol', {}, h('li', {}, out(KEY, 'Create an access key on GitHub'), '. Under "Repository access", choose "Only select repositories" and then MyThings-data. The permissions are already filled in: Contents and Gists.'), h('li', {}, 'Copy the key and paste it here. Keep it in your password manager for your other devices.')),
      form(repoFields(), async x => { const r = await cloud.look(x.repo, x.token); await vault.setConf(r.conf); await cloud.sync(); if (cloud.state.bad) toast(cloud.state.text); if (vault.v) { draw(); settings() } }, 'Connect')],
    h('h2', {}, 'Calendars shown in MyThings'), ...calendarSettings(),
    h('h2', {}, 'Your tasks in other calendars'),
    !conf ? h('p', {}, 'Connect your repository first.') : feed ? [h('p', {}, 'Subscribe to this address in Apple Calendar or Google Calendar. Google may take up to a day to show changes. Anyone who has the address can read the shortened titles and times.'), h('code', {}, feed.url), h('div', { class: 'foot' }, btn('Copy address', () => copy(feed.url)), btn('Switch off', wait(async () => { await cloud.stopFeed() }), 'plain'))]
      : [h('p', {}, 'Creates an address with the shortened titles and times of your planned tasks. It is not encrypted: anyone who has the address can read it. Notes, links, projects and tags are never included.'), h('div', { class: 'foot' }, btn('Create address', wait(cloud.startFeed)))],
    h('h2', {}, 'This file'),
    h('p', {}, h('b', {}, vault.v.lock.name), vault.v.lock.user && `, user name ${vault.v.lock.user}`),
    h('div', { class: 'foot' }, btn('Change password', () => dialog('Change password', h('p', {}, 'Your other devices ask for the new one at their next sync. Older backups still open with the old one.'), form([pass('Current password', 'p0', 'current-password'), pass('New password', 'p1', 'new-password'), pass('New password again', 'p2', 'new-password'), show()], async x => { twoPass(x); await cloud.changePassword(x.p0, x.p1); dlg.close(); toast('Password changed.') }, 'Change'))), btn('Save encrypted backup', backup),
      btn('Delete this file', () => askDelete(vault.v.lock, conf ? 'from GitHub and from this device' : 'from this device', conf ? 'Your calendar link stops working. Other devices keep their copy until you delete it there.' : '', async () => { await cloud.removeEverywhere(); await locked() }), 'plain')),
    h('p', { class: 'n' }, 'MyThings ' + VERSION));
}
const DEPLOY = 'https://deploy.workers.cloudflare.com/?url=https://github.com/gmh97sn5dn-ops/MyThings/tree/main/relay';
function calendarSettings() {
  const relay = vault.meta('relay'), list = cloud.calendars(vault.v.data), all = [...cloud.sources().map(s => ({ ...s, ...list.find(k => k.id === s.id) })), ...list.filter(k => !cloud.sources().some(s => s.id === k.id))];
  const rows = all.map(k => h('div', { class: 'cal' }, h('span', {}, h('b', {}, k.name), k.read ? `, ${k.events.length} appointments, read ${m.dayName(new Date(k.read), now())} ${m.clock(new Date(k.read))}` : ', not read yet'), btn('Remove', () => { cloud.dropCalendar(k.id); settings() }, 'plain')));
  const file = btn('Open a calendar file', () => { const i = h('input', { type: 'file', accept: '.ics,text/calendar', onchange: async () => { try { const t = await i.files[0].text(), name = calendarName(t) || i.files[0].name.replace(/\.ics$/i, ''); cloud.keepCalendar('file-' + name, name, t); settings() } catch { toast('This calendar could not be read.') } } }); i.click() }, 'plain');
  if (!relay?.url) return [...rows, h('p', {}, 'Google and Apple do not let web pages read calendar links. A small relay in your own free Cloudflare account does it for MyThings. It stores nothing, and only your key opens it.'),
    h('div', { class: 'foot' }, btn(relay ? 'Continue the setup' : 'Set up the relay', () => { if (!relay) vault.setMeta('relay', { url: '', key: [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('') }); relaySetup() }), file)];
  return [...rows, h('div', { class: 'foot' }, btn('Add a calendar', addCalendar), all.length > 0 && btn('Refresh now', async e => { e.target.disabled = true; await refresh(); if (vault.v && dlg.open) settings() }), file, btn('Change relay', relaySetup, 'plain'))];
}
function relaySetup() {
  const relay = vault.meta('relay');
  dialog('Calendar relay', h('ol', {}, h('li', {}, 'Copy this key:', h('div', { class: 'foot' }, h('code', {}, relay.key), btn('Copy', () => navigator.clipboard.writeText(relay.key).then(() => toast('Copied.'), () => toast('Copying is not possible here.'))))), h('li', {}, out(DEPLOY, 'Open Cloudflare'), ' and create a free account or log in. Connect GitHub when asked: Cloudflare puts a copy of the relay there. Paste the key as RELAY_KEY and deploy.'), h('li', {}, 'Copy the address of the finished relay. It ends with workers.dev. Paste it here.')),
    form([field('Address of the relay', { name: 'url', type: 'url', placeholder: 'https://mythings-relay.….workers.dev', value: relay.url, autocapitalize: 'off' })], async x => {
      let u; try { u = new URL(x.url.trim()) } catch { } if (u?.protocol !== 'https:' || !u.hostname.endsWith('.workers.dev')) throw Error('The address must start with https:// and end with workers.dev');
      const next = { key: relay.key, url: u.origin + '/' }; await cloud.testRelay(next); vault.setMeta('relay', next); vault.on.change(); cloud.sources().length ? settings() : addCalendar();
    }, 'Connect'));
}
function addCalendar() {
  dialog('Add a calendar', h('p', {}, 'Google: open the calendar settings on a computer, choose the calendar and copy "Secret address in iCal format". Apple: share the calendar as a public calendar and copy its link.'), form([field('Name', { name: 'name', placeholder: 'For example: Work', maxlength: 40 }), field('Address', { name: 'url', placeholder: 'https:// or webcal://', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' })], async x => {
    const name = x.name.trim(), url = x.url.trim().replace(/^webcals?:/i, 'https:'); if (!/^https:\/\/\S+$/.test(url)) throw Error('Please paste an address that starts with https:// or webcal://'); const id = m.uid(), text = await cloud.fetchCalendar(url); if (!vault.v) return;
    cloud.keepCalendar(id, name, text); vault.setMeta('sources', [...cloud.sources(), { id, name, url }]); settings(); toast(name + ' was added.');
  }, 'Add'), h('p', {}, 'The address is stored only in your encrypted file.'));
}
async function backup() {
  await vault.save(); const f = new File([JSON.stringify((await kv.get('file:' + vault.v.lock.id)).box)], `mythings-${vault.v.lock.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => { });
  const u = URL.createObjectURL(f); h('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}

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
try { if (await vault.resume()) await started(); else await start() } catch (e) { gate(h('div', {}, h('h1', {}, 'MyThings'), h('p', {}, 'This browser does not allow MyThings to store data. Private windows often block it.'))) }
