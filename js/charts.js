// js/charts.js
// Small chart drawings in plain SVG (SVG = a drawing made of shapes the browser draws, like HTML for pictures).
// No chart library is used (decided 13 December). Two kinds of chart:
//   barChart  - one bar per item (weekly consistency, volume, distance)
//   lineChart - one or two lines over dates (strength)
// Both are "tap to read": a tap on the chart picks the nearest item and calls onSelect(index),
// which the tab uses to write the numbers in a line above the chart.
// Colours come from the CSS variables --chart-1 / --chart-2, so light and dark mode just work.

const NS = 'http://www.w3.org/2000/svg';
function S(tag, attrs = {}, parent = null) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, x, y, str, anchor = 'middle') {
  S('text', { x, y, 'text-anchor': anchor }, parent).textContent = str;
}

// "Nice" axis steps: 0, 50, 100 or 60, 70, 80 ... (about 4 lines)
export function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

// A bar path with rounded top corners and a flat bottom on the baseline
function barPath(x, w, top, base) {
  const h = base - top;
  const r = Math.max(0, Math.min(4, h, w / 2));
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z`;
}

// Adds the invisible tap layer and the "selected" handling
function addTap(svg, count, xOf, onSelect, draw) {
  if (!onSelect || count === 0) return;
  svg.style.cursor = 'pointer';
  svg.addEventListener('click', (e) => {
    const box = svg.getBoundingClientRect();
    const vbW = svg.viewBox.baseVal.width;
    const x = ((e.clientX - box.left) / box.width) * vbW;
    let best = 0;
    for (let i = 1; i < count; i++) if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i;
    draw(best);
    onSelect(best);
  });
}

// items: [{ value: number|null, label: string|null (x-axis text), marks: number (small rings above the bar) }]
// opts: { yMax, yFormat, selected, onSelect, height, ariaLabel }
export function barChart(items, opts = {}) {
  const W = 300, H = opts.height || 150, L = 30, R = 4, T = 14, B = 20;
  const values = items.map((i) => i.value).filter((v) => v !== null);
  const ticks = opts.yMax ? [0, opts.yMax / 2, opts.yMax] : niceTicks(0, Math.max(...values, 0) || 1, 2);
  const top = ticks[ticks.length - 1];
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': opts.ariaLabel || '' });
  ticks.forEach((t) => {
    S('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t ? 'grid' : 'base' }, svg);
    text(svg, L - 6, y(t) + 3.5, opts.yFormat ? opts.yFormat(t) : String(t), 'end');
  });
  const step = (W - L - R) / Math.max(items.length, 1);
  const bw = Math.max(3, Math.min(22, step - 5));
  const xOf = (i) => L + i * step + step / 2;
  const bars = [];
  items.forEach((it, i) => {
    const cx = xOf(i);
    if (it.value === null) {
      text(svg, cx, y(0) - 4, '–');
      bars.push(null);
    } else {
      bars.push(S('path', { class: 'bar', d: barPath(cx - bw / 2, bw, Math.min(y(it.value), y(0) - (it.value > 0 ? 1.5 : 0)), y(0)) }, svg));
    }
    for (let k = 0; k < Math.min(it.marks || 0, 3); k++) S('circle', { class: 'mark', cx, cy: T - 6 - k * 8, r: 3.2 }, svg);
    if (it.label) text(svg, cx, H - 5, it.label);
  });
  const draw = (sel) => bars.forEach((b, i) => b && b.classList.toggle('dim', sel !== null && sel !== undefined && i !== sel));
  if (opts.selected !== undefined && opts.selected !== null) draw(opts.selected);
  addTap(svg, items.length, xOf, opts.onSelect, draw);
  return svg;
}

// points: [{ date: 'YYYY-MM-DD', values: [v1, v2|null], records: [bool, bool] }]
// opts: { from, to (date range of the x axis), series: [{ cls: 'l1'|'l2', dashed }], yFormat, selected, onSelect, ariaLabel }
export function lineChart(points, opts = {}) {
  const W = 300, H = 186, L = 30, R = 10, T = 10, B = 24;
  const all = points.flatMap((p) => p.values).filter((v) => v !== null && v !== undefined);
  const ticks = niceTicks(Math.min(...all), Math.max(...all), 4);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const t0 = Date.parse(opts.from || points[0].date);
  const t1 = Math.max(Date.parse(opts.to || points[points.length - 1].date), t0 + 86400000);
  const xd = (d) => L + ((W - L - R) * (Date.parse(d) - t0)) / (t1 - t0);
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': opts.ariaLabel || '' });

  ticks.forEach((t, i) => {
    S('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: i ? 'grid' : 'base' }, svg);
    text(svg, L - 6, y(t) + 3.5, opts.yFormat ? opts.yFormat(t) : String(t), 'end');
  });
  // four date labels spread across the range
  const fmt = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  for (let k = 0; k < 4; k++) {
    const ms = t0 + ((t1 - t0) * k) / 3;
    const x = L + ((W - L - R) * k) / 3;
    text(svg, x, H - 5, fmt(ms), k === 0 ? 'start' : k === 3 ? 'end' : 'middle');
  }

  const cross = S('line', { class: 'cross', y1: T, y2: H - B, visibility: 'hidden' }, svg);
  (opts.series || []).forEach((s, si) => {
    const pts = points.filter((p) => p.values[si] !== null && p.values[si] !== undefined);
    if (pts.length > 1) S('path', { class: s.cls, d: 'M' + pts.map((p) => `${xd(p.date)},${y(p.values[si])}`).join(' L') }, svg);
  });
  (opts.series || []).forEach((s, si) => {
    points.forEach((p) => {
      const v = p.values[si];
      if (v === null || v === undefined) return;
      const rec = p.records && p.records[si];
      S('circle', { cx: xd(p.date), cy: y(v), r: rec ? 4.5 : 3, class: rec ? `rec ${s.cls}` : `pt ${s.cls}` }, svg);
    });
  });
  const draw = (sel) => {
    if (sel === null || sel === undefined) { cross.setAttribute('visibility', 'hidden'); return; }
    const x = xd(points[sel].date);
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
  };
  draw(opts.selected);
  addTap(svg, points.length, (i) => xd(points[i].date), opts.onSelect, draw);
  return svg;
}
