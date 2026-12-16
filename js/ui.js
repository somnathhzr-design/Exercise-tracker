// js/ui.js
// Small screen helpers shared by the tabs (like a utility package in PL/SQL).

// Create an element: el('div', 'class names', 'text')
export function el(tag, className = '', text = '') {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== '') e.textContent = text;
  return e;
}

// "Fri, Dec 11" from YYYY-MM-DD (shown in the phone's own language and format)
export function shortDate(iso, withYear = false) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined,
    { weekday: 'short', month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });
}
// "Dec 23" from YYYY-MM-DD
export function monthDay(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
// "Dec 23 to Jan 3" or "Fri, Dec 11"
export function rangeText(start, end) {
  return start === end ? shortDate(start) : `${monthDay(start)} to ${monthDay(end)}`;
}

// The coloured dot for a day status (see day-status.js). Auto rest = missed.
export function dotClass(status) {
  if (status.status === 'rest' && /\(auto\)/.test(status.label)) return 'missed';
  return { workout: 'workout', planned: 'planned', rest: 'rest', vacation: 'vac', missed: 'missed' }[status.status] || 'none';
}

// Bottom-sheet popups: open one overlay element, close it, lock page scrolling meanwhile
export function openSheet(overlay) {
  overlay.hidden = false;
  document.body.classList.add('no-scroll');
}
export function closeSheet(overlay) {
  overlay.hidden = true;
  document.body.classList.remove('no-scroll');
}
