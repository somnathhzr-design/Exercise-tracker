// js/app.js
// The app's main program. Runs once when the page opens:
//   1. opens the saved database (or creates it on first run)
//   2. starts each tab (wires its buttons once)
//   3. shows the Today tab
// "ctx" (context) is shared by all tabs: like package-level globals in PL/SQL.

import { openAppDatabase, saveDatabase } from './db/db.js';
import { requestPersistentStorage } from './db/storage.js';
import { runCatchUp } from './catch-up.js';
import { todayLocal } from './backup.js';
import * as todayTab from './tabs/today.js';
import * as progressTab from './tabs/progress.js';
import * as sessionsTab from './tabs/sessions.js';
import * as userTab from './tabs/user.js';
import * as backupTab from './tabs/backup.js';
import { startUpdateCheck } from './update-check.js';

const TABS = {
  today: todayTab,
  progress: progressTab,
  sessions: sessionsTab,
  user: userTab,
  backup: backupTab,
};

const ctx = {
  db: null,
  // Save after every change (like autocommit)
  async save() { await saveDatabase(this.db); },
  // Swap in a different database (after import / undo), catch it up, and redraw everything
  async replaceDb(newDb) {
    this.db.close();
    this.db = newDb;
    await catchUp();
    Object.values(TABS).forEach((t) => t.refresh());
  },
};

function showTab(name) {
  for (const key of Object.keys(TABS)) {
    document.getElementById(`tab-${key}`).hidden = key !== name;
  }
  document.querySelectorAll('.tab-bar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === name);
  });
  TABS[name].refresh();
  window.scrollTo(0, 0);
}

// Record missed working days since the app was last opened (see catch-up.js)
async function catchUp() {
  const result = runCatchUp(ctx.db, todayLocal());
  if (result.firstRun || result.written > 0) await ctx.save();
  if (result.written > 0) console.log(`Catch-up: ${result.written} missed day(s) recorded as rest (auto), ${result.from} to ${result.to}`);
}

// Hide the bottom tab bar while any text field has focus (TODAY-PAGE-PLAN.md section 3b).
// On iPhone the keyboard covers the bottom of the screen; hiding the bar leaves room for the
// field being typed in. Only its visibility changes (css: body.typing .tab-bar).
function watchTyping() {
  const isField = (t) => !!t && typeof t.matches === 'function' &&
    t.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select');
  // Check a moment later: moving from one box to the next is a focusout then a focusin, and
  // a box that is redrawn away (row closed) loses focus without any focusout event
  const sync = () => setTimeout(() => document.body.classList.toggle('typing', isField(document.activeElement)), 0);
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', sync);
  document.addEventListener('click', sync, true);
}

async function start() {
  const status = document.getElementById('startup-status');
  try {
    ctx.db = await openAppDatabase();
    await catchUp();
    requestPersistentStorage();          // ask once; the answer does not block anything
    Object.values(TABS).forEach((t) => t.init(ctx));
    document.querySelectorAll('.tab-bar button').forEach((b) => {
      b.addEventListener('click', () => showTab(b.dataset.tab));
    });
    watchTyping();                       // hide the bottom tab bar while a field has focus
    status.hidden = true;
    showTab('today');                    // the app always opens on Today
    startUpdateCheck();                  // "new version ready" bar, and the version line on Backup
  } catch (err) {
    status.textContent = `The database could not be opened: ${err.message}`;
    status.className = 'error';
    console.error(err);
  }
}

// Offline support for the Home Screen app (see sw.js). Browsers allow this only on
// https:// pages and on 127.0.0.1/localhost, so elsewhere it is skipped quietly.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline support not available:', err.message));
}

start();
