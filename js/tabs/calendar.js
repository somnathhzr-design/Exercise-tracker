// js/tabs/calendar.js
// The "Days off" view of the User tab: a month calendar for vacations
// (holidays are one-day vacations) and manual rest days.
//   - touch a day and drag to the last day, or tap the first day then the last:
//     a popup opens to choose Vacation or Rest and add a note
//   - tap a day that already has a vacation or rest to edit or delete it
//   - below the calendar: this month's vacations and rest days
// Missed days (auto rest) show a small red dot. Nothing here plans by date:
// the weekly plan still repeats; these are only exceptions on top of it.

import {
  listVacations, addVacation, updateVacation, deleteVacation,
  listManualRests, addManualRest, updateManualRest, deleteManualRest,
  getException, datesInRange,
} from '../data/exceptions-data.js';
import { getDayStatus, addDays, weekdayOf } from '../day-status.js';
import { todayLocal } from '../backup.js';
import { iconSvg } from '../icons.js';
import { el, shortDate, rangeText, dotClass, openSheet, closeSheet } from '../ui.js';

const $ = (id) => document.getElementById(id);
let ctx;
let month = null;               // 'YYYY-MM' being shown
let pendingStart = null;        // first tap of a tap-tap selection
let drag = null;                // { anchor, current } while a finger is down
let editing = null;             // { id, kind } of the entry open in the popup, or null for new
let sheetKind = 'vacation';

function say(id, text, kind = 'ok') {
  $(id).textContent = text;
  $(id).className = kind;
}

export function init(context) {
  ctx = context;
  $('cal-prev').appendChild(iconSvg('chevron-left'));
  $('cal-next').appendChild(iconSvg('chevron-right'));
  $('cal-prev').addEventListener('click', () => { month = shiftMonth(month, -1); render(); });
  $('cal-next').addEventListener('click', () => { month = shiftMonth(month, 1); render(); });
  // weekday initials in the phone's language, Monday first
  $('cal-wds').replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) =>
    el('span', '', new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' }))));

  const grid = $('cal-grid');
  grid.addEventListener('pointerdown', onPointerDown);
  grid.addEventListener('pointermove', onPointerMove);
  grid.addEventListener('pointerup', onPointerUp);
  grid.addEventListener('pointercancel', () => { drag = null; render(); });

  $('off-form').addEventListener('submit', onSave);
  $('off-cancel').addEventListener('click', closePopup);
  $('off-sheet').addEventListener('click', (e) => { if (e.target === $('off-sheet')) closePopup(); });
  $('off-delete').addEventListener('click', onDelete);
  $('off-kind').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { sheetKind = b.dataset.kind; drawKind(); }));
  $('off-start').addEventListener('change', () => {
    if (!$('off-end').value || $('off-end').value < $('off-start').value) $('off-end').value = $('off-start').value;
  });
}

export function refresh() {
  if (!month) month = todayLocal().slice(0, 7);
  pendingStart = null;
  closeSheet($('off-sheet'));
  say('off-msg', '');
  render();
}

// ---------- dates ----------
function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
function monthDays(ym) {
  const first = `${ym}-01`;
  const last = addDays(`${shiftMonth(ym, 1)}-01`, -1);
  const start = addDays(first, -(weekdayOf(first) - 1));     // Monday on or before the 1st
  const end = addDays(last, 7 - weekdayOf(last));           // Sunday on or after the last day
  return { first, last, cells: datesInRange(start, end) };
}

// ---------- calendar ----------
function render() {
  const today = todayLocal();
  const { first, last, cells } = monthDays(month);
  $('cal-title').textContent = new Date(`${first}T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const vacations = listVacations(ctx.db).filter((v) => v.start_date <= cells.at(-1) && v.end_date >= cells[0]);
  const rests = listManualRests(ctx.db).filter((r) => r.start_date >= cells[0] && r.start_date <= cells.at(-1));
  const restDates = new Set(rests.map((r) => r.start_date));
  const sel = selection();

  $('cal-grid').replaceChildren(...cells.map((date) => {
    const v = vacations.find((x) => x.start_date <= date && x.end_date >= date);
    const cls = ['c'];
    if (date < first || date > last) cls.push('out');
    if (date === today) cls.push('today');
    if (v) {
      cls.push('vac');
      if (date === v.start_date) cls.push('start');
      if (date === v.end_date) cls.push('end');
    }
    if (restDates.has(date)) cls.push('restd');
    if (date < today && dotClass(getDayStatus(ctx.db, date, today)) === 'missed') cls.push('miss');
    if (sel && date >= sel.start && date <= sel.end) {
      cls.push('sel');
      if (date === sel.start) cls.push('sel-start');
      if (date === sel.end) cls.push('sel-end');
    }
    const cell = el('div', cls.join(' '));
    cell.dataset.date = date;
    cell.appendChild(el('span', '', String(Number(date.slice(8)))));
    return cell;
  }));
  renderList(first, last, vacations, rests);
}

// The range being chosen: while dragging, or after the first tap
function selection() {
  if (drag) return drag.anchor <= drag.current ? { start: drag.anchor, end: drag.current } : { start: drag.current, end: drag.anchor };
  if (pendingStart) return { start: pendingStart, end: pendingStart };
  return null;
}

function dateAt(x, y) {
  return document.elementFromPoint(x, y)?.closest('#cal-grid .c')?.dataset.date || null;
}

function onPointerDown(e) {
  const date = dateAt(e.clientX, e.clientY);
  if (!date) return;
  $('cal-grid').setPointerCapture(e.pointerId);
  drag = { anchor: date, current: date, moved: false };
}

function onPointerMove(e) {
  if (!drag) return;
  const date = dateAt(e.clientX, e.clientY);
  if (date && date !== drag.current) {
    drag.current = date;
    drag.moved = true;
    render();
  }
}

function onPointerUp() {
  if (!drag) return;
  const { anchor, current, moved } = drag;
  drag = null;
  if (moved && anchor !== current) {                 // dragged across days
    pendingStart = null;
    openNew(anchor < current ? anchor : current, anchor < current ? current : anchor);
    return;
  }
  const date = anchor;                               // a tap
  if (pendingStart) {
    const start = pendingStart < date ? pendingStart : date;
    const end = pendingStart < date ? date : pendingStart;
    pendingStart = null;
    openNew(start, end);
    return;
  }
  const existing = entryOn(date);
  if (existing) { render(); openEdit(existing); return; }
  pendingStart = date;
  say('off-msg', 'Now tap the last day (or the same day again for one day).');
  render();
}

// A vacation or manual rest already on this date (rest first, it is the more specific)
function entryOn(date) {
  const r = listManualRests(ctx.db).find((x) => x.start_date === date);
  if (r) return r;
  return listVacations(ctx.db).find((x) => x.start_date <= date && x.end_date >= date) || null;
}

// ---------- this month's list ----------
function renderList(first, last, vacations, rests) {
  $('off-month-title').textContent = new Date(`${first}T00:00:00`).toLocaleDateString(undefined, { month: 'long' });
  const items = [
    ...vacations.filter((v) => v.start_date <= last && v.end_date >= first).map((v) => ({ sort: v.start_date, row: v })),
    ...rests.filter((r) => r.start_date >= first && r.start_date <= last).map((r) => ({ sort: r.start_date, row: r })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  $('off-list').replaceChildren(...items.map(({ row }) => {
    const isVac = row.kind === 'vacation';
    const li = el('li', 'row tap');
    const bubble = el('span', `bubble ${isVac ? 'vac' : 'restday'}`);
    bubble.appendChild(iconSvg(isVac ? 'plane' : 'moon'));
    const n = datesInRange(row.start_date, row.end_date).length;
    const grow = el('div', 'grow');
    if (isVac) {
      grow.append(el('div', 't', row.note || (n === 1 ? 'Holiday' : 'Vacation')),
        el('div', 's', `${rangeText(row.start_date, row.end_date)}${n > 1 ? `, ${n} days` : ''}`));
    } else {
      grow.append(el('div', 't', 'Rest day'), el('div', 's', shortDate(row.start_date) + (row.note ? `, ${row.note}` : '')));
    }
    li.append(bubble, grow, el('span', 'chev', '›'));
    li.addEventListener('click', () => openEdit(row));
    return li;
  }));
  $('off-list').hidden = items.length === 0;
  $('off-empty').hidden = items.length > 0;
}

// ---------- popup ----------
function drawKind() {
  $('off-kind').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.kind === sheetKind));
  $('off-end-row').hidden = editing !== null && sheetKind === 'rest';   // a saved rest is one day
}

function openNew(start, end) {
  editing = null;
  sheetKind = 'vacation';
  $('off-kind').hidden = false;
  $('off-title').textContent = rangeText(start, end);
  $('off-start').value = start;
  $('off-end').value = end;
  $('off-note').value = '';
  $('off-delete').hidden = true;
  drawKind();
  say('off-sheet-msg', '');
  say('off-msg', '');
  render();
  openSheet($('off-sheet'));
}

function openEdit(row) {
  editing = { id: row.id, kind: row.kind };
  sheetKind = row.kind;
  $('off-kind').hidden = true;                      // the kind of a saved entry stays as it is
  $('off-title').textContent = row.kind === 'vacation' ? (row.note || 'Vacation') : 'Rest day';
  $('off-start').value = row.start_date;
  $('off-end').value = row.end_date;
  $('off-note').value = row.note || '';
  $('off-delete').hidden = false;
  drawKind();
  say('off-sheet-msg', '');
  say('off-msg', '');
  openSheet($('off-sheet'));
}

function closePopup() {
  closeSheet($('off-sheet'));
  render();
}

async function onSave(event) {
  event.preventDefault();
  const start = $('off-start').value;
  const end = $('off-end').value || start;
  const note = $('off-note').value.trim();
  try {
    let message;
    if (sheetKind === 'vacation') {
      if (editing) updateVacation(ctx.db, editing.id, { start_date: start, end_date: end, note });
      else addVacation(ctx.db, { start_date: start, end_date: end, note });
      message = editing ? 'Vacation updated.' : `Vacation saved: ${rangeText(start, end)}.`;
    } else if (editing) {
      updateManualRest(ctx.db, editing.id, { date: start, note });
      message = 'Rest day updated.';
    } else {
      const n = addManualRest(ctx.db, { start_date: start, end_date: end, note });
      message = n === 1 ? `Rest day saved: ${shortDate(start)}.` : `Rest saved for ${n} days.`;
    }
    await ctx.save();
    closeSheet($('off-sheet'));
    month = start.slice(0, 7);
    render();
    say('off-msg', message);
  } catch (err) {
    say('off-sheet-msg', err.message, 'error');
  }
}

async function onDelete() {
  if (!editing) return;
  const row = getException(ctx.db, editing.id);
  const name = row.kind === 'vacation' ? `the vacation ${row.note ? `"${row.note}"` : rangeText(row.start_date, row.end_date)}` : `the rest day on ${shortDate(row.start_date)}`;
  if (!window.confirm(`Delete ${name}? The weekly plan applies again on ${row.start_date === row.end_date ? 'that day' : 'those days'}.`)) return;
  if (row.kind === 'vacation') deleteVacation(ctx.db, row.id);
  else deleteManualRest(ctx.db, row.id);
  await ctx.save();
  closeSheet($('off-sheet'));
  render();
  say('off-msg', 'Deleted.');
}
