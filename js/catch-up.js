// js/catch-up.js
// The "catch-up" that runs every time the app opens (the app cannot run at midnight).
// For each past day from app_state.last_processed_date + 1 up to YESTERDAY, it applies
// the Day status rules and writes an 'auto' rest row where a working day (or a vacation
// day on a working weekday) had no workout. Today is never processed.
// Like a nightly batch job that runs late, in one transaction.
//
// First run: there is no last_processed_date yet. The app records today as
// first_open_date and sets last_processed_date to yesterday, so earlier days are never filled in.

import { getDayStatus, getAppState, setAppState, addDays } from './day-status.js';

// Returns { firstRun, written: number of auto rest rows, from, to }
export function runCatchUp(db, today) {
  const yesterday = addDays(today, -1);
  const last = getAppState(db, 'last_processed_date');

  if (last === null) {
    db.exec('BEGIN');
    try {
      if (getAppState(db, 'first_open_date') === null) setAppState(db, 'first_open_date', today);
      setAppState(db, 'last_processed_date', yesterday);
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    return { firstRun: true, written: 0 };
  }
  if (last >= yesterday) return { firstRun: false, written: 0 };

  let written = 0;
  const from = addDays(last, 1);
  db.exec('BEGIN');
  try {
    for (let d = from; d <= yesterday; d = addDays(d, 1)) {
      if (getDayStatus(db, d, today).status === 'missed') {
        db.run(`INSERT INTO plan_exceptions (start_date, end_date, kind, source) VALUES (?, ?, 'rest', 'auto')`, [d, d]);
        written++;
      }
    }
    setAppState(db, 'last_processed_date', yesterday);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { firstRun: false, written, from, to: yesterday };
}

// Re-check ONE past day that was already processed (used after its last workout is deleted):
// if it is now a missed working day, record the auto rest row again.
export function recheckDay(db, date, today) {
  const last = getAppState(db, 'last_processed_date');
  if (last === null || date > last || date >= today) return false;
  if (getDayStatus(db, date, today).status !== 'missed') return false;
  db.run(`INSERT INTO plan_exceptions (start_date, end_date, kind, source) VALUES (?, ?, 'rest', 'auto')`, [date, date]);
  return true;
}
