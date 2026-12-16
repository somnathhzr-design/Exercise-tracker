// js/icons.js
// Lucide icons: drawing an icon, suggesting one from a name, and the icon picker.
// Only the icon NAME (for example 'dumbbell') is stored in the database.
// A blank icon is shown as the generic DEFAULT_ICON.

export const DEFAULT_ICON = 'dumbbell';
const SPRITE = new URL('../vendor/lucide/sprite.svg', import.meta.url).href;
const TAGS_URL = new URL('../vendor/lucide/tags.json', import.meta.url).href;

// Words common in workout names, mapped to a good icon. Checked before the
// general keyword search, because Lucide's keywords are not fitness-specific.
const FITNESS_HINTS = {
  bench: 'dumbbell', press: 'dumbbell', curl: 'biceps-flexed', bicep: 'biceps-flexed', biceps: 'biceps-flexed',
  arm: 'biceps-flexed', arms: 'biceps-flexed', triceps: 'biceps-flexed', dumbbell: 'dumbbell', barbell: 'dumbbell',
  push: 'dumbbell', pull: 'dumbbell', chest: 'dumbbell', shoulder: 'dumbbell', back: 'dumbbell', deadlift: 'dumbbell',
  squat: 'footprints', squats: 'footprints', leg: 'footprints', legs: 'footprints', lunge: 'footprints', lunges: 'footprints',
  calf: 'footprints', calves: 'footprints',
  run: 'person-running', running: 'person-running', jog: 'person-running', jogging: 'person-running', sprint: 'person-running',
  treadmill: 'person-running',
  walk: 'person-walking', walking: 'person-walking', hike: 'mountain', hiking: 'mountain', climb: 'mountain',
  bike: 'bike', cycle: 'person-cycling', cycling: 'person-cycling', spin: 'bike',
  swim: 'person-swimming', swimming: 'person-swimming', pool: 'waves', row: 'waves', rowing: 'waves',
  yoga: 'flower-2', stretch: 'person-standing', stretching: 'person-standing', mobility: 'person-standing',
  cardio: 'heart-pulse', hiit: 'flame', plank: 'timer', core: 'flame', abs: 'flame', crunch: 'flame',
  rope: 'activity', jump: 'activity', skipping: 'activity', boxing: 'activity',
};

// ---------- drawing ----------
export function iconSvg(name, className = 'icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${SPRITE}#${name || DEFAULT_ICON}`);
  svg.appendChild(use);
  return svg;
}

// ---------- icon list and keywords (loaded once, only when needed) ----------
// tags.json holds keywords for most icons. Some icons have no keywords, so the
// full list of names is read from the sprite file itself and merged in.
// Result: { iconName: [keywords...] } for every icon in the sprite.
let tagsPromise = null;
export function loadIconTags() {
  if (!tagsPromise) {
    const get = (url, how) => fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
      return r[how]();
    });
    tagsPromise = Promise.all([get(TAGS_URL, 'json'), get(SPRITE, 'text')]).then(([tags, sprite]) => {
      const all = {};
      for (const m of sprite.matchAll(/<symbol id="([^"]+)"/g)) all[m[1]] = tags[m[1]] || [];
      return all;
    });
  }
  return tagsPromise;
}

const STOP_WORDS = new Set(['the', 'and', 'with', 'day', 'session', 'workout', 'training', 'for', 'on', 'of']);
function wordsOf(text) {
  return String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

// Suggest an icon name for an exercise or session name, or null if nothing fits.
export function suggestIcon(name, tags) {
  const words = wordsOf(name);
  if (!words.length) return null;
  for (const w of words) if (FITNESS_HINTS[w] && tags[FITNESS_HINTS[w]]) return FITNESS_HINTS[w];

  let best = null;
  let bestScore = 0;
  for (const [icon, iconTags] of Object.entries(tags)) {
    const parts = icon.split('-');
    let score = 0;
    for (const w of words) {
      if (icon === w) score += 10;
      else if (parts.includes(w)) score += 6;
      if (iconTags.includes(w)) score += 4;
      else if (w.length >= 4 && iconTags.some((t) => t.startsWith(w))) score += 1;
    }
    if (score > bestScore || (score === bestScore && score > 0 && icon.length < best.length)) {
      best = icon;
      bestScore = score;
    }
  }
  return bestScore >= 4 ? best : null;
}

// Icons whose name or keywords contain the search text
export function searchIcons(query, tags, limit = 120) {
  const q = String(query || '').trim().toLowerCase();
  const names = Object.keys(tags);
  if (!q) {
    const fitness = [...new Set(Object.values(FITNESS_HINTS))];
    return fitness.concat(names.filter((n) => !fitness.includes(n))).slice(0, limit);
  }
  const starts = [], contains = [], tagged = [];
  for (const n of names) {
    if (n.startsWith(q)) starts.push(n);
    else if (n.includes(q)) contains.push(n);
    else if (tags[n].some((t) => t.includes(q))) tagged.push(n);
  }
  starts.sort((a, b) => (a === q ? -1 : b === q ? 1 : a.length - b.length));   // exact match first
  return starts.concat(contains, tagged).slice(0, limit);
}

// ---------- picker ----------
// Opens a full-screen picker. Resolves with:
//   an icon name   the user tapped an icon
//   ''             the user chose "No icon" (the default icon is shown)
//   undefined      the user cancelled (keep the current icon)
export async function pickIcon(current) {
  const tags = await loadIconTags();
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'picker-overlay';
    overlay.innerHTML = `
      <div class="picker" role="dialog" aria-label="Choose an icon">
        <div class="picker-head">
          <input type="search" class="picker-search" placeholder="Search icons, e.g. run, heart, bike" autocomplete="off">
          <button type="button" class="picker-cancel">Cancel</button>
        </div>
        <button type="button" class="picker-none">No icon (use the default)</button>
        <div class="picker-grid"></div>
        <p class="picker-more muted"></p>
      </div>`;
    const grid = overlay.querySelector('.picker-grid');
    const close = (value) => { overlay.remove(); document.body.classList.remove('no-scroll'); resolve(value); };

    function draw(query) {
      const found = searchIcons(query, tags);
      grid.replaceChildren(...found.map((name) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = name === current ? 'picker-icon selected' : 'picker-icon';
        b.title = name;
        b.setAttribute('aria-label', name);
        b.appendChild(iconSvg(name));
        b.addEventListener('click', () => close(name));
        return b;
      }));
      overlay.querySelector('.picker-more').textContent =
        found.length === 0 ? 'No icons match.' : (found.length >= 120 ? 'Showing the first 120. Type to narrow the list.' : '');
    }

    overlay.querySelector('.picker-search').addEventListener('input', (e) => draw(e.target.value));
    overlay.querySelector('.picker-cancel').addEventListener('click', () => close(undefined));
    overlay.querySelector('.picker-none').addEventListener('click', () => close(''));
    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');
    draw('');
  });
}
