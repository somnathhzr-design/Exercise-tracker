// js/data/library-data.js
// Table API for the Sessions tab: exercises (the library), sessions (workout
// templates) and session_exercises (the ordered exercises inside a session).
// Like a PL/SQL package that owns these three tables. Screens never write SQL.
//
// Rules (decided 11 December):
//   - nothing is hard-deleted: sessions and exercises are archived (archived = 1)
//   - names are unique ignoring case among ACTIVE rows; Restore is refused on a clash
//   - an archived exercise stays inside the sessions that already use it, marked archived
//   - an exercise's load type is locked once it has logged sets
//   - the same exercise cannot appear twice in one session
//   - planned sets default to 3; planned duration is stored in seconds

export const LOAD_TYPES = {
  weight: 'Weight',
  difficulty: 'Difficulty',
  distance: 'Distance',
};
export const DEFAULT_PLANNED_SETS = 3;
const MAX_NAME = 60;

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}
const lastId = (db) => db.exec('SELECT last_insert_rowid()')[0].values[0][0];

function inTransaction(db, work) {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function cleanName(name, what) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!n) throw new Error(`Please enter a name for the ${what}.`);
  if (n.length > MAX_NAME) throw new Error(`The ${what} name can be at most ${MAX_NAME} characters.`);
  return n;
}

function checkNameFree(db, table, what, name, excludeId) {
  const clash = rows(db, `SELECT name FROM ${table} WHERE archived = 0 AND name = ? COLLATE NOCASE AND id IS NOT ?`, [name, excludeId]);
  if (clash.length) throw new Error(`An active ${what} called "${clash[0].name}" already exists.`);
}

// ---------- duration helpers (stored as seconds) ----------
// "1:30" -> 90, "1:05:00" -> 3900, "45" -> 2700 (a plain number means minutes), "" -> null
export function parseDuration(text) {
  const t = String(text ?? '').trim();
  if (t === '') return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60);
  const m = t.match(/^(?:(\d+):)?(\d{1,3}):(\d{2})$/);
  if (!m || Number(m[3]) > 59) return NaN;
  const h = Number(m[1] || 0), min = Number(m[2]), s = Number(m[3]);
  if (m[1] !== undefined && min > 59) return NaN;
  return h * 3600 + min * 60 + s;
}
// 90 -> "1:30", 3900 -> "1:05:00", null -> ""
export function formatDuration(sec) {
  if (sec === null || sec === undefined || sec === '') return '';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// ---------- exercises ----------
export function listExercises(db, { archived = false } = {}) {
  return rows(db, `
    SELECT e.*, EXISTS (SELECT 1 FROM set_logs sl WHERE sl.exercise_id = e.id) AS has_logs
      FROM exercises e
     WHERE e.archived = ?
     ORDER BY e.name COLLATE NOCASE`, [archived ? 1 : 0]);
}

export function getExercise(db, id) {
  return rows(db, `SELECT e.*, EXISTS (SELECT 1 FROM set_logs sl WHERE sl.exercise_id = e.id) AS has_logs
                     FROM exercises e WHERE e.id = ?`, [id])[0];
}

export function createExercise(db, { name, load_type, icon }) {
  const n = cleanName(name, 'exercise');
  if (!LOAD_TYPES[load_type]) throw new Error('Please choose a load type: weight, difficulty or distance.');
  checkNameFree(db, 'exercises', 'exercise', n, null);
  db.run('INSERT INTO exercises (name, load_type, icon) VALUES (?, ?, ?)', [n, load_type, icon || null]);
  return lastId(db);
}

export function updateExercise(db, id, { name, load_type, icon }) {
  const current = getExercise(db, id);
  if (!current) throw new Error('That exercise no longer exists.');
  const n = cleanName(name, 'exercise');
  if (!LOAD_TYPES[load_type]) throw new Error('Please choose a load type: weight, difficulty or distance.');
  if (load_type !== current.load_type && current.has_logs) {
    throw new Error(`The load type of "${current.name}" cannot change because it already has logged sets. Create a new exercise instead.`);
  }
  if (!current.archived) checkNameFree(db, 'exercises', 'exercise', n, id);
  db.run('UPDATE exercises SET name = ?, load_type = ?, icon = ? WHERE id = ?', [n, load_type, icon || null, id]);
}

export function archiveExercise(db, id) {
  db.run('UPDATE exercises SET archived = 1 WHERE id = ?', [id]);
}

export function restoreExercise(db, id) {
  const e = getExercise(db, id);
  checkNameFree(db, 'exercises', 'exercise', e.name, id);
  db.run('UPDATE exercises SET archived = 0 WHERE id = ?', [id]);
}

// ---------- sessions ----------
export function listSessions(db, { archived = false } = {}) {
  return rows(db, `
    SELECT s.*, (SELECT count(*) FROM session_exercises se WHERE se.session_id = s.id) AS exercise_count
      FROM sessions s
     WHERE s.archived = ?
     ORDER BY s.name COLLATE NOCASE`, [archived ? 1 : 0]);
}

export function getSession(db, id) {
  return rows(db, 'SELECT * FROM sessions WHERE id = ?', [id])[0];
}

// The exercises inside a session, in order, with their library details
export function getSessionExercises(db, sessionId) {
  return rows(db, `
    SELECT se.exercise_id, se.position, se.planned_sets, se.planned_duration_sec,
           e.name, e.load_type, e.icon, e.archived
      FROM session_exercises se
      JOIN exercises e ON e.id = se.exercise_id
     WHERE se.session_id = ?
     ORDER BY se.position`, [sessionId]);
}

export function createSession(db, { name, icon }) {
  const n = cleanName(name, 'session');
  checkNameFree(db, 'sessions', 'session', n, null);
  db.run('INSERT INTO sessions (name, icon) VALUES (?, ?)', [n, icon || null]);
  return lastId(db);
}

// Save a session's name, icon and full exercise list in ONE transaction.
// items = [ { exercise_id, planned_sets, planned_duration_sec }, ... ] in order.
export function saveSession(db, id, { name, icon, items }) {
  const current = getSession(db, id);
  if (!current) throw new Error('That session no longer exists.');
  const n = cleanName(name, 'session');
  if (!current.archived) checkNameFree(db, 'sessions', 'session', n, id);

  const ids = items.map((i) => i.exercise_id);
  if (new Set(ids).size !== ids.length) throw new Error('The same exercise is in this session twice.');
  const alreadyIn = new Set(getSessionExercises(db, id).map((r) => r.exercise_id));
  for (const item of items) {
    const e = getExercise(db, item.exercise_id);
    if (!e) throw new Error('One of the exercises no longer exists.');
    if (e.archived && !alreadyIn.has(e.id)) throw new Error(`"${e.name}" is archived and cannot be added.`);
    if (!Number.isInteger(item.planned_sets) || item.planned_sets < 1 || item.planned_sets > 50) {
      throw new Error(`Planned sets for "${e.name}" must be a whole number from 1 to 50.`);
    }
    const d = item.planned_duration_sec;
    if (d !== null && d !== undefined && (!Number.isInteger(d) || d < 0 || d > 86400)) {
      throw new Error(`Planned duration for "${e.name}" must be like 1:30 (minutes:seconds), at most 24 hours.`);
    }
  }

  inTransaction(db, () => {
    db.run('UPDATE sessions SET name = ?, icon = ? WHERE id = ?', [n, icon || null, id]);
    db.run('DELETE FROM session_exercises WHERE session_id = ?', [id]);
    items.forEach((item, i) => {
      db.run(`INSERT INTO session_exercises (session_id, exercise_id, position, planned_sets, planned_duration_sec)
              VALUES (?, ?, ?, ?, ?)`,
        [id, item.exercise_id, i + 1, item.planned_sets, item.planned_duration_sec ?? null]);
    });
  });
}

export function archiveSession(db, id) {
  db.run('UPDATE sessions SET archived = 1 WHERE id = ?', [id]);
}

export function restoreSession(db, id) {
  const s = getSession(db, id);
  checkNameFree(db, 'sessions', 'session', s.name, id);
  db.run('UPDATE sessions SET archived = 0 WHERE id = ?', [id]);
}
