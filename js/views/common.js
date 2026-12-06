// Shared helpers for views.
import { db, get, idx, currentYearId, currentTerm } from '../store.js';
import { esc, fmtDate, DAY_SHORT, byName, parseISO } from '../util.js';
import { icon, sportChip, badge } from '../ui.js';
import { visibleClubIds, visibleStudentIds, me } from '../auth.js';
import { COMP_STATUS } from '../calc.js';

export function pageHead(title, sub = '', actions = '', crumbs = '') {
  return `<div class="page-head"><div>${crumbs ? `<div class="crumbs">${crumbs}</div>` : ''}<h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
}

export const yearOptions = () => [...db.academicYears].sort((a, b) => b.start.localeCompare(a.start)).map(y => [y.id, y.name]);
export const termOptions = yearId => db.terms.filter(t => !yearId || t.yearId === yearId).map(t => [t.id, yearId ? t.name : `${get.year(t.yearId).name} · ${t.name}`]);
export const sportOptions = (all = false) => db.sports.filter(s => all || s.status === 'active').sort(byName).map(s => [s.id, s.name]);
export const gradeOptions = () => Array.from({ length: 11 }, (_, i) => [String(i + 3), `Year ${i + 3}`]);
export const sectionOptions = () => [['Junior', 'Junior School'], ['Senior', 'Senior School']];
export const genderOptions = () => [['F', 'Girls'], ['M', 'Boys']];
export const houseOptions = () => ['Matterhorn', 'Eiger', 'Jungfrau', 'Weisshorn'].map(h => [h, h]);
export const coachOptions = () => [...db.coaches].sort(byName).map(c => [c.id, c.name]);
export const venueOptions = () => [...db.venues].sort(byName).map(v => [v.id, v.name]);

export function defaultFilters(extra = {}) { return { yearId: null, termId: '', sportId: '', section: '', grade: '', gender: '', ...extra }; }
/** Lazily sets the default academic year once data is loaded. */
export function initYear(state) { if (state.yearId === null) state.yearId = currentYearId(); return state; }

/** Standard filter fields for analytics pages */
export function stdFilterFields(state, which = ['yearId', 'termId', 'sportId', 'section', 'grade', 'gender']) {
  const map = {
    yearId: { key: 'yearId', label: 'Academic year', options: yearOptions(), all: 'All years' },
    termId: { key: 'termId', label: 'Term', options: termOptions(state.yearId), all: 'Whole year' },
    sportId: { key: 'sportId', label: 'Sport', options: sportOptions(true), all: 'All sports' },
    section: { key: 'section', label: 'Section', options: sectionOptions(), all: 'Both sections' },
    grade: { key: 'grade', label: 'Year group', options: gradeOptions(), all: 'All year groups' },
    gender: { key: 'gender', label: 'Gender', options: genderOptions(), all: 'All' },
    house: { key: 'house', label: 'House', options: houseOptions(), all: 'All Houses' },
  };
  return which.map(k => map[k]);
}

/** Converts UI filter state into a calc filter, applying role scoping. */
export function scopedFilter(state) {
  const f = {};
  for (const k of ['yearId', 'termId', 'sportId', 'section', 'grade', 'gender', 'house', 'clubId']) if (state[k]) f[k] = state[k];
  if (f.termId && f.yearId && get.term(f.termId)?.yearId !== f.yearId) delete f.termId;
  const clubs = visibleClubIds();
  if (clubs) f.clubIds = clubs;
  const st = visibleStudentIds();
  if (st) f.studentIds = st;
  return f;
}

export function studentLink(id, withMeta = false) {
  const s = get.student(id);
  if (!s) return '<span class="muted">Unknown student</span>';
  return `<a href="#/students/${s.id}">${esc(s.name)}</a>${withMeta ? ` <small>Y${s.grade} · ${esc(s.house)}</small>` : ''}`;
}
export function clubLink(id) { const c = get.club(id); return c ? `<a href="#/clubs/${c.id}">${esc(c.name)}</a>` : '—'; }
export function compLink(id) { const c = get.comp(id); return c ? `<a href="#/competitions/${c.id}">${esc(c.name)}</a>` : '—'; }
export function coachNames(ids) { return ids.map(id => get.coach(id)?.name).filter(Boolean).join(', ') || '—'; }
export function slotText(c) { return c.slots.map(s => `${DAY_SHORT[s.day - 1]} ${s.start}–${s.end}`).join(' · '); }
export function compStatus(st) { const s = COMP_STATUS[st] || { label: st, cls: 'muted' }; return badge(s.label, s.cls); }
export function clubStatus(st) { return badge(st[0].toUpperCase() + st.slice(1), st === 'active' ? 'ok' : st === 'cancelled' ? 'bad' : 'muted'); }
export function termName(id) { const t = get.term(id); return t ? `${t.name} ${get.year(t.yearId).name}` : '—'; }

export function myClubs(yearId = currentYearId()) {
  const v = visibleClubIds();
  return db.clubs.filter(c => c.yearId === yearId && (!v || v.has(c.id)));
}

export function compTile(c) {
  const d = parseISO(c.date);
  return `<div class="date-tile ${c.status === 'confirmed' ? 'gold' : ''}"><b>${d.getDate()}</b><small>${d.toLocaleString('en-GB', { month: 'short' })}</small></div>`;
}

export function compListItem(c, extra = '') {
  return `<li>${compTile(c)}<div class="li-main"><b><a href="#/competitions/${c.id}">${esc(c.name)}</a></b><small>${sportChip(c.sportId, true)} ${icon('pin')} ${esc(c.location)} · ${c.start}</small></div>${extra || compStatus(c.status)}</li>`;
}

export { currentTerm };
export function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
export function firstName() { return me()?.name.split(' ')[0] || ''; }
export function fmtD(d) { return fmtDate(d); }
