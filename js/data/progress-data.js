// js/data/progress-data.js
// Read-only queries for the Progress tab: consistency and strength.
// Like a PL/SQL package of report functions: it only SELECTs, never writes,
// and nothing it works out is stored. Every number is recalculated when the tab opens,
// so a fixed typo or a change of units shows up at once. All values stay METRIC here;
// the screen converts them for display (see units.js).
//
// Rules (PROGRESS-PLAN.md, decided 13 December):
//   Consistency, counted per DAY:
//     done    = a workout on a day the weekly plan has sessions (no vacation, no manual rest)
//     missed  = an auto rest day (a missed working day), unless a vacation covers it
//     extra   = a workout on any other day (rest weekday, manual rest, vacation, nothing planned)
//     anything else (vacation, rest, before the first open, today with nothing logged, future) is left out
//     consistency % = done / (done + missed); no planned days gives null (shown as a dash)
//   Strength, per exercise and workout date:
//     e1RM (estimated one-rep max, Epley) = weight x (1 + reps / 30), from sets of 5 to 12 reps ONLY
//     top weight, max reps and volume use every set; sets with no value are left out

import { getDayStatus, getAppState, weekdayOf, weekDates, addDays } from '../day-status.js';

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}

export const E1RM_MIN_REPS = 5;
export const E1RM_MAX_REPS = 12;
export const CONSISTENCY_WEEKS = 12;

// ======================= CONSISTENCY =======================

// One date -> 'done' | 'missed' | 'extra' | null (left out)
export function classifyDay(db, date, today) {
  if (date > today) return null;
  const firstOpen = getAppState(db, 'first_open_date');
  if (firstOpen !== null && date < firstOpen) return null;          // not tracked

  const status = getDayStatus(db, date, today);
  const vacation = rows(db, `SELECT 1 FROM plan_exceptions WHERE kind = 'vacation'
                             AND start_date <= ? AND end_date >= ? LIMIT 1`, [date, date]).length > 0;

  if (status.status === 'workout') {
    const manualRest = rows(db, `SELECT 1 FROM plan_exceptions WHERE kind = 'rest' AND source = 'manual'
                                 AND start_date <= ? AND end_date >= ? LIMIT 1`, [date, date]).length > 0;
    const planned = rows(db, 'SELECT 1 FROM weekly_plan WHERE weekday = ? AND is_rest = 0 LIMIT 1',
      [weekdayOf(date)]).length > 0;
    return planned && !vacation && !manualRest ? 'done' : 'extra';
  }
  // Recorded as missed (auto rest row), or a past working day the catch-up has not recorded yet
  const autoRest = status.status === 'rest' && /\(auto\)/.test(status.label);
  if (autoRest || status.status === 'missed') return vacation ? null : 'missed';
  return null;
}

// Every date from..to (inclusive) with its class: [{ date, kind }]
export function dailyStatuses(db, from, to, today) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, kind: classifyDay(db, d, today) });
  return out;
}

function tally(days) {
  const t = { done: 0, missed: 0, extra: 0 };
  days.forEach((d) => { if (d.kind) t[d.kind] += 1; });
  t.pct = t.done + t.missed ? Math.round((100 * t.done) / (t.done + t.missed)) : null;
  return t;
}

// The last `weeks` Monday-to-Sunday weeks, oldest first, ending with the week of `today`.
// Returns { weeks: [{ start, done, missed, extra, pct }], thisWeek, last4, byWeekday }
export function consistencySummary(db, today, weeks = CONSISTENCY_WEEKS) {
  const thisMonday = weekDates(today)[0];
  const from = addDays(thisMonday, -7 * (weeks - 1));
  const days = dailyStatuses(db, from, addDays(thisMonday, 6), today);

  const weekList = [];
  for (let i = 0; i < weeks; i++) {
    const wk = days.slice(i * 7, i * 7 + 7);
    weekList.push({ start: wk[0].date, ...tally(wk) });
  }
  const sum = (list) => {
    const t = { done: 0, missed: 0, extra: 0 };
    list.forEach((w) => { t.done += w.done; t.missed += w.missed; t.extra += w.extra; });
    t.pct = t.done + t.missed ? Math.round((100 * t.done) / (t.done + t.missed)) : null;
    return t;
  };

  // By weekday: 1 = Monday ... 7 = Sunday. planToday tells whether the CURRENT plan has sessions that day.
  const planDays = new Set(rows(db, 'SELECT DISTINCT weekday FROM weekly_plan WHERE is_rest = 0').map((r) => r.weekday));
  const byWeekday = [1, 2, 3, 4, 5, 6, 7].map((wd) => ({
    weekday: wd,
    planned: planDays.has(wd),
    ...tally(days.filter((d) => weekdayOf(d.date) === wd)),
  }));

  return {
    weeks: weekList,
    thisWeek: weekList[weekList.length - 1],
    last4: sum(weekList.slice(-4)),
    byWeekday,
  };
}

// ======================= STRENGTH =======================

// Exercises with at least one logged set (archived ones included, so old history stays visible).
// Most recently done first.
export function exercisesWithLogs(db) {
  return rows(db, `SELECT e.id, e.name, e.icon, e.load_type, e.archived,
                          COUNT(DISTINCT w.log_date) AS days, MAX(w.log_date) AS last_date
                     FROM exercises e
                     JOIN set_logs sl ON sl.exercise_id = e.id
                     JOIN workout_logs w ON w.id = sl.workout_log_id
                    WHERE sl.value IS NOT NULL
                    GROUP BY e.id
                    ORDER BY last_date DESC, e.name COLLATE NOCASE`);
}

const epley = (kg, reps) => kg * (1 + reps / 30);

// One row per workout date for an exercise, oldest first, over ALL history:
//   { date, top, topReps (most reps at the top value), maxReps, e1rm, e1rmFrom: { value, reps } | null, volume, total, isTopRecord, isE1rmRecord }
//   top     = highest value (weight in kg, level, or the longest distance in km)
//   total   = sum of values (used for distance)
//   volume  = sum of weight x reps (weight exercises)
//   is...Record = this date set a new all-time best at the time
// Pass `from` (YYYY-MM-DD) to keep only dates on or after it; records are still judged on all history.
export function strengthHistory(db, exerciseId, from = null) {
  // Sets joined to their workout date: like a cursor over the detail rows, grouped below
  const sets = rows(db, `SELECT w.log_date AS date, sl.reps, sl.value
                           FROM set_logs sl JOIN workout_logs w ON w.id = sl.workout_log_id
                          WHERE sl.exercise_id = ? AND sl.value IS NOT NULL AND sl.reps >= 1
                          ORDER BY w.log_date, w.id, sl.set_number`, [exerciseId]);
  const byDate = new Map();
  for (const s of sets) {
    let d = byDate.get(s.date);
    if (!d) {
      d = { date: s.date, top: null, topReps: null, maxReps: null, e1rm: null, e1rmFrom: null, volume: 0, total: 0 };
      byDate.set(s.date, d);
    }
    if (d.top === null || s.value > d.top) { d.top = s.value; d.topReps = s.reps; }
    else if (s.value === d.top && s.reps > d.topReps) d.topReps = s.reps;
    if (d.maxReps === null || s.reps > d.maxReps) d.maxReps = s.reps;
    d.volume += s.value * s.reps;
    d.total += s.value;
    if (s.reps >= E1RM_MIN_REPS && s.reps <= E1RM_MAX_REPS) {
      const e = epley(s.value, s.reps);
      if (d.e1rm === null || e > d.e1rm) { d.e1rm = e; d.e1rmFrom = { value: s.value, reps: s.reps }; }
    }
  }
  const list = [...byDate.values()];
  let bestTop = null;
  let bestE = null;
  for (const d of list) {
    d.isTopRecord = bestTop === null || d.top > bestTop;
    if (d.isTopRecord) bestTop = d.top;
    d.isE1rmRecord = d.e1rm !== null && (bestE === null || d.e1rm > bestE);
    if (d.isE1rmRecord) bestE = d.e1rm;
  }
  return from ? list.filter((d) => d.date >= from) : list;
}

// All-time records, each with the FIRST date it was reached:
//   { top: { value, date }, e1rm: { value, date, from }, maxReps: { value, date },
//     bestTotal: { value, date }, totalAll } (null where there is no data)
export function strengthRecords(db, exerciseId) {
  const list = strengthHistory(db, exerciseId);
  const best = (key) => list.reduce((b, d) => (d[key] !== null && (!b || d[key] > b.value) ? { value: d[key], date: d.date, from: d.e1rmFrom } : b), null);
  const e1 = best('e1rm');
  return {
    top: best('top'),
    e1rm: e1 ? { value: e1.value, date: e1.date, from: e1.from } : null,
    maxReps: best('maxReps'),
    bestTotal: best('total'),
    totalAll: list.reduce((s, d) => s + d.total, 0),
    days: list.length,
  };
}

// First date to show for a range: '4w' | '12w' | 'all' (null = all history)
export function rangeStart(range, today) {
  if (range === '4w') return addDays(today, -27);
  if (range === '12w') return addDays(today, -83);
  return null;
}
