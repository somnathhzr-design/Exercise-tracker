// js/data/swap-data.js
// Single-day session swap: replace TODAY's planned session(s) for today only.
// No new table. The choice is held in a plain in-memory variable until a set is logged;
// the first saved set then stores the chosen session in workout_logs.session_id, exactly
// as normal logging does. Think of it like a PL/SQL package variable that becomes a real
// row on the first INSERT. If the app is closed before that, the choice is simply lost
// and the weekly plan shows again (decided 13 December: losing it is fine).
//
// Rules (decided 13 December):
//   - TODAY only: never a past date, never a future date
//   - only a day with sessions in the weekly plan (not rest, manual rest or vacation)
//   - locked once any set is logged today
//   - at least one session; picking exactly the weekly plan removes the swap
//   - the choice is only used for the date it was made on
//
// After today, the day is shown from workout_logs: on a planned day, a logged session that
// is NOT in the weekly plan can only come from a swap, so only the logged sessions are shown.

import { getDayPlan } from '../day-status.js';

const KEY = 'day-swap';     // value: {"date":"YYYY-MM-DD","ids":[2,3]}

// Default store = a variable in memory, gone when the app closes. Tests pass their own.
const memory = new Map();
export const memoryStore = {
  get: (key) => memory.get(key) ?? null,
  set: (key, value) => { memory.set(key, value); },
  remove: (key) => { memory.delete(key); },
};

function rows(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}
const hasWorkout = (db, date) => rows(db, 'SELECT 1 FROM workout_logs WHERE log_date = ? LIMIT 1', [date]).length > 0;

// The swap chosen for this date, or null. Only today's choice counts.
export function getSwap(date, today, store = memoryStore) {
  if (date !== today) return null;
  try {
    const v = JSON.parse(store.get(KEY) || 'null');
    return v && v.date === today && Array.isArray(v.ids) && v.ids.length ? v.ids : null;
  } catch { return null; }
}

// Can this date be swapped? Returns { ok: true } or { ok: false, reason }
export function canSwap(db, date, today) {
  if (date !== today) return { ok: false, reason: 'Only today can be swapped.' };
  if (hasWorkout(db, date)) return { ok: false, reason: 'A set is already logged today, so the session cannot be swapped.' };
  if (getDayPlan(db, date).kind !== 'planned') return { ok: false, reason: 'Only days with sessions planned can be swapped.' };
  return { ok: true };
}

// Save today's choice. sessionIds in order (at least one). Returns { swapped }
export function saveSwap(db, date, today, sessionIds, store = memoryStore) {
  const check = canSwap(db, date, today);
  if (!check.ok) throw new Error(check.reason);
  const ids = [...new Set(sessionIds.map(Number))];
  if (!ids.length) throw new Error('Pick at least one session.');
  for (const id of ids) {
    if (!rows(db, 'SELECT 1 FROM sessions WHERE id = ?', [id]).length) throw new Error('That session no longer exists.');
  }
  const weekly = getDayPlan(db, date).planned.map((s) => s.id);
  const same = weekly.length === ids.length && weekly.every((id, i) => id === ids[i]);
  if (same) store.remove(KEY);
  else store.set(KEY, JSON.stringify({ date, ids }));
  return { swapped: !same };
}

// Back to the weekly plan (today, before any set is logged)
export function resetSwap(db, date, today, store = memoryStore) {
  const check = canSwap(db, date, today);
  if (!check.ok) throw new Error(check.reason);
  store.remove(KEY);
}

// The planned session ids to show for a date on the Today tab: { ids, swapped }
//   - today with a saved choice: the chosen sessions
//   - a planned day where a logged session is not in the weekly plan: it was swapped,
//     so no planned sessions are added (the logged ones are shown on their own)
//   - otherwise: the weekly plan (only on a 'planned' day)
export function plannedForDay(db, date, today, store = memoryStore) {
  const plan = getDayPlan(db, date);
  if (plan.kind !== 'planned') return { ids: [], swapped: false };
  const swap = getSwap(date, today, store);
  if (swap) return { ids: swap, swapped: true };
  const weekly = plan.planned.map((s) => s.id);
  const logged = rows(db, 'SELECT DISTINCT session_id FROM workout_logs WHERE log_date = ? AND session_id IS NOT NULL', [date])
    .map((r) => r.session_id);
  if (logged.some((id) => !weekly.includes(id))) return { ids: [], swapped: true };
  return { ids: weekly, swapped: false };
}
