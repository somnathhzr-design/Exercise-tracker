// js/data/user-data.js
// Table API for the User tab, like a PL/SQL package that owns
// the profile and body_metrics tables. Screens call these functions;
// they never write SQL themselves. All values here are METRIC.
// Each function throws an Error with a plain message when data is not valid.

// ---- small helpers ----
function rows(db, sql, params = []) {          // SELECT -> array of objects
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}
const isBlank = (v) => v === null || v === undefined || v === '';
const checkRange = (v, min, max, label) => {
  if (isBlank(v)) return;
  if (Number.isNaN(v) || v < min || v > max) throw new Error(`${label} must be between ${min} and ${max}.`);
};

// ---------- profile ----------
export function getProfile(db) {
  return rows(db, 'SELECT * FROM profile WHERE id = 1')[0];
}

export function saveProfile(db, p) {
  if (!isBlank(p.birth_year)) {
    if (!Number.isInteger(p.birth_year) || p.birth_year < 1900 || p.birth_year > new Date().getFullYear()) {
      throw new Error('Birth year must be a 4-digit year, not in the future.');
    }
  }
  if (!isBlank(p.height_cm) && (Number.isNaN(p.height_cm) || p.height_cm <= 0 || p.height_cm > 300)) {
    throw new Error('Height must be more than 0 and at most 300 cm (9 ft 10 in).');
  }
  if (!['metric', 'imperial'].includes(p.unit_system)) throw new Error('Units must be metric or imperial.');
  db.run(
    `UPDATE profile SET name = ?, birth_year = ?, height_cm = ?, description = ?, unit_system = ? WHERE id = 1`,
    [p.name || null, isBlank(p.birth_year) ? null : p.birth_year,
     isBlank(p.height_cm) ? null : p.height_cm, p.description || null, p.unit_system]);
}

// ---------- body metrics ----------
export function listRecentBodyMetrics(db, limit = 5) {
  return rows(db, 'SELECT * FROM body_metrics ORDER BY entry_date DESC LIMIT ?', [limit]);
}

export function getBodyMetric(db, id) {
  return rows(db, 'SELECT * FROM body_metrics WHERE id = ?', [id])[0];
}

function validateBodyMetric(m) {
  if (!/^\d{4}-\d\d-\d\d$/.test(m.entry_date || '')) throw new Error('Please choose a date.');
  if (isBlank(m.weight_kg) && isBlank(m.body_fat_pct) && isBlank(m.muscle_pct)) {
    throw new Error('Enter at least one of weight, body fat % or muscle %.');
  }
  if (!isBlank(m.weight_kg) && (Number.isNaN(m.weight_kg) || m.weight_kg <= 0 || m.weight_kg > 500)) {
    throw new Error('Weight must be more than 0.');
  }
  checkRange(m.body_fat_pct, 0, 100, 'Body fat %');
  checkRange(m.muscle_pct, 0, 100, 'Muscle %');
}

// New entry. If the date already has a row, that row is updated (like MERGE).
// Blank fields keep the value already stored for that date.
export function addBodyMetric(db, m) {
  validateBodyMetric(m);
  db.run(
    `INSERT INTO body_metrics (entry_date, weight_kg, body_fat_pct, muscle_pct) VALUES (?, ?, ?, ?)
     ON CONFLICT (entry_date) DO UPDATE SET
       weight_kg    = COALESCE(excluded.weight_kg,    weight_kg),
       body_fat_pct = COALESCE(excluded.body_fat_pct, body_fat_pct),
       muscle_pct   = COALESCE(excluded.muscle_pct,   muscle_pct)`,
    [m.entry_date, m.weight_kg ?? null, m.body_fat_pct ?? null, m.muscle_pct ?? null]);
}

// Edit an existing entry (by id). Blank fields are cleared.
export function updateBodyMetric(db, id, m) {
  validateBodyMetric(m);
  const clash = rows(db, 'SELECT id FROM body_metrics WHERE entry_date = ? AND id <> ?', [m.entry_date, id]);
  if (clash.length) throw new Error(`There is already an entry for ${m.entry_date}. Edit that one instead.`);
  db.run(
    `UPDATE body_metrics SET entry_date = ?, weight_kg = ?, body_fat_pct = ?, muscle_pct = ? WHERE id = ?`,
    [m.entry_date, m.weight_kg ?? null, m.body_fat_pct ?? null, m.muscle_pct ?? null, id]);
}

export function deleteBodyMetric(db, id) {
  db.run('DELETE FROM body_metrics WHERE id = ?', [id]);
}
