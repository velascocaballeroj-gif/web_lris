// Reusable UI components: modal, toast, data table, badges, tabs, filter bar, printing.
import { esc, $, $$, downloadCSV, initials, fmtPct } from './util.js';
import { db, get } from './store.js';

export const icon = (name, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

export function badge(text, cls = 'muted') { return `<span class="badge b-${cls}">${esc(text)}</span>`; }
export function pctBadge(p, threshold = db.settings.threshold) {
  if (p === null || p === undefined) return '<span class="badge b-muted">—</span>';
  const cls = p >= 90 ? 'ok' : p >= threshold ? 'info' : 'bad';
  return `<span class="badge b-${cls}">${fmtPct(p)}</span>`;
}
export function sportChip(sportId, small = false) {
  const s = get.sport(sportId);
  if (!s) return '';
  return `<span class="chip ${small ? 'chip-sm' : ''}" style="--c:${s.color}"><i></i>${esc(s.name)}</span>`;
}
export function sportDot(sportId) { const s = get.sport(sportId); return s ? `<i class="dot" style="background:${s.color}" title="${esc(s.name)}"></i>` : ''; }
export function avatar(name, color = 'var(--navy)', size = '') { return `<span class="avatar ${size}" style="--ac:${color}">${esc(initials(name))}</span>`; }
export function bar(p, cls = '') {
  const v = p === null || p === undefined ? 0 : Math.max(0, Math.min(100, p));
  const c = cls || (p === null ? '' : p >= 90 ? 'ok' : p >= db.settings.threshold ? 'info' : 'bad');
  return `<span class="pbar ${c}"><i style="width:${v}%"></i></span>`;
}
export function empty(text, sub = '') { return `<div class="empty">${icon('inbox')}<p>${esc(text)}</p>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`; }

export function statCard({ label, value, sub = '', iconName = 'chart', tone = 'navy', href = '' }) {
  const inner = `<div class="stat-ico t-${tone}">${icon(iconName)}</div><div class="stat-body"><div class="stat-val">${value}</div><div class="stat-lbl">${esc(label)}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div>`;
  return href ? `<a class="stat" href="${href}">${inner}</a>` : `<div class="stat">${inner}</div>`;
}

export function tabs(items, active, base) {
  return `<nav class="tabs" role="tablist">${items.map(([k, label, count]) => `<a role="tab" class="tab ${k === active ? 'active' : ''}" href="${base}/${k}">${esc(label)}${count !== undefined ? ` <span class="tab-count">${count}</span>` : ''}</a>`).join('')}</nav>`;
}

/* ---------- toast ---------- */
export function toast(msg, type = 'ok') {
  let wrap = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `${icon(type === 'ok' ? 'check' : type === 'bad' ? 'alert' : 'info')}<span>${esc(msg)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3700);
}

/* ---------- modal ---------- */
export function modal({ title, body, actions = [], wide = false, onMount = null }) {
  const root = document.createElement('div');
  root.className = 'modal-back';
  root.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header>
    <div class="modal-body">${body}</div>
    ${actions.length ? `<footer>${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-act="${i}" ${a.type === 'submit' ? 'type="submit"' : 'type="button"'}>${esc(a.label)}</button>`).join('')}</footer>` : ''}
  </div>`;
  document.body.appendChild(root);
  document.body.classList.add('no-scroll');
  const close = () => { root.remove(); if (!$('.modal-back')) document.body.classList.remove('no-scroll'); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  root.addEventListener('mousedown', e => { if (e.target === root) close(); });
  $$('[data-close]', root).forEach(b => b.addEventListener('click', close));
  $$('[data-act]', root).forEach(b => b.addEventListener('click', async () => {
    const a = actions[+b.dataset.act];
    if (!a.onClick) return close();
    const r = await a.onClick(root, close);
    if (r !== false) close();
  }));
  const first = root.querySelector('input:not([type=hidden]),select,textarea');
  if (first) setTimeout(() => first.focus(), 30);
  if (onMount) onMount(root, close);
  return { root, close };
}

export function confirmDialog(title, text, okLabel = 'Confirm', danger = false) {
  return new Promise(res => {
    modal({
      title, body: `<p>${esc(text)}</p>`,
      actions: [{ label: 'Cancel', onClick: () => { res(false); } }, { label: okLabel, cls: danger ? 'btn-danger' : 'btn-primary', onClick: () => { res(true); } }],
    });
  });
}

export function promptDialog(title, label, { placeholder = '', required = true, multiline = true } = {}) {
  return new Promise(res => {
    modal({
      title,
      body: `<label class="field"><span>${esc(label)}</span>${multiline ? `<textarea id="pd-in" rows="3" placeholder="${esc(placeholder)}"></textarea>` : `<input id="pd-in" placeholder="${esc(placeholder)}">`}</label>`,
      actions: [{ label: 'Cancel', onClick: () => res(null) }, {
        label: 'Save', cls: 'btn-primary', onClick: root => {
          const v = $('#pd-in', root).value.trim();
          if (required && !v) { $('#pd-in', root).classList.add('invalid'); return false; }
          res(v);
        },
      }],
    });
  });
}

/** Read named form controls into an object. */
export function formValues(root) {
  const o = {};
  for (const el of $$('[name]', root)) {
    if (el.type === 'checkbox') { if (el.dataset.multi !== undefined) { (o[el.name] ||= []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else if (el.multiple) o[el.name] = [...el.selectedOptions].map(x => x.value);
    else o[el.name] = el.value.trim();
  }
  return o;
}
export function validate(root) {
  let ok = true;
  for (const el of $$('[required]', root)) {
    const bad = !el.value || !String(el.value).trim();
    el.classList.toggle('invalid', bad);
    if (bad) ok = false;
  }
  if (!ok) toast('Please complete the required fields.', 'bad');
  return ok;
}

export function options(list, selected, { empty: emptyLabel = null } = {}) {
  const sel = Array.isArray(selected) ? selected.map(String) : [String(selected ?? '')];
  return (emptyLabel !== null ? `<option value="">${esc(emptyLabel)}</option>` : '') + list.map(o => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}" ${sel.includes(String(v)) ? 'selected' : ''}>${esc(l)}</option>`;
  }).join('');
}

/* ---------- filter bar ---------- */
// fields: [{key, label, options:[[v,l]], all:'All …'}]
export function filterBar(fields, state, extra = '') {
  return `<div class="filters">${fields.map(f => `<label class="fsel"><span>${esc(f.label)}</span><select data-filter="${f.key}">${options(f.options, state[f.key] ?? '', { empty: f.all === null ? null : (f.all ?? 'All') })}</select></label>`).join('')}${extra}</div>`;
}
export function bindFilters(root, state, onChange) {
  $$('[data-filter]', root).forEach(sel => sel.addEventListener('change', () => { state[sel.dataset.filter] = sel.value; onChange(); }));
}

/* ---------- data table ---------- */
// columns: [{key, label, render(row) -> html, value(row) -> sortable/exportable, cls, csv:false, sort:false}]
export class DataTable {
  constructor(el, { columns, rows, pageSize = 25, search = true, exportName = null, empty: emptyText = 'No records found.', onRow = null, searchText = null, toolbar = '' }) {
    Object.assign(this, { el, columns, rows, pageSize, search, exportName, emptyText, onRow, toolbar });
    this.searchText = searchText || (r => columns.map(c => (c.value ? c.value(r) : r[c.key]) ?? '').join(' ').toLowerCase());
    this.q = ''; this.sortKey = null; this.sortDir = 1; this.page = 0;
    this.render();
  }
  setRows(rows) { this.rows = rows; this.page = 0; this.renderBody(); }
  filtered() {
    let r = this.rows;
    if (this.q) { const q = this.q.toLowerCase(); r = r.filter(x => this.searchText(x).includes(q)); }
    if (this.sortKey !== null) {
      const c = this.columns[this.sortKey];
      const val = x => (c.value ? c.value(x) : x[c.key]);
      r = [...r].sort((a, b) => {
        const va = val(a), vb = val(b);
        if (va === vb) return 0;
        if (va === null || va === undefined || va === '') return 1;
        if (vb === null || vb === undefined || vb === '') return -1;
        return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true })) * this.sortDir;
      });
    }
    return r;
  }
  render() {
    this.el.innerHTML = `
      <div class="dt-tools">
        ${this.search ? `<label class="search">${icon('search')}<input type="search" placeholder="Search…" aria-label="Search table"></label>` : '<span></span>'}
        <div class="dt-right">${this.toolbar}${this.exportName ? `<button class="btn btn-sm" data-csv>${icon('download')} CSV</button>` : ''}</div>
      </div>
      <div class="table-wrap"><table class="table"><thead><tr>${this.columns.map((c, i) => `<th class="${c.cls || ''} ${c.sort === false ? '' : 'sortable'}" data-col="${i}">${esc(c.label)}<span class="sort-ind"></span></th>`).join('')}</tr></thead><tbody></tbody></table></div>
      <div class="dt-foot"></div>`;
    const inp = $('input[type=search]', this.el);
    if (inp) inp.addEventListener('input', () => { this.q = inp.value; this.page = 0; this.renderBody(); });
    $$('th.sortable', this.el).forEach(th => th.addEventListener('click', () => {
      const i = +th.dataset.col;
      if (this.sortKey === i) this.sortDir *= -1; else { this.sortKey = i; this.sortDir = 1; }
      $$('th', this.el).forEach(t => t.classList.remove('asc', 'desc'));
      th.classList.add(this.sortDir === 1 ? 'asc' : 'desc');
      this.renderBody();
    }));
    const csv = $('[data-csv]', this.el);
    if (csv) csv.addEventListener('click', () => this.exportCSV());
    this.renderBody();
  }
  renderBody() {
    const rows = this.filtered();
    const pages = Math.max(1, Math.ceil(rows.length / this.pageSize));
    this.page = Math.min(this.page, pages - 1);
    const slice = rows.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
    const tb = $('tbody', this.el);
    tb.innerHTML = slice.length ? slice.map((r, i) => `<tr data-i="${this.page * this.pageSize + i}" ${this.onRow ? 'class="clickable"' : ''}>${this.columns.map(c => `<td class="${c.cls || ''}" data-label="${esc(c.label)}">${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${this.columns.length}">${empty(this.emptyText)}</td></tr>`;
    if (this.onRow) $$('tr.clickable', tb).forEach(tr => tr.addEventListener('click', e => { if (e.target.closest('a,button,select,input')) return; this.onRow(rows[+tr.dataset.i]); }));
    const foot = $('.dt-foot', this.el);
    foot.innerHTML = `<span>${rows.length} record${rows.length === 1 ? '' : 's'}</span>${pages > 1 ? `<div class="pager"><button class="btn btn-sm" data-p="-1" ${this.page === 0 ? 'disabled' : ''}>‹ Prev</button><span>Page ${this.page + 1} / ${pages}</span><button class="btn btn-sm" data-p="1" ${this.page >= pages - 1 ? 'disabled' : ''}>Next ›</button></div>` : ''}`;
    $$('[data-p]', foot).forEach(b => b.addEventListener('click', () => { this.page += +b.dataset.p; this.renderBody(); }));
  }
  exportCSV() {
    const cols = this.columns.filter(c => c.csv !== false);
    const rows = this.filtered().map(r => cols.map(c => {
      const v = c.value ? c.value(r) : r[c.key];
      return typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(1) : v;
    }));
    downloadCSV(`${this.exportName}.csv`, [cols.map(c => c.label), ...rows]);
  }
}

/* ---------- printing / PDF ---------- */
export function printHtml(title, html) {
  const css = [...document.querySelectorAll('link[rel=stylesheet]')].map(l => `<link rel="stylesheet" href="${l.href}">`).join('');
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>${css}</head><body class="print-doc">
    <div class="print-head"><div><strong>Le Régent Sports Hub</strong><br><small>${esc(db.settings.schoolName)}</small></div><div class="print-meta">${esc(title)}<br><small>Generated ${new Date().toLocaleString('en-GB')}</small></div></div>
    ${html}<div class="print-foot">Confidential — contains student personal data. Handle in line with school data protection policy.</div></body></html>`);
  doc.close();
  const go = () => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => frame.remove(), 1500); };
  frame.onload = go;
  setTimeout(() => { if (document.body.contains(frame)) go(); }, 800);
}

/* ---------- tooltip for charts and [data-tip] ---------- */
export function initTooltips() {
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  document.body.appendChild(tip);
  document.addEventListener('mouseover', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.classList.remove('show'); return; }
    tip.innerHTML = t.dataset.tip;
    tip.classList.add('show');
  });
  document.addEventListener('mousemove', e => {
    if (!tip.classList.contains('show')) return;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(window.innerWidth - w - 8, e.clientX + 12) + 'px';
    tip.style.top = (e.clientY + 14) + 'px';
  });
}
