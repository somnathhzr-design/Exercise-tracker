// js/tabs/backup.js
// Backup tab: a status card (when the last backup was made), Export, Import,
// Undo last import, and a short summary of the data on this phone.

import { getSchemaVersion } from '../db/db.js';
import { appStore } from '../db/storage.js';
import {
  exportDatabase, importDatabase, undoLastImport, hasUndoImport,
  isReminderDue, daysBetween, todayLocal,
} from '../backup.js';
import { iconSvg } from '../icons.js';
import { el } from '../ui.js';

const $ = (id) => document.getElementById(id);
let ctx;

function showMessage(text, kind = 'ok') {
  $('message').textContent = text;
  $('message').className = kind;
}

export function init(context) {
  ctx = context;
  $('export-btn').append(iconSvg('share'), el('span', '', 'Export backup'));
  $('import-btn').append(iconSvg('download'), el('span', '', 'Import backup'));
  $('export-btn').addEventListener('click', onExport);
  $('import-btn').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', onImportFileChosen);
  $('undo-btn').addEventListener('click', onUndo);
}

// "just now", "5 minutes ago", "3 hours ago", or a date
function ago(when) {
  const ms = typeof when === 'number' ? when : Date.parse(when);   // stored as ISO text
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return new Date(ms).toLocaleDateString();
}

export async function refresh() {
  const db = ctx.db;
  const lastExport = await appStore.get('meta:lastExportDate');
  const days = lastExport ? daysBetween(lastExport, todayLocal()) : null;
  const due = isReminderDue(lastExport);
  let title, text;
  if (!lastExport) {
    title = 'No backup yet';
    text = 'Browser storage can be cleared. Export a copy to Files.';
  } else if (due) {
    title = `Last backup ${days} days ago`;
    text = 'Export a copy to Files to keep your data safe.';
  } else {
    title = days === 0 ? 'Backed up today' : `Backed up ${days} day${days === 1 ? '' : 's'} ago`;
    text = 'The next reminder comes after 7 days.';
  }
  $('backup-status').classList.toggle('warn', !lastExport || due);
  $('backup-status-icon').replaceChildren(iconSvg(!lastExport || due ? 'circle-alert' : 'circle-check'));
  $('backup-status-title').textContent = title;
  $('backup-status-text').textContent = text;

  $('undo-btn').hidden = !(await hasUndoImport());

  const count = (sql) => db.exec(sql)[0].values[0][0];
  const savedAt = await appStore.get('meta:lastSavedAt');
  const rowsOut = [
    ['Workouts logged', count('SELECT count(*) FROM workout_logs')],
    ['Sets logged', count('SELECT count(*) FROM set_logs')],
    ['Sessions', count('SELECT count(*) FROM sessions WHERE archived = 0')],
    ['Exercises', count('SELECT count(*) FROM exercises WHERE archived = 0')],
    ['Body-metrics entries', count('SELECT count(*) FROM body_metrics')],
    ['Vacations and rest days', count("SELECT count(*) FROM plan_exceptions WHERE source = 'manual'")],
    ['Saved on this phone', savedAt ? ago(savedAt) : 'not yet'],
    ['Database version', getSchemaVersion(db)],
  ];
  $('summary-list').replaceChildren(...rowsOut.map(([k, v]) => {
    const li = el('li', 'row');
    li.append(el('span', 'grow', k), el('span', 'r', String(v)));
    return li;
  }));
}

async function onExport() {
  try {
    const done = await exportDatabase(ctx.db);
    showMessage(done ? 'Backup exported.' : 'Export cancelled.');
    await refresh();
  } catch (err) {
    showMessage(`Export failed: ${err.message}`, 'error');
    console.error(err);
  }
}

async function onImportFileChosen() {
  const file = $('import-file').files[0];
  $('import-file').value = '';            // allow choosing the same file again later
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const newDb = await importDatabase(ctx.db, bytes, (msg) => window.confirm(msg));
    if (!newDb) { showMessage('Import cancelled. Nothing was changed.'); return; }
    await ctx.replaceDb(newDb);
    showMessage(`Imported ${file.name}.`);
  } catch (err) {
    showMessage(`Import refused: ${err.message} Nothing was changed.`, 'error');
    console.error(err);
  }
}

async function onUndo() {
  if (!window.confirm('Go back to the data you had before the last import?')) return;
  try {
    await ctx.replaceDb(await undoLastImport());
    showMessage('Last import undone.');
  } catch (err) {
    showMessage(`Undo failed: ${err.message}`, 'error');
    console.error(err);
  }
}
