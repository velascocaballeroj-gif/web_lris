// All statistics are computed live from the underlying records — never stored totals.
import { db, get, idx, currentYearId } from './store.js';
import { pct, monthKey, minutes, todayISO, addDays, uniq } from './util.js';

export const ATT = {
  P: { label: 'Present', short: 'P', cls: 'ok' },
  L: { label: 'Late', short: 'L', cls: 'warn' },
  E: { label: 'Absent — Excused', short: 'E', cls: 'info' },
  U: { label: 'Absent — Unexcused', short: 'U', cls: 'bad' },
  N: { label: 'Not Expected', short: 'N', cls: 'muted' },
};

export const SEL = {
  proposed: { label: 'Proposed', cls: 'muted' },
  selected: { label: 'Selected', cls: 'info' },
  confirmed: { label: 'Confirmed', cls: 'navy' },
  reserve: { label: 'Reserve', cls: 'warn' },
  declined: { label: 'Declined', cls: 'muted' },
  withdrawn: { label: 'Withdrawn', cls: 'bad' },
  participated: { label: 'Participated', cls: 'ok' },
  dna: { label: 'Did Not Attend', cls: 'bad' },
};

export const COMP_STATUS = {
  draft: { label: 'Draft', cls: 'muted' },
  planned: { label: 'Planned', cls: 'info' },
  registration: { label: 'Registration Open', cls: 'gold' },
  confirmed: { label: 'Confirmed', cls: 'navy' },
  completed: { label: 'Completed', cls: 'ok' },
  cancelled: { label: 'Cancelled', cls: 'bad' },
};

/* ---------------- attendance ---------------- */

/** Returns attendance items [{r, s, c}] (record, session, club) matching filter f. Cancelled sessions are excluded. */
export function attItems(f = {}) {
  const out = [];
  const src = f.studentId ? (idx.attByStudent.get(f.studentId) || []) : f.sessionId ? (idx.attBySession.get(f.sessionId) || []) : db.attendance;
  for (const r of src) {
    const s = get.session(r.sessionId);
    if (!s || s.status === 'cancelled') continue;
    if (f.yearId && s.yearId !== f.yearId) continue;
    if (f.termId && s.termId !== f.termId) continue;
    if (f.from && s.date < f.from) continue;
    if (f.to && s.date > f.to) continue;
    if (f.clubId && s.clubId !== f.clubId) continue;
    if (f.clubIds && !f.clubIds.has(s.clubId)) continue;
    const c = get.club(s.clubId);
    if (!c) continue;
    if (f.sportId && c.sportId !== f.sportId) continue;
    if (f.kind && c.kind !== f.kind) continue;
    if (f.studentIds && !f.studentIds.has(r.studentId)) continue;
    if (f.section || f.grade || f.gender || f.house) {
      const st = get.student(r.studentId);
      if (!st) continue;
      if (f.section && st.section !== f.section) continue;
      if (f.grade && String(st.grade) !== String(f.grade)) continue;
      if (f.gender && st.gender !== f.gender) continue;
      if (f.house && st.house !== f.house) continue;
    }
    out.push({ r, s, c });
  }
  return out;
}

/**
 * Official attendance % = attended / eligible scheduled sessions × 100.
 * - Cancelled sessions and "Not Expected" records never count.
 * - Excused absences are removed from the denominator only if the school setting says so.
 * - Late arrivals count as attended unless configured otherwise.
 */
export function attStats(items) {
  const S = db.settings;
  let P = 0, L = 0, E = 0, U = 0, N = 0;
  for (const { r } of items) {
    if (r.status === 'P') P++; else if (r.status === 'L') L++; else if (r.status === 'E') E++; else if (r.status === 'U') U++; else if (r.status === 'N') N++;
  }
  const rawEligible = P + L + E + U;
  const attended = P + (S.lateCountsAsAttended ? L : 0);
  const eligible = rawEligible - (S.excludeExcused ? E : 0);
  return {
    present: P, late: L, excused: E, unexcused: U, notExpected: N,
    attended, eligible, rawEligible,
    pct: pct(attended, eligible),
    rawPct: pct(P + L, rawEligible),
    excusedPct: pct(E, rawEligible), unexcusedPct: pct(U, rawEligible), latePct: pct(L, rawEligible),
  };
}

export function statsBy(items, keyFn) {
  const groups = new Map();
  for (const it of items) { const k = keyFn(it); if (k === null || k === undefined) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const out = new Map();
  for (const [k, arr] of groups) out.set(k, attStats(arr));
  return out;
}

export function isBelow(stats) { return stats.pct !== null && stats.eligible >= 3 && stats.pct < db.settings.threshold; }

export function attendanceTrend(items, by = 'month') {
  const m = statsBy(items, it => by === 'month' ? monthKey(it.s.date) : weekKey(it.s.date));
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
function weekKey(d) { const dt = new Date(d); const day = (dt.getDay() + 6) % 7; dt.setDate(dt.getDate() - day); return dt.toISOString().slice(0, 10); }

/** Session register state */
export function registerState(session) {
  const recs = idx.attBySession.get(session.id) || [];
  const expected = rosterForSession(session).length;
  if (session.status === 'cancelled') return 'cancelled';
  if (session.registerCompletedAt) return 'complete';
  if (recs.length && recs.length >= expected) return 'complete';
  return recs.length ? 'partial' : 'open';
}

export function rosterForSession(session) {
  return (idx.enrByClub.get(session.clubId) || []).filter(e => session.date >= e.startDate && (!e.endDate || session.date <= e.endDate) && e.status !== 'pending').map(e => e.studentId);
}

export function incompleteRegisters(clubIds = null, upTo = todayISO()) {
  const out = [];
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  for (const s of db.sessions) {
    if (s.status === 'cancelled' || s.date > upTo || s.yearId !== currentYearId()) continue;
    if (s.date === todayISO() && minutes(s.start) > nowM) continue;
    if (clubIds && !clubIds.has(s.clubId)) continue;
    if (s.registerCompletedAt) continue;
    if (!rosterForSession(s).length) continue;
    const st = registerState(s);
    if (st !== 'complete') out.push(s);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/* ---------------- session evaluations (staff only) ---------------- */
export const RATING = ['', 'Poor', 'Below expectations', 'As expected', 'Good', 'Excellent'];

/** Evaluations matching filter f: {studentId, clubId, clubIds, sportId, yearId, termId}. */
export function evalItems(f = {}) {
  const src = f.studentId ? (idx.evalByStudent.get(f.studentId) || []) : (db.evaluations || []);
  const out = [];
  for (const e of src) {
    const s = get.session(e.sessionId);
    if (!s || s.status === 'cancelled') continue;
    if (f.yearId && s.yearId !== f.yearId) continue;
    if (f.termId && s.termId !== f.termId) continue;
    if (f.clubId && s.clubId !== f.clubId) continue;
    if (f.clubIds && !f.clubIds.has(s.clubId)) continue;
    if (f.studentIds && !f.studentIds.has(e.studentId)) continue;
    const c = get.club(s.clubId);
    if (f.sportId && c?.sportId !== f.sportId) continue;
    out.push({ e, s, c });
  }
  return out;
}
export function evalStats(items) {
  const a = items.map(x => x.e.attitude).filter(Boolean), p = items.map(x => x.e.performance).filter(Boolean);
  const avg = v => v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
  return { n: items.length, attitude: avg(a), performance: avg(p) };
}
export function fmtRating(v) { return v === null || v === undefined ? '—' : v.toFixed(1); }

/* ---------------- competitions ---------------- */

export function compMatches(c, f) {
  if (f.yearId && c.yearId !== f.yearId) return false;
  if (f.termId) { const t = get.term(f.termId); if (!t || c.date < t.start || c.date > t.end) return false; }
  if (f.sportId && c.sportId !== f.sportId) return false;
  return true;
}

export function isParticipation(sel, comp = get.comp(sel.competitionId)) {
  return sel.status === 'participated' && comp && comp.status === 'completed';
}

/** Participation items [{sel, comp, st}] matching filter (only real, completed participations). */
export function participations(f = {}) {
  const src = f.studentId ? (idx.selByStudent.get(f.studentId) || []) : db.selections;
  const out = [];
  for (const sel of src) {
    const comp = get.comp(sel.competitionId);
    if (!isParticipation(sel, comp)) continue;
    if (!compMatches(comp, f)) continue;
    const st = get.student(sel.studentId);
    if (!st) continue;
    if (f.studentIds && !f.studentIds.has(st.id)) continue;
    if (f.section && st.section !== f.section) continue;
    if (f.grade && String(st.grade) !== String(f.grade)) continue;
    if (f.gender && st.gender !== f.gender) continue;
    out.push({ sel, comp, st });
  }
  return out;
}

/** Representation rate for Sports Colours: participations / confirmed opportunities on completed events. */
export function representation(studentId, yearId) {
  let offered = 0, done = 0;
  for (const sel of idx.selByStudent.get(studentId) || []) {
    const comp = get.comp(sel.competitionId);
    if (!comp || comp.yearId !== yearId || comp.status !== 'completed') continue;
    if (['participated', 'dna', 'withdrawn', 'declined'].includes(sel.status)) { offered++; if (sel.status === 'participated') done++; }
  }
  return { offered, done, pct: pct(done, offered) };
}

export function studentSummary(studentId, yearId = currentYearId()) {
  const enr = (idx.enrByStudent.get(studentId) || []);
  const current = enr.filter(e => get.club(e.clubId)?.yearId === yearId && e.status === 'active');
  const items = attItems({ studentId, yearId });
  const stats = attStats(items);
  const parts = participations({ studentId, yearId });
  const allParts = participations({ studentId });
  return {
    activeClubs: current.length,
    sessionsAttended: stats.attended,
    stats,
    competitions: parts.length,
    competitionsAll: allParts.length,
    sportsRepresented: uniq(parts.map(p => p.comp.sportId)).length,
    sportsRepresentedAll: uniq(allParts.map(p => p.comp.sportId)).length,
    medals: allParts.filter(p => p.sel.result?.medal).length,
  };
}

/* ---------------- Sports Colours ---------------- */

export function previousYearId(yearId) {
  const ys = [...db.academicYears].sort((a, b) => a.start.localeCompare(b.start));
  const i = ys.findIndex(y => y.id === yearId);
  return i > 0 ? ys[i - 1].id : null;
}

export function consecutiveYears(studentId, yearId) {
  let n = 0, y = yearId;
  const enr = idx.enrByStudent.get(studentId) || [];
  while (y) {
    const active = enr.some(e => get.club(e.clubId)?.yearId === y && e.status !== 'withdrawn');
    if (!active) break;
    n++; y = previousYearId(y);
  }
  return n;
}

export function coloursEval(studentId, yearId) {
  const S = db.settings;
  const att = attStats(attItems({ studentId, yearId }));
  const rep = representation(studentId, yearId);
  const years = consecutiveYears(studentId, yearId);
  const sports = uniq(participations({ studentId, yearId }).map(p => p.comp.sportId));
  const attOk = att.pct !== null && att.eligible >= 5 && att.pct >= S.coloursAttendance;
  const repOk = rep.offered > 0 && rep.pct >= S.coloursRepresentation;
  const yearsOk = years >= S.coloursYears;
  return {
    att, rep, years, sports,
    attOk, repOk, yearsOk, specialOk: sports.length >= S.specialSportsMin,
    met: [attOk, repOk, yearsOk].filter(Boolean).length,
  };
}

/* ---------------- conflicts ---------------- */

function termsIntersect(a, b) { return a.termIds.some(t => b.termIds.includes(t)); }
function slotPairs(a, b) {
  const out = [];
  for (const x of a.slots) for (const y of b.slots) if (x.day === y.day && minutes(x.start) < minutes(y.end) && minutes(y.start) < minutes(x.end)) out.push([x, y]);
  return out;
}
const DAYN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function detectConflicts(yearId = currentYearId()) {
  const clubs = db.clubs.filter(c => c.yearId === yearId && c.status === 'active');
  const out = [];
  for (let i = 0; i < clubs.length; i++) for (let j = i + 1; j < clubs.length; j++) {
    const a = clubs[i], b = clubs[j];
    if (!termsIntersect(a, b)) continue;
    const pairs = slotPairs(a, b);
    if (!pairs.length) continue;
    const when = pairs.map(([x, y]) => `${DAYN[x.day]} ${x.start}–${x.end} / ${y.start}–${y.end}`).join('; ');
    const sharedCoaches = a.coachIds.filter(c => b.coachIds.includes(c));
    for (const cid of sharedCoaches) out.push({ key: `coach:${cid}:${a.id}:${b.id}`, type: 'coach', title: `Coach double-booked: ${get.coach(cid)?.name}`, detail: `${a.name} and ${b.name} overlap (${when}).`, refs: [a.id, b.id] });
    for (const [x, y] of pairs) {
      const v = get.venue(x.venue);
      if (x.venue === y.venue && v && !v.shared) out.push({ key: `venue:${x.venue}:${a.id}:${b.id}:${x.day}`, type: 'venue', title: `Venue clash: ${v.name}`, detail: `${a.name} and ${b.name} both booked on ${DAYN[x.day]} (${x.start}–${x.end} / ${y.start}–${y.end}).`, refs: [a.id, b.id] });
    }
    const sa = new Set((idx.enrByClub.get(a.id) || []).filter(e => e.status === 'active').map(e => e.studentId));
    const both = (idx.enrByClub.get(b.id) || []).filter(e => e.status === 'active' && sa.has(e.studentId)).map(e => e.studentId);
    for (const sid of both) out.push({ key: `student:${sid}:${a.id}:${b.id}`, type: 'student', title: `Student in two simultaneous clubs: ${get.student(sid)?.name}`, detail: `${a.name} and ${b.name} overlap (${when}).`, refs: [a.id, b.id, sid] });
  }
  // Competitions overlapping training sessions of selected students
  const today = todayISO();
  for (const comp of db.competitions) {
    if (comp.yearId !== yearId || comp.status === 'cancelled' || comp.status === 'completed' || comp.date < today || comp.date > addDays(today, 60)) continue;
    const selIds = (idx.selByComp.get(comp.id) || []).filter(s => ['selected', 'confirmed', 'reserve'].includes(s.status)).map(s => s.studentId);
    if (!selIds.length) continue;
    const startM = minutes(comp.start) - (comp.transport?.departureTime ? 90 : 0), endM = minutes(comp.end) + (comp.transport?.returnTime ? 90 : 0);
    const affected = new Map();
    for (const s of db.sessions) {
      if (s.date !== comp.date || s.status === 'cancelled') continue;
      if (!(minutes(s.start) < endM && startM < minutes(s.end))) continue;
      for (const sid of rosterForSession(s)) if (selIds.includes(sid)) { if (!affected.has(s.id)) affected.set(s.id, []); affected.get(s.id).push(sid); }
    }
    for (const [sessId, sids] of affected) {
      const s = get.session(sessId), c = get.club(s.clubId);
      out.push({ key: `comp:${comp.id}:${sessId}`, type: 'competition', title: `Competition overlaps training: ${comp.name}`, detail: `${sids.length} selected student(s) are also due at ${c.name} (${s.start}–${s.end}) on ${comp.date}.`, refs: [comp.id, c.id] });
    }
  }
  const overrides = new Map(db.conflictOverrides.map(o => [o.key, o]));
  for (const c of out) c.override = overrides.get(c.key) || null;
  return out;
}

/* ---------------- dashboard ---------------- */

export function weeklySessions(yearId, termId) {
  let n = 0;
  for (const c of db.clubs) if (c.yearId === yearId && c.status === 'active' && (!termId || c.termIds.includes(termId))) n += c.slots.length;
  return n;
}

export function upcomingComps(limit = 5, sportIds = null) {
  const t = todayISO();
  return db.competitions.filter(c => c.date >= t && !['cancelled', 'draft', 'completed'].includes(c.status) && (!sportIds || sportIds.has(c.sportId))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}

export function nextSessionsFor(studentId, days = 7) {
  const t = todayISO(), end = addDays(t, days);
  const clubIds = new Set((idx.enrByStudent.get(studentId) || []).filter(e => e.status === 'active').map(e => e.clubId));
  return db.sessions.filter(s => clubIds.has(s.clubId) && s.date >= t && s.date <= end).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
