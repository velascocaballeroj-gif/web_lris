import { db, get, idx, commit, audit, notify, currentYearId, familyUserIds } from '../store.js';
import { isAdmin, role, canSeeStudent, visibleStudentIds, myCoach, me } from '../auth.js';
import { attItems, attStats, statsBy, isBelow, participations, studentSummary, coloursEval, SEL, ATT, representation, evalItems, evalStats, fmtRating, RATING } from '../calc.js';
import { lineChart } from '../charts.js';
import { visibleClubIds } from '../auth.js';
import { monthKey, monthLabel } from '../util.js';
import { esc, $, $$, fmtDate, todayISO, uid, age, fmtPct, DAY_NAMES, ordinal, uniq, byName } from '../util.js';
import { icon, badge, sportChip, pctBadge, modal, toast, options, filterBar, bindFilters, DataTable, empty, statCard, tabs, avatar, printHtml, bar } from '../ui.js';
import { pageHead, yearOptions, sportOptions, gradeOptions, sectionOptions, houseOptions, genderOptions, termName, slotText, coachNames, compStatus } from './common.js';
import { attBadge } from './dashboard.js';

const state = { grade: '', section: '', house: '', gender: '', sportId: '', flag: '', yearId: '' };

export default function students(el, params) {
  if (params[0]) return profile(el, params[0], params[1] || 'overview');
  if (role() === 'student' || role() === 'parent') { location.hash = '#/dashboard'; return; }
  if (!state.yearId) state.yearId = currentYearId();
  const vis = visibleStudentIds();
  const yearId = state.yearId;
  const items = attItems({ yearId });
  const att = statsBy(items, it => it.r.studentId);
  const parts = participations({ yearId });
  const partCount = new Map();
  for (const p of parts) partCount.set(p.st.id, (partCount.get(p.st.id) || 0) + 1);
  const clubsOf = sid => (idx.enrByStudent.get(sid) || []).filter(e => e.status !== 'withdrawn' && get.club(e.clubId)?.yearId === yearId).map(e => get.club(e.clubId));
  let list = db.students.filter(s => !vis || vis.has(s.id));
  if (state.grade) list = list.filter(s => String(s.grade) === state.grade);
  if (state.section) list = list.filter(s => s.section === state.section);
  if (state.house) list = list.filter(s => s.house === state.house);
  if (state.gender) list = list.filter(s => s.gender === state.gender);
  if (state.sportId) list = list.filter(s => clubsOf(s.id).some(c => c.sportId === state.sportId));
  if (state.flag === 'below') list = list.filter(s => att.get(s.id) && isBelow(att.get(s.id)));
  if (state.flag === 'none') list = list.filter(s => !clubsOf(s.id).length);
  if (state.flag === 'reps') list = list.filter(s => partCount.get(s.id));

  el.innerHTML = `
    ${pageHead(isAdmin() ? 'Students' : 'My Students', `${list.length} student${list.length === 1 ? '' : 's'} · sports profiles, attendance and representation`,
      isAdmin() ? `<a class="btn" href="#/settings/data">${icon('upload')} Import CSV</a><button class="btn btn-primary" id="addSt">${icon('plus')} Add student</button>` : '')}
    ${filterBar([
      { key: 'yearId', label: 'Statistics for', options: yearOptions(), all: 'All years' },
      { key: 'grade', label: 'Year group', options: gradeOptions(), all: 'All' },
      { key: 'section', label: 'Section', options: sectionOptions(), all: 'Both' },
      { key: 'house', label: 'House', options: houseOptions(), all: 'All Houses' },
      { key: 'gender', label: 'Gender', options: genderOptions(), all: 'All' },
      { key: 'sportId', label: 'Sport', options: sportOptions(true), all: 'All sports' },
      { key: 'flag', label: 'Show', options: [['below', `Below ${db.settings.threshold}% attendance`], ['reps', 'Represented the school'], ['none', 'Not in any club']], all: 'Everyone' },
    ], state)}
    <div class="card"><div id="stTable"></div></div>`;
  bindFilters(el, state, () => students(el, params));
  $('#addSt', el)?.addEventListener('click', () => studentForm());
  new DataTable($('#stTable', el), {
    rows: list.sort((a, b) => a.last.localeCompare(b.last)), exportName: 'students', pageSize: 30,
    onRow: s => { location.hash = `#/students/${s.id}`; },
    searchText: s => `${s.name} ${s.studentId} ${s.house}`.toLowerCase(),
    columns: [
      { label: 'Student', value: s => s.name, render: s => `<div class="cell-main">${avatar(s.name, s.gender === 'F' ? '#1d4e89' : '#0b2545', 'sm')}<span><b>${esc(s.name)}</b><small>${esc(s.studentId)}</small></span></div>` },
      { label: 'Year', value: s => s.grade, render: s => `Y${s.grade}` },
      { label: 'Section', value: s => s.section },
      { label: 'House', value: s => s.house },
      { label: 'Clubs', cls: 'num', value: s => clubsOf(s.id).length, render: s => { const cs = clubsOf(s.id); return cs.length ? `<span title="${esc(cs.map(c => c.name).join(', '))}">${cs.map(c => `<i class="dot" style="background:${get.sport(c.sportId).color}"></i>`).join('')}${cs.length}</span>` : '<span class="muted">0</span>'; } },
      { label: 'Attendance', cls: 'num', value: s => att.get(s.id)?.pct ?? null, render: s => pctBadge(att.get(s.id)?.pct ?? null) },
      { label: 'Competitions', cls: 'num', value: s => partCount.get(s.id) || 0 },
      { label: 'Status', value: s => s.status, render: s => badge(s.status, s.status === 'Active' ? 'ok' : 'muted') },
    ],
  });
}

/* ---------------- profile ---------------- */
function profile(el, id, tab) {
  const s = get.student(id);
  if (!s || !canSeeStudent(id)) { el.innerHTML = empty('Student not found or not accessible'); return; }
  const staff = role() === 'admin' || role() === 'coach';
  const yearId = currentYearId();
  const sum = studentSummary(id, yearId);
  const showDob = isAdmin() || role() === 'student' || role() === 'parent';
  const parent = idx.parentOf.get(id);
  const back = role() === 'admin' ? '<a href="#/students">Students</a>' : role() === 'coach' ? '<a href="#/students">My Students</a>' : '<a href="#/dashboard">Dashboard</a>';
  el.innerHTML = `
    <div class="crumbs">${back} › Sports profile</div>
    <div class="card mb"><div class="profile-head">
      <span class="avatar lg" style="--ac:var(--navy)">${esc(s.first[0] + s.last[0])}</span>
      <div class="ph-main"><h1>${esc(s.name)}</h1>
        <div class="ph-tags">${badge(`Year ${s.grade}`, 'navy')}${badge(`${s.section} School`, 'muted')}${badge(`${s.house} House`, 'gold')}${badge(s.status, s.status === 'Active' ? 'ok' : 'muted')}${badge(s.boarding, 'muted')}</div>
        <small>Student ID ${esc(s.studentId)} · Academic year ${esc(get.year(yearId).name)}${showDob ? ` · Born ${fmtDate(s.dob, false)} (age ${age(s.dob)})` : ''}${isAdmin() && parent ? ` · Parent: ${esc(parent.name)} (${esc(parent.email)})` : ''}</small>
      </div>
      <div class="page-actions">
        <button class="btn" id="printSt">${icon('printer')} Report</button>
        ${staff ? `<button class="btn" id="addAch">${icon('star')} Add achievement</button>` : ''}
        ${isAdmin() ? `<button class="btn" id="editSt">${icon('edit')} Edit</button><button class="btn btn-primary" id="enrolSt">${icon('plus')} Enrol in club</button>` : ''}
      </div>
    </div></div>
    <div class="stats">
      ${statCard({ label: 'Active sports clubs', value: sum.activeClubs, iconName: 'layers' })}
      ${statCard({ label: 'Training sessions attended', value: sum.sessionsAttended, sub: 'this academic year', iconName: 'checks', tone: 'info' })}
      ${statCard({ label: 'Attendance', value: fmtPct(sum.stats.pct), sub: `raw ${fmtPct(sum.stats.rawPct)} · ${sum.stats.late} late`, iconName: 'activity', tone: sum.stats.pct === null || sum.stats.pct >= db.settings.threshold ? 'ok' : 'bad' })}
      ${statCard({ label: 'Competitions completed', value: sum.competitions, sub: `${sum.competitionsAll} all-time · ${sum.medals} medals`, iconName: 'trophy', tone: 'gold' })}
      ${statCard({ label: 'Different sports represented', value: sum.sportsRepresented, sub: `${sum.sportsRepresentedAll} all-time`, iconName: 'flag', tone: 'navy' })}
    </div>
    ${tabs([['overview', 'Overview'], ['attendance', 'Attendance'], ['competitions', 'Competitions'], ['timeline', 'Timeline'], ...(staff ? [['evaluation', 'Evaluation'], ['recognition', 'Recognition']] : [])], tab, `#/students/${id}`)}
    <div id="ptab"></div>`;
  const body = $('#ptab', el);
  const views = { overview, attendance: attTab, competitions: compTab, timeline, ...(staff ? { recognition, evaluation } : {}) };
  (views[tab] || overview)(body, s);
  $('#printSt', el).onclick = () => printReport(s);
  $('#editSt', el)?.addEventListener('click', () => studentForm(s));
  $('#enrolSt', el)?.addEventListener('click', () => enrolStudent(s));
  $('#addAch', el)?.addEventListener('click', () => achievementForm(s));
}

function overview(el, s) {
  const yearId = currentYearId();
  const enr = (idx.enrByStudent.get(s.id) || []);
  const current = enr.filter(e => get.club(e.clubId)?.yearId === yearId && e.status === 'active');
  const previous = enr.filter(e => !current.includes(e));
  const byClub = statsBy(attItems({ studentId: s.id }), it => it.s.clubId);
  const slots = current.flatMap(e => get.club(e.clubId).slots.map(sl => ({ ...sl, club: get.club(e.clubId) }))).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const ach = db.achievements.filter(a => a.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date));
  const noms = db.nominations.filter(n => n.studentId === s.id && (role() !== 'student' && role() !== 'parent' || n.status === 'approved'));
  el.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>${icon('layers')} Current clubs</h3></div>
      <ul class="list">${current.map(e => { const c = get.club(e.clubId), st = byClub.get(c.id); return `<li><i class="dot" style="background:${get.sport(c.sportId).color}"></i><div class="li-main"><b>${role() === 'admin' || role() === 'coach' ? `<a href="#/clubs/${c.id}">${esc(c.name)}</a>` : esc(c.name)}</b><small>${esc(slotText(c))} · ${esc(coachNames(c.coachIds))}</small></div>${pctBadge(st?.pct ?? null)}</li>`; }).join('') || `<li>${empty('Not enrolled in any club this year')}</li>`}</ul>
      ${previous.length ? `<h4 class="mt">Previous clubs</h4><ul class="list">${previous.map(e => { const c = get.club(e.clubId), st = byClub.get(c.id); return `<li><i class="dot" style="background:${get.sport(c.sportId).color}"></i><div class="li-main"><b>${esc(c.name)}</b><small>${esc(get.year(c.yearId).name)} · ${esc(e.status)}${e.endDate ? ' ' + fmtDate(e.endDate, false) : ''}</small></div>${pctBadge(st?.pct ?? null)}</li>`; }).join('')}</ul>` : ''}
    </div>
    <div class="card"><div class="card-head"><h3>${icon('calendar')} Weekly training timetable</h3></div>
      ${slots.length ? `<table class="simple-table"><tbody>${slots.map(sl => `<tr><td><b>${DAY_NAMES[sl.day - 1]}</b></td><td class="nowrap">${sl.start}–${sl.end}</td><td>${sportChip(sl.club.sportId, true)} ${esc(sl.club.name)}</td><td><small>${esc(get.venue(sl.venue)?.name || '')}</small></td></tr>`).join('')}</tbody></table>` : empty('No weekly training')}
    </div>
    <div class="card"><div class="card-head"><h3>${icon('star')} Sporting achievements</h3></div>
      <ul class="list">${ach.map(a => `<li>${icon('star')}<div class="li-main"><b>${esc(a.title)}</b><small>${fmtDate(a.date, false)}${a.sportId ? ' · ' + esc(get.sport(a.sportId)?.name) : ''}${a.description ? ' · ' + esc(a.description) : ''}</small></div></li>`).join('') || `<li>${empty('No achievements recorded yet')}</li>`}</ul></div>
    <div class="card"><div class="card-head"><h3>${icon('award')} Sports Colours</h3></div>
      <ul class="list">${noms.map(n => `<li>${icon('award')}<div class="li-main"><b>${esc(n.award)} — ${esc(get.year(n.yearId).name)}</b><small>${esc(n.sportIds.map(x => get.sport(x)?.name).join(', '))}</small></div>${badge(n.status === 'approved' ? 'Awarded' : n.status === 'review' ? 'Under review' : n.status === 'rejected' ? 'Not awarded' : 'Nominated', n.status === 'approved' ? 'gold' : n.status === 'rejected' ? 'muted' : 'info')}</li>`).join('') || `<li>${empty('No Sports Colours yet')}</li>`}</ul></div>
  </div>`;
}

function attTab(el, s) {
  const items = attItems({ studentId: s.id });
  const byTerm = statsBy(items, it => it.s.termId);
  const byClub = statsBy(items, it => it.s.clubId);
  const byYear = statsBy(items, it => it.s.yearId);
  const hist = items.sort((a, b) => b.s.date.localeCompare(a.s.date));
  el.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>${icon('calendar')} By academic year & term</h3></div>
      <table class="simple-table"><thead><tr><th>Period</th><th class="num">Eligible</th><th class="num">Attended</th><th class="num">%</th><th class="num">Exc.</th><th class="num">Unexc.</th><th class="num">Late</th></tr></thead><tbody>
      ${[...byYear.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([y, st]) => `<tr style="background:#f8fafd"><td><b>${esc(get.year(y).name)}</b></td>${cells(st)}</tr>${[...byTerm.entries()].filter(([t]) => get.term(t).yearId === y).sort((a, b) => a[0].localeCompare(b[0])).map(([t, ts]) => `<tr><td>&nbsp;&nbsp;${esc(get.term(t).name)}</td>${cells(ts)}</tr>`).join('')}`).join('') || `<tr><td colspan="7">${empty('No attendance records')}</td></tr>`}
      </tbody></table></div>
    <div class="card"><div class="card-head"><h3>${icon('layers')} By club</h3></div>
      <table class="simple-table"><thead><tr><th>Club</th><th class="num">Eligible</th><th class="num">Attended</th><th class="num">%</th><th class="num">Exc.</th><th class="num">Unexc.</th><th class="num">Late</th></tr></thead><tbody>
      ${[...byClub.entries()].map(([c, st]) => `<tr><td>${esc(get.club(c).name)} <small>${esc(get.year(get.club(c).yearId).name)}</small></td>${cells(st)}</tr>`).join('')}</tbody></table></div>
  </div>
  <div class="card mt"><div class="card-head"><h3>${icon('list')} Attendance history</h3><small>Dates and absence reasons</small></div><div id="histT"></div></div>`;
  new DataTable($('#histT', el), {
    rows: hist, exportName: `attendance-${s.name}`, pageSize: 20,
    columns: [
      { label: 'Date', value: it => it.s.date, render: it => fmtDate(it.s.date) },
      { label: 'Club', value: it => it.c.name },
      { label: 'Time', value: it => it.s.start, render: it => `${it.s.start}–${it.s.end}` },
      { label: 'Status', value: it => ATT[it.r.status].label, render: it => attBadge(it.r.status) },
      { label: 'Reason', value: it => it.r.reason || '', render: it => esc(it.r.reason || '') + (it.r.note && role() !== 'parent' && role() !== 'student' ? ` <small>${esc(it.r.note)}</small>` : '') },
    ],
  });
}
const cells = st => `<td class="num">${st.eligible}</td><td class="num">${st.attended}</td><td class="num">${pctBadge(st.pct)}</td><td class="num">${st.excused}</td><td class="num">${st.unexcused}</td><td class="num">${st.late}</td>`;

function compTab(el, s) {
  const staff = role() === 'admin' || role() === 'coach';
  const sels = (idx.selByStudent.get(s.id) || []).map(sel => ({ sel, comp: get.comp(sel.competitionId) })).filter(x => x.comp && (staff || x.sel.status !== 'proposed')).sort((a, b) => b.comp.date.localeCompare(a.comp.date));
  const parts = participations({ studentId: s.id });
  const bySport = new Map(), byTerm = new Map(), byYear = new Map();
  for (const p of parts) {
    bySport.set(p.comp.sportId, (bySport.get(p.comp.sportId) || 0) + 1);
    const t = db.terms.find(t => p.comp.date >= t.start && p.comp.date <= t.end);
    if (t) byTerm.set(t.id, (byTerm.get(t.id) || 0) + 1);
    byYear.set(p.comp.yearId, (byYear.get(p.comp.yearId) || 0) + 1);
  }
  el.innerHTML = `
    <div class="grid g3">
      <div class="card"><div class="card-head"><h3>Per sport</h3></div><ul class="list">${[...bySport.entries()].map(([k, n]) => `<li>${sportChip(k, true)}<span class="grow"></span><b>${n}</b></li>`).join('') || `<li>${empty('None yet')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>Per term</h3></div><ul class="list">${[...byTerm.entries()].sort().map(([k, n]) => `<li><span class="grow">${esc(termName(k))}</span><b>${n}</b></li>`).join('') || `<li>${empty('None yet')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>Per academic year</h3></div><ul class="list">${[...byYear.entries()].sort().map(([k, n]) => `<li><span class="grow">${esc(get.year(k).name)}</span><b>${n}</b></li>`).join('') || `<li>${empty('None yet')}</li>`}<li><span class="grow"><b>Total school representations</b></span><b>${parts.length}</b></li></ul></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${icon('trophy')} Selection & competition history</h3></div><div id="chT"></div>
    <p class="hint">Only events marked “Participated” in a completed competition count as representations. Selections, withdrawals, no-shows and cancelled events are listed for history but not counted.</p></div>`;
  new DataTable($('#chT', el), {
    rows: sels, exportName: `competitions-${s.name}`, empty: 'No competition history',
    columns: [
      { label: 'Date', value: x => x.comp.date, render: x => fmtDate(x.comp.date) },
      { label: 'Competition', value: x => x.comp.name, render: x => `<a href="#/competitions/${x.comp.id}">${esc(x.comp.name)}</a>` },
      { label: 'Sport', value: x => get.sport(x.comp.sportId).name, render: x => sportChip(x.comp.sportId, true) },
      { label: 'Event status', value: x => x.comp.status, render: x => compStatus(x.comp.status) },
      { label: 'Selection', value: x => SEL[x.sel.status].label, render: x => badge(SEL[x.sel.status].label, SEL[x.sel.status].cls) },
      { label: 'Result', value: x => x.sel.result?.position || '', render: x => x.sel.result ? `${x.sel.result.position ? ordinal(x.sel.result.position) : ''} ${esc(x.sel.result.timeScore || '')} ${x.sel.result.medal ? badge(x.sel.result.medal, 'gold') : ''}` : x.comp.teamResult && x.sel.status === 'participated' ? `Team ${ordinal(x.comp.teamResult.position)}` : '' },
    ],
  });
}

function timeline(el, s) {
  const ev = [];
  for (const e of idx.enrByStudent.get(s.id) || []) {
    const c = get.club(e.clubId);
    ev.push({ date: e.startDate, title: `Joined ${c.name}`, sub: get.sport(c.sportId).name, color: get.sport(c.sportId).color, year: c.yearId });
    if (e.status === 'withdrawn' && e.endDate) ev.push({ date: e.endDate, title: `Left ${c.name}`, sub: 'Withdrawn', color: '#94a3b8', year: c.yearId });
  }
  for (const p of participations({ studentId: s.id })) ev.push({ date: p.comp.date, title: p.comp.name, sub: `${get.sport(p.comp.sportId).name}${p.sel.result?.position ? ' · ' + ordinal(p.sel.result.position) : ''}${p.sel.result?.medal ? ' · ' + p.sel.result.medal + ' medal' : ''}${p.comp.teamResult ? ' · team ' + ordinal(p.comp.teamResult.position) : ''}`, color: get.sport(p.comp.sportId).color, gold: !!p.sel.result?.medal, year: p.comp.yearId, icon: '🏆' });
  for (const a of db.achievements.filter(a => a.studentId === s.id && !a.competitionId)) ev.push({ date: a.date, title: a.title, sub: a.description, gold: true, year: db.academicYears.find(y => a.date >= y.start && a.date <= y.end)?.id });
  for (const n of db.nominations.filter(n => n.studentId === s.id && n.status === 'approved')) ev.push({ date: (n.decidedAt || '').slice(0, 10), title: `${n.award} awarded`, sub: 'Sports Colours', gold: true, year: n.yearId });
  ev.sort((a, b) => b.date.localeCompare(a.date));
  let lastYear = null;
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('activity')} Sporting journey</h3></div>${ev.length ? `<ul class="timeline">${ev.map(e => {
    const sep = e.year !== lastYear ? `<li class="year-sep" style="list-style:none">${esc(get.year(e.year)?.name || '')}</li>` : '';
    lastYear = e.year;
    return `${sep}<li class="${e.gold ? 'gold' : ''}" style="--c:${e.color || 'var(--navy)'}"><span class="tl-date">${fmtDate(e.date, false)}</span><b>${e.icon ? e.icon + ' ' : ''}${esc(e.title)}</b><small>${esc(e.sub || '')}</small></li>`;
  }).join('')}</ul>` : empty('No sporting history yet')}</div>`;
}

function recognition(el, s) {
  const ev = coloursEval(s.id, currentYearId());
  const S = db.settings;
  const crit = (ok, label, detail) => `<div class="crit ${ok === null ? 'manual' : ok ? 'ok' : 'no'}">${icon(ok === null ? 'clipboard' : ok ? 'check' : 'x')}<span><b>${esc(label)}</b> — ${detail}</span></div>`;
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('award')} Sports Colours criteria — ${esc(get.year(currentYearId()).name)}</h3><a class="btn btn-sm" href="#/colours">Sports Colours</a></div>
    ${crit(ev.attOk, `Training attendance ≥ ${S.coloursAttendance}%`, `${fmtPct(ev.att.pct)} (${ev.att.attended}/${ev.att.eligible})`)}
    ${crit(ev.repOk, `Representation ≥ ${S.coloursRepresentation}% of confirmed opportunities`, ev.rep.offered ? `${ev.rep.done}/${ev.rep.offered} (${fmtPct(ev.rep.pct)})` : 'no completed opportunities yet')}
    ${crit(ev.yearsOk, `Commitment: ${S.coloursYears} consecutive academic years`, `${ev.years} year(s)`)}
    ${crit(null, 'Sporting performance: consistent', 'assessed by coaches')}
    ${crit(null, 'Sportsmanship: exemplary', 'assessed by coaches')}
    ${crit(ev.specialOk, `Special recognition: ${S.specialSportsMin}+ sports represented`, `${ev.sports.length} sport(s): ${esc(ev.sports.map(x => get.sport(x).name).join(', ') || '—')}`)}
    <p class="hint mt">Measurable criteria are evaluated automatically. Sports Colours are never awarded automatically — a nomination and committee approval are required.</p></div>`;
}

function evaluation(el, s) {
  const v = visibleClubIds();
  const items = evalItems({ studentId: s.id, ...(v ? { clubIds: v } : {}) }).sort((a, b) => b.s.date.localeCompare(a.s.date));
  const yr = evalStats(items.filter(x => x.s.yearId === currentYearId()));
  const last5 = evalStats(items.slice(0, 5));
  const byClub = new Map();
  for (const it of items) { if (!byClub.has(it.c.id)) byClub.set(it.c.id, []); byClub.get(it.c.id).push(it); }
  const months = [...new Set(items.map(x => monthKey(x.s.date)))].sort();
  const series = k => months.map(m => evalStats(items.filter(x => monthKey(x.s.date) === m))[k]);
  const trend = (a, b) => a === null || b === null ? '' : b - a > 0.25 ? ' ▲' : a - b > 0.25 ? ' ▼' : '';
  el.innerHTML = `
    <div class="alert">${icon('lock')}<div>Session evaluations are visible to coaches and the Athletic Director only. Scale: 1 ${RATING[1]} · 2 ${RATING[2]} · 3 ${RATING[3]} · 4 ${RATING[4]} · 5 ${RATING[5]}.</div></div>
    <div class="stats">
      ${statCard({ label: 'Attitude (this year)', value: fmtRating(yr.attitude), sub: `last 5 sessions: ${fmtRating(last5.attitude)}${trend(yr.attitude, last5.attitude)}`, iconName: 'star', tone: 'gold' })}
      ${statCard({ label: 'Performance (this year)', value: fmtRating(yr.performance), sub: `last 5 sessions: ${fmtRating(last5.performance)}${trend(yr.performance, last5.performance)}`, iconName: 'activity', tone: 'navy' })}
      ${statCard({ label: 'Sessions evaluated', value: yr.n, sub: `${items.length} in total`, iconName: 'clipboard', tone: 'info' })}
    </div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('activity')} Evolution by month</h3></div>
        ${lineChart({ labels: months.map(m => monthLabel(m)), series: [{ name: 'Attitude', color: '#c9a227', values: series('attitude') }, { name: 'Performance', color: '#0b2545', values: series('performance') }], min: 1, max: 5, height: 220 })}</div>
      <div class="card"><div class="card-head"><h3>${icon('layers')} By club</h3></div>
        <table class="simple-table"><thead><tr><th>Club</th><th class="num">Sessions</th><th class="num">Attitude</th><th class="num">Performance</th></tr></thead><tbody>
        ${[...byClub.entries()].map(([cid, arr]) => { const st = evalStats(arr); return `<tr><td>${esc(get.club(cid).name)} <small>${esc(get.year(get.club(cid).yearId).name)}</small></td><td class="num">${st.n}</td><td class="num"><span class="score">${fmtRating(st.attitude)}</span></td><td class="num"><span class="score">${fmtRating(st.performance)}</span></td></tr>`; }).join('') || `<tr><td colspan="4">${empty('No evaluations yet')}</td></tr>`}</tbody></table></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${icon('list')} Session history</h3></div><div id="evT"></div></div>`;
  new DataTable($('#evT', el), {
    rows: items, exportName: `evaluations-${s.name}`, pageSize: 15, empty: 'No evaluations recorded yet — coaches rate attitude and performance in the attendance register.',
    columns: [
      { label: 'Date', value: x => x.s.date, render: x => fmtDate(x.s.date) },
      { label: 'Club', value: x => x.c.name },
      { label: 'Attitude', cls: 'num', value: x => x.e.attitude, render: x => x.e.attitude ? `<span class="score" title="${RATING[x.e.attitude]}">${x.e.attitude}</span>` : '—' },
      { label: 'Performance', cls: 'num', value: x => x.e.performance, render: x => x.e.performance ? `<span class="score" title="${RATING[x.e.performance]}">${x.e.performance}</span>` : '—' },
      { label: 'Comment', value: x => x.e.note || '', render: x => esc(x.e.note || '') },
      { label: 'By', value: x => get.user(x.e.by)?.name || '' },
    ],
  });
}

/* ---------------- forms ---------------- */
function studentForm(st = null) {
  const s = st || { first: '', last: '', gender: 'F', dob: '', grade: 7, house: 'Matterhorn', status: 'Active', boarding: 'Day', studentId: '' };
  modal({
    title: st ? `Edit ${st.name}` : 'Add student',
    body: `<form id="sf"><div class="form-grid">
      <label class="field"><span>First name <em>*</em></span><input name="first" required value="${esc(s.first)}"></label>
      <label class="field"><span>Last name <em>*</em></span><input name="last" required value="${esc(s.last)}"></label>
      <label class="field"><span>Student ID <em>*</em></span><input name="studentId" required value="${esc(s.studentId || 'LR' + (3700 + db.students.length))}"></label>
      <label class="field"><span>Date of birth</span><input type="date" name="dob" value="${s.dob}"></label>
      <label class="field"><span>Year group</span><select name="grade">${options(gradeOptions(), String(s.grade))}</select></label>
      <label class="field"><span>Gender</span><select name="gender">${options([['F', 'Female'], ['M', 'Male']], s.gender)}</select></label>
      <label class="field"><span>School Family / House</span><select name="house">${options(houseOptions(), s.house)}</select></label>
      <label class="field"><span>Boarding</span><select name="boarding">${options(['Day', 'Boarding'], s.boarding)}</select></label>
      <label class="field"><span>Status</span><select name="status">${options(['Active', 'Inactive', 'Left'], s.status)}</select></label>
      <label class="field full"><span>Login email (optional — lets the student sign in)</span><input type="email" name="email" value="${esc(get.user('u-' + (st?.id || ''))?.email || '')}"></label>
    </div></form>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', cls: 'btn-primary', onClick: root => {
        const f = $('#sf', root);
        if (!f.reportValidity()) return false;
        const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, String(x).trim()]));
        if (db.students.some(x => x.studentId === v.studentId && x !== st)) { toast('Student ID already exists.', 'bad'); return false; }
        v.grade = +v.grade; v.section = v.grade <= 6 ? 'Junior' : 'Senior'; v.name = `${v.first} ${v.last}`;
        const email = (v.email || '').toLowerCase(); delete v.email;
        if (email && db.users.some(u => (u.email || '').toLowerCase() === email && u.id !== `u-${st?.id}`)) { toast('That email is already used by another account.', 'bad'); return false; }
        if (st) { Object.assign(st, v); let u = get.user(`u-${st.id}`); if (!u) { u = { id: `u-${st.id}`, role: 'student', refId: st.id, active: true }; db.users.push(u); } u.name = st.name; u.email = email; audit('Student updated', 'student', st.id, st.name); }
        else {
          const id = uid('st');
          db.students.push({ id, ...v, joinedYearId: currentYearId(), medicalNote: '' });
          db.users.push({ id: `u-${id}`, name: v.name, email, role: 'student', refId: id, active: true });
          audit('Student created', 'student', id, v.name);
        }
        commit(); toast('Student saved');
      },
    }],
  });
}

function enrolStudent(s) {
  const yearId = currentYearId();
  const mine = new Set((idx.enrByStudent.get(s.id) || []).filter(e => e.status === 'active').map(e => e.clubId));
  const clubs = db.clubs.filter(c => c.yearId === yearId && c.status === 'active' && !mine.has(c.id)).sort(byName);
  modal({
    title: `Enrol ${s.first} in a club`,
    body: `<label class="field"><span>Club</span><select id="ecClub">${clubs.map(c => { const n = (idx.enrByClub.get(c.id) || []).filter(e => e.status === 'active').length; const elig = s.grade >= c.minGrade && s.grade <= c.maxGrade && (!c.gender || c.gender === s.gender); return `<option value="${c.id}">${esc(c.name)} — ${n}/${c.capacity}${elig ? '' : ' (outside eligibility)'}</option>`; }).join('')}</select></label>
      <p class="hint">Clubs where Year ${s.grade} is outside the eligibility range are marked; enrolment is still possible as an exception.</p>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Enrol', cls: 'btn-primary', onClick: root => {
        const c = get.club($('#ecClub', root).value);
        db.enrolments.push({ id: uid('e'), clubId: c.id, studentId: s.id, startDate: [todayISO(), c.startDate].sort().pop(), endDate: null, status: 'active' });
        audit('Student enrolled', 'club', c.id, `${s.name} → ${c.name}`);
        notify(familyUserIds(s.id), { type: 'enrolment', title: 'Club enrolment', body: `${s.name} has been enrolled in ${c.name}.`, link: '#/schedule' });
        commit(); toast('Enrolled');
      },
    }],
  });
}

function achievementForm(s) {
  modal({
    title: `Add achievement — ${s.name}`,
    body: `<form id="af"><label class="field"><span>Title <em>*</em></span><input name="title" required placeholder="e.g. Selected for Valais regional squad"></label>
      <div class="field-row"><label class="field"><span>Date</span><input type="date" name="date" value="${todayISO()}"></label><label class="field"><span>Sport</span><select name="sportId">${options(sportOptions(), '', { empty: '—' })}</select></label></div>
      <label class="field"><span>Description</span><textarea name="description" rows="2"></textarea></label></form>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', cls: 'btn-primary', onClick: root => {
        const f = $('#af', root);
        if (!f.reportValidity()) return false;
        db.achievements.push({ id: uid('ach'), studentId: s.id, date: f.date.value, sportId: f.sportId.value || null, title: f.title.value.trim(), description: f.description.value.trim(), by: me().id });
        audit('Achievement recorded', 'student', s.id, f.title.value);
        commit(); toast('Achievement added');
      },
    }],
  });
}

function printReport(s) {
  const yearId = currentYearId();
  const sum = studentSummary(s.id, yearId);
  const items = attItems({ studentId: s.id, yearId });
  const byClub = statsBy(items, it => it.s.clubId);
  const parts = participations({ studentId: s.id });
  printHtml(`Student sports report — ${s.name}`, `<h1>${esc(s.name)}</h1><p>Year ${s.grade} · ${esc(s.house)} · ${esc(s.studentId)} · ${esc(get.year(yearId).name)}</p>
    <p><b>${sum.activeClubs}</b> active clubs · <b>${sum.sessionsAttended}</b> sessions attended · <b>${fmtPct(sum.stats.pct)}</b> attendance · <b>${sum.competitions}</b> competitions · <b>${sum.sportsRepresented}</b> sports represented</p>
    <h3>Attendance by club</h3><table class="simple-table"><thead><tr><th>Club</th><th class="num">Eligible</th><th class="num">Attended</th><th class="num">%</th><th class="num">Excused</th><th class="num">Unexcused</th><th class="num">Late</th></tr></thead><tbody>${[...byClub.entries()].map(([c, st]) => `<tr><td>${esc(get.club(c).name)}</td><td class="num">${st.eligible}</td><td class="num">${st.attended}</td><td class="num">${fmtPct(st.pct)}</td><td class="num">${st.excused}</td><td class="num">${st.unexcused}</td><td class="num">${st.late}</td></tr>`).join('')}</tbody></table>
    <h3>Competition participation (all years)</h3><table class="simple-table"><thead><tr><th>Date</th><th>Competition</th><th>Sport</th><th>Result</th></tr></thead><tbody>${parts.sort((a, b) => b.comp.date.localeCompare(a.comp.date)).map(p => `<tr><td>${fmtDate(p.comp.date, false)}</td><td>${esc(p.comp.name)}</td><td>${esc(get.sport(p.comp.sportId).name)}</td><td>${p.sel.result?.position ? ordinal(p.sel.result.position) : ''} ${esc(p.sel.result?.timeScore || '')} ${esc(p.sel.result?.medal || '')}</td></tr>`).join('')}</tbody></table>`);
}
