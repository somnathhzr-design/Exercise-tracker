// js/tabs/user.js
// User tab. The "Me" view: profile and today's body metrics in one list with
// one Save, a units switch (kg | lb), recent entries, and a popup to edit one.
// The weekly plan has its own file (weekly-plan.js); this week, vacations and
// rest days are in calendar.js.
//
// Forms analogy: refresh() is like WHEN-NEW-FORM-INSTANCE (populate the blocks),
// and each "submit"/"click" handler is like WHEN-BUTTON-PRESSED.

import {
  getProfile, saveProfile, listRecentBodyMetrics, getBodyMetric,
  addBodyMetric, updateBodyMetric, deleteBodyMetric,
} from '../data/user-data.js';
import {
  fmt, weightUnit, kgToDisplay, displayToKg, cmToFtIn, ftInToCm,
  ageFromBirthYear, parseInput,
} from '../units.js';
import { todayLocal } from '../backup.js';
import { initThemeButton } from '../theme.js';
import * as weeklyPlan from './weekly-plan.js';
import * as calendar from './calendar.js';

const $ = (id) => document.getElementById(id);
let ctx;
let editingId = null;          // body_metrics.id open in the popup
let lastEntry = null;          // newest body_metrics row, used to pre-fill the list

function say(elId, text, kind = 'ok') {
  $(elId).textContent = text;
  $(elId).className = kind;
}

// ---- keeping full precision ----
// When a stored metric value is shown in a field, remember both the exact
// stored value and the text shown. If the user does not change the text,
// the exact stored value is used, so nothing is lost to rounding.
function showValue(input, metricValue, toDisplay) {
  const text = metricValue === null || metricValue === undefined ? '' : fmt(toDisplay(metricValue));
  input.value = text;
  input.dataset.shown = text;
  input.dataset.exact = metricValue ?? '';
}
function readValue(input, toMetric) {
  if (input.value === input.dataset.shown && input.dataset.exact !== undefined) {
    return input.dataset.exact === '' ? null : Number(input.dataset.exact);
  }
  const n = parseInput(input.value);
  return n === null || Number.isNaN(n) ? n : toMetric(n);
}
const identity = (x) => x;
const unitSystem = () => getProfile(ctx.db).unit_system;
const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

// ---------- start-up ----------
export function init(context) {
  ctx = context;
  $('me-form').addEventListener('submit', onSave);
  $('p-name').addEventListener('input', showHeader);
  $('p-birth-year').addEventListener('input', showHeader);
  initThemeButton($('theme-btn'));
  $('units-metric').addEventListener('click', () => onUnitsChosen('metric'));
  $('units-imperial').addEventListener('click', () => onUnitsChosen('imperial'));
  $('bm-sheet-form').addEventListener('submit', onSaveEntry);
  $('bm-sheet-cancel').addEventListener('click', closeSheet);
  $('bm-sheet').addEventListener('click', (e) => { if (e.target === $('bm-sheet')) closeSheet(); });
  $('bm-delete').addEventListener('click', onDeleteEntry);
  // Me / Week plan / Days off switch: shows one part of the tab at a time
  for (const [btn, view] of [['user-seg-me', 'user-me'], ['user-seg-week', 'user-week'], ['user-seg-off', 'user-off']]) {
    $(btn).addEventListener('click', () => showUserView(btn, view));
  }
  weeklyPlan.init(ctx);
  calendar.init(ctx);
}

function showUserView(btnId, viewId) {
  for (const id of ['user-me', 'user-week', 'user-off']) $(id).hidden = id !== viewId;
  for (const id of ['user-seg-me', 'user-seg-week', 'user-seg-off']) $(id).classList.toggle('active', id === btnId);
  window.scrollTo(0, 0);
}

export function refresh() {
  fillForm();
  fillHistory();
  closeSheet();
  weeklyPlan.refresh();
  calendar.refresh();
}

// ---------- the Me list ----------
function fillForm() {
  const p = getProfile(ctx.db);
  const units = p.unit_system;
  $('p-name').value = p.name ?? '';
  $('p-birth-year').value = p.birth_year ?? '';
  $('p-description').value = p.description ?? '';
  setHeightFields(p.height_cm, units);
  lastEntry = listRecentBodyMetrics(ctx.db, 1)[0] ?? null;
  showValue($('bm-weight'), lastEntry?.weight_kg, (kg) => kgToDisplay(kg, units));
  showValue($('bm-fat'), lastEntry?.body_fat_pct, identity);
  showValue($('bm-muscle'), lastEntry?.muscle_pct, identity);
  $('me-hint').textContent = lastEntry
    ? `Weight, body fat and muscle start from your last entry (${shortDate(lastEntry.entry_date)}). Save records them for today.`
    : 'Enter weight, body fat or muscle and press Save to record them for today.';
  say('me-msg', '');
  showHeader();
}

function showUnits(units) {
  $('units-metric').classList.toggle('active', units === 'metric');
  $('units-imperial').classList.toggle('active', units === 'imperial');
  $('units-metric').setAttribute('aria-checked', units === 'metric');
  $('units-imperial').setAttribute('aria-checked', units === 'imperial');
  $('height-metric').hidden = units !== 'metric';
  $('height-imperial').hidden = units !== 'imperial';
  $('bm-weight-unit').textContent = weightUnit(units);
  $('bm-e-weight-unit').textContent = weightUnit(units);
}

function setHeightFields(cm, units) {
  showValue($('p-height-cm'), cm, identity);
  const { ft, inches } = cmToFtIn(cm);
  $('p-height-ft').value = ft ?? '';
  $('p-height-in').value = inches === null ? '' : fmt(inches);
  $('height-imperial').dataset.shown = `${$('p-height-ft').value}|${$('p-height-in').value}`;
  $('height-imperial').dataset.exact = cm ?? '';
  showUnits(units);
}

// Height in cm from whichever fields are showing (exact value kept if untouched)
function readHeightCm(units) {
  if (units === 'metric') return readValue($('p-height-cm'), identity);
  const box = $('height-imperial');
  const ftText = $('p-height-ft').value.trim();
  const inText = $('p-height-in').value.trim();
  if (`${ftText}|${inText}` === box.dataset.shown) return box.dataset.exact === '' ? null : Number(box.dataset.exact);
  if (ftText === '' && inText === '') return null;
  const ft = parseInput(ftText) ?? 0;
  const inches = parseInput(inText) ?? 0;
  if (Number.isNaN(ft) || Number.isNaN(inches) || inches >= 12 || ft < 0 || inches < 0) return NaN;
  return ftInToCm(ft, inches);
}

// Name, age and height shown above the list
function showHeader() {
  const name = $('p-name').value.trim();
  $('me-avatar').textContent = name ? name[0].toUpperCase() : '?';
  $('me-name').textContent = name || 'Your profile';
  const facts = [];
  const y = parseInput($('p-birth-year').value);
  const age = y && !Number.isNaN(y) && y > 1900 ? ageFromBirthYear(y) : null;
  if (age !== null && age >= 0 && age < 130) facts.push(`${age} years`);
  const p = getProfile(ctx.db);
  if (p.height_cm) {
    if (p.unit_system === 'metric') facts.push(`${fmt(p.height_cm)} cm`);
    else { const { ft, inches } = cmToFtIn(p.height_cm); facts.push(`${ft} ft ${fmt(inches)} in`); }
  }
  $('me-facts').textContent = facts.join(', ');
}

// The kg | lb switch saves the unit choice straight away. Anything typed but not
// yet saved stays on screen, converted to the new units.
async function onUnitsChosen(units) {
  const old = unitSystem();
  if (units === old) return;
  const cm = readHeightCm(old);
  const kg = readValue($('bm-weight'), (v) => displayToKg(v, old));
  ctx.db.run('UPDATE profile SET unit_system = ? WHERE id = 1', [units]);
  await ctx.save();
  setHeightFields(Number.isNaN(cm) ? null : cm, units);
  showValue($('bm-weight'), Number.isNaN(kg) ? null : kg, (v) => kgToDisplay(v, units));
  showHeader();
  fillHistory();
  weeklyPlan.refresh();
  calendar.refresh();
}

// One Save: the profile, plus today's body metrics if they differ from the last entry
async function onSave(event) {
  event.preventDefault();            // stop the browser's own form submit (page reload)
  const units = unitSystem();
  const heightCm = readHeightCm(units);
  if (Number.isNaN(heightCm)) {
    say('me-msg', units === 'imperial' ? 'Height: feet must be a number, inches 0 to 11.99.' : 'Height must be a number.', 'error');
    return;
  }
  const m = {
    entry_date: todayLocal(),
    weight_kg: readValue($('bm-weight'), (v) => displayToKg(v, units)),
    body_fat_pct: readValue($('bm-fat'), identity),
    muscle_pct: readValue($('bm-muscle'), identity),
  };
  for (const [key, label] of [['weight_kg', 'Weight'], ['body_fat_pct', 'Body fat'], ['muscle_pct', 'Muscle']]) {
    if (Number.isNaN(m[key])) { say('me-msg', `${label} must be a number.`, 'error'); return; }
  }
  const same = (a, b) => (a ?? null) === (b ?? null);
  const metricsChanged = !(same(m.weight_kg, lastEntry?.weight_kg) && same(m.body_fat_pct, lastEntry?.body_fat_pct)
    && same(m.muscle_pct, lastEntry?.muscle_pct));
  const anyMetric = m.weight_kg !== null || m.body_fat_pct !== null || m.muscle_pct !== null;
  const recordMetrics = metricsChanged && anyMetric;

  // both writes in one transaction: all or nothing
  ctx.db.exec('BEGIN');
  try {
    saveProfile(ctx.db, {
      name: $('p-name').value.trim(),
      birth_year: parseInput($('p-birth-year').value),
      height_cm: heightCm,
      description: $('p-description').value.trim(),
      unit_system: units,
    });
    if (recordMetrics) addBodyMetric(ctx.db, m);
    ctx.db.exec('COMMIT');
  } catch (err) {
    ctx.db.exec('ROLLBACK');
    say('me-msg', err.message, 'error');
    return;
  }
  await ctx.save();
  fillForm();
  fillHistory();
  say('me-msg', recordMetrics ? 'Saved. Body metrics recorded for today.' : 'Saved.');
}

// ---------- recent entries and the edit popup ----------
function fillHistory() {
  const units = unitSystem();
  const list = listRecentBodyMetrics(ctx.db, 5);
  const pct = (v) => (v === null ? '–' : `${fmt(v)}%`);
  $('bm-recent').replaceChildren(...list.map((m) => {
    const li = document.createElement('li');
    li.className = 'tap';
    li.dataset.id = m.id;
    const cells = [
      ['date', shortDate(m.entry_date)],
      ['num', m.weight_kg === null ? '–' : `${fmt(kgToDisplay(m.weight_kg, units))} ${weightUnit(units)}`],
      ['num dim', pct(m.body_fat_pct)],
      ['num dim', pct(m.muscle_pct)],
    ];
    for (const [cls, text] of cells) {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      li.appendChild(span);
    }
    li.addEventListener('click', () => openSheet(m.id));
    return li;
  }));
  $('bm-history').hidden = list.length === 0;
}

function openSheet(id) {
  const m = getBodyMetric(ctx.db, id);
  const units = unitSystem();
  editingId = id;
  $('bm-sheet-title').textContent = shortDate(m.entry_date);
  $('bm-date').value = m.entry_date;
  showValue($('bm-e-weight'), m.weight_kg, (kg) => kgToDisplay(kg, units));
  showValue($('bm-e-fat'), m.body_fat_pct, identity);
  showValue($('bm-e-muscle'), m.muscle_pct, identity);
  say('bm-sheet-msg', '');
  $('bm-sheet').hidden = false;
  document.body.classList.add('no-scroll');
}

function closeSheet() {
  editingId = null;
  $('bm-sheet').hidden = true;
  document.body.classList.remove('no-scroll');
}

async function onSaveEntry(event) {
  event.preventDefault();
  if (editingId === null) return;
  const units = unitSystem();
  const m = {
    entry_date: $('bm-date').value,
    weight_kg: readValue($('bm-e-weight'), (v) => displayToKg(v, units)),
    body_fat_pct: readValue($('bm-e-fat'), identity),
    muscle_pct: readValue($('bm-e-muscle'), identity),
  };
  for (const [key, label] of [['weight_kg', 'Weight'], ['body_fat_pct', 'Body fat'], ['muscle_pct', 'Muscle']]) {
    if (Number.isNaN(m[key])) { say('bm-sheet-msg', `${label} must be a number.`, 'error'); return; }
  }
  try {
    updateBodyMetric(ctx.db, editingId, m);
  } catch (err) {
    say('bm-sheet-msg', err.message, 'error');
    return;
  }
  await ctx.save();
  closeSheet();
  fillForm();
  fillHistory();
  say('me-msg', `Entry for ${shortDate(m.entry_date)} updated.`);
}

async function onDeleteEntry() {
  if (editingId === null) return;
  const m = getBodyMetric(ctx.db, editingId);
  if (!window.confirm(`Delete the entry for ${shortDate(m.entry_date)}? This cannot be undone.`)) return;
  deleteBodyMetric(ctx.db, editingId);
  await ctx.save();
  closeSheet();
  fillForm();
  fillHistory();
  say('me-msg', `Entry for ${shortDate(m.entry_date)} deleted.`);
}
