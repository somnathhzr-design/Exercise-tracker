// js/tabs/weekly-plan.js
// The "Week plan" view of the User tab: seven rows, Monday to Sunday.
// Each day shows its sessions as chips (× removes one, + adds one from a popup).
// Changes are made to a draft copy on screen first (like editing records in a
// Forms block), and written to the database only when you press Save
// (like COMMIT). Discard throws the draft away.

import { WEEKDAYS, listActiveSessions, getWeeklyPlan, saveWeeklyPlan } from '../data/plan-data.js';
import { iconSvg } from '../icons.js';
import { el, openSheet, closeSheet } from '../ui.js';

const $ = (id) => document.getElementById(id);

let ctx;
let draft = null;        // { 1: [ {id, name, icon, archived} ], ..., 7: [...] }
let dirty = false;       // true when the draft differs from what is saved
let draftDb = null;      // which database the draft belongs to (changes after import)

function say(text, kind = 'ok') {
  $('wp-msg').textContent = text;
  $('wp-msg').className = kind;
}

function setDirty(value) {
  dirty = value;
  $('wp-bar').hidden = !dirty;
  if (dirty) say('');
}

export function init(context) {
  ctx = context;
  $('wp-save').addEventListener('click', onSave);
  $('wp-discard').addEventListener('click', () => { loadFromDatabase(); say('Changes discarded.'); });
  $('wp-sheet-cancel').addEventListener('click', () => closeSheet($('wp-sheet')));
  $('wp-sheet').addEventListener('click', (e) => { if (e.target === $('wp-sheet')) closeSheet($('wp-sheet')); });
}

// Called whenever the User tab is shown. Keeps an unsaved draft unless the
// database itself was replaced (import or undo).
export function refresh() {
  closeSheet($('wp-sheet'));
  if (dirty && draftDb === ctx.db) { render(); return; }
  loadFromDatabase();
}

function loadFromDatabase() {
  draft = getWeeklyPlan(ctx.db);
  draftDb = ctx.db;
  setDirty(false);
  say('');
  render();
}

function render() {
  const sessions = listActiveSessions(ctx.db);
  $('wp-no-sessions').hidden = sessions.length > 0;

  $('wp-days').replaceChildren(...[1, 2, 3, 4, 5, 6, 7].map((day) => {
    const list = draft[day];
    const li = el('li', 'row');
    li.appendChild(el('span', 'wd', WEEKDAYS[day - 1].slice(0, 3)));
    const chips = el('div', 'chips');
    if (list.length === 0) chips.appendChild(el('span', 'restlbl', 'Rest'));
    list.forEach((s, i) => {
      const chip = el('span', 'pchip' + (s.archived ? ' archived' : ''));
      chip.appendChild(iconSvg(s.icon));
      chip.appendChild(el('span', '', s.name + (s.archived ? ' (archived)' : '')));
      const x = el('button', 'xx', '×');
      x.type = 'button';
      x.setAttribute('aria-label', `Remove ${s.name} from ${WEEKDAYS[day - 1]}`);
      x.addEventListener('click', () => { draft[day].splice(i, 1); setDirty(true); render(); });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
    const plus = el('button', 'plus-btn soft');
    plus.type = 'button';
    plus.setAttribute('aria-label', `Add a session to ${WEEKDAYS[day - 1]}`);
    plus.appendChild(iconSvg('plus'));
    plus.disabled = sessions.length === 0;
    plus.addEventListener('click', () => openPicker(day, sessions));
    li.append(chips, plus);
    return li;
  }));
}

// Popup: sessions not already on this day
function openPicker(day, sessions) {
  const available = sessions.filter((s) => !draft[day].some((x) => x.id === s.id));
  $('wp-sheet-title').textContent = WEEKDAYS[day - 1];
  $('wp-pick').replaceChildren(...available.map((s) => {
    const li = el('li', 'row tap');
    const bubble = el('span', 'bubble');
    bubble.appendChild(iconSvg(s.icon));
    li.append(bubble, el('div', 'grow t', s.name));
    li.addEventListener('click', () => {
      draft[day].push({ ...s, archived: false });
      setDirty(true);
      closeSheet($('wp-sheet'));
      render();
    });
    return li;
  }));
  $('wp-pick').hidden = available.length === 0;
  $('wp-pick-empty').hidden = available.length > 0;
  openSheet($('wp-sheet'));
}

async function onSave() {
  const planIds = {};
  for (let day = 1; day <= 7; day++) planIds[day] = draft[day].map((s) => s.id);
  try {
    saveWeeklyPlan(ctx.db, planIds);
    await ctx.save();
    const restDays = Object.values(planIds).filter((ids) => ids.length === 0).length;
    loadFromDatabase();
    if (ctx.refreshWeek) ctx.refreshWeek();   // day statuses may change
    say(`Weekly plan saved. ${7 - restDays} training day${7 - restDays === 1 ? '' : 's'}, ${restDays} rest day${restDays === 1 ? '' : 's'}.`);
  } catch (err) {
    say(`Not saved: ${err.message}`, 'error');
  }
}
