// js/db/schema.js
// The database structure, as a numbered list of migrations.
// Think of each migration as a patch script with a version number.
// Rule: never edit a migration that has already shipped. To change the
// structure later, ADD a new entry with the next version number.
// db.js runs only the migrations newer than PRAGMA user_version.

export const MIGRATIONS = [
  {
    version: 1,
    description: 'Initial schema: 10 tables, indexes, profile seed row, 5 triggers',
    sql: `
-- ---------- profile: single row, overwritten on edit, no history ----------
CREATE TABLE profile (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  name         TEXT,
  birth_year   INTEGER CHECK (birth_year BETWEEN 1900 AND 2100),
  height_cm    REAL    CHECK (height_cm > 0),
  description  TEXT,
  unit_system  TEXT NOT NULL DEFAULT 'metric' CHECK (unit_system IN ('metric','imperial'))
);
INSERT INTO profile (id, unit_system) VALUES (1, 'metric');            -- seed row: metric, other fields blank

-- ---------- body_metrics: history ----------
CREATE TABLE body_metrics (
  id           INTEGER PRIMARY KEY,
  entry_date   TEXT NOT NULL,                                          -- YYYY-MM-DD
  weight_kg    REAL CHECK (weight_kg > 0),
  body_fat_pct REAL CHECK (body_fat_pct BETWEEN 0 AND 100),
  muscle_pct   REAL CHECK (muscle_pct  BETWEEN 0 AND 100),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))  -- UTC timestamp
);
CREATE UNIQUE INDEX body_metrics_date_ux ON body_metrics (entry_date);  -- one row per date
-- app saves with: INSERT ... ON CONFLICT(entry_date) DO UPDATE SET ...  (like Oracle MERGE)

-- ---------- exercises: reusable library ----------
CREATE TABLE exercises (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL COLLATE NOCASE,                             -- "Bench Press" = "bench press"
  load_type  TEXT NOT NULL CHECK (load_type IN ('weight','difficulty','distance')),
  icon       TEXT,
  archived   INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1))      -- soft delete
);
-- unique name among ACTIVE rows only (partial index), so an archived name can be reused
CREATE UNIQUE INDEX exercises_active_name_ux ON exercises (name COLLATE NOCASE) WHERE archived = 0;

-- ---------- sessions: workout templates ----------
CREATE TABLE sessions (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL COLLATE NOCASE,
  icon       TEXT,
  archived   INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1))      -- soft delete
);
CREATE UNIQUE INDEX sessions_active_name_ux ON sessions (name COLLATE NOCASE) WHERE archived = 0;

-- ---------- session_exercises: exercises inside a session, ordered ----------
CREATE TABLE session_exercises (
  id                   INTEGER PRIMARY KEY,
  session_id           INTEGER NOT NULL REFERENCES sessions(id)  ON DELETE CASCADE,
  exercise_id          INTEGER NOT NULL REFERENCES exercises(id),
  position             INTEGER NOT NULL,
  planned_sets         INTEGER NOT NULL DEFAULT 1 CHECK (planned_sets >= 1),
  planned_duration_sec INTEGER CHECK (planned_duration_sec >= 0)
);
CREATE INDEX session_exercises_session_ix ON session_exercises (session_id, position);

-- ---------- weekly_plan: repeating week ----------
CREATE TABLE weekly_plan (
  id          INTEGER PRIMARY KEY,
  weekday     INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),        -- 1 = Monday
  session_id  INTEGER REFERENCES sessions(id),
  is_rest     INTEGER NOT NULL DEFAULT 0 CHECK (is_rest IN (0,1)),
  position    INTEGER NOT NULL DEFAULT 1,
  CHECK ((is_rest = 1 AND session_id IS NULL) OR (is_rest = 0 AND session_id IS NOT NULL))
);
CREATE INDEX weekly_plan_day_ix ON weekly_plan (weekday, position);

-- ---------- plan_exceptions: vacations and dated rest days ----------
CREATE TABLE plan_exceptions (
  id          INTEGER PRIMARY KEY,
  start_date  TEXT NOT NULL,
  end_date    TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind   IN ('vacation','rest')),
  source      TEXT NOT NULL CHECK (source IN ('manual','auto')),
  note        TEXT,
  CHECK (end_date >= start_date),
  CHECK (kind = 'rest' OR source = 'manual'),                          -- vacations are always manual
  CHECK (source = 'manual' OR start_date = end_date)                   -- auto rest = single day
);
CREATE INDEX plan_exceptions_dates_ix ON plan_exceptions (start_date, end_date);
-- at most one auto rest row per date (protects the catch-up from double-writing)
CREATE UNIQUE INDEX plan_exceptions_auto_rest_ux
  ON plan_exceptions (start_date) WHERE kind = 'rest' AND source = 'auto';

-- Trigger: reject overlapping vacations at database level
CREATE TRIGGER plan_exceptions_no_vacation_overlap_bi
BEFORE INSERT ON plan_exceptions
WHEN NEW.kind = 'vacation'
BEGIN
  SELECT RAISE(ABORT, 'Vacation overlaps an existing vacation')
  WHERE EXISTS (SELECT 1 FROM plan_exceptions p
                WHERE p.kind = 'vacation'
                  AND p.start_date <= NEW.end_date
                  AND p.end_date   >= NEW.start_date);
END;
CREATE TRIGGER plan_exceptions_no_vacation_overlap_bu
BEFORE UPDATE OF start_date, end_date, kind ON plan_exceptions
WHEN NEW.kind = 'vacation'
BEGIN
  SELECT RAISE(ABORT, 'Vacation overlaps an existing vacation')
  WHERE EXISTS (SELECT 1 FROM plan_exceptions p
                WHERE p.kind = 'vacation' AND p.id <> NEW.id
                  AND p.start_date <= NEW.end_date
                  AND p.end_date   >= NEW.start_date);
END;

-- ---------- workout_logs: one row per performed session ----------
CREATE TABLE workout_logs (
  id          INTEGER PRIMARY KEY,
  log_date    TEXT NOT NULL,
  session_id  INTEGER REFERENCES sessions(id),                         -- NULL = ad-hoc workout
  started_at  TEXT,
  ended_at    TEXT
);
CREATE INDEX workout_logs_date_ix ON workout_logs (log_date);

-- Trigger: logging a workout on an auto-rest day removes that auto rest row
CREATE TRIGGER workout_logs_clear_auto_rest_ai
AFTER INSERT ON workout_logs
BEGIN
  DELETE FROM plan_exceptions
   WHERE kind = 'rest' AND source = 'auto' AND start_date = NEW.log_date;
END;

-- ---------- set_logs: one row per performed set ----------
CREATE TABLE set_logs (
  id              INTEGER PRIMARY KEY,
  workout_log_id  INTEGER NOT NULL REFERENCES workout_logs(id) ON DELETE CASCADE,
  exercise_id     INTEGER NOT NULL REFERENCES exercises(id),
  set_number      INTEGER NOT NULL CHECK (set_number >= 1),
  reps            INTEGER NOT NULL DEFAULT 1 CHECK (reps >= 1),
  value           REAL CHECK (value >= 0),
  duration_sec    INTEGER CHECK (duration_sec >= 0),
  set_start_at    TEXT,                                                -- reserved, NULL in v1
  set_end_at      TEXT                                                 -- reserved, NULL in v1
);
CREATE INDEX set_logs_workout_ix  ON set_logs (workout_log_id, exercise_id, set_number);
CREATE INDEX set_logs_exercise_ix ON set_logs (exercise_id);           -- for max weight / max reps

-- ---------- app_state: key/value bookkeeping ----------
CREATE TABLE app_state (
  key    TEXT PRIMARY KEY,
  value  TEXT
);

-- Hard deletes are blocked: sessions and exercises are archived instead (archived = 1)
CREATE TRIGGER exercises_no_delete_bd
BEFORE DELETE ON exercises
BEGIN
  SELECT RAISE(ABORT, 'Exercises cannot be deleted. Archive it instead (archived = 1)');
END;
CREATE TRIGGER sessions_no_delete_bd
BEFORE DELETE ON sessions
BEGIN
  SELECT RAISE(ABORT, 'Sessions cannot be deleted. Archive it instead (archived = 1)');
END;
`,
  },
];
