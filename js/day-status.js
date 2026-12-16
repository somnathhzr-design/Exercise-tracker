// js/day-status.js
// Works out the status of a date using the Day status rules in CLAUDE.md,
// checked IN ORDER, stopping at the first match. Like a PL/SQL function with
// an IF / ELSIF chain. It only READS data: nothing is written here.
// (Phase 5 adds the catch-up, which writes the 'auto' rest rows for past days.)
//
// Returns { status, label, detail } where status is one of:
//   'workout'  a workout is logged                        (rule 1)
//   'rest'     a rest row, or a rest day in the weekly plan (rules 2 and 4)
//   'vacation' a vacation covers the date                   (rule 3)
//   'planned'  today or later, the weekly plan has sessions (rule 5)
//   'missed'   past working day with no workout and no rest row yet: the catch-up records it as rest (auto) (rules 5 and 6)
//   'untracked' a day before the app was first opened (the catch-up never fills these in)
//   'none'     the weekly plan has never been saved, so nothing is planned

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}

// 1 = Monday ... 7 = Sunday, for a YYYY-MM-DD date
export function weekdayOf(date) {
  const js = new Date(`${date}T00:00:00Z`).getUTCDay();   // 0 = Sunday
  return js === 0 ? 7 : js;
}

// The Monday-to-Sunday dates of the week containing a date
export function weekDates(date) {
  const start = Date.parse(`${date}T00:00:00Z`) - (weekdayOf(date) - 1) * 86400000;
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
}

// app_state values (key/value bookkeeping table)
export function getAppState(db, key) {
  return rows(db, 'SELECT value FROM app_state WHERE key = ?', [key])[0]?.value ?? null;
}
export function setAppState(db, key, value) {
  db.run('INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);
}

// Add n days to a YYYY-MM-DD date
export function addDays(date, n) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

// Sessions in the weekly plan for a date's weekday, in order (archived ones included, as decided)
export function plannedSessions(db, date) {
  return rows(db, `SELECT s.id, s.name, s.icon, s.archived FROM weekly_plan wp JOIN sessions s ON s.id = wp.session_id
                   WHERE wp.weekday = ? AND wp.is_rest = 0 ORDER BY wp.position`, [weekdayOf(date)]);
}

export function getDayStatus(db, date, today) {
  // Rule 1: workout logged
  if (rows(db, 'SELECT 1 FROM workout_logs WHERE log_date = ? LIMIT 1', [date]).length) {
    return { status: 'workout', label: 'Workout' };
  }

  const vacation = rows(db, `SELECT * FROM plan_exceptions WHERE kind = 'vacation' AND start_date <= ? AND end_date >= ? LIMIT 1`, [date, date])[0];

  // Rule 2: a rest row covers the date
  const rest = rows(db, `SELECT * FROM plan_exceptions WHERE kind = 'rest' AND start_date <= ? AND end_date >= ?
                         ORDER BY source = 'manual' DESC LIMIT 1`, [date, date])[0];
  if (rest) {
    if (rest.source === 'manual') return { status: 'rest', label: 'Rest', detail: rest.note || '' };
    return { status: 'rest', label: vacation ? 'Vacation, rest (auto)' : 'Rest (auto)', detail: vacation?.note || '' };
  }

  // What does the weekly plan say for this weekday?
  const plan = rows(db, 'SELECT is_rest FROM weekly_plan WHERE weekday = ?', [weekdayOf(date)]);
  const planRest = plan.length > 0 && plan.every((p) => p.is_rest === 1);
  const planSessions = plan.some((p) => p.is_rest === 0);

  // Days before the app was first opened are never filled in (brief: "First run")
  const firstOpen = getAppState(db, 'first_open_date');
  const beforeTracking = firstOpen !== null && date < firstOpen;

  // Rule 3: vacation covers the date (and no rest row exists)
  if (vacation) {
    // Rule 6 (read-only preview): a PAST vacation day on a WORKING weekday with no
    // workout will be recorded as rest (auto) by the catch-up.
    if (date < today && planSessions && !beforeTracking) {
      return { status: 'missed', label: 'Vacation, rest (auto)', detail: vacation.note || '' };
    }
    return { status: 'vacation', label: 'Vacation', detail: vacation.note || '' };
  }

  // Rule 4: weekly plan says rest
  if (planRest) return { status: 'rest', label: 'Rest (weekly plan)' };

  // Rule 5: weekly plan has sessions
  if (planSessions) {
    if (date >= today) return { status: 'planned', label: 'Planned' };
    if (beforeTracking) return { status: 'untracked', label: 'Not tracked' };
    return { status: 'missed', label: 'Missed, rest (auto)' };
  }

  return { status: 'none', label: 'Nothing planned' };
}

// What the Today tab should show for a date (ignores rule 1, because logging can
// continue on a day that already has a workout):
//   kind: 'rest' (manual rest row, or weekly-plan rest) | 'vacation' | 'planned' | 'none'
//   planned:  sessions from the weekly plan
//   autoRest: true when the day was recorded as missed (rest, auto)
export function getDayPlan(db, date) {
  const manualRest = rows(db, `SELECT * FROM plan_exceptions WHERE kind = 'rest' AND source = 'manual'
                               AND start_date <= ? AND end_date >= ? LIMIT 1`, [date, date])[0];
  const autoRest = rows(db, `SELECT 1 FROM plan_exceptions WHERE kind = 'rest' AND source = 'auto' AND start_date = ?`, [date]).length > 0;
  const vacation = rows(db, `SELECT * FROM plan_exceptions WHERE kind = 'vacation' AND start_date <= ? AND end_date >= ? LIMIT 1`, [date, date])[0];
  const plan = rows(db, 'SELECT is_rest FROM weekly_plan WHERE weekday = ?', [weekdayOf(date)]);
  const planned = plannedSessions(db, date);
  let kind = 'none';
  if (manualRest) kind = 'rest';
  else if (vacation) kind = 'vacation';
  else if (plan.length && plan.every((p) => p.is_rest === 1)) kind = 'rest';
  else if (planned.length) kind = 'planned';
  return { kind, planned, manualRest: manualRest || null, vacation: vacation || null, autoRest };
}
