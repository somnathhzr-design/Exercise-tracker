// js/update-check.js
// Tells you when a newer version of the app has been published, and shows the running version.
// How: fetch version.json straight from the server (never from any cache) and compare it with
// APP_VERSION baked into this copy, like comparing a patch level in a table with the code level.
// Checked when the app opens and every time it comes back to the screen (iPhone apps are often
// resumed, not reopened, so a fresh open is not guaranteed).

import { APP_VERSION } from './version.js';

let shown = false;

async function check() {
  if (shown || document.visibilityState !== 'visible') return;
  try {
    // ?t= makes every request unique, so no browser, service-worker or GitHub cache can answer it
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { version } = await res.json();
    if (version && version !== APP_VERSION) showBanner();
  } catch { /* offline: nothing to compare, try again next time */ }
}

function showBanner() {
  shown = true;
  const bar = document.getElementById('update-bar');
  bar.hidden = false;
  document.getElementById('update-reload').addEventListener('click', () => window.location.reload());
}

export function startUpdateCheck() {
  document.getElementById('app-version').textContent = `App version ${APP_VERSION}`;
  check();
  document.addEventListener('visibilitychange', check);
}
