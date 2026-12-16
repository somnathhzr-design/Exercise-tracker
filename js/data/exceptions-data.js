// js/data/exceptions-data.js
// Table API for plan_exceptions: vacations (holidays are one-day vacations)
// and MANUAL rest days. Auto rest rows are written only by the catch-up (Phase 5).
//
// Overlap rules:
//   - a vacation may not overlap another vacation (also enforced by a database trigger)
//   - a day can have only one manual rest (app rule, decided 11 December)
//   - a rest MAY fall inside a vacation (day-status rule 2 puts rest before vacation)
// Adding a manual rest replaces any auto rest row on that date.

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}

const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

// "20 Dec 2026 to 31 Dec 2026" or "5 Feb 2027"
export function describeRange(start, end) {
  const f = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return start === end ? f(start) : `${f(start)} to ${f(end)}`;
}
function describeRow(r) {
  return r.note ? `${r.note} (${describeRange(r.start_date, r.end_date)})` : describeRange(r.start_date, r.end_date);
}

function validateRange(e) {
  if (!isDate(e.start_date)) throw new Error('Please choose a start date.');
  if (!isDate(e.end_date)) throw new Error('Please choose an end date.');
  if (e.end_date < e.start_date) throw new Error('The end date is before the start date.');
}

// Rows of one kind (and source) that overlap a date range, excluding one id (the row being edited)
function overlapping(db, kind, source, start, end, excludeId = null) {
  return rows(db, `
    SELECT * FROM plan_exceptions
     WHERE kind = ? AND source = ? AND start_date <= ? AND end_date >= ? AND id IS NOT ?
     ORDER BY start_date`, [kind, source, end, start, excludeId]);
}

// ---------- vacations ----------
export function listVacations(db) {
  return rows(db, `SELECT * FROM plan_exceptions WHERE kind = 'vacation' ORDER BY start_date DESC`);
}

function checkVacation(db, v, excludeId) {
  validateRange(v);
  const clash = overlapping(db, 'vacation', 'manual', v.start_date, v.end_date, excludeId);
  if (clash.length) throw new Error(`This overlaps an existing vacation: ${clash.map(describeRow).join('; ')}.`);
}

export function addVacation(db, v) {
  checkVacation(db, v, null);
  db.run(`INSERT INTO plan_exceptions (start_date, end_date, kind, source, note) VALUES (?, ?, 'vacation', 'manual', ?)`,
    [v.start_date, v.end_date, v.note || null]);
}

export function updateVacation(db, id, v) {
  checkVacation(db, v, id);
  db.run(`UPDATE plan_exceptions SET start_date = ?, end_date = ?, note = ? WHERE id = ? AND kind = 'vacation'`,
    [v.start_date, v.end_date, v.note || null, id]);
}

// Deleting a vacation brings back the weekly plan for those dates
export function deleteVacation(db, id) {
  db.run(`DELETE FROM plan_exceptions WHERE id = ? AND kind = 'vacation'`, [id]);
}

// ---------- manual rest days ----------
// The brief says a rest day is a SINGLE-DAY row. A range typed on screen is
// therefore saved as one row per day (so each day can be removed on its own).

// Every date from start to end inclusive, as YYYY-MM-DD
export function datesInRange(start, end) {
  const out = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86400000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

export function listManualRests(db) {
  return rows(db, `SELECT * FROM plan_exceptions WHERE kind = 'rest' AND source = 'manual' ORDER BY start_date DESC`);
}

function checkRestDays(db, days, excludeId) {
  const taken = days.filter((d) => overlapping(db, 'rest', 'manual', d, d, excludeId).length);
  if (taken.length) {
    throw new Error(`Already marked as rest: ${taken.map((d) => describeRange(d, d)).join(', ')}.`);
  }
}

// One transaction: remove auto rest rows on these days, then write the manual rows
function writeRestDays(db, work) {
  db.exec('BEGIN');
  try {
    work();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Add a manual rest for one day or a range (saved as one row per day)
export function addManualRest(db, r) {
  validateRange(r);
  const days = datesInRange(r.start_date, r.end_date);
  if (days.length > 366) throw new Error('A rest range can be at most one year.');
  checkRestDays(db, days, null);
  writeRestDays(db, () => {
    for (const d of days) {
      db.run(`DELETE FROM plan_exceptions WHERE kind = 'rest' AND source = 'auto' AND start_date = ?`, [d]);
      db.run(`INSERT INTO plan_exceptions (start_date, end_date, kind, source, note) VALUES (?, ?, 'rest', 'manual', ?)`,
        [d, d, r.note || null]);
    }
  });
  return days.length;
}

// Edit one manual rest day (its date and note)
export function updateManualRest(db, id, r) {
  if (!isDate(r.date)) throw new Error('Please choose a date.');
  checkRestDays(db, [r.date], id);
  writeRestDays(db, () => {
    db.run(`DELETE FROM plan_exceptions WHERE kind = 'rest' AND source = 'auto' AND start_date = ?`, [r.date]);
    db.run(`UPDATE plan_exceptions SET start_date = ?, end_date = ?, note = ? WHERE id = ? AND kind = 'rest' AND source = 'manual'`,
      [r.date, r.date, r.note || null, id]);
  });
}

export function deleteManualRest(db, id) {
  db.run(`DELETE FROM plan_exceptions WHERE id = ? AND kind = 'rest' AND source = 'manual'`, [id]);
}

export function getException(db, id) {
  return rows(db, 'SELECT * FROM plan_exceptions WHERE id = ?', [id])[0];
}
