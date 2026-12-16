// js/db/db.js
// Opens a SQLite database, brings its structure up to date, and saves it.
// PL/SQL analogy: a small package with these public procedures.
//   loadSqlJs()         starts the SQLite engine (once per page)
//   openRawDatabase()   opens a database and switches on foreign keys (no migration)
//   migrate(db)         a patch runner: applies every migration newer than user_version
//   openDatabase()      openRawDatabase + migrate (used by the tests)
//   openAppDatabase()   loads the saved database from browser storage (or starts a new one)
//   saveDatabase(db)    writes the current database to browser storage

import { MIGRATIONS } from './schema.js';
import { appStore } from './storage.js';

// Where the .wasm engine file lives, worked out from this file's own location,
// so it works from index.html and from tests/ alike.
const SQLJS_FOLDER = new URL('../../vendor/sql.js/', import.meta.url).href;

let sqlJsPromise = null;   // cached: the engine is started only once

export function loadSqlJs() {
  if (!sqlJsPromise) {
    // initSqlJs is defined by vendor/sql.js/sql-wasm.js (loaded by the HTML page)
    sqlJsPromise = initSqlJs({ locateFile: (file) => SQLJS_FOLDER + file });
  }
  return sqlJsPromise;
}

// Read the schema version stored inside the database file
export function getSchemaVersion(db) {
  return db.exec('PRAGMA user_version')[0].values[0][0];
}

export function latestSchemaVersion() {
  return MIGRATIONS[MIGRATIONS.length - 1].version;
}

// Apply every migration newer than the database's current version.
// Each migration runs in its own transaction: all of it, or none of it.
export function migrate(db) {
  const current = getSchemaVersion(db);
  if (current > latestSchemaVersion()) {
    throw new Error(`This database is schema version ${current}, but this app only knows up to version ${latestSchemaVersion()}. Update the app first.`);
  }
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;          // already applied: skip
    try {
      db.exec('BEGIN');
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec('COMMIT');
      console.log(`Migration ${m.version} applied: ${m.description}`);
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${m.version} failed and was rolled back: ${err.message}`);
    }
  }
  return getSchemaVersion(db);
}

// Open a database without migrating it. With no bytes: a new empty database.
export async function openRawDatabase(bytes) {
  const SQL = await loadSqlJs();
  const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON');   // SQLite only enforces FKs when this is ON
  return db;
}

// Open and bring up to date (used by the tests)
export async function openDatabase(bytes) {
  const db = await openRawDatabase(bytes);
  migrate(db);
  return db;
}

// Save the whole database to browser storage. Call after every change.
export async function saveDatabase(db, store = appStore) {
  await store.set('db:main', db.export());
  await store.set('meta:lastSavedAt', new Date().toISOString());
}

// Start-up: load the saved database, or create a new one on first run.
export async function openAppDatabase(store = appStore) {
  const bytes = await store.get('db:main');
  const db = await openRawDatabase(bytes);
  const before = getSchemaVersion(db);
  const after = migrate(db);
  if (!bytes || after !== before) {
    await saveDatabase(db, store);   // first run, or structure upgraded: save straight away
  }
  return db;
}
