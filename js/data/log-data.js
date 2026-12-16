// js/data/log-data.js
// Table API for workout_logs and set_logs, plus the derived values the Today tab shows.
// Like a PL/SQL package that owns the two log tables. All values are METRIC.
//
// Rules (decided 11 December):
//   - one workout per session per day: more sets for the same session go into the same workout
//   - the first saved set creates the day's workout row (this also removes an auto rest
//     row for that date, through the database trigger)
//   - deleting the last set of a workout removes the empty workout too
//   - best value and max reps are worked out by query, never stored

import { recheckDay } from '../catch-up.js';

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}
const lastId = (db) => db.exec('SELECT last_insert_rowid()')[0].values[0][0];

// Workouts logged on a date, with their session names
export function listWorkoutsOn(db, date) {
  return rows(db, `SELECT w.*, s.name AS session_name FROM workout_logs w
                   LEFT JOIN sessions s ON s.id = w.session_id
                   WHERE w.log_date = ? ORDER BY w.id`, [date]);
}

export function findWorkout(db, date, sessionId) {
  return rows(db, 'SELECT * FROM workout_logs WHERE log_date = ? AND session_id IS ?', [date, sessionId])[0] || null;
}

// Sets already saved for one exercise in one session on one date
export function getSets(db, date, sessionId, exerciseId) {
  return rows(db, `SELECT sl.* FROM set_logs sl JOIN workout_logs w ON w.id = sl.workout_log_id
                   WHERE w.log_date = ? AND w.session_id IS ? AND sl.exercise_id = ?
                   ORDER BY sl.set_number`, [date, sessionId, exerciseId]);
}

// Exercises with saved sets in one session's workout on one date, in the order first logged.
// Today uses it to show extra exercises (added for that day only) next to the session's own.
export function loggedExerciseIds(db, date, sessionId) {
  return rows(db, `SELECT sl.exercise_id, MIN(sl.id) AS first_id
                     FROM set_logs sl JOIN workout_logs w ON w.id = sl.workout_log_id
                    WHERE w.log_date = ? AND w.session_id IS ?
                    GROUP BY sl.exercise_id ORDER BY first_id`, [date, sessionId]).map((r) => r.exercise_id);
}

// Best value (highest ever) and max reps (highest in one set) for an exercise
export function exerciseStats(db, exerciseId) {
  const r = rows(db, 'SELECT MAX(value) AS best, MAX(reps) AS max_reps FROM set_logs WHERE exercise_id = ?', [exerciseId])[0];
  return { best: r.best, maxReps: r.max_reps };
}

// The sets from the most recent earlier day this exercise was done (before `beforeDate`)
export function lastTime(db, exerciseId, beforeDate) {
  const day = rows(db, `SELECT MAX(w.log_date) AS d FROM set_logs sl JOIN workout_logs w ON w.id = sl.workout_log_id
                        WHERE sl.exercise_id = ? AND w.log_date < ?`, [exerciseId, beforeDate])[0].d;
  if (!day) return null;
  const sets = rows(db, `SELECT sl.* FROM set_logs sl JOIN workout_logs w ON w.id = sl.workout_log_id
                         WHERE sl.exercise_id = ? AND w.log_date = ? ORDER BY w.id, sl.set_number`, [exerciseId, day]);
  return { date: day, sets };
}

function validateSet(loadType, s) {
  const isBlank = (v) => v === null || v === undefined;
  if (loadType === 'weight') {
    if (!Number.isInteger(s.reps) || s.reps < 1 || s.reps > 1000) throw new Error('Reps must be a whole number from 1 to 1000.');
  }
  if (isBlank(s.value) && isBlank(s.duration_sec)) throw new Error('Enter a value (or a duration) for this set.');
  if (!isBlank(s.value) && (Number.isNaN(s.value) || s.value < 0 || s.value > 100000)) throw new Error('The value must be a number, 0 or more.');
  if (!isBlank(s.duration_sec) && (Number.isNaN(s.duration_sec) || s.duration_sec < 0 || s.duration_sec > 86400)) {
    throw new Error('Duration should look like 1:30 (minutes:seconds), at most 24 hours.');
  }
}

// Save one set (new or edited). s = { id?, set_number, reps, value, duration_sec }
// Returns the set id. Runs in one transaction.
export function saveSet(db, { date, sessionId, exerciseId }, s) {
  const ex = rows(db, 'SELECT load_type FROM exercises WHERE id = ?', [exerciseId])[0];
  if (!ex) throw new Error('That exercise no longer exists.');
  const set = { ...s, reps: ex.load_type === 'weight' ? s.reps : 1 };   // reps only count for weight exercises
  validateSet(ex.load_type, set);

  db.exec('BEGIN');
  try {
    let id = s.id;
    if (id) {
      db.run('UPDATE set_logs SET reps = ?, value = ?, duration_sec = ? WHERE id = ?',
        [set.reps, set.value ?? null, set.duration_sec ?? null, id]);
    } else {
      let workout = findWorkout(db, date, sessionId);
      if (!workout) {
        db.run('INSERT INTO workout_logs (log_date, session_id) VALUES (?, ?)', [date, sessionId]);
        workout = { id: lastId(db) };
      }
      db.run(`INSERT INTO set_logs (workout_log_id, exercise_id, set_number, reps, value, duration_sec)
              VALUES (?, ?, ?, ?, ?, ?)`,
        [workout.id, exerciseId, set.set_number, set.reps, set.value ?? null, set.duration_sec ?? null]);
      id = lastId(db);
    }
    db.exec('COMMIT');
    return id;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Delete one set. If its workout is now empty, the workout is removed too, and a past
// working day goes back to being recorded as missed (rest, auto).
export function deleteSet(db, setId, today) {
  const info = rows(db, `SELECT sl.workout_log_id, w.log_date FROM set_logs sl JOIN workout_logs w ON w.id = sl.workout_log_id
                         WHERE sl.id = ?`, [setId])[0];
  if (!info) return { workoutRemoved: false };
  db.exec('BEGIN');
  try {
    db.run('DELETE FROM set_logs WHERE id = ?', [setId]);
    let workoutRemoved = false;
    const left = rows(db, 'SELECT count(*) AS n FROM set_logs WHERE workout_log_id = ?', [info.workout_log_id])[0].n;
    if (left === 0) {
      db.run('DELETE FROM workout_logs WHERE id = ?', [info.workout_log_id]);
      workoutRemoved = true;
      recheckDay(db, info.log_date, today);
    }
    db.exec('COMMIT');
    return { workoutRemoved };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
