import { db, get, idx, audit, currentYearId } from '../store.js';
import { attItems, attStats, statsBy, participations, isBelow, evalItems, evalStats, fmtRating } from '../calc.js';
import { esc, $, $$, fmtDate, fmtPct, todayISO, uniq, downloadCSV, ordinal } from '../util.js';
import { icon, badge, sportChip, pctBadge, filterBar, bindFilters, tabs, empty, printHtml, statCard } from '../ui.js';
import { barChart, hBarChart, donutChart, lineChart } from '../charts.js';
import { pageHead, stdFilterFields, scopedFilter, defaultFilters, termName , initYear } from './common.js';

const state = defaultFilters();

export default function reports(el, params) {
  initYear(state);
  const tab = params[0] || 'school';
  el.innerHTML = `
    ${pageHead('Reports & Analytics', 'Generate, export (Excel/CSV) and print (PDF) reports for any academic year and term')}
    ${tabs([['school', 'School'], ['students', 'Students'], ['clubs', 'Clubs'], ['competitions', 'Competitions']], tab, '#/reports')}
    ${filterBar(stdFilterFields(state, ['yearId', 'termId', 'sportId', 'section', 'grade', 'gender']), state)}
    <div class="row mb no-print"><button class="btn" id="csv">${icon('download')} Export Excel / CSV</button><button class="btn btn-primary" id="pdf">${icon('printer')} Print / save as PDF</button></div>
    <div id="rep"></div>`;
  bindFilters(el, state, () => reports(el, params));
  const f = scopedFilter(state);
  const builder = { school, students, clubs, competitions }[tab] || school;
  const { html, rows, title } = builder(f);
  $('#rep', el).innerHTML = html;
  const period = `${state.yearId ? get.year(state.yearId).name : 'All years'}${f.termId ? ' · ' + get.term(f.termId).name : ''}${f.sportId ? ' · ' + get.sport(f.sportId).name : ''}`;
  $('#csv', el).onclick = () => { downloadCSV(`${title.toLowerCase().replace(/\W+/g, '-')}-${period.replace(/\W+/g, '-')}.csv`, rows); audit('Report exported (CSV)', 'report', tab, `${title} — ${period}`); };
  $('#pdf', el).onclick = () => { printHtml(`${title} — ${period}`, `<h1>${esc(title)}</h1><p>${esc(period)}</p>${html}`); audit('Report printed', 'report', tab, `${title} — ${period}`); };
}

function periodComps(f) {
  return db.competitions.filter(c => (!f.yearId || c.yearId === f.yearId) && (!f.sportId || c.sportId === f.sportId) && (!f.termId || (c.date >= get.term(f.termId).start && c.date <= get.term(f.termId).end)));
}
function studentOk(f, s) { return (!f.section || s.section === f.section) && (!f.grade || String(s.grade) === String(f.grade)) && (!f.gender || s.gender === f.gender); }
function enrolled(f) {
  const out = [];
  for (const e of db.enrolments) {
    const c = get.club(e.clubId);
    if (e.status === 'withdrawn' || (f.yearId && c.yearId !== f.yearId) || (f.sportId && c.sportId !== f.sportId)) continue;
    if (f.termId && !c.termIds.includes(f.termId)) continue;
    const s = get.student(e.studentId);
    if (!studentOk(f, s)) continue;
    out.push({ e, c, s });
  }
  return out;
}

/* ---------- school ---------- */
function school(f) {
  const items = attItems(f);
  const o = attStats(items);
  const enr = enrolled(f);
  const studs = db.students.filter(s => s.status === 'Active' && studentOk(f, s));
  const inClub = new Set(enr.map(x => x.s.id));
  const parts = participations(f);
  const reps = new Set(parts.map(p => p.st.id));
  const bySport = new Map();
  for (const x of enr) { if (!bySport.has(x.c.sportId)) bySport.set(x.c.sportId, new Set()); bySport.get(x.c.sportId).add(x.s.id); }
  const popular = [...bySport.entries()].sort((a, b) => b[1].size - a[1].size);
  const grades = uniq(studs.map(s => s.grade)).sort((a, b) => a - b);
  const byGrade = grades.map(g => ({ g, total: studs.filter(s => s.grade === g).length, club: [...inClub].filter(id => get.student(id).grade === g).length, rep: [...reps].filter(id => get.student(id).grade === g).length }));
  const sections = ['Junior', 'Senior'].map(sec => ({ sec, total: studs.filter(s => s.section === sec).length, club: [...inClub].filter(id => get.student(id).section === sec).length, rep: [...reps].filter(id => get.student(id).section === sec).length }));
  // term & year comparison (ignores the term filter)
  const terms = db.terms.filter(t => !f.yearId || t.yearId === f.yearId || true).sort((a, b) => a.start.localeCompare(b.start));
  const base = { ...f }; delete base.termId; delete base.yearId;
  const allItems = attItems(base);
  const byTerm = statsBy(allItems, it => it.s.termId);
  const allParts = participations(base);
  const cmp = terms.map(t => ({ t, att: byTerm.get(t.id), parts: allParts.filter(p => p.comp.date >= t.start && p.comp.date <= t.end).length, reps: new Set(allParts.filter(p => p.comp.date >= t.start && p.comp.date <= t.end).map(p => p.st.id)).size, past: t.start <= todayISO() }));
  const years = db.academicYears.map(y => ({ y, att: attStats(allItems.filter(it => it.s.yearId === y.id)), parts: allParts.filter(p => p.comp.yearId === y.id).length, enrolled: new Set(db.enrolments.filter(e => get.club(e.clubId).yearId === y.id && e.status !== 'withdrawn').map(e => e.studentId)).size }));
  const avgClubs = inClub.size ? (enr.length / inClub.size).toFixed(1) : '—';

  const html = `
    <div class="stats">
      ${statCard({ label: 'Students in at least one club', value: `${inClub.size}`, sub: `${fmtPct(studs.length ? (inClub.size / studs.length) * 100 : null)} of ${studs.length} students`, iconName: 'users' })}
      ${statCard({ label: 'Average clubs per participant', value: avgClubs, iconName: 'layers', tone: 'gold' })}
      ${statCard({ label: 'Official attendance', value: fmtPct(o.pct), iconName: 'checks', tone: 'ok' })}
      ${statCard({ label: 'Students representing the school', value: reps.size, sub: `${parts.length} participations`, iconName: 'flag', tone: 'info' })}
      ${statCard({ label: 'Not participating', value: studs.length - inClub.size, sub: 'engagement opportunity', iconName: 'alert', tone: 'warn' })}
    </div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>Most popular sports</h3><small>students enrolled</small></div>${hBarChart({ items: popular.map(([id, s]) => ({ label: get.sport(id).name, value: s.size, color: get.sport(id).color })) })}</div>
      <div class="card"><div class="card-head"><h3>Participation by school section</h3></div>
        <table class="simple-table"><thead><tr><th>Section</th><th class="num">Students</th><th class="num">In a club</th><th class="num">%</th><th class="num">Represented school</th><th class="num">%</th></tr></thead><tbody>
        ${sections.map(x => `<tr><td>${x.sec} School</td><td class="num">${x.total}</td><td class="num">${x.club}</td><td class="num">${fmtPct(x.total ? x.club / x.total * 100 : null)}</td><td class="num">${x.rep}</td><td class="num">${fmtPct(x.total ? x.rep / x.total * 100 : null)}</td></tr>`).join('')}</tbody></table>
        <div class="mt">${donutChart({ items: sections.map((x, i) => ({ label: `${x.sec} — in clubs`, value: x.club, color: i ? '#0b2545' : '#c9a227' })), center: String(inClub.size), centerSub: 'participants' })}</div></div>
      <div class="card"><div class="card-head"><h3>Engagement & representation by year group</h3></div>
        ${barChart({ labels: byGrade.map(x => `Y${x.g}`), series: [{ name: '% in a club', color: '#0b2545', values: byGrade.map(x => x.total ? x.club / x.total * 100 : null) }, { name: '% represented school', color: '#c9a227', values: byGrade.map(x => x.total ? x.rep / x.total * 100 : null) }], unit: '%', max: 100 })}</div>
      <div class="card"><div class="card-head"><h3>Term comparison</h3><small>attendance & competition participations</small></div>
        ${lineChart({ labels: cmp.filter(x => x.past).map(x => `${get.year(x.t.yearId).name.slice(2, 7)} T${x.t.n}`), series: [{ name: 'Attendance %', color: '#0b2545', values: cmp.filter(x => x.past).map(x => x.att?.pct ?? null) }], unit: '%', max: 100, threshold: db.settings.threshold, height: 200 })}
        <table class="simple-table mt"><thead><tr><th>Term</th><th class="num">Attendance</th><th class="num">Participations</th><th class="num">Students representing</th></tr></thead><tbody>${cmp.map(x => `<tr><td>${esc(termName(x.t.id))}</td><td class="num">${fmtPct(x.att?.pct)}</td><td class="num">${x.parts}</td><td class="num">${x.reps}</td></tr>`).join('')}</tbody></table></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>Annual comparison</h3></div>
      <table class="simple-table"><thead><tr><th>Academic year</th><th class="num">Students enrolled</th><th class="num">Attendance</th><th class="num">Unexcused absences</th><th class="num">Competition participations</th></tr></thead><tbody>${years.map(x => `<tr><td>${esc(x.y.name)}</td><td class="num">${x.enrolled}</td><td class="num">${fmtPct(x.att.pct)}</td><td class="num">${x.att.unexcused}</td><td class="num">${x.parts}</td></tr>`).join('')}</tbody></table></div>`;
  const rows = [['Section', 'Metric', 'Value'],
    ['Overall', 'Students', studs.length], ['Overall', 'Students in at least one club', inClub.size], ['Overall', 'Official attendance %', o.pct?.toFixed(1)], ['Overall', 'Students representing school', reps.size], ['Overall', 'Competition participations', parts.length],
    ...popular.map(([id, s]) => ['Popular sports', get.sport(id).name, s.size]),
    ...byGrade.flatMap(x => [[`Year ${x.g}`, 'Students', x.total], [`Year ${x.g}`, 'In a club', x.club], [`Year ${x.g}`, 'Represented school', x.rep]]),
    ...sections.flatMap(x => [[`${x.sec} School`, 'In a club', x.club], [`${x.sec} School`, 'Represented school', x.rep]]),
    ...cmp.flatMap(x => [[termName(x.t.id), 'Attendance %', x.att?.pct?.toFixed(1) ?? ''], [termName(x.t.id), 'Participations', x.parts]]),
    ...years.flatMap(x => [[x.y.name, 'Enrolled', x.enrolled], [x.y.name, 'Attendance %', x.att.pct?.toFixed(1) ?? ''], [x.y.name, 'Participations', x.parts]])];
  return { html, rows, title: 'School sports report' };
}

/* ---------- students ---------- */
function students(f) {
  const items = attItems(f);
  const att = statsBy(items, it => it.r.studentId);
  const parts = participations(f);
  const enr = enrolled(f);
  const ids = uniq([...enr.map(x => x.s.id), ...parts.map(p => p.st.id)]).filter(id => !f.studentIds || f.studentIds.has(id));
  const evs = new Map();
  for (const it of evalItems(f)) { if (!evs.has(it.e.studentId)) evs.set(it.e.studentId, []); evs.get(it.e.studentId).push(it); }
  const rows = ids.map(id => {
    const s = get.student(id), st = att.get(id) || attStats([]);
    const p = parts.filter(x => x.st.id === id);
    return { s, clubs: enr.filter(x => x.s.id === id).map(x => x.c.name), st, comps: p.length, sports: uniq(p.map(x => x.comp.sportId)).length, medals: p.filter(x => x.sel.result?.medal).length, ach: db.achievements.filter(a => a.studentId === id).length, ev: evalStats(evs.get(id) || []) };
  }).sort((a, b) => a.s.last.localeCompare(b.s.last));
  const html = `<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Student</th><th>Year</th><th>House</th><th>Clubs</th><th class="num">Sessions attended</th><th class="num">Attendance</th><th class="num">Excused</th><th class="num">Unexcused</th><th class="num">Late</th><th class="num">Competitions</th><th class="num">Sports repr.</th><th class="num">Medals</th><th class="num">Achievements</th><th class="num">Attitude</th><th class="num">Perf.</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td data-label="Student"><a href="#/students/${r.s.id}">${esc(r.s.name)}</a>${isBelow(r.st) ? ' ' + badge('<' + db.settings.threshold + '%', 'bad') : ''}</td><td data-label="Year">${r.s.grade}</td><td data-label="House">${esc(r.s.house)}</td><td data-label="Clubs"><small>${esc(r.clubs.join(', '))}</small></td><td class="num" data-label="Attended">${r.st.attended}</td><td class="num" data-label="Attendance">${pctBadge(r.st.pct)}</td><td class="num" data-label="Excused">${r.st.excused}</td><td class="num" data-label="Unexcused">${r.st.unexcused}</td><td class="num" data-label="Late">${r.st.late}</td><td class="num" data-label="Competitions">${r.comps}</td><td class="num" data-label="Sports">${r.sports}</td><td class="num" data-label="Medals">${r.medals}</td><td class="num" data-label="Achievements">${r.ach}</td><td class="num" data-label="Attitude">${fmtRating(r.ev.attitude)}</td><td class="num" data-label="Performance">${fmtRating(r.ev.performance)}</td></tr>`).join('') || `<tr><td colspan="15">${empty('No students in this period')}</td></tr>`}
    </tbody></table></div><p class="hint mt">For an individual student report, open the student's profile and choose “Report”.</p></div>`;
  return {
    html, title: 'Student participation report',
    rows: [['Student', 'Student ID', 'Year', 'House', 'Clubs', 'Sessions attended', 'Eligible sessions', 'Attendance %', 'Raw %', 'Excused', 'Unexcused', 'Late', 'Competitions', 'Sports represented', 'Medals', 'Achievements', 'Avg attitude (1-5)', 'Avg performance (1-5)', 'Sessions evaluated'],
      ...rows.map(r => [r.s.name, r.s.studentId, r.s.grade, r.s.house, r.clubs.join('; '), r.st.attended, r.st.eligible, r.st.pct?.toFixed(1) ?? '', r.st.rawPct?.toFixed(1) ?? '', r.st.excused, r.st.unexcused, r.st.late, r.comps, r.sports, r.medals, r.ach, r.ev.attitude?.toFixed(2) ?? '', r.ev.performance?.toFixed(2) ?? '', r.ev.n])],
  };
}

/* ---------- clubs ---------- */
function clubs(f) {
  const items = attItems(f);
  const att = statsBy(items, it => it.s.clubId);
  const today = todayISO();
  const list = db.clubs.filter(c => (!f.yearId || c.yearId === f.yearId) && (!f.sportId || c.sportId === f.sportId) && (!f.clubIds || f.clubIds.has(c.id)) && (!f.termId || c.termIds.includes(f.termId)));
  const t = f.termId ? get.term(f.termId) : null;
  const rows = list.map(c => {
    const ss = (idx.sessionsByClub.get(c.id) || []).filter(s => s.date <= today && (!t || (s.date >= t.start && s.date <= t.end)));
    const enr = (idx.enrByClub.get(c.id) || []).filter(e => e.status !== 'withdrawn' && studentOk(f, get.student(e.studentId)));
    return { c, enr: enr.length, st: att.get(c.id) || attStats([]), delivered: ss.filter(s => s.status !== 'cancelled').length, cancelled: ss.filter(s => s.status === 'cancelled').length };
  }).sort((a, b) => (b.st.pct ?? -1) - (a.st.pct ?? -1));
  const html = `<div class="card mb"><div class="card-head"><h3>Average attendance by club</h3></div>${hBarChart({ items: rows.filter(r => r.st.pct !== null).map(r => ({ label: r.c.name, value: r.st.pct, color: get.sport(r.c.sportId).color })), unit: '%', max: 100, threshold: db.settings.threshold })}</div>
    <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Club</th><th>Sport</th><th>Year</th><th class="num">Enrolment</th><th class="num">Capacity</th><th class="num">Sessions delivered</th><th class="num">Cancelled</th><th class="num">Avg attendance</th><th class="num">Unexcused</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td data-label="Club"><a href="#/clubs/${r.c.id}">${esc(r.c.name)}</a></td><td data-label="Sport">${sportChip(r.c.sportId, true)}</td><td data-label="Year">${esc(get.year(r.c.yearId).name)}</td><td class="num" data-label="Enrolment">${r.enr}</td><td class="num" data-label="Capacity">${r.c.capacity}</td><td class="num" data-label="Delivered">${r.delivered}</td><td class="num" data-label="Cancelled">${r.cancelled}</td><td class="num" data-label="Attendance">${pctBadge(r.st.pct)}</td><td class="num" data-label="Unexcused">${r.st.unexcused}</td></tr>`).join('') || `<tr><td colspan="9">${empty('No clubs')}</td></tr>`}</tbody></table></div></div>`;
  return {
    html, title: 'Club report',
    rows: [['Club', 'Sport', 'Academic year', 'Type', 'Enrolment', 'Capacity', 'Sessions delivered', 'Cancelled', 'Average attendance %', 'Excused', 'Unexcused', 'Late'],
      ...rows.map(r => [r.c.name, get.sport(r.c.sportId).name, get.year(r.c.yearId).name, r.c.kind, r.enr, r.c.capacity, r.delivered, r.cancelled, r.st.pct?.toFixed(1) ?? '', r.st.excused, r.st.unexcused, r.st.late])],
  };
}

/* ---------- competitions ---------- */
function competitions(f) {
  const comps = periodComps(f).sort((a, b) => a.date.localeCompare(b.date));
  const parts = participations(f);
  const done = comps.filter(c => c.status === 'completed');
  const bySport = new Map();
  for (const p of parts) bySport.set(p.comp.sportId, (bySport.get(p.comp.sportId) || 0) + 1);
  const pc = c => parts.filter(p => p.comp.id === c.id);
  const html = `
    <div class="stats">
      ${statCard({ label: 'Competitions attended', value: done.length, sub: `${comps.filter(c => c.status === 'cancelled').length} cancelled`, iconName: 'trophy' })}
      ${statCard({ label: 'Participating students', value: new Set(parts.map(p => p.st.id)).size, iconName: 'users', tone: 'info' })}
      ${statCard({ label: 'Total participations', value: parts.length, iconName: 'flag', tone: 'gold' })}
      ${statCard({ label: 'Medals (individual)', value: parts.filter(p => p.sel.result?.medal).length, sub: `${done.filter(c => c.teamResult?.medal).length} team medals`, iconName: 'award', tone: 'navy' })}
    </div>
    <div class="card mb"><div class="card-head"><h3>Representation by sport</h3></div>${barChart({ labels: [...bySport.keys()].map(k => get.sport(k).name), series: [{ name: 'Participations', values: [...bySport.values()] }], colors: [...bySport.keys()].map(k => get.sport(k).color) })}</div>
    <div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Competition</th><th>Sport</th><th>Organiser</th><th>Status</th><th class="num">Participants</th><th>Results</th></tr></thead><tbody>
    ${comps.map(c => `<tr><td data-label="Date" class="nowrap">${fmtDate(c.date, false)}</td><td data-label="Competition"><a href="#/competitions/${c.id}">${esc(c.name)}</a></td><td data-label="Sport">${sportChip(c.sportId, true)}</td><td data-label="Organiser">${esc(c.organiser)}</td><td data-label="Status">${esc(c.status)}</td><td class="num" data-label="Participants">${pc(c).length}</td><td data-label="Results"><small>${resultText(c, pc(c))}</small></td></tr>`).join('') || `<tr><td colspan="7">${empty('No competitions')}</td></tr>`}</tbody></table></div></div>`;
  return {
    html, title: 'Competition report',
    rows: [['Date', 'Competition', 'Sport', 'Organiser', 'Host', 'Status', 'Participants', 'Results'], ...comps.map(c => [c.date, c.name, get.sport(c.sportId).name, c.organiser, c.host, c.status, pc(c).length, resultText(c, pc(c))])],
  };
}
function resultText(c, ps) {
  if (c.teamResult) return `Team ${ordinal(c.teamResult.position)} of ${c.teamResult.outOf}${c.teamResult.medal ? ' (' + c.teamResult.medal + ')' : ''}`;
  const medals = ps.filter(p => p.sel.result?.medal).map(p => `${p.st.name}: ${p.sel.result.medal}`);
  return medals.join('; ');
}
