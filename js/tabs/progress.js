// js/tabs/progress.js
// Progress tab: two views behind a switch at the top.
//   Consistency - this week and last 4 weeks, weekly bars (12 weeks), and done/planned by weekday
//   Strength    - pick an exercise, a range (4 wk / 12 wk / All), records, and the charts
// It only READS the database (see data/progress-data.js), like a query-only Oracle Form.

import {
  consistencySummary, exercisesWithLogs, strengthHistory, strengthRecords, rangeStart,
  E1RM_MIN_REPS, E1RM_MAX_REPS,
} from '../data/progress-data.js';
import { getProfile } from '../data/user-data.js';
import { fmt, kgToDisplay, kmToDisplay, weightUnit, distanceUnit } from '../units.js';
import { barChart, lineChart } from '../charts.js';
import { iconSvg } from '../icons.js';
import { todayLocal } from '../backup.js';
import { el, monthDay, shortDate, openSheet, closeSheet } from '../ui.js';

const $ = (id) => document.getElementById(id);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
let ctx;
let view = 'consistency';      // which view is showing
let exerciseId = null;         // the exercise on the Strength view
let range = '12w';             // default range (decided 13 December)
let selWeek = null;            // tapped week bar
let selPoint = null;           // tapped strength point
let selBar = null;             // tapped volume / distance bar

export function init(context) {
  ctx = context;
  $('pg-seg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; render(); }));
  $('pg-range').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    range = b.dataset.range; selPoint = null; selBar = null; renderStrength();
  }));
  $('pg-ex-row').addEventListener('click', openExercisePicker);
  $('pg-ex-chev').appendChild(iconSvg('chevron-down'));
  $('pg-ex-sheet').querySelector('.sheet-cancel').addEventListener('click', () => closeSheet($('pg-ex-sheet')));
  $('pg-ex-sheet').addEventListener('click', (e) => { if (e.target === $('pg-ex-sheet')) closeSheet($('pg-ex-sheet')); });
}

export function refresh() {
  selWeek = null; selPoint = null; selBar = null;
  render();
}

function render() {
  $('pg-seg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('pg-consistency').hidden = view !== 'consistency';
  $('pg-strength').hidden = view !== 'strength';
  if (view === 'consistency') renderConsistency(); else renderStrength();
}

const pctHtml = (pct) => (pct === null ? '–' : `${pct}<small>%</small>`);
function doneText(t) {
  if (t.done + t.missed === 0) return t.extra ? `Nothing planned · ${t.extra} extra` : 'Nothing planned';
  return `${t.done} of ${t.done + t.missed} done` + (t.extra ? ` · ${t.extra} extra` : '');
}

// ======================= Consistency =======================
function renderConsistency() {
  const s = consistencySummary(ctx.db, todayLocal());
  $('pg-week-pct').innerHTML = pctHtml(s.thisWeek.pct);
  $('pg-week-txt').textContent = doneText(s.thisWeek);
  $('pg-4wk-pct').innerHTML = pctHtml(s.last4.pct);
  $('pg-4wk-txt').textContent = doneText(s.last4);

  const n = s.weeks.length;
  const items = s.weeks.map((w, i) => ({
    value: w.pct,
    marks: w.extra,
    label: i === n - 1 ? 'This wk' : (n - 1 - i) % 3 === 0 ? monthDay(w.start) : null,
  }));
  const showWeek = (i) => {
    selWeek = i;
    const w = s.weeks[i];
    const line = $('pg-wk-readout');
    line.replaceChildren(el('b', '', i === n - 1 ? 'This week' : `Week of ${monthDay(w.start)}`));
    if (w.pct === null) line.append(el('span', 'muted', doneText(w)));
    else line.append(el('span', '', `${w.pct}%`), el('span', 'muted', doneText(w)));
  };
  $('pg-wk-chart').replaceChildren(barChart(items, {
    yMax: 100, yFormat: (v) => `${v}%`, selected: selWeek, onSelect: showWeek,
    ariaLabel: 'Consistency per week, last 12 weeks',
  }));
  if (selWeek !== null) showWeek(selWeek);
  else $('pg-wk-readout').replaceChildren(el('span', 'muted', 'Tap a bar to see its week'));

  $('pg-wd').replaceChildren(...s.byWeekday.map((d) => {
    const li = el('li', d.pct === null ? 'off' : '');
    li.append(el('span', 'wd', WEEKDAYS[d.weekday - 1]));
    if (d.pct === null) {
      const what = d.planned ? 'Nothing recorded yet' : 'Rest day';
      li.append(el('span', 'note', what + (d.extra ? ` · ${d.extra} extra` : '')), el('span', 'n', '–'));
    } else {
      const trk = el('span', 'trk');
      const fill = el('i');
      fill.style.width = `${d.pct}%`;
      trk.appendChild(fill);
      const num = el('span', 'n', `${d.pct}% `);
      num.appendChild(el('small', '', `${d.done}/${d.done + d.missed}`));
      li.append(trk, num);
    }
    return li;
  }));
}

// ======================= Strength =======================
function unitsFor(loadType) {
  const sys = getProfile(ctx.db).unit_system;
  if (loadType === 'weight') return { unit: weightUnit(sys), show: (v) => kgToDisplay(v, sys) };
  if (loadType === 'distance') return { unit: distanceUnit(sys), show: (v) => kmToDisplay(v, sys) };
  return { unit: '', show: (v) => v };
}
const one = (v) => String(Math.round(v * 10) / 10);   // 1 decimal for estimates

function openExercisePicker() {
  const list = exercisesWithLogs(ctx.db);
  $('pg-ex-list').replaceChildren(...list.map((e) => {
    const li = el('li', 'row tap');
    const bubble = el('span', 'bubble');
    bubble.appendChild(iconSvg(e.icon));
    const grow = el('div', 'grow');
    grow.append(el('div', 't', e.name), el('div', 's', subtitle(e)));
    li.append(bubble, grow);
    if (e.id === exerciseId) li.appendChild(iconSvg('check', 'icon pick-check'));
    li.addEventListener('click', () => {
      exerciseId = e.id; selPoint = null; selBar = null;
      closeSheet($('pg-ex-sheet'));
      renderStrength();
    });
    return li;
  }));
  openSheet($('pg-ex-sheet'));
}
function subtitle(e) {
  const type = { weight: 'Weight', difficulty: 'Difficulty', distance: 'Distance' }[e.load_type];
  return `${type} · ${e.days} workout${e.days === 1 ? '' : 's'}` + (e.archived ? ' · archived' : '');
}

function renderStrength() {
  const list = exercisesWithLogs(ctx.db);
  $('pg-str-empty').hidden = list.length > 0;
  $('pg-str-body').hidden = list.length === 0;
  if (!list.length) return;
  // default: the most recently done weight exercise (or the most recent of any kind)
  if (!list.some((e) => e.id === exerciseId)) exerciseId = (list.find((e) => e.load_type === 'weight') || list[0]).id;
  const ex = list.find((e) => e.id === exerciseId);

  $('pg-ex-icon').replaceChildren(iconSvg(ex.icon));
  $('pg-ex-name').textContent = ex.name;
  $('pg-ex-sub').textContent = subtitle(ex);
  $('pg-range').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.range === range));

  const today = todayLocal();
  const from = rangeStart(range, today);
  const hist = strengthHistory(ctx.db, ex.id, from);
  const rec = strengthRecords(ctx.db, ex.id);
  const u = unitsFor(ex.load_type);
  renderRecords(ex, rec, u);

  const isWeight = ex.load_type === 'weight';
  const isDistance = ex.load_type === 'distance';
  $('pg-str-title').textContent = isWeight ? 'Strength' : isDistance ? 'Longest distance' : 'Top level';
  $('pg-str-unit').textContent = u.unit;
  $('pg-key-e1rm').hidden = !isWeight;
  $('pg-rule').hidden = !isWeight;
  $('pg-rule').textContent = `e1RM = weight × (1 + reps ÷ 30), from sets of ${E1RM_MIN_REPS} to ${E1RM_MAX_REPS} reps only.`;
  $('pg-key-top').textContent = isWeight ? 'Top weight' : isDistance ? 'Longest' : 'Top level';
  $('pg-range-empty').hidden = hist.length > 0;
  $('pg-str-card').hidden = hist.length === 0 || isDistance;   // distance: bars only (total per day)
  $('pg-bar-card').hidden = hist.length === 0 || ex.load_type === 'difficulty';
  if (!hist.length) return;
  if (isDistance) { renderBars(ex, hist, u); return; }

  // ----- line chart: top value (solid) and, for weight, e1RM (dashed) -----
  const points = hist.map((d) => ({
    date: d.date,
    values: [u.show(d.top), isWeight && d.e1rm !== null ? u.show(d.e1rm) : null],
    records: [d.isTopRecord, d.isE1rmRecord],
  }));
  const showPoint = (i) => {
    selPoint = i;
    const d = hist[i];
    const line = $('pg-str-readout');
    line.replaceChildren(el('b', '', shortDate(d.date)));
    const part = (cls, txt, extra) => {
      const s = el('span');
      s.append(el('i', `sw ${cls}`), txt);
      if (extra) s.append(' ', el('span', 'muted', extra));
      return s;
    };
    line.append(part('s1', `${fmt(u.show(d.top))} ${u.unit}`.trim(), isWeight ? `× ${d.topReps}` : null));
    if (isWeight && d.e1rm !== null) line.append(part('s2', `${one(u.show(d.e1rm))} ${u.unit}`, `(${fmt(u.show(d.e1rmFrom.value))} × ${d.e1rmFrom.reps})`));
  };
  $('pg-str-chart').replaceChildren(lineChart(points, {
    from: from && hist[0].date > from ? from : hist[0].date,
    to: today,
    series: isWeight ? [{ cls: 'l1' }, { cls: 'l2' }] : [{ cls: 'l1' }],
    yFormat: (v) => String(v),
    selected: selPoint,
    onSelect: showPoint,
    ariaLabel: `${ex.name} over time`,
  }));
  if (selPoint !== null && selPoint < hist.length) showPoint(selPoint);
  else $('pg-str-readout').replaceChildren(el('span', 'muted', hist.length === 1 ? 'One workout so far: the trend starts with the next one' : 'Tap a point to see its numbers'));

  if (isWeight) renderBars(ex, hist, u);
}

// ----- bar chart: volume (weight) or total distance per day -----
function renderBars(ex, hist, u) {
  const isWeight = ex.load_type === 'weight';
  const barVal = (d) => (isWeight ? u.show(d.volume) : u.show(d.total));
  $('pg-bar-title').textContent = isWeight ? 'Volume' : 'Distance per day';
  $('pg-bar-unit').textContent = isWeight ? `${u.unit} × reps per workout` : u.unit;
  const items = hist.map((d, i) => ({
    value: barVal(d),
    label: hist.length > 1 && (i === 0 || i === hist.length - 1) ? monthDay(d.date) : hist.length === 1 ? monthDay(d.date) : null,
  }));
  const showBar = (i) => {
    selBar = i;
    const d = hist[i];
    $('pg-bar-readout').replaceChildren(el('b', '', shortDate(d.date)),
      el('span', '', `${fmt(barVal(d))} ${isWeight ? `${u.unit} × reps` : u.unit}`));
  };
  $('pg-bar-chart').replaceChildren(barChart(items, {
    height: 116,
    yFormat: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)),
    selected: selBar,
    onSelect: showBar,
    ariaLabel: isWeight ? 'Volume per workout' : 'Distance per day',
  }));
  if (selBar !== null && selBar < hist.length) showBar(selBar);
  else $('pg-bar-readout').replaceChildren(el('span', 'muted', 'Tap a bar to see its numbers'));
}

function renderRecords(ex, rec, u) {
  const cells = [];
  const cell = (label, value, unit, date) => cells.push({ label, value, unit, date });
  if (ex.load_type === 'weight') {
    cell('Top weight', rec.top ? fmt(u.show(rec.top.value)) : '–', u.unit, rec.top?.date);
    cell('Best e1RM', rec.e1rm ? one(u.show(rec.e1rm.value)) : '–', rec.e1rm ? u.unit : '', rec.e1rm?.date);
    cell('Max reps', rec.maxReps ? String(rec.maxReps.value) : '–', '', rec.maxReps?.date);
  } else if (ex.load_type === 'distance') {
    cell('Longest', fmt(u.show(rec.top.value)), u.unit, rec.top.date);
    cell('Best day', fmt(u.show(rec.bestTotal.value)), u.unit, rec.bestTotal.date);
    cell('Total', fmt(u.show(rec.totalAll)), u.unit, `${rec.days} day${rec.days === 1 ? '' : 's'}`);
  } else {
    cell('Top level', fmt(rec.top.value), '', rec.top.date);
    cell('Workouts', String(rec.days), '', '');
  }
  $('pg-recs').className = `recs n${cells.length}`;
  $('pg-recs').replaceChildren(...cells.map((c) => {
    const d = el('div');
    const k = el('div', 'k');
    k.append(iconSvg('trophy'), c.label);
    const v = el('div', 'v', c.value);
    if (c.unit) { v.append(' '); v.appendChild(el('small', '', c.unit)); }
    d.append(k, v, el('div', 's', c.date && /^\d{4}-/.test(c.date) ? monthDay(c.date) : (c.date || '')));
    return d;
  }));
}
