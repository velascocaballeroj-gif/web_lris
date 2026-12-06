// Lightweight dependency-free SVG charts with hover tooltips (via [data-tip]).
import { esc } from './util.js';

const tipAttr = html => `data-tip="${esc(html)}"`;
const fmt = (v, unit) => v === null || v === undefined ? '—' : (unit === '%' ? Math.round(v) + '%' : (Number.isInteger(v) ? v : v.toFixed(1)) + (unit || ''));

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Vertical bar chart. series: [{name, color, values[]}] */
export function barChart({ labels, series, unit = '', max = null, height = 240, threshold = null, colors = null }) {
  if (!labels.length) return `<div class="chart-empty">No data for the selected filters</div>`;
  const W = 640, H = height, L = 38, B = 46, T = 12, Rr = 8;
  const all = series.flatMap(s => s.values).filter(v => v !== null);
  const yMax = max ?? niceMax(Math.max(1, ...all));
  const pw = W - L - Rr, ph = H - T - B;
  const gw = pw / labels.length;
  const bw = Math.min(42, (gw * 0.72) / series.length);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const y = T + ph - (ph * i) / 4;
    g += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" class="grid"/><text x="${L - 6}" y="${y + 4}" class="ylab">${fmt((yMax * i) / 4, unit)}</text>`;
  }
  if (threshold !== null) { const y = T + ph - (ph * threshold) / yMax; g += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" class="thr"/><text x="${W - Rr}" y="${y - 4}" class="thr-lab">${threshold}${unit}</text>`; }
  labels.forEach((lab, i) => {
    const gx = L + gw * i + (gw - bw * series.length) / 2;
    series.forEach((s, j) => {
      const v = s.values[i];
      if (v === null || v === undefined) return;
      const h = (ph * Math.max(0, v)) / yMax;
      const col = colors ? colors[i] : s.color;
      g += `<rect x="${gx + j * bw}" y="${T + ph - h}" width="${bw - 2}" height="${Math.max(h, 0.5)}" rx="3" fill="${col}" class="bar" ${tipAttr(`<b>${esc(lab)}</b>${series.length > 1 ? '<br>' + esc(s.name) : ''}<br>${fmt(v, unit)}`)}/>`;
    });
    const short = lab.length > 12 ? lab.slice(0, 11) + '…' : lab;
    const lx = L + gw * i + gw / 2;
    g += labels.length > 8
      ? `<text x="${lx}" y="${T + ph + 12}" class="xlab rot" transform="rotate(-35 ${lx} ${T + ph + 12})">${esc(short)}</text>`
      : `<text x="${lx}" y="${T + ph + 18}" class="xlab">${esc(short)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>${legend(series)}`;
}

/** Horizontal bar chart — good for long category names. items: [{label, value, color, sub}] */
export function hBarChart({ items, unit = '', max = null, threshold = null }) {
  if (!items.length) return `<div class="chart-empty">No data for the selected filters</div>`;
  const yMax = max ?? niceMax(Math.max(1, ...items.map(i => i.value || 0)));
  return `<div class="hbars">${items.map(it => {
    const w = Math.max(0, Math.min(100, ((it.value || 0) / yMax) * 100));
    return `<div class="hbar" ${tipAttr(`<b>${esc(it.label)}</b><br>${fmt(it.value, unit)}${it.sub ? '<br>' + esc(it.sub) : ''}`)}>
      <span class="hbar-l">${esc(it.label)}</span>
      <span class="hbar-t">${threshold !== null ? `<em style="left:${(threshold / yMax) * 100}%"></em>` : ''}<i style="width:${w}%;background:${it.color || 'var(--navy)'}"></i></span>
      <span class="hbar-v">${fmt(it.value, unit)}</span></div>`;
  }).join('')}</div>`;
}

/** Line chart. series: [{name, color, values[]}] (null = gap) */
export function lineChart({ labels, series, unit = '', max = null, min = 0, height = 240, threshold = null }) {
  if (!labels.length) return `<div class="chart-empty">No data for the selected filters</div>`;
  const W = 640, H = height, L = 38, B = 30, T = 12, Rr = 12;
  const all = series.flatMap(s => s.values).filter(v => v !== null);
  const yMax = max ?? niceMax(Math.max(1, ...all));
  const pw = W - L - Rr, ph = H - T - B;
  const x = i => L + (labels.length === 1 ? pw / 2 : (pw * i) / (labels.length - 1));
  const y = v => T + ph - (ph * (v - min)) / (yMax - min);
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = min + ((yMax - min) * i) / 4; g += `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="ylab">${fmt(v, unit)}</text>`; }
  if (threshold !== null) g += `<line x1="${L}" x2="${W - Rr}" y1="${y(threshold)}" y2="${y(threshold)}" class="thr"/><text x="${W - Rr}" y="${y(threshold) - 4}" class="thr-lab">${threshold}${unit}</text>`;
  const step = Math.ceil(labels.length / 10);
  labels.forEach((lab, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${H - 8}" class="xlab">${esc(lab)}</text>`; });
  for (const s of series) {
    let d = '', pen = false, area = '';
    s.values.forEach((v, i) => {
      if (v === null || v === undefined) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `; pen = true;
    });
    const pts = s.values.map((v, i) => [v, i]).filter(([v]) => v !== null && v !== undefined);
    if (series.length === 1 && pts.length > 1) area = `<path d="M${x(pts[0][1])},${y(min)} ${pts.map(([v, i]) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} L${x(pts[pts.length - 1][1])},${y(min)} Z" fill="${s.color}" opacity=".08"/>`;
    g += `${area}<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    s.values.forEach((v, i) => { if (v !== null && v !== undefined) g += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="#fff" stroke="${s.color}" stroke-width="2" class="pt" ${tipAttr(`<b>${esc(labels[i])}</b>${series.length > 1 ? '<br>' + esc(s.name) : ''}<br>${fmt(v, unit)}`)}/>`; });
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>${legend(series)}`;
}

/** Donut chart. items: [{label, value, color}] */
export function donutChart({ items, center = '', centerSub = '' }) {
  const total = items.reduce((a, b) => a + (b.value || 0), 0);
  if (!total) return `<div class="chart-empty">No data for the selected filters</div>`;
  const R = 70, r = 46, C = 90;
  let a0 = -Math.PI / 2, g = '';
  for (const it of items) {
    if (!it.value) continue;
    const a1 = a0 + (it.value / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad, ang) => `${(C + rad * Math.cos(ang)).toFixed(2)},${(C + rad * Math.sin(ang)).toFixed(2)}`;
    const d = items.filter(i => i.value).length === 1
      ? `M${C - R},${C} a${R},${R} 0 1,0 ${2 * R},0 a${R},${R} 0 1,0 ${-2 * R},0 M${C - r},${C} a${r},${r} 0 1,1 ${2 * r},0 a${r},${r} 0 1,1 ${-2 * r},0`
      : `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${large} 0 ${p(r, a0)} Z`;
    g += `<path d="${d}" fill="${it.color}" fill-rule="evenodd" class="seg" ${tipAttr(`<b>${esc(it.label)}</b><br>${it.value} (${Math.round((it.value / total) * 100)}%)`)}/>`;
    a0 = a1;
  }
  return `<div class="donut"><svg viewBox="0 0 180 180" class="chart">${g}<text x="90" y="88" class="dc-val">${esc(center)}</text><text x="90" y="106" class="dc-sub">${esc(centerSub)}</text></svg>
    <ul class="legend vertical">${items.map(i => `<li><i style="background:${i.color}"></i>${esc(i.label)} <b>${i.value}</b></li>`).join('')}</ul></div>`;
}

function legend(series) {
  if (series.length < 2) return '';
  return `<ul class="legend">${series.map(s => `<li><i style="background:${s.color}"></i>${esc(s.name)}</li>`).join('')}</ul>`;
}

export const PALETTE = ['#0b2545', '#c9a227', '#3b82f6', '#10b981', '#f97316', '#8b5cf6', '#ef4444', '#14b8a6', '#64748b', '#eab308'];
