// js/data/plan-data.js
// Table API for the weekly plan (weekly_plan table) and the list of sessions
// the plan can use. Like a PL/SQL package that owns weekly_plan.

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// weekday numbers: 1 = Monday ... 7 = Sunday (WEEKDAYS[weekday - 1])

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}

// Sessions that can be planned: active ones only (archived are hidden)
export function listActiveSessions(db) {
  return rows(db, 'SELECT id, name, icon FROM sessions WHERE archived = 0 ORDER BY name COLLATE NOCASE');
}

// The saved plan as { 1: [ {id, name, icon, archived}, ... ], 2: [...], ..., 7: [...] }
// An empty list means a rest day. Archived sessions STAY in the plan (decided by
// the user, 11 December); the screen marks them "(archived)".
export function getWeeklyPlan(db) {
  const plan = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  const list = rows(db, `
    SELECT wp.weekday, s.id, s.name, s.icon, s.archived
      FROM weekly_plan wp
      JOIN sessions s ON s.id = wp.session_id
     WHERE wp.is_rest = 0
     ORDER BY wp.weekday, wp.position`);
  for (const r of list) plan[r.weekday].push({ id: r.id, name: r.name, icon: r.icon, archived: r.archived === 1 });
  return plan;
}

// Has the plan ever been saved? (before the first save there are no rows at all)
export function isPlanSaved(db) {
  return rows(db, 'SELECT count(*) AS n FROM weekly_plan')[0].n > 0;
}

// Save the whole week in ONE transaction: delete the old rows, insert the new ones.
// planIds = { 1: [sessionId, ...], ..., 7: [...] }. A day with no sessions is saved as rest.
// If anything is wrong, nothing is changed (ROLLBACK) and an Error explains why.
// An archived session may stay on a day it was already planned for, but cannot be newly added.
export function saveWeeklyPlan(db, planIds) {
  const active = new Map(listActiveSessions(db).map((s) => [s.id, s.name]));
  const alreadyPlanned = new Set(rows(db,
    'SELECT weekday, session_id FROM weekly_plan WHERE is_rest = 0').map((r) => `${r.weekday}:${r.session_id}`));
  for (let day = 1; day <= 7; day++) {
    const ids = planIds[day] || [];
    if (new Set(ids).size !== ids.length) {
      throw new Error(`${WEEKDAYS[day - 1]} has the same session twice.`);
    }
    for (const id of ids) {
      if (!active.has(id) && !alreadyPlanned.has(`${day}:${id}`)) {
        throw new Error(`${WEEKDAYS[day - 1]}: session ${id} does not exist or is archived.`);
      }
    }
  }
  for (const key of Object.keys(planIds)) {
    if (!/^[1-7]$/.test(key)) throw new Error(`Weekday must be 1 to 7 (got ${key}).`);
  }

  db.exec('BEGIN');
  try {
    db.run('DELETE FROM weekly_plan');
    for (let day = 1; day <= 7; day++) {
      const ids = planIds[day] || [];
      if (ids.length === 0) {
        db.run('INSERT INTO weekly_plan (weekday, session_id, is_rest, position) VALUES (?, NULL, 1, 1)', [day]);
      } else {
        ids.forEach((id, i) => {
          db.run('INSERT INTO weekly_plan (weekday, session_id, is_rest, position) VALUES (?, ?, 0, ?)', [day, id, i + 1]);
        });
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
