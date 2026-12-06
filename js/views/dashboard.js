import { db, get, idx, currentYearId, currentTerm } from '../store.js';
import { me, role, myCoach, myChildren, myStudent, can, studentMayNotify } from '../auth.js';
import { attItems, attStats, statsBy, isBelow, attendanceTrend, participations, weeklySessions, upcomingComps, incompleteRegisters, nextSessionsFor, studentSummary, registerState, SEL } from '../calc.js';
import { esc, fmtPct, todayISO, fmtDate, monthKey, monthLabel, uniq, relDays, fmtShort, DAY_SHORT, fmtDateTime, addDays, parseISO } from '../util.js';
import { icon, statCard, sportChip, pctBadge, badge, filterBar, bindFilters, avatar, empty, bar } from '../ui.js';
import { barChart, lineChart, hBarChart, donutChart, PALETTE } from '../charts.js';
import { pageHead, stdFilterFields, scopedFilter, defaultFilters, studentLink, clubLink, compListItem, greeting, firstName, compTile, compStatus , initYear } from './common.js';

const state = defaultFilters();

export default function dashboard(el) {
  const r = role();
  if (r === 'admin') return adminDash(el);
  if (r === 'coach') return coachDash(el);
  if (r === 'student') return familyDash(el, [myStudent()]);
  return familyDash(el, myChildren());
}

function adminDash(el) {
  initYear(state);
  const f = scopedFilter(state);
  const today = todayISO();
  const items = attItems(f);
  const overall = attStats(items);
  const yearClubs = db.clubs.filter(c => (!f.yearId || c.yearId === f.yearId) && (!f.sportId || c.sportId === f.sportId));
  const activeClubs = yearClubs.filter(c => c.status === 'active');
  const clubIds = new Set(yearClubs.map(c => c.id));
  const studentOk = s => (!f.section || s.section === f.section) && (!f.grade || String(s.grade) === f.grade) && (!f.gender || s.gender === f.gender);
  const enrolled = new Set(db.enrolments.filter(e => clubIds.has(e.clubId) && e.status !== 'withdrawn' && studentOk(get.student(e.studentId))).map(e => e.studentId));
  const comps = db.competitions.filter(c => (!f.yearId || c.yearId === f.yearId) && (!f.sportId || c.sportId === f.sportId) && (!f.termId || (c.date >= get.term(f.termId).start && c.date <= get.term(f.termId).end)));
  const scheduled = comps.filter(c => ['planned', 'registration', 'confirmed'].includes(c.status));
  const completed = comps.filter(c => c.status === 'completed');
  const parts = participations(f);
  const byStudent = statsBy(items, it => it.r.studentId);
  const below = [...byStudent.entries()].filter(([, s]) => isBelow(s)).sort((a, b) => a[1].pct - b[1].pct);
  const pending = db.absences.filter(a => a.status === 'pending');
  const todaySessions = db.sessions.filter(s => s.date === today && s.status !== 'cancelled');
  const incomplete = incompleteRegisters();
  const term = currentTerm();

  // Charts
  const bySport = statsBy(items, it => it.c.sportId);
  const sportItems = [...bySport.entries()].map(([id, s]) => ({ label: get.sport(id).name, value: s.pct, color: get.sport(id).color, sub: `${s.attended}/${s.eligible} sessions` })).sort((a, b) => b.value - a.value);
  const trend = attendanceTrend(items, 'month');
  const partBySport = new Map();
  for (const e of db.enrolments) {
    if (!clubIds.has(e.clubId) || e.status === 'withdrawn') continue;
    const s = get.student(e.studentId); if (!studentOk(s)) continue;
    const sp = get.club(e.clubId).sportId;
    if (!partBySport.has(sp)) partBySport.set(sp, new Set());
    partBySport.get(sp).add(e.studentId);
  }
  const partSports = [...partBySport.entries()].sort((a, b) => b[1].size - a[1].size);
  const months = [];
  const yr = get.year(f.yearId || currentYearId());
  for (let k = monthKey(yr.start); k <= monthKey(yr.end); k = monthKey(addDays(k + '-28', 5))) months.push(k);
  const partByMonth = months.map(m => parts.filter(p => monthKey(p.comp.date) === m).length);
  const reps = new Map();
  for (const p of parts) { if (!reps.has(p.st.grade)) reps.set(p.st.grade, new Set()); reps.get(p.st.grade).add(p.st.id); }
  const repStudents = new Set(parts.map(p => p.st.id));
  const repBySection = ['Junior', 'Senior'].map((sec, i) => ({ label: `${sec} School`, value: [...repStudents].filter(id => get.student(id).section === sec).length, color: i ? 'var(--navy)' : 'var(--gold)' }));

  el.innerHTML = `
    <div class="hero">
      <div><div class="eyebrow">${esc(greeting())}, ${esc(firstName())}</div><h1>Sports Programme Overview</h1>
      <p>${esc(fmtDate(today))} · ${esc(term?.name || '')} · ${todaySessions.length} training sessions today · ${incomplete.length} registers awaiting completion</p></div>
      <div class="hero-stats">
        <div><b>${fmtPct(overall.pct)}</b><span>Attendance</span></div>
        <div><b>${repStudents.size}</b><span>Students representing</span></div>
        <div><b>${pending.length}</b><span>Pending absences</span></div>
      </div>
    </div>
    ${filterBar(stdFilterFields(state), state)}
    <div class="stats">
      ${statCard({ label: 'Active sports clubs', value: activeClubs.length, sub: `${uniq(activeClubs.map(c => c.sportId)).length} sports`, iconName: 'layers', href: '#/clubs' })}
      ${statCard({ label: 'Students enrolled', value: enrolled.size, sub: `of ${db.students.filter(s => s.status === 'Active').length} students`, iconName: 'users', tone: 'info', href: '#/students' })}
      ${statCard({ label: 'Weekly training sessions', value: weeklySessions(f.yearId || currentYearId(), f.termId || (f.yearId === currentYearId() ? term?.id : '')), sub: 'scheduled per week', iconName: 'calendar', tone: 'gold', href: '#/schedule' })}
      ${statCard({ label: 'Overall attendance', value: fmtPct(overall.pct), sub: `${overall.attended} of ${overall.eligible} eligible sessions`, iconName: 'checks', tone: overall.pct >= state_threshold() ? 'ok' : 'bad', href: '#/attendance/stats' })}
      ${statCard({ label: 'Competitions scheduled', value: scheduled.length, sub: `${comps.filter(c => c.status === 'draft').length} in draft`, iconName: 'flag', tone: 'navy', href: '#/competitions' })}
      ${statCard({ label: 'Competitions completed', value: completed.length, sub: `${comps.filter(c => c.status === 'cancelled').length} cancelled`, iconName: 'trophy', tone: 'gold', href: '#/competitions?status=completed' })}
      ${statCard({ label: 'Competition participations', value: parts.length, sub: `${repStudents.size} different students`, iconName: 'target', tone: 'info', href: '#/reports/competitions' })}
      ${statCard({ label: 'Upcoming competitions', value: upcomingComps(99).filter(c => !f.sportId || c.sportId === f.sportId).length, sub: 'from today', iconName: 'clock', tone: 'navy', href: '#/competitions' })}
      ${statCard({ label: `Below ${db.settings.threshold}% attendance`, value: below.length, sub: 'students flagged', iconName: 'alert', tone: below.length ? 'bad' : 'ok', href: '#/attendance/stats?view=students&flag=1' })}
      ${statCard({ label: 'Pending absence notices', value: pending.length, sub: 'awaiting review', iconName: 'inbox', tone: pending.length ? 'warn' : 'ok', href: '#/attendance/absences' })}
    </div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('checks')} Attendance by sport</h3><a href="#/attendance/stats?view=sports" class="btn btn-sm">Details</a></div>${hBarChart({ items: sportItems, unit: '%', max: 100, threshold: db.settings.threshold })}</div>
      <div class="card"><div class="card-head"><h3>${icon('activity')} Attendance trend</h3><small>Official attendance by month</small></div>
        ${lineChart({ labels: trend.map(([k]) => monthLabel(k)), series: [{ name: 'Attendance', color: '#0b2545', values: trend.map(([, s]) => s.pct) }, { name: 'Unexcused absence', color: '#d23b3b', values: trend.map(([, s]) => s.unexcusedPct) }], unit: '%', max: 100, threshold: db.settings.threshold })}</div>
      <div class="card"><div class="card-head"><h3>${icon('users')} Student participation by sport</h3><small>Students enrolled</small></div>
        ${barChart({ labels: partSports.map(([id]) => get.sport(id).name), series: [{ name: 'Students', values: partSports.map(([, s]) => s.size) }], colors: partSports.map(([id]) => get.sport(id).color) })}</div>
      <div class="card"><div class="card-head"><h3>${icon('trophy')} Competition participation by month</h3><small>Completed participations</small></div>
        ${barChart({ labels: months.map(m => monthLabel(m)), series: [{ name: 'Participations', color: '#c9a227', values: partByMonth }] })}</div>
    </div>
    <div class="grid g3 mt">
      <div class="card"><div class="card-head"><h3>${icon('flag')} Students representing the school</h3></div>
        ${donutChart({ items: repBySection, center: String(repStudents.size), centerSub: 'students' })}
        <div class="mt">${barChart({ labels: [...reps.keys()].sort((a, b) => a - b).map(g => `Y${g}`), series: [{ name: 'Students', color: '#1d4e89', values: [...reps.keys()].sort((a, b) => a - b).map(g => reps.get(g).size) }], height: 170 })}</div></div>
      <div class="card"><div class="card-head"><h3>${icon('clock')} Upcoming competitions</h3><a href="#/competitions" class="btn btn-sm">All</a></div>
        <ul class="list">${upcomingComps(6).map(c => compListItem(c)).join('') || '<li>' + empty('No upcoming competitions') + '</li>'}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('alert')} Attendance below ${db.settings.threshold}%</h3><a href="#/attendance/stats?view=students&flag=1" class="btn btn-sm">All ${below.length}</a></div>
        <ul class="list">${below.slice(0, 7).map(([id, s]) => { const st = get.student(id); return `<li>${avatar(st.name, '#d23b3b', 'sm')}<div class="li-main"><b>${studentLink(id)}</b><small>Year ${st.grade} · ${s.unexcused} unexcused · ${s.excused} excused</small></div>${pctBadge(s.pct)}</li>`; }).join('') || `<li>${empty('No students below the threshold')}</li>`}</ul></div>
    </div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${icon('inbox')} Pending absence notifications</h3><a href="#/attendance/absences" class="btn btn-sm">Review</a></div>
        <ul class="list">${pending.slice(0, 6).map(a => `<li>${avatar(get.student(a.studentId).name, 'var(--navy-3)', 'sm')}<div class="li-main"><b>${studentLink(a.studentId)} — ${esc(get.club(a.clubId).name)}</b><small>${fmtDate(a.date)} · ${esc(a.reason)}${a.comment ? ' · ' + esc(a.comment) : ''}</small></div>${badge('Pending', 'warn')}</li>`).join('') || `<li>${empty('Nothing to review')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('checks')} Registers awaiting completion</h3><a href="#/attendance" class="btn btn-sm">Open</a></div>
        <ul class="list">${incomplete.slice(0, 6).map(s => { const c = get.club(s.clubId); return `<li><div class="date-tile"><b>${parseISO(s.date).getDate()}</b><small>${DAY_SHORT[(parseISO(s.date).getDay() + 6) % 7]}</small></div><div class="li-main"><b>${esc(c.name)}</b><small>${s.start}–${s.end} · ${esc(c.coachIds.map(id => get.coach(id).name).join(', '))}</small></div><a class="btn btn-sm" href="#/attendance/session/${s.id}">Register</a></li>`; }).join('') || `<li>${empty('All registers complete')}</li>`}</ul></div>
    </div>`;
  bindFilters(el, state, () => dashboard(el));
}
function state_threshold() { return db.settings.threshold; }

/* ---------------- coach ---------------- */
function coachDash(el) {
  const coach = myCoach();
  const today = todayISO();
  const yearId = currentYearId();
  const clubs = db.clubs.filter(c => c.yearId === yearId && c.coachIds.includes(coach.id));
  const clubIds = new Set(clubs.map(c => c.id));
  const todays = db.sessions.filter(s => s.date === today && clubIds.has(s.clubId)).sort((a, b) => a.start.localeCompare(b.start));
  const week = db.sessions.filter(s => s.date > today && s.date <= addDays(today, 7) && clubIds.has(s.clubId)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const incomplete = incompleteRegisters(clubIds);
  const items = attItems({ yearId, clubIds });
  const overall = attStats(items);
  const byClub = statsBy(items, it => it.s.clubId);
  const byStudent = statsBy(items, it => it.r.studentId);
  const below = [...byStudent.entries()].filter(([, s]) => isBelow(s)).sort((a, b) => a[1].pct - b[1].pct);
  const myComps = upcomingComps(50).filter(c => c.staffIds.includes(coach.id) || coach.sportIds.includes(c.sportId)).slice(0, 6);
  const pending = db.absences.filter(a => a.status === 'pending' && clubIds.has(a.clubId));
  const students = new Set(db.enrolments.filter(e => clubIds.has(e.clubId) && e.status === 'active').map(e => e.studentId));

  el.innerHTML = `
    <div class="hero">
      <div><div class="eyebrow">${esc(greeting())}, ${esc(firstName())}</div><h1>Coach Dashboard</h1><p>${esc(fmtDate(today))} · ${todays.length} session${todays.length === 1 ? '' : 's'} today · ${incomplete.length} register${incomplete.length === 1 ? '' : 's'} to complete</p></div>
      <div class="hero-stats"><div><b>${clubs.length}</b><span>Clubs</span></div><div><b>${students.size}</b><span>Students</span></div><div><b>${fmtPct(overall.pct)}</b><span>Attendance</span></div></div>
    </div>
    ${incomplete.length ? `<div class="alert warn">${icon('alert')}<div><b>Reminder:</b> ${incomplete.length} attendance register${incomplete.length === 1 ? ' is' : 's are'} still incomplete. Please complete them so attendance statistics stay accurate.</div></div>` : ''}
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('clock')} Today's sessions</h3></div>
        <ul class="list">${todays.map(s => { const c = get.club(s.clubId); const st = registerState(s); return `<li><div class="date-tile gold"><b>${s.start}</b><small>${s.end}</small></div><div class="li-main"><b>${esc(c.name)}</b><small>${esc(get.venue(s.venueId)?.name || '')}${s.note ? ' · ' + esc(s.note) : ''}</small></div>${s.status === 'cancelled' ? badge('Cancelled', 'bad') : `<a class="btn btn-sm ${st === 'complete' ? '' : 'btn-primary'}" href="#/attendance/session/${s.id}">${st === 'complete' ? 'View register' : 'Take register'}</a>`}</li>`; }).join('') || `<li>${empty('No sessions today')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('checks')} Registers to complete</h3></div>
        <ul class="list">${incomplete.slice(0, 6).map(s => `<li><div class="date-tile"><b>${parseISO(s.date).getDate()}</b><small>${fmtShort(s.date).split(' ')[1]}</small></div><div class="li-main"><b>${esc(get.club(s.clubId).name)}</b><small>${fmtDate(s.date)} · ${s.start}–${s.end}</small></div><a class="btn btn-sm btn-primary" href="#/attendance/session/${s.id}">Complete</a></li>`).join('') || `<li>${empty('All registers complete — thank you!')}</li>`}</ul></div>
    </div>
    <div class="grid g3 mt">
      <div class="card"><div class="card-head"><h3>${icon('layers')} My clubs</h3></div>
        ${hBarChart({ items: clubs.map(c => ({ label: c.name, value: byClub.get(c.id)?.pct ?? null, color: get.sport(c.sportId).color })), unit: '%', max: 100, threshold: db.settings.threshold })}</div>
      <div class="card"><div class="card-head"><h3>${icon('trophy')} Upcoming competitions</h3></div><ul class="list">${myComps.map(c => compListItem(c)).join('') || `<li>${empty('None scheduled')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('alert')} Attendance below ${db.settings.threshold}%</h3></div>
        <ul class="list">${below.slice(0, 6).map(([id, s]) => `<li><div class="li-main"><b>${studentLink(id)}</b><small>${s.attended}/${s.eligible} sessions</small></div>${pctBadge(s.pct)}</li>`).join('') || `<li>${empty('No students flagged')}</li>`}</ul></div>
    </div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${icon('inbox')} Absence notifications</h3><a class="btn btn-sm" href="#/attendance/absences">All</a></div>
        <ul class="list">${pending.map(a => `<li><div class="li-main"><b>${studentLink(a.studentId)}</b><small>${esc(get.club(a.clubId).name)} · ${fmtDate(a.date)} · ${esc(a.reason)}</small></div>${badge('Pending', 'warn')}</li>`).join('') || `<li>${empty('No pending notifications')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('calendar')} Next 7 days</h3><a class="btn btn-sm" href="#/schedule">Calendar</a></div>
        <ul class="list">${week.slice(0, 8).map(s => `<li><div class="date-tile"><b>${parseISO(s.date).getDate()}</b><small>${DAY_SHORT[(parseISO(s.date).getDay() + 6) % 7]}</small></div><div class="li-main"><b>${esc(get.club(s.clubId).name)}</b><small>${s.start}–${s.end}</small></div>${s.status === 'cancelled' ? badge('Cancelled', 'bad') : ''}</li>`).join('') || `<li>${empty('Nothing scheduled')}</li>`}</ul></div>
    </div>`;
}

/* ---------------- students & parents ---------------- */
function familyDash(el, kids) {
  const isParent = role() === 'parent';
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const child = kids.find(k => k.id === q.get('child')) || kids[0];
  if (!child) { el.innerHTML = empty('No students linked to this account'); return; }
  const sum = studentSummary(child.id);
  const next = nextSessionsFor(child.id, 7);
  const sels = (idx.selByStudent.get(child.id) || []).map(s => ({ sel: s, comp: get.comp(s.competitionId) })).filter(x => x.comp && x.sel.status !== 'proposed');
  const upcoming = sels.filter(x => x.comp.date >= todayISO() && x.comp.status !== 'cancelled').sort((a, b) => a.comp.date.localeCompare(b.comp.date));
  const recentRecs = attItems({ studentId: child.id }).sort((a, b) => b.s.date.localeCompare(a.s.date)).slice(0, 8);
  const notes = db.notifications.filter(n => n.userId === me().id).slice(0, 5);
  const absences = db.absences.filter(a => a.studentId === child.id && a.date >= addDays(todayISO(), -30)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const canNotify = isParent || studentMayNotify();

  el.innerHTML = `
    ${isParent && kids.length > 1 ? `<div class="btn-group mb">${kids.map(k => `<a href="#/dashboard?child=${k.id}" class="${k.id === child.id ? 'on' : ''}">${esc(k.first)}</a>`).join('')}</div>` : ''}
    <div class="hero">
      <div><div class="eyebrow">${isParent ? 'Family dashboard' : esc(greeting()) + ', ' + esc(child.first)}</div><h1>${isParent ? esc(child.name) : 'My Sports'}</h1><p>Year ${child.grade} · ${esc(child.section)} School · ${esc(child.house)} House</p></div>
      <div class="row">${canNotify ? `<a class="btn btn-gold" href="#/absences?student=${child.id}">${icon('send')} Notify an absence</a>` : ''}<a class="btn" href="#/students/${child.id}">${icon('user')} Full profile</a></div>
    </div>
    <div class="stats">
      ${statCard({ label: 'Active sports clubs', value: sum.activeClubs, iconName: 'layers' })}
      ${statCard({ label: 'Training sessions attended', value: sum.sessionsAttended, sub: 'this academic year', iconName: 'checks', tone: 'info' })}
      ${statCard({ label: 'Attendance', value: fmtPct(sum.stats.pct), sub: `${sum.stats.excused} excused · ${sum.stats.unexcused} unexcused`, iconName: 'activity', tone: sum.stats.pct === null || sum.stats.pct >= db.settings.threshold ? 'ok' : 'bad' })}
      ${statCard({ label: 'Competitions completed', value: sum.competitions, sub: `${sum.competitionsAll} in total`, iconName: 'trophy', tone: 'gold' })}
      ${statCard({ label: 'Sports represented', value: sum.sportsRepresented, sub: 'this year', iconName: 'flag', tone: 'navy' })}
    </div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('calendar')} Training this week</h3><a class="btn btn-sm" href="#/schedule">Timetable</a></div>
        <ul class="list">${next.map(s => { const c = get.club(s.clubId); const ab = db.absences.find(a => a.sessionId === s.id && a.studentId === child.id); return `<li><div class="date-tile"><b>${parseISO(s.date).getDate()}</b><small>${DAY_SHORT[(parseISO(s.date).getDay() + 6) % 7]}</small></div><div class="li-main"><b>${esc(c.name)}</b><small>${s.start}–${s.end} · ${esc(get.venue(s.venueId)?.name || '')}</small></div>${s.status === 'cancelled' ? badge('Cancelled', 'bad') : ab ? badge('Absence ' + ab.status, ab.status === 'approved' ? 'info' : 'warn') : ''}</li>`; }).join('') || `<li>${empty('No training in the next 7 days')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('trophy')} Upcoming competitions</h3></div>
        <ul class="list">${upcoming.map(({ sel, comp }) => `<li>${compTile(comp)}<div class="li-main"><b><a href="#/competitions/${comp.id}">${esc(comp.name)}</a></b><small>${esc(comp.location)} · ${comp.start}${comp.transport?.departureTime ? ' · departs ' + comp.transport.departureTime : ''}</small></div>${badge(SEL[sel.status].label, SEL[sel.status].cls)}</li>`).join('') || `<li>${empty('No upcoming competitions')}</li>`}</ul></div>
    </div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${icon('checks')} Recent attendance</h3></div>
        <table class="simple-table"><tbody>${recentRecs.map(({ r, s, c }) => `<tr><td>${fmtDate(s.date)}</td><td>${esc(c.name)}</td><td>${attBadge(r.status)}</td></tr>`).join('') || `<tr><td>${empty('No attendance recorded yet')}</td></tr>`}</tbody></table></div>
      <div class="card"><div class="card-head"><h3>${icon('bell')} Notifications</h3><a class="btn btn-sm" href="#/notifications">All</a></div>
        <ul class="list">${notes.map(n => `<li><div class="li-main"><b>${esc(n.title)}</b><small>${esc(n.body)} · ${fmtDateTime(n.at)}</small></div></li>`).join('') || `<li>${empty('No notifications')}</li>`}</ul>
        ${absences.length ? `<h4 class="mt">Recent absence notices</h4><ul class="list">${absences.map(a => `<li><div class="li-main"><b>${esc(get.club(a.clubId).name)} — ${fmtDate(a.date)}</b><small>${esc(a.reason)}</small></div>${badge(a.status[0].toUpperCase() + a.status.slice(1), a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'bad' : 'warn')}</li>`).join('')}</ul>` : ''}
      </div>
    </div>`;
}

export function attBadge(st) {
  const m = { P: ['Present', 'ok'], L: ['Late', 'warn'], E: ['Excused', 'info'], U: ['Unexcused', 'bad'], N: ['Not expected', 'muted'] }[st] || ['—', 'muted'];
  return badge(m[0], m[1]);
}
