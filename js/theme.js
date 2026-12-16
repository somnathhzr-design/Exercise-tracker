// js/theme.js
// Light / dark look. The choice is a setting of this phone, not part of your data,
// so it is kept in the browser's localStorage (like a user preference profile option),
// not in the database, and a backup import does not change it.
//   auto  = follow the iPhone's Light/Dark setting (the default)
//   light = always light
//   dark  = always dark
// index.html applies the saved choice before the page draws, so there is no flash.

import { iconSvg } from './icons.js';

const KEY = 'workout-tracker:theme';
const ORDER = ['auto', 'light', 'dark'];
const ICON = { auto: 'sun-moon', light: 'sun', dark: 'moon' };
const LABEL = { auto: 'Theme: automatic', light: 'Theme: light', dark: 'Theme: dark' };

export function getTheme() {
  try {
    const t = localStorage.getItem(KEY);
    return ORDER.includes(t) ? t : 'auto';
  } catch {
    return 'auto';
  }
}

function applyTheme(theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private mode: still works until the page closes */ }
}

// The small sun button: each tap moves Auto -> Light -> Dark -> Auto
export function initThemeButton(button, onChange) {
  const draw = () => {
    const t = getTheme();
    button.replaceChildren(iconSvg(ICON[t]));
    button.setAttribute('aria-label', LABEL[t]);
    button.title = LABEL[t];
  };
  button.addEventListener('click', () => {
    const next = ORDER[(ORDER.indexOf(getTheme()) + 1) % ORDER.length];
    applyTheme(next);
    draw();
    if (onChange) onChange(next);
  });
  draw();
}
