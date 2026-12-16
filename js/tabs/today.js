// js/tabs/today.js
// Today tab: the main screen. Shows one date (today by default; ‹ › and the week
// strip move to past days).
//   - week strip: this week's days with a coloured dot for each day's status
//   - session tabs when more than one session is shown for the day
//   - progress bar: sets done out of sets planned for the chosen session
//   - a card for rest, vacation, missed or unplanned days, with a list of
//     sessions to "Log a workout"
//   - one row per exercise; tapping a row opens it for set entry (one at a time).
//     The + on the open row adds a set. ✓ saves a set; a saved set shows a bin to delete it.
//   - "Add exercise" below the list adds an extra exercise for this day only. It is logged
//     in the same workout but does not change the session itself (no new table needed:
//     set_logs can hold any exercise). It starts with 2 set rows.
//   - "Swap" on the day card (TODAY only, planned days only, until the first set is
//     logged) replaces today's session(s) for today only. The weekly plan is unchanged.
//     The choice is held in memory until the first set stores it in workout_logs
//     (see data/swap-data.js; no new table).
//   - The top block (date, week strip, day card, session tabs, progress bar) stays fixed
//     while the exercise list scrolls under it (CSS: .today-head, position: sticky).
//   - Focus rules (TODAY-PAGE-PLAN.md section 3): choosing a workout opens the first
//     exercise with pending sets and puts the cursor in its first pending set (reps for
//     weight exercises, time for the others); ticking a new set moves the cursor to the
//     next pending set of the same exercise. Focus is set inside the tap handler, so the
//     iPhone keyboard opens.

import { getDayStatus, getDayPlan, addDays, weekDates } from '../day-status.js';
import { getSessionExercises, listSessions, getSession, listExercises, getExercise, formatDuration, parseDuration } from '../data/library-data.js';
import { listWorkoutsOn, getSets, exerciseStats, lastTime, saveSet, deleteSet, loggedExerciseIds } from '../data/log-data.js';
import { addManualRest } from '../data/exceptions-data.js';
import { canSwap, saveSwap, resetSwap, plannedForDay } from '../data/swap-data.js';
import { getProfile } from '../data/user-data.js';
import { fmt, kgToDisplay, displayToKg, kmToDisplay, displayToKm, weightUnit, distanceUnit, parseInput } from '../units.js';
import { iconSvg } from '../icons.js';
import { todayLocal } from '../backup.js';
import { el, monthDay, rangeText, dotClass, openSheet, closeSheet } from '../ui.js';

const $ = (id) => document.getElementById(id);
let ctx;
let date = null;                 // the date being shown (YYYY-MM-DD)
let sessionId = null;            // the session whose exercises are shown
const chosen = new Map();        // date -> Set of session ids picked with "Log a workout"
let openExerciseId = null;       // the open exercise row
let setRows = null;              // the open row's set lines (screen state)
const extras = new Map();        // 'date|session' -> exercise ids added with "Add exercise", not yet saved
const EXTRA_SETS = 2;            // set rows an extra exercise starts with
let swapPicked = [];             // session ids ticked in the Swap popup, in the order ticked

function say(text, kind = 'ok') {
  $('today-msg').textContent = text;
  $('today-msg').className = kind;
}

// ---------- unit helpers for the set value ----------
function unitFor(loadType) {
  const units = getProfile(ctx.db).unit_system;
  if (loadType === 'weight') return { label: weightUnit(units), toDisplay: (v) => kgToDisplay(v, units), toMetric: (v) => displayToKg(v, units) };
  if (loadType === 'distance') return { label: distanceUnit(units), toDisplay: (v) => kmToDisplay(v, units), toMetric: (v) => displayToKm(v, units) };
  return { label: 'level', toDisplay: (v) => v, toMetric: (v) => v };
}
const showMetric = (v, u) => (v === null || v === undefined ? '' : fmt(u.toDisplay(v)));

// ---------- start-up ----------
export function init(context) {
  ctx = context;
  $('day-prev').appendChild(iconSvg('chevron-left'));
  $('day-next').appendChild(iconSvg('chevron-right'));
  $('day-prev').addEventListener('click', () => goTo(addDays(date, -1)));
  $('day-next').addEventListener('click', () => goTo(addDays(date, 1)));
  $('day-today').addEventListener('click', () => goTo(todayLocal()));
  $('mark-rest').addEventListener('click', onMarkRest);
  $('swap-btn').append(iconSvg('arrow-left-right'));
  $('swap-btn').addEventListener('click', openSwapSheet);
  $('swap-save').addEventListener('click', onSwapSave);
  $('swap-reset').addEventListener('click', onSwapReset);
  $('swap-sheet').querySelector('.sheet-cancel').addEventListener('click', () => closeSheet($('swap-sheet')));
  $('swap-sheet').addEventListener('click', (e) => { if (e.target === $('swap-sheet')) closeSheet($('swap-sheet')); });
  $('ex-add').prepend(iconSvg('plus'));
  $('ex-add').addEventListener('click', openExtraPicker);
  $('xp-sheet').querySelector('.sheet-cancel').addEventListener('click', () => closeSheet($('xp-sheet')));
  $('xp-sheet').addEventListener('click', (e) => { if (e.target === $('xp-sheet')) closeSheet($('xp-sheet')); });
  // Keep the height of the fixed top block in a CSS variable, so a row scrolled into
  // view (or a focused set box) stops just below the block instead of under it
  const head = $('today-head');
  const setHeadHeight = () => document.documentElement.style.setProperty('--today-head-h', `${head.offsetHeight}px`);
  if ('ResizeObserver' in window) new ResizeObserver(setHeadHeight).observe(head);
}

// Called when the tab is shown (and after import / undo)
export function refresh() {
  const today = todayLocal();
  if (!date || date > today) date = today;
  render();
}

function goTo(newDate) {
  const today = todayLocal();
  date = newDate > today ? today : newDate;
  sessionId = null;
  openExerciseId = null;
  setRows = null;
  say('');
  render();
}

// Sessions that can be shown for this date: planned ones (only on a 'planned' day),
// ones that already have a workout logged, and ones picked with "Log a workout".
function sessionOptions(plan) {
  const ids = [];
  const add = (id) => { if (id !== null && !ids.includes(id)) ids.push(id); };
  plannedForDay(ctx.db, date, todayLocal()).ids.forEach(add);   // weekly plan, or today's swap
  listWorkoutsOn(ctx.db, date).forEach((w) => add(w.session_id));
  (chosen.get(date) || new Set()).forEach(add);
  return ids.map((id) => getSession(ctx.db, id)).filter(Boolean);
}

// ---------- main render ----------
function render() {
  const today = todayLocal();
  const isToday = date === today;
  renderWeekStrip(today);

  const d = new Date(`${date}T00:00:00`);
  $('today-title').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  $('day-label').hidden = !isToday;
  $('day-today').hidden = isToday;
  $('day-next').disabled = isToday;

  const status = getDayStatus(ctx.db, date, today);
  const plan = getDayPlan(ctx.db, date);
  const options = sessionOptions(plan);
  if (!options.some((o) => o.id === sessionId)) sessionId = options[0]?.id ?? null;

  renderDayCard(plan, status, options);
  renderSessionTabs(options);
  renderLogList(plan, options);

  const chip = el('span', `status ${dotClass(status)}`, status.label);
  $('day-status-line').replaceChildren(chip);
  renderExercises();
}

// Monday to Sunday of the shown date's week, tap a day to open it
function renderWeekStrip(today) {
  $('week-strip').replaceChildren(...weekDates(date).map((day) => {
    const s = getDayStatus(ctx.db, day, today);
    const b = el('button', 'strip-day' + (day === date ? ' current' : '') + (day === today ? ' is-today' : ''));
    b.type = 'button';
    b.disabled = day > today;
    b.append(
      el('span', 'wd', new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })),
      el('span', 'dn', String(Number(day.slice(8)))),
      el('span', `dot ${day > today && s.status !== 'planned' && s.status !== 'vacation' ? 'rest' : dotClass(s)}`),
    );
    b.title = s.label;
    b.addEventListener('click', () => goTo(day));
    return b;
  }));
}

// The card under the week strip: names the day's session(s), and for special days
// (missed, vacation, rest, nothing planned) also says what kind of day it is.
function renderDayCard(plan, status, options) {
  const swapped = plannedForDay(ctx.db, date, todayLocal()).swapped;
  const names = options.map((s) => s.name).join(' + ');      // planned, logged or chosen sessions
  const withNames = (label) => (names ? `${label}: ${names}` : label);
  let icon = null, title = '', text = '', planned = false;
  if (plan.autoRest) {
    icon = 'circle-alert'; title = withNames('Missed');
    text = 'This day was recorded as missed. Logging a set replaces that.';
  } else if (plan.kind === 'vacation') {
    const v = plan.vacation;
    icon = 'plane'; title = withNames(v.note || 'Vacation');
    text = `${rangeText(v.start_date, v.end_date)}. You can still log a workout.`;
  } else if (plan.kind === 'rest') {
    icon = 'moon'; title = withNames('Rest day');
    text = plan.manualRest ? `${plan.manualRest.note ? `${plan.manualRest.note}. ` : ''}You can still log a workout.`
      : 'From your weekly plan. You can still log a workout.';
  } else if (names) {
    // planned day, or a workout logged on a day with nothing planned: just the session name(s)
    planned = true;
    icon = options[0].icon || 'dumbbell'; title = names;
    text = plan.kind === 'planned' ? (swapped ? 'Swapped for today.' : 'From your weekly plan.') : '';
  } else if (plan.kind === 'none') {
    icon = 'calendar'; title = 'Nothing planned';
    text = 'Log a workout or mark this day as rest.';
  }
  $('day-card').hidden = !title;
  $('day-card').classList.toggle('compact', options.length > 0);
  $('day-card').classList.toggle('missed', !!plan.autoRest);
  $('day-card').classList.toggle('vac', !plan.autoRest && plan.kind === 'vacation');
  $('day-card').classList.toggle('planned', planned);
  if (icon) $('day-card-icon').replaceChildren(iconSvg(icon));
  $('day-card-title').textContent = title;
  if (planned && swapped) {
    const tag = el('span', 'tag', 'Swapped');
    tag.title = `Weekly plan: ${plan.planned.map((s) => s.name).join(' + ')}`;
    $('day-card-title').appendChild(tag);
  }
  $('day-card-text').textContent = text;
  $('mark-rest').hidden = !(plan.kind === 'none' && status.status !== 'workout');
  $('swap-btn').hidden = !canSwap(ctx.db, date, todayLocal()).ok;
}

// ---------- swap today's session(s), for today only ----------
function openSwapSheet() {
  const plan = getDayPlan(ctx.db, date);
  const current = plannedForDay(ctx.db, date, todayLocal());
  swapPicked = [...current.ids];
  const weekly = plan.planned.map((s) => s.name).join(' + ');
  $('swap-hint').textContent = `For today only. Your weekly plan (${weekly}) stays as it is. Tick one or more sessions.`;
  $('swap-reset').hidden = !current.swapped;
  $('swap-msg').textContent = '';
  $('swap-msg').className = '';
  renderSwapList();
  openSheet($('swap-sheet'));
}

function renderSwapList() {
  // active sessions, plus any archived one that is ticked or in the weekly plan (so it can be unticked)
  const list = listSessions(ctx.db);
  const extra = [...getDayPlan(ctx.db, date).planned.map((s) => s.id), ...swapPicked];
  extra.forEach((id) => { if (!list.some((x) => x.id === id)) { const s = getSession(ctx.db, id); if (s) list.push(s); } });
  $('swap-list').classList.add('swap-list');
  $('swap-list').replaceChildren(...list.map((s) => {
    const pos = swapPicked.indexOf(s.id);
    const li = el('li', 'row tap' + (pos >= 0 ? ' on' : ''));
    li.setAttribute('role', 'checkbox');
    li.setAttribute('aria-checked', String(pos >= 0));
    const bubble = el('span', 'bubble');
    bubble.appendChild(iconSvg(s.icon));
    const grow = el('div', 'grow');
    const n = getSessionExercises(ctx.db, s.id).length;
    grow.append(el('div', 't', s.name + (s.archived ? ' (archived)' : '')), el('div', 's', `${n} exercise${n === 1 ? '' : 's'}`));
    li.append(bubble, grow, el('span', 'order', pos >= 0 ? String(pos + 1) : ''));
    li.addEventListener('click', () => {
      if (pos >= 0) swapPicked.splice(pos, 1); else swapPicked.push(s.id);
      renderSwapList();
    });
    return li;
  }));
}

async function onSwapSave() {
  if (!swapPicked.length) {
    $('swap-msg').textContent = 'Tick at least one session.';
    $('swap-msg').className = 'error';
    return;
  }
  try {
    const { swapped } = saveSwap(ctx.db, date, todayLocal(), swapPicked);
    closeSheet($('swap-sheet'));
    sessionId = null; openExerciseId = null; setRows = null;
    say(swapped ? 'Swapped for today. Your weekly plan is unchanged.' : 'Back to your weekly plan.');
    render();
  } catch (err) {
    $('swap-msg').textContent = err.message;
    $('swap-msg').className = 'error';
  }
}

async function onSwapReset() {
  try {
    resetSwap(ctx.db, date, todayLocal());
    closeSheet($('swap-sheet'));
    sessionId = null; openExerciseId = null; setRows = null;
    say('Back to your weekly plan.');
    render();
  } catch (err) {
    $('swap-msg').textContent = err.message;
    $('swap-msg').className = 'error';
  }
}

function renderSessionTabs(options) {
  const wrap = $('session-tabs');
  wrap.hidden = options.length < 2;
  wrap.replaceChildren(...options.map((s) => {
    const b = el('button', s.id === sessionId ? 'active' : '', s.name + (s.archived ? ' (archived)' : ''));
    b.type = 'button';
    b.addEventListener('click', () => { say(''); selectWorkout(s.id); });
    return b;
  }));
}

// "Log a workout" list on rest, vacation and unplanned days
function renderLogList(plan, options) {
  const all = listSessions(ctx.db);
  const others = all.filter((s) => !options.some((o) => o.id === s.id));
  $('log-wrap').hidden = plan.kind === 'planned' || (all.length > 0 && others.length === 0);
  $('log-title').textContent = options.length ? 'Add another session' : 'Log a workout';
  $('log-empty').hidden = all.length > 0;
  $('log-list').hidden = others.length === 0;
  $('log-list').replaceChildren(...others.map((s) => {
    const li = el('li', 'row tap');
    const bubble = el('span', 'bubble');
    bubble.appendChild(iconSvg(s.icon));
    const grow = el('div', 'grow');
    const n = getSessionExercises(ctx.db, s.id).length;
    grow.append(el('div', 't', s.name), el('div', 's', `${n} exercise${n === 1 ? '' : 's'}`));
    li.append(bubble, grow);
    li.addEventListener('click', () => onLogSessionChosen(s.id));
    return li;
  }));
}

// ---------- exercise list ----------
function renderExercises() {
  if (sessionId === null) {
    $('ex-list').hidden = true;
    $('ex-table-empty').hidden = true;
    $('day-progress').hidden = true;
    $('ex-add').hidden = true;
    return;
  }
  const items = todayItems();
  const planItems = items.filter((it) => !it.extra);
  $('ex-list').hidden = items.length === 0;
  $('ex-table-empty').hidden = items.length > 0;
  $('ex-add').hidden = false;
  if (!items.some((it) => it.exercise_id === openExerciseId)) { openExerciseId = null; setRows = null; }

  let done = 0, planned = 0;
  const lis = items.map((it) => {
    const u = unitFor(it.load_type);
    const stats = exerciseStats(ctx.db, it.exercise_id);
    const saved = getSets(ctx.db, date, sessionId, it.exercise_id).length;
    if (!it.extra) {                // extras do not count towards the session's progress
      done += Math.min(saved, it.planned_sets);
      planned += it.planned_sets;
    }
    const isOpen = it.exercise_id === openExerciseId;

    const li = el('li', 'ex-row' + (isOpen ? ' open' : ''));
    const bar = el('div', 'ex-bar');
    const bubble = el('span', 'bubble' + (saved > 0 ? ' done' : ''));
    bubble.appendChild(iconSvg(it.icon));
    if (saved > 0) {                // same circle for every exercise; a small ✓ badge marks "sets logged"
      const badge = el('span', 'done-badge');
      badge.appendChild(iconSvg('check'));
      bubble.appendChild(badge);
    }
    const grow = el('div', 'grow');
    const title = el('div', 't', it.name + (it.archived ? ' (archived)' : ''));
    if (it.extra) title.appendChild(el('span', 'tag', 'Extra'));
    grow.append(title, el('div', 's', bestText(it, stats, u)));
    const ring = el('span', 'ring' + (saved >= it.planned_sets ? ' full' : ''), `${saved}/${it.planned_sets}`);
    bar.append(bubble, grow, ring);
    if (isOpen) {
      const plus = el('button', 'plus-btn labelled');
      plus.type = 'button';
      plus.title = 'Add set';
      plus.setAttribute('aria-label', 'Add set');
      plus.append(iconSvg('plus'), el('span', '', 'Set'));
      plus.addEventListener('click', (e) => {
        e.stopPropagation();
        // A planned or added set is still empty: add nothing, put the cursor there instead
        if (setRows.some((r) => r.id === null)) { focusPendingSet(-1); return; }
        const maxNo = Math.max(0, ...setRows.map((r) => r.set_number));
        setRows.push(blankRow(maxNo + 1));
        renderExercises();
        focusPendingSet(-1);          // cursor in the new set (inside the tap, so the keyboard opens)
      });
      bar.appendChild(plus);
    } else {
      bar.appendChild(el('span', 'chev', '›'));
    }
    bar.addEventListener('click', () => toggleRow(it.exercise_id));
    li.appendChild(bar);
    if (isOpen) li.appendChild(renderSets(it, u));
    return li;
  });
  $('ex-list').replaceChildren(...lis);
  $('day-progress').hidden = planItems.length === 0;
  $('progress-text').textContent = `${done} of ${planned} set${planned === 1 ? '' : 's'} done`;
  $('progress-bar').style.width = planned ? `${Math.round((done / planned) * 100)}%` : '0';
}

// The session's own exercises, then any extra ones for this day: those already logged
// in this workout, and those just added with "Add exercise" (kept on screen until saved)
function todayItems() {
  const items = getSessionExercises(ctx.db, sessionId).map((it) => ({ ...it, extra: false }));
  const inSession = new Set(items.map((it) => it.exercise_id));
  const ids = [...loggedExerciseIds(ctx.db, date, sessionId), ...(extras.get(`${date}|${sessionId}`) || [])];
  for (const id of new Set(ids)) {
    if (inSession.has(id)) continue;
    const e = getExercise(ctx.db, id);
    if (!e) continue;
    items.push({ exercise_id: id, name: e.name, load_type: e.load_type, icon: e.icon, archived: e.archived,
                 planned_sets: EXTRA_SETS, extra: true });
  }
  return items;
}

// Popup listing the exercise library, minus those already on the screen
function openExtraPicker() {
  const shown = new Set(todayItems().map((it) => it.exercise_id));
  const choices = listExercises(ctx.db).filter((e) => !shown.has(e.id));
  $('xp-list').replaceChildren(...choices.map((e) => {
    const li = el('li', 'row tap');
    const bubble = el('span', 'bubble');
    bubble.appendChild(iconSvg(e.icon));
    const grow = el('div', 'grow');
    grow.appendChild(el('div', 't', e.name));
    li.append(bubble, grow, el('span', 'chev', '›'));
    li.addEventListener('click', () => onExtraChosen(e));
    return li;
  }));
  $('xp-list').hidden = choices.length === 0;
  $('xp-empty').hidden = choices.length > 0;
  openSheet($('xp-sheet'));
}

function onExtraChosen(e) {
  const key = `${date}|${sessionId}`;
  if (!extras.has(key)) extras.set(key, []);
  extras.get(key).push(e.id);
  closeSheet($('xp-sheet'));
  openExerciseId = e.id;            // open it straight away with 2 empty set rows
  setRows = null;
  say(`${e.name} added for this day only. It is kept once you save a set.`);
  renderExercises();
}

function bestText(it, stats, u) {
  if (stats.best === null) return 'No sets yet';
  if (it.load_type === 'weight') return `Best ${fmt(u.toDisplay(stats.best))} ${u.label}${stats.maxReps !== null ? `, ${stats.maxReps} reps` : ''}`;
  if (it.load_type === 'distance') return `Best ${fmt(u.toDisplay(stats.best))} ${u.label}`;
  return `Best level ${fmt(stats.best)}`;
}

function toggleRow(exerciseId) {
  openExerciseId = openExerciseId === exerciseId ? null : exerciseId;   // one row open at a time
  setRows = null;
  say('');
  renderExercises();
  if (openExerciseId === null) { $('today-spacer').style.height = '0px'; return; }
  // Tapping an exercise: bring it up to just below the fixed block and put the cursor in
  // its first pending set (focus rules, applied to the tapped exercise). Inside the tap,
  // so the iPhone opens the keyboard. All sets done: no focus change.
  scrollRowToTop();
  focusPendingSet(-1);
}

// Scroll so the open exercise row starts just below the fixed top block. Near the end of
// the list the page is too short to scroll that far, so a spacer below the list adds room.
function scrollRowToTop() {
  const row = $('ex-list').querySelector('li.open');
  if (!row) return;
  const spacer = $('today-spacer');
  spacer.style.height = '0px';
  const target = row.getBoundingClientRect().top + window.scrollY - $('today-head').offsetHeight;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (target > maxScroll) spacer.style.height = `${Math.ceil(target - maxScroll)}px`;
  window.scrollTo(0, Math.max(0, target));
}

// Build the screen lines for the open exercise from the database
function loadSetRows(it, u) {
  const saved = getSets(ctx.db, date, sessionId, it.exercise_id);
  const rowsOut = saved.map((s) => ({
    id: s.id, set_number: s.set_number,
    reps: String(s.reps), value: showMetric(s.value, u), dur: formatDuration(s.duration_sec),
    exact: s.value, shown: showMetric(s.value, u), savedText: null,
  }));
  rowsOut.forEach((r) => { r.savedText = `${r.reps}|${r.value}|${r.dur}`; });
  let next = (saved.at(-1)?.set_number ?? 0) + 1;
  while (rowsOut.length < it.planned_sets) rowsOut.push(blankRow(next++));
  return rowsOut;
}
const blankRow = (n) => ({ id: null, set_number: n, reps: '', value: '', dur: '', exact: null, shown: null, savedText: null });
const isChanged = (row) => row.id !== null && `${row.reps}|${row.value}|${row.dur}` !== row.savedText;

function renderSets(it, u) {
  if (!setRows) setRows = loadSetRows(it, u);
  const panel = el('div', 'sets');
  panel.addEventListener('click', (e) => e.stopPropagation());

  const last = lastTime(ctx.db, it.exercise_id, date);
  panel.appendChild(el('p', 'last-time', last
    ? `Last time, ${monthDay(last.date)}: ${last.sets.map((s) => describeSet(it.load_type, s, u)).join(', ')}`
    : 'No earlier sets for this exercise.'));

  const isWeight = it.load_type === 'weight';
  // Column labels shown once above the rows, so the unit does not take room in every box
  const head = el('div', 'set-line set-head' + (isWeight ? '' : ' no-reps'));
  head.append(el('span', '', ''));
  if (isWeight) head.append(el('span', '', 'Reps'), el('span', '', ''));
  head.append(el('span', '', u.label === 'level' ? 'Level' : u.label), el('span', '', 'Time'), el('span', '', ''));
  panel.appendChild(head);
  setRows.forEach((row, i) => {
    const hint = last?.sets[i];
    const line = el('div', 'set-line' + (isWeight ? '' : ' no-reps') + (row.id ? ' saved' : '') + (isChanged(row) ? ' changed' : ''));
    line.appendChild(el('span', 'n', String(i + 1)));
    let actionBtn;
    const box = (key, mode, placeholder, unit, aria) => {
      const label = el('label', 'box');
      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = mode;
      input.value = row[key];
      input.placeholder = placeholder ?? '';
      input.setAttribute('aria-label', `Set ${i + 1} ${aria}`);
      input.dataset.field = key;      // 'reps', 'value' or 'dur': used by the focus rules
      input.dataset.row = String(i);
      input.addEventListener('input', () => {
        row[key] = input.value;
        line.classList.toggle('changed', isChanged(row));
        setActionButton(actionBtn, row);
      });
      label.appendChild(input);
      if (unit) label.appendChild(el('small', '', unit));
      return label;
    };
    if (isWeight) {
      line.appendChild(box('reps', 'numeric', hint ? String(hint.reps) : '1', '', 'reps'));
      line.appendChild(el('span', 'x', '×'));
    }
    line.appendChild(box('value', 'decimal', hint && hint.value !== null ? fmt(u.toDisplay(hint.value)) : '', '', u.label === 'level' ? 'level' : u.label));
    line.appendChild(box('dur', 'text', hint && hint.duration_sec !== null ? formatDuration(hint.duration_sec) : 'mm:ss', '', 'time'));

    actionBtn = el('button', 'set-btn');
    actionBtn.type = 'button';
    setActionButton(actionBtn, row);
    actionBtn.addEventListener('click', () => {
      if (row.id && !isChanged(row)) onDeleteSet(row, i);
      else onSaveSet(it, u, row, i);
    });
    line.appendChild(actionBtn);
    panel.appendChild(line);
  });
  // First-use hint: phones show no tooltips, so say what the ✓ button does until the first set is saved
  if (!hintSeen()) panel.appendChild(el('p', 'set-hint', '✓ saves a set. After saving, the bin deletes it.'));
  return panel;
}

// The "✓ saves a set" hint is a per-phone display preference, kept in localStorage (not in the database)
const HINT_KEY = 'workout-tracker:set-hint-seen';
function hintSeen() {
  try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; }
}
function markHintSeen() {
  try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode: the hint just keeps showing */ }
}

// A saved, unchanged set shows a bin (delete); a new or edited set shows ✓ (save)
function setActionButton(btn, row) {
  const del = row.id !== null && !isChanged(row);
  btn.classList.toggle('del', del);
  btn.title = del ? 'Delete this set' : (row.id ? 'Save changes to this set' : 'Save this set');
  btn.setAttribute('aria-label', btn.title);
  btn.replaceChildren(iconSvg(del ? 'trash-2' : 'check'));
}

function describeSet(loadType, s, u) {
  const dur = s.duration_sec !== null ? ` (${formatDuration(s.duration_sec)})` : '';
  if (s.value === null) return `${formatDuration(s.duration_sec)}`;
  if (loadType === 'weight') return `${s.reps} × ${fmt(u.toDisplay(s.value))} ${u.label}${dur}`;
  if (loadType === 'distance') return `${fmt(u.toDisplay(s.value))} ${u.label}${dur}`;
  return `level ${fmt(s.value)}${dur}`;
}

// ---------- saving and deleting sets ----------
async function onSaveSet(it, u, row, index) {
  // Read what was typed. Unchanged values keep their exact stored number (no rounding drift).
  const reps = row.reps.trim() === '' ? 1 : Number(row.reps);
  let value;
  if (row.id && row.value === row.shown) value = row.exact;
  else {
    const n = parseInput(row.value);
    value = n === null || Number.isNaN(n) ? n : u.toMetric(n);
  }
  const duration = parseDuration(row.dur);
  if (Number.isNaN(value)) { say(`Set ${index + 1}: the ${u.label === 'level' ? 'level' : 'value'} must be a number.`, 'error'); return; }
  if (Number.isNaN(duration)) { say(`Set ${index + 1}: time should look like 1:30 (minutes:seconds) or 45 (minutes).`, 'error'); return; }
  try {
    const wasPending = row.id === null;   // a new set (✓ on an empty line), not an edit
    const id = saveSet(ctx.db, { date, sessionId, exerciseId: it.exercise_id },
      { id: row.id, set_number: row.set_number, reps, value, duration_sec: duration });
    row.id = id;
    row.reps = String(it.load_type === 'weight' ? reps : 1);
    row.exact = value;
    row.shown = row.value = showMetric(value, u);
    row.savedText = `${row.reps}|${row.value}|${row.dur}`;
    markHintSeen();
    say(`Set ${index + 1} saved.`);
    render();                       // status, best value and counts may change
    // Focus rule: move the cursor to the next pending set of this same exercise.
    // Done before the (slower) save to the phone's storage, while still inside the tap,
    // so the iPhone keeps the keyboard open. The set is already in the database above.
    if (wasPending) focusPendingSet(index);
    await ctx.save();
  } catch (err) {
    say(err.message, 'error');
  }
}

async function onDeleteSet(row, index) {
  if (!window.confirm(`Delete set ${index + 1}?`)) return;
  try {
    const { workoutRemoved } = deleteSet(ctx.db, row.id, todayLocal());
    await ctx.save();
    setRows = null;                 // rebuild from the database
    say(workoutRemoved ? 'Set deleted. That was the last set, so the workout was removed.' : 'Set deleted.');
    render();
  } catch (err) {
    say(err.message, 'error');
  }
}

// ---------- day actions ----------
function onLogSessionChosen(id) {
  if (!chosen.has(date)) chosen.set(date, new Set());
  chosen.get(date).add(id);
  say('Tap an exercise to enter its sets. The workout is saved with the first set.');
  selectWorkout(id);
}

// ---------- choosing a workout: show it at the top, cursor in the first pending set ----------
// Used by the session tabs and by "Log a workout". Only screen state changes here.
function selectWorkout(id) {
  sessionId = id;
  setRows = null;
  // the first exercise that still has pending sets (fewer saved sets than planned)
  const target = todayItems().find((it) => getSets(ctx.db, date, sessionId, it.exercise_id).length < it.planned_sets);
  openExerciseId = target ? target.exercise_id : null;   // all done: nothing opened, focus unchanged
  render();
  scrollWorkoutToTop();
  if (target) focusPendingSet(-1);
}

// Scroll so the exercise list starts just below the fixed top block
function scrollWorkoutToTop() {
  const list = $('ex-list');
  if (list.hidden) return;
  const y = list.getBoundingClientRect().top + window.scrollY - $('today-head').offsetHeight;
  window.scrollTo(0, Math.max(0, y));
}

// Put the cursor in the next pending (not yet saved) set of the open exercise, after line
// number afterIndex (or, if none is below it, the first pending one above).
// Weight exercises: the reps box; others: the time box.
// If there is none, leave the focus where it is. Never moves to another exercise.
function focusPendingSet(afterIndex) {
  if (!setRows || openExerciseId === null) return;
  let i = setRows.findIndex((r, n) => n > afterIndex && r.id === null);
  if (i < 0) i = setRows.findIndex((r) => r.id === null);   // a pending set above the ticked one
  if (i < 0) return;
  const it = todayItems().find((x) => x.exercise_id === openExerciseId);
  const field = it && it.load_type === 'weight' ? 'reps' : 'dur';
  const input = $('ex-list').querySelector(`li.open input[data-row="${i}"][data-field="${field}"]`);
  if (input) input.focus();
}

async function onMarkRest() {
  try {
    addManualRest(ctx.db, { start_date: date, end_date: date });
    await ctx.save();
    say('Marked as rest.');
    render();
  } catch (err) {
    say(err.message, 'error');
  }
}
