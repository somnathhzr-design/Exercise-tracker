// js/tabs/sessions.js
// Sessions tab. Three views inside one tab:
//   1. Sessions list      (open a session, "+ New" popup, restore archived ones)
//   2. Session editor     (name, icon, ordered exercises with planned sets and duration)
//   3. Exercises          (the library: "+ New" or tap one to edit it in a popup)
// The session editor works on a DRAFT, like the weekly plan: nothing is written
// until "Save session" (one transaction). Library changes save straight away.

import {
  LOAD_TYPES, DEFAULT_PLANNED_SETS, parseDuration, formatDuration,
  listExercises, getExercise, createExercise, updateExercise, archiveExercise, restoreExercise,
  listSessions, getSession, getSessionExercises, createSession, saveSession, archiveSession, restoreSession,
} from '../data/library-data.js';
import { WEEKDAYS, getWeeklyPlan } from '../data/plan-data.js';
import { iconSvg, loadIconTags, suggestIcon, pickIcon } from '../icons.js';
import { el, openSheet, closeSheet } from '../ui.js';

const $ = (id) => document.getElementById(id);
let ctx;
let view = 'sessions';          // 'sessions' | 'editor' | 'library'
let draft = null;               // session editor draft
let draftDb = null;
let exSheetMode = 'new';        // exercise popup: 'new' | 'edit' | 'new-add' (create and add to the draft)
let editingExerciseId = null;
let exType = 'weight';          // load type chosen in the exercise popup
let itemIndex = null;           // draft item open in the item popup
const SETS_MIN = 1, SETS_MAX = 50;

function say(elId, text, kind = 'ok') {
  $(elId).textContent = text;
  $(elId).className = kind;
}

// ---------- icon choice buttons ----------
// Shows the chosen icon on a button. Tapping opens the picker. While a NEW name
// is being typed (and the user has not picked an icon), the icon is suggested
// automatically from the name.
function iconChoice(button, nameInput, onChange = () => {}) {
  const state = { icon: '', picked: false, auto: true };
  let timer = null;
  const draw = () => {
    button.replaceChildren(iconSvg(state.icon));
    button.title = state.icon ? `Icon: ${state.icon}. Tap to change.` : 'Default icon. Tap to choose one.';
  };
  button.addEventListener('click', async () => {
    const chosen = await pickIcon(state.icon);
    document.body.classList.add('no-scroll');   // the picker sits on top of a popup or page
    if (!document.querySelector('.sheet-overlay:not([hidden])')) document.body.classList.remove('no-scroll');
    if (chosen === undefined) return;          // cancelled
    state.icon = chosen;
    state.picked = true;
    draw();
    onChange();
  });
  nameInput.addEventListener('input', () => {
    if (!state.auto || state.picked) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        state.icon = suggestIcon(nameInput.value, await loadIconTags()) || '';
        draw();
      } catch (err) { console.error(err); }
    }, 250);
  });
  draw();
  return {
    get: () => state.icon,
    // auto = true for a new item (suggest while typing), false when editing an existing one
    set(icon, auto) { state.icon = icon || ''; state.picked = false; state.auto = auto; draw(); },
  };
}
let newSessionIcon, editorIcon, exIcon;

// One row of a list: icon bubble, title, small grey line, then a chevron or a button
function listRow({ icon, title, sub, archivedTag, onClick, extra }) {
  const li = el('li', 'row');
  const bubble = el('span', 'bubble');
  bubble.appendChild(iconSvg(icon));
  const grow = el('div', 'grow');
  const t = el('div', 't', title);
  if (archivedTag) t.appendChild(el('span', 'muted', ' (archived)'));
  grow.appendChild(t);
  if (sub) grow.appendChild(el('div', 's', sub));
  li.append(bubble, grow);
  if (extra) li.appendChild(extra);
  if (onClick) { li.classList.add('tap'); li.appendChild(el('span', 'chev', '›')); li.addEventListener('click', onClick); }
  return li;
}

function restoreButton(onClick) {
  const b = el('button', 'small-btn', 'Restore');
  b.type = 'button';
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}

// ---------- start-up and view switching ----------
export function init(context) {
  ctx = context;
  $('seg-sessions').addEventListener('click', () => showView('sessions'));
  $('seg-library').addEventListener('click', () => showView('library'));
  $('sessions-new').addEventListener('click', () => (view === 'library' ? openExerciseSheet('new') : openNewSession()));

  // close buttons and tapping the dark area close any popup
  document.querySelectorAll('#tab-sessions .sheet-overlay').forEach((ov) => {
    ov.querySelector('.sheet-cancel').addEventListener('click', () => closeSheet(ov));
    ov.addEventListener('click', (e) => { if (e.target === ov) closeSheet(ov); });
  });

  newSessionIcon = iconChoice($('new-session-icon'), $('new-session-name'));
  $('new-session-form').addEventListener('submit', onCreateSession);

  editorIcon = iconChoice($('se-icon'), $('se-name'), () => setDirty(true));
  $('se-name').addEventListener('input', () => setDirty(true));
  $('se-back').addEventListener('click', () => leaveEditorThen(() => showView('sessions')));
  $('se-add').addEventListener('click', openPicker);
  $('pick-new').addEventListener('click', () => { closeSheet($('pick-sheet')); openExerciseSheet('new-add'); });
  $('se-save').addEventListener('click', onSaveSession);
  $('se-discard').addEventListener('click', () => { openEditor(draft.id); say('se-msg', 'Changes discarded.'); });
  $('se-archive').addEventListener('click', onArchiveSession);
  $('item-form').addEventListener('submit', onItemDone);
  $('item-remove').addEventListener('click', onItemRemove);

  exIcon = iconChoice($('ex-icon'), $('ex-name'));
  $('ex-form').addEventListener('submit', onSaveExercise);
  $('ex-archive').addEventListener('click', onArchiveExercise);
  $('ex-type').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    if (!b.disabled) { exType = b.dataset.type; drawLoadType(); }
  }));
}

// Called when the tab is shown, and after an import or undo
export function refresh() {
  document.querySelectorAll('#tab-sessions .sheet-overlay').forEach((ov) => closeSheet(ov));
  if (view === 'editor' && draft && draftDb === ctx.db) {
    renderEditor();                          // keep the draft
  } else {
    draft = null;
    showView(view === 'editor' ? 'sessions' : view);
  }
}

function showView(name) {
  view = name;
  $('sessions-head').hidden = name === 'editor';
  $('sessions-view').hidden = name !== 'sessions';
  $('session-editor').hidden = name !== 'editor';
  $('library-view').hidden = name !== 'library';
  $('seg-sessions').classList.toggle('active', name !== 'library');
  $('seg-library').classList.toggle('active', name === 'library');
  $('sessions-title').textContent = name === 'library' ? 'Exercises' : 'Sessions';
  if (name === 'sessions') renderSessions();
  if (name === 'library') renderLibrary();
  window.scrollTo(0, 0);
}

function leaveEditorThen(next) {
  if (view === 'editor' && draft?.dirty && !window.confirm('Leave this session without saving your changes?')) return;
  draft = null;
  next();
}

// ---------- 1. sessions list ----------
// "Monday and Friday" from the weekly plan
function plannedDaysText(plan, sessionId) {
  const days = [];
  for (let d = 1; d <= 7; d++) if (plan[d].some((s) => s.id === sessionId)) days.push(WEEKDAYS[d - 1]);
  if (days.length === 0) return 'not planned';
  if (days.length === 1) return days[0];
  return `${days.slice(0, -1).join(', ')} and ${days.at(-1)}`;
}

function renderSessions() {
  const plan = getWeeklyPlan(ctx.db);
  const active = listSessions(ctx.db);
  $('session-list').replaceChildren(...active.map((s) => listRow({
    icon: s.icon,
    title: s.name,
    sub: `${s.exercise_count === 0 ? 'No exercises' : `${s.exercise_count} exercise${s.exercise_count === 1 ? '' : 's'}`}, ${plannedDaysText(plan, s.id)}`,
    onClick: () => openEditor(s.id),
  })));
  $('session-list').hidden = active.length === 0;
  $('session-empty').hidden = active.length > 0;

  const archived = listSessions(ctx.db, { archived: true });
  const box = $('archived-sessions');
  box.hidden = archived.length === 0;
  box.querySelector('.count').textContent = archived.length;
  box.querySelector('ul').replaceChildren(...archived.map((s) => listRow({
    icon: s.icon,
    title: s.name,
    extra: restoreButton(async () => {
      try {
        restoreSession(ctx.db, s.id);
        await ctx.save();
        renderSessions();
        say('sessions-msg', `"${s.name}" restored.`);
      } catch (err) { say('sessions-msg', err.message, 'error'); }
    }),
  })));
}

function openNewSession() {
  $('new-session-name').value = '';
  newSessionIcon.set('', true);
  say('ns-msg', '');
  openSheet($('ns-sheet'));
  $('new-session-name').focus();
}

async function onCreateSession(event) {
  event.preventDefault();
  try {
    const id = createSession(ctx.db, { name: $('new-session-name').value, icon: newSessionIcon.get() });
    await ctx.save();
    closeSheet($('ns-sheet'));
    say('sessions-msg', '');
    openEditor(id);
    say('se-msg', 'Session created. Now add its exercises.');
  } catch (err) {
    say('ns-msg', err.message, 'error');
  }
}

// ---------- 2. session editor ----------
function openEditor(id) {
  const s = getSession(ctx.db, id);
  draft = {
    id,
    archived: s.archived === 1,
    items: getSessionExercises(ctx.db, id).map((r) => ({
      exercise_id: r.exercise_id, name: r.name, load_type: r.load_type, icon: r.icon, archived: r.archived === 1,
      sets: r.planned_sets, dur: r.planned_duration_sec,
    })),
    dirty: false,
  };
  draftDb = ctx.db;
  $('se-name').value = s.name;
  editorIcon.set(s.icon, false);
  say('se-msg', '');
  showView('editor');
  setDirty(false);
  renderEditor();
}

function setDirty(value) {
  if (!draft) return;
  draft.dirty = value;
  $('se-save').disabled = !value;
  $('se-discard').hidden = !value;
  if (value) say('se-msg', 'Unsaved changes.', 'unsaved');
}

function renderEditor() {
  $('se-archived-note').hidden = !draft.archived;
  $('se-archive').hidden = draft.archived;
  const items = draft.items;
  $('se-items').replaceChildren(...items.map((it, i) => {
    const li = el('li', 'row se-item');
    li.dataset.index = i;
    const grip = el('span', 'grip');
    grip.appendChild(iconSvg('grip-vertical'));
    grip.setAttribute('aria-label', `Drag to move ${it.name}`);
    grip.addEventListener('pointerdown', (e) => startDrag(e, li));
    const grow = el('div', 'grow');
    const t = el('div', 't', it.name);
    if (it.archived) t.appendChild(el('span', 'muted', ' (archived)'));
    const sub = LOAD_TYPES[it.load_type].split(' (')[0] + (it.dur ? `, ${formatDuration(it.dur)}` : '');
    grow.append(t, el('div', 's', sub));
    grow.addEventListener('click', () => openItemSheet(i));
    li.append(grip, grow, stepper(it));
    return li;
  }));
  $('se-items').hidden = items.length === 0;
  $('se-empty').hidden = items.length > 0;
  $('se-hint').hidden = items.length === 0;
}

// − 3 sets +
function stepper(it) {
  const box = el('div', 'stepper');
  const minus = el('button', '', '−');
  const plus = el('button', '', '+');
  const label = el('b', '', '');
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', `Fewer sets for ${it.name}`);
  plus.setAttribute('aria-label', `More sets for ${it.name}`);
  const draw = () => {
    label.textContent = `${it.sets} set${it.sets === 1 ? '' : 's'}`;
    minus.disabled = it.sets <= SETS_MIN;
    plus.disabled = it.sets >= SETS_MAX;
  };
  minus.addEventListener('click', () => { it.sets = Math.max(SETS_MIN, it.sets - 1); draw(); setDirty(true); });
  plus.addEventListener('click', () => { it.sets = Math.min(SETS_MAX, it.sets + 1); draw(); setDirty(true); });
  draw();
  box.append(minus, label, plus);
  return box;
}

// Drag to reorder: the row follows the finger; on release the new order goes into the draft
function startDrag(event, li) {
  event.preventDefault();
  const list = $('se-items');
  li.classList.add('dragging');
  // Listen on the whole document: moving the row in the page would drop a capture on the grip
  const doc = document;
  const onMove = (e) => {
    const siblings = [...list.children].filter((x) => x !== li);
    const after = siblings.find((x) => {
      const r = x.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    list.insertBefore(li, after || null);
  };
  const onUp = () => {
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerup', onUp);
    doc.removeEventListener('pointercancel', onUp);
    li.classList.remove('dragging');
    const order = [...list.children].map((x) => Number(x.dataset.index));
    const changed = order.some((v, i) => v !== i);
    draft.items = order.map((i) => draft.items[i]);
    if (changed) setDirty(true);
    renderEditor();
  };
  doc.addEventListener('pointermove', onMove);
  doc.addEventListener('pointerup', onUp);
  doc.addEventListener('pointercancel', onUp);
}

// Popup for one exercise in the session: duration and Remove
function openItemSheet(i) {
  itemIndex = i;
  const it = draft.items[i];
  $('item-title').textContent = it.name;
  $('item-dur').value = formatDuration(it.dur);
  say('item-msg', '');
  openSheet($('item-sheet'));
}

function onItemDone(event) {
  event.preventDefault();
  const it = draft.items[itemIndex];
  const dur = parseDuration($('item-dur').value);
  if (Number.isNaN(dur)) { say('item-msg', 'Duration should look like 1:30 (minutes:seconds) or 45 (minutes).', 'error'); return; }
  if (dur !== it.dur) { it.dur = dur; setDirty(true); }
  closeSheet($('item-sheet'));
  renderEditor();
}

function onItemRemove() {
  draft.items.splice(itemIndex, 1);
  setDirty(true);
  closeSheet($('item-sheet'));
  renderEditor();
}

// Popup listing library exercises not yet in the session
function openPicker() {
  const available = listExercises(ctx.db).filter((e) => !draft.items.some((it) => it.exercise_id === e.id));
  $('pick-list').replaceChildren(...available.map((e) => listRow({
    icon: e.icon, title: e.name, sub: LOAD_TYPES[e.load_type].split(' (')[0],
    onClick: () => { addItem(e); closeSheet($('pick-sheet')); },
  })));
  $('pick-list').hidden = available.length === 0;
  openSheet($('pick-sheet'));
}

function addItem(e) {
  draft.items.push({
    exercise_id: e.id, name: e.name, load_type: e.load_type, icon: e.icon, archived: false,
    sets: DEFAULT_PLANNED_SETS, dur: null,
  });
  setDirty(true);
  renderEditor();
}

async function onSaveSession() {
  const items = draft.items.map((it) => ({ exercise_id: it.exercise_id, planned_sets: it.sets, planned_duration_sec: it.dur ?? null }));
  try {
    saveSession(ctx.db, draft.id, { name: $('se-name').value, icon: editorIcon.get(), items });
    await ctx.save();
    openEditor(draft.id);
    say('se-msg', 'Session saved.');
  } catch (err) {
    say('se-msg', err.message, 'error');
  }
}

async function onArchiveSession() {
  const name = getSession(ctx.db, draft.id).name;
  const extra = draft.dirty ? ' Your unsaved changes will be lost.' : '';
  if (!window.confirm(`Archive "${name}"? It disappears from the lists but stays in old logs and in the weekly plan.${extra}`)) return;
  archiveSession(ctx.db, draft.id);
  await ctx.save();
  draft = null;
  showView('sessions');
  say('sessions-msg', `"${name}" archived. You can restore it from the Archived list.`);
}

// ---------- 3. exercise library ----------
function renderLibrary() {
  const active = listExercises(ctx.db);
  $('lib-list').replaceChildren(...active.map((e) => {
    const li = listRow({ icon: e.icon, title: e.name, sub: LOAD_TYPES[e.load_type].split(' (')[0], onClick: () => openExerciseSheet('edit', e.id) });
    li.dataset.id = e.id;
    return li;
  }));
  $('lib-list').hidden = active.length === 0;
  $('ex-empty').hidden = active.length > 0;

  const archived = listExercises(ctx.db, { archived: true });
  const box = $('archived-exercises');
  box.hidden = archived.length === 0;
  box.querySelector('.count').textContent = archived.length;
  box.querySelector('ul').replaceChildren(...archived.map((e) => listRow({
    icon: e.icon,
    title: e.name,
    sub: LOAD_TYPES[e.load_type].split(' (')[0],
    extra: restoreButton(async () => {
      try {
        restoreExercise(ctx.db, e.id);
        await ctx.save();
        renderLibrary();
        say('ex-msg', `"${e.name}" restored.`);
      } catch (err) { say('ex-msg', err.message, 'error'); }
    }),
  })));
}

function drawLoadType(locked = false) {
  $('ex-type').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.type === exType);
    b.disabled = locked && b.dataset.type !== exType;
  });
}

// mode: 'new' (library), 'edit' (library, id given), 'new-add' (create and add to the session draft)
function openExerciseSheet(mode, id = null) {
  exSheetMode = mode;
  editingExerciseId = id;
  if (mode === 'edit') {
    const e = getExercise(ctx.db, id);
    $('ex-mode').textContent = e.name;
    $('ex-name').value = e.name;
    exType = e.load_type;
    exIcon.set(e.icon, false);
    $('ex-locked').hidden = e.has_logs !== 1;
    drawLoadType(e.has_logs === 1);
    $('ex-submit').textContent = 'Save';
    $('ex-archive').hidden = false;
  } else {
    $('ex-mode').textContent = 'New exercise';
    $('ex-name').value = '';
    exType = 'weight';
    exIcon.set('', true);
    $('ex-locked').hidden = true;
    drawLoadType(false);
    $('ex-submit').textContent = mode === 'new-add' ? 'Create and add' : 'Create';
    $('ex-archive').hidden = true;
  }
  say('ex-sheet-msg', '');
  openSheet($('ex-sheet'));
}

async function onSaveExercise(event) {
  event.preventDefault();
  const data = { name: $('ex-name').value, load_type: exType, icon: exIcon.get() };
  try {
    let message = '';
    let newId = null;
    if (exSheetMode === 'edit') {
      updateExercise(ctx.db, editingExerciseId, data);
      message = 'Exercise updated. The change shows everywhere it is used.';
    } else {
      newId = createExercise(ctx.db, data);
      message = `"${data.name.trim()}" added.`;
    }
    await ctx.save();                          // library changes are saved straight away
    closeSheet($('ex-sheet'));
    if (exSheetMode === 'new-add') {
      addItem(getExercise(ctx.db, newId));     // adding it to the session is part of the draft
    } else {
      renderLibrary();
      say('ex-msg', message);
    }
  } catch (err) {
    say('ex-sheet-msg', err.message, 'error');
  }
}

async function onArchiveExercise() {
  if (editingExerciseId === null) return;
  const e = getExercise(ctx.db, editingExerciseId);
  if (!window.confirm(`Archive "${e.name}"? It disappears from the pickers, but stays in old logs and in the sessions that already use it.`)) return;
  archiveExercise(ctx.db, editingExerciseId);
  await ctx.save();
  closeSheet($('ex-sheet'));
  renderLibrary();
  say('ex-msg', `"${e.name}" archived. You can restore it from the Archived list.`);
}
