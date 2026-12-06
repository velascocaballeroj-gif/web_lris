import { db, get, idx, commit, audit, notify, currentYearId, familyUserIds, coachUserIds, adminUserIds } from '../store.js';
import { isAdmin, role, me, myCoach, visibleClubIds, canManageClub, visibleStudentIds } from '../auth.js';
import { ATT, attItems, attStats, statsBy, isBelow, registerState, rosterForSession, incompleteRegisters, RATING } from '../calc.js';
import { ABSENCE_REASONS } from '../seed.js';
import { esc, $, $$, fmtDate, fmtDateTime, todayISO, addDays, fmtPct, uid, DAY_SHORT, parseISO, nowHM, minutes } from '../util.js';
import { icon, badge, pctBadge, tabs, modal, toast, filterBar, bindFilters, DataTable, empty, statCard, avatar, options, confirmDialog, promptDialog, sportChip } from '../ui.js';
import { pageHead, stdFilterFields, scopedFilter, defaultFilters, studentLink, termName , initYear } from './common.js';
import { absenceForm, reviewAbsence } from './absences.js';

const statsState = { ...defaultFilters(), house: '', view: 'students', flag: '' };
let showEval = (() => { try { return localStorage.getItem('lrsh-eval') !== '0'; } catch { return true; } })();

export default function attendance(el, params, query) {
  const tab = params[0] || 'registers';
  if (tab === 'session') return register(el, params[1]);
  const clubIds = visibleClubIds();
  const nInc = incompleteRegisters(clubIds).length;
  const nPend = db.absences.filter(a => a.status === 'pending' && (!clubIds || clubIds.has(a.clubId))).length;
  el.innerHTML = `${pageHead('Attendance', 'Registers, statistics and absence notifications')}
    ${tabs([['registers', 'Registers', nInc || undefined], ['stats', 'Statistics'], ['absences', 'Absence notifications', nPend || undefined]], tab, '#/attendance')}
    <div id="tabBody"></div>`;
  const body = $('#tabBody', el);
  if (tab === 'stats') return statsTab(body, query);
  if (tab === 'absences') return absencesTab(body, query);
  return registersTab(body);
}

/* ---------------- registers list ---------------- */
function registersTab(el) {
  const clubIds = visibleClubIds();
  const today = todayISO();
  const todays = db.sessions.filter(s => s.date === today && (!clubIds || clubIds.has(s.clubId))).sort((a, b) => a.start.localeCompare(b.start));
  const inc = incompleteRegisters(clubIds);
  const recent = db.sessions.filter(s => s.date < today && s.date >= addDays(today, -10) && s.status !== 'cancelled' && (!clubIds || clubIds.has(s.clubId)) && registerState(s) === 'complete').sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)).slice(0, 12);
  const row = (s, btn = true) => {
    const c = get.club(s.clubId), st = registerState(s);
    return `<li><div class="date-tile ${s.date === today ? 'gold' : ''}"><b>${parseISO(s.date).getDate()}</b><small>${DAY_SHORT[(parseISO(s.date).getDay() + 6) % 7]}</small></div>
      <div class="li-main"><b>${esc(c.name)}</b><small>${s.start}–${s.end} · ${esc(get.venue(s.venueId)?.name || '')} · ${esc(c.coachIds.map(id => get.coach(id).name).join(', '))}</small></div>
      ${s.status === 'cancelled' ? badge('Cancelled', 'bad') : st === 'complete' ? badge('Complete', 'ok') : st === 'partial' ? badge('Partial', 'warn') : badge('Not taken', 'bad')}
      ${btn && s.status !== 'cancelled' ? `<a class="btn btn-sm ${st === 'complete' ? '' : 'btn-primary'}" href="#/attendance/session/${s.id}">${st === 'complete' ? 'View' : 'Take register'}</a>` : ''}</li>`;
  };
  el.innerHTML = `
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('clock')} Today — ${fmtDate(today)}</h3></div><ul class="list">${todays.map(s => row(s)).join('') || `<li>${empty('No sessions today')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('alert')} Incomplete registers <span class="badge b-bad">${inc.length}</span></h3>${isAdmin() && inc.length ? `<button class="btn btn-sm" id="remind">${icon('bell')} Send reminders</button>` : ''}</div>
        ${inc.length ? `<p class="hint">Registers not completed after the session started. Coaches receive a reminder after ${db.settings.registerReminderHours} h.</p>` : ''}
        <ul class="list">${inc.slice(0, 15).map(s => row(s)).join('') || `<li>${empty('All registers are complete')}</li>`}</ul></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${icon('checks')} Recently completed</h3></div><ul class="list">${recent.map(s => row(s)).join('') || `<li>${empty('Nothing yet')}</li>`}</ul></div>`;
  $('#remind', el)?.addEventListener('click', () => {
    const byCoach = new Map();
    for (const s of inc) for (const cid of get.club(s.clubId).coachIds) byCoach.set(cid, (byCoach.get(cid) || 0) + 1);
    for (const [cid, n] of byCoach) notify([`u-${cid}`], { type: 'register', title: 'Incomplete attendance registers', body: `You have ${n} register${n === 1 ? '' : 's'} to complete.`, link: '#/attendance' });
    audit('Register reminders sent', 'attendance', '', `${byCoach.size} coach(es)`);
    commit(); toast(`Reminders sent to ${byCoach.size} coach${byCoach.size === 1 ? '' : 'es'}`);
  });
}

/* ---------------- the register ---------------- */
function register(el, sessionId) {
  const s = get.session(sessionId);
  const vis = visibleClubIds();
  if (!s || (vis && !vis.has(s.clubId))) { el.innerHTML = empty('Session not found or not accessible'); return; }
  const c = get.club(s.clubId);
  const sp = get.sport(c.sportId);
  const editable = canManageClub(c);
  const today = todayISO();
  const future = s.date > today || (s.date === today && minutes(s.start) - 30 > minutes(nowHM()));
  const roster = rosterForSession(s).map(get.student).sort((a, b) => a.last.localeCompare(b.last));
  const existing = new Map((idx.attBySession.get(s.id) || []).map(r => [r.studentId, r]));
  const notices = new Map((idx.absBySession.get(s.id) || []).map(a => [a.studentId, a]));
  const draft = new Map();
  const evals = new Map((idx.evalBySession.get(s.id) || []).map(e => [e.studentId, e]));
  for (const st of roster) {
    const r = existing.get(st.id);
    if (r) draft.set(st.id, { status: r.status, reason: r.reason || '', note: r.note || '' });
    else {
      const n = notices.get(st.id);
      if (n && (n.status === 'approved' || db.settings.autoApproveAbsences)) draft.set(st.id, { status: 'E', reason: n.reason, note: n.comment || '' });
      else draft.set(st.id, { status: '', reason: '', note: '' });
    }
  }
  for (const [sid, d] of draft) { const ev = evals.get(sid); d.attitude = ev?.attitude || 0; d.performance = ev?.performance || 0; d.evalNote = ev?.note || ''; }
  const sessions = (idx.sessionsByClub.get(c.id) || []).slice().sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const i = sessions.findIndex(x => x.id === s.id);
  const prev = sessions[i - 1], next = sessions[i + 1];
  const history = db.audit.filter(a => a.entity === 'attendance' && a.entityId === s.id).slice(0, 30);
  const stateNow = registerState(s);

  el.innerHTML = `
    ${pageHead(c.name, `${sportChip(c.sportId)} ${fmtDate(s.date)} · ${s.start}–${s.end} · ${esc(get.venue(s.venueId)?.name || '')}`,
      `${prev ? `<a class="btn btn-sm" href="#/attendance/session/${prev.id}">${icon('left')} Previous</a>` : ''}${next ? `<a class="btn btn-sm" href="#/attendance/session/${next.id}">Next ${icon('right')}</a>` : ''}`,
      `<a href="#/attendance">Attendance</a> › Register`)}
    ${s.status === 'cancelled' ? `<div class="alert bad">${icon('alert')}<div>This session was cancelled${s.note ? ` (${esc(s.note)})` : ''}. Cancelled sessions do not count towards attendance.</div></div>` : ''}
    ${future && s.status !== 'cancelled' ? `<div class="alert">${icon('info')}<div>This session has not started yet. Absence notifications already received are shown below; the register can be completed from 30 minutes before the start.</div></div>` : ''}
    ${!editable ? `<div class="alert warn">${icon('lock')}<div>View only — only the club's coaches and administrators can edit this register.</div></div>` : ''}
    ${s.registerCompletedAt ? `<div class="alert ok">${icon('check')}<div>Register completed ${fmtDateTime(s.registerCompletedAt)} by ${esc(get.user(s.registerBy)?.name || '—')}. Changes are recorded in the audit trail.</div></div>` : ''}
    <div class="reg-head">
      <div class="row between">
        <div class="reg-summary" id="regSum"></div>
        ${editable && !future && s.status !== 'cancelled' ? `<div class="row"><label class="check" style="margin:0" title="Rate attitude and performance (visible to staff only)"><input type="checkbox" id="evalTog" ${showEval ? 'checked' : ''}> Evaluate attitude & performance</label><button class="btn btn-gold" id="allP">${icon('check')} Mark all present</button></div>` : ''}
      </div>
      <div class="legend-keys mt">${Object.entries(ATT).map(([k, v]) => `<span><b style="background:var(--${v.cls === 'ok' ? 'ok' : v.cls === 'warn' ? 'warn' : v.cls === 'info' ? 'info' : v.cls === 'bad' ? 'bad' : 'ink-3'})">${k}</b>${esc(v.label)}</span>`).join('')}</div>
    </div>
    <div class="reg-list" id="regList">${roster.map(st => rowHtml(st, draft.get(st.id), notices.get(st.id), editable && !future && s.status !== 'cancelled', sp.color)).join('') || empty('No students enrolled for this date')}</div>
    ${editable && !future && s.status !== 'cancelled' && roster.length ? `<div class="reg-save"><a class="btn" href="#/attendance">Cancel</a><button class="btn btn-primary btn-lg" id="saveReg">${icon('check')} ${stateNow === 'complete' ? 'Save changes' : 'Save register'}</button></div>` : ''}
    <div class="card mt"><div class="card-head"><h3>${icon('clipboard')} Audit trail</h3><small>Changes made after the register was first saved</small></div>
      ${history.length ? `<table class="simple-table"><thead><tr><th>When</th><th>Who</th><th>Change</th></tr></thead><tbody>${history.map(h => `<tr><td class="nowrap">${fmtDateTime(h.at)}</td><td>${esc(get.user(h.userId)?.name || 'System')}</td><td>${esc(h.details)}</td></tr>`).join('')}</tbody></table>` : empty('No changes recorded')}
    </div>`;

  const summary = () => {
    const counts = { P: 0, L: 0, E: 0, U: 0, N: 0, '': 0 };
    for (const v of draft.values()) counts[v.status]++;
    $('#regSum', el).innerHTML = `${badge(`${counts.P} present`, 'ok')}${badge(`${counts.L} late`, 'warn')}${badge(`${counts.E} excused`, 'info')}${badge(`${counts.U} unexcused`, 'bad')}${counts.N ? badge(`${counts.N} not expected`, 'muted') : ''}${counts[''] ? badge(`${counts['']} not marked`, 'muted') : ''}`;
  };
  summary();
  const list = $('#regList', el);
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-s]');
    if (b) {
      const row = b.closest('[data-st]'), sid = row.dataset.st;
      const d = draft.get(sid);
      d.status = b.dataset.s;
      if (d.status !== 'E' && d.status !== 'U' && d.status !== 'N') { d.reason = ''; }
      row.outerHTML = rowHtml(get.student(sid), d, notices.get(sid), true, sp.color);
      summary();
    }
    const rt = e.target.closest('[data-rate]');
    if (rt) {
      const row = rt.closest('[data-st]'), d = draft.get(row.dataset.st);
      const [k, v] = rt.dataset.rate.split(':');
      d[k] = d[k] === +v ? 0 : +v;
      row.outerHTML = rowHtml(get.student(row.dataset.st), d, notices.get(row.dataset.st), true, sp.color);
      return;
    }
    const ap = e.target.closest('[data-approve]');
    if (ap) {
      const n = db.absences.find(a => a.id === ap.dataset.approve);
      reviewAbsence(n, 'approved', '', false);
      const d = draft.get(n.studentId);
      d.status = 'E'; d.reason = n.reason; d.note = n.comment || '';
      commit(true);
      ap.closest('[data-st]').outerHTML = rowHtml(get.student(n.studentId), d, n, true, sp.color);
      summary();
      toast('Absence approved — remember to save the register');
    }
  });
  list.addEventListener('change', e => {
    const row = e.target.closest('[data-st]');
    if (!row) return;
    const d = draft.get(row.dataset.st);
    if (e.target.name === 'reason') d.reason = e.target.value;
    if (e.target.name === 'note') d.note = e.target.value;
    if (e.target.name === 'evalNote') d.evalNote = e.target.value;
  });
  $('#evalTog', el)?.addEventListener('change', e => {
    showEval = e.target.checked;
    try { localStorage.setItem('lrsh-eval', showEval ? '1' : '0'); } catch { /* ignore */ }
    list.innerHTML = roster.map(st => rowHtml(st, draft.get(st.id), notices.get(st.id), true, sp.color)).join('');
  });
  $('#allP', el)?.addEventListener('click', () => {
    for (const st of roster) {
      const d = draft.get(st.id);
      const n = notices.get(st.id);
      if (n && (n.status === 'approved' || db.settings.autoApproveAbsences)) { d.status = 'E'; d.reason = n.reason; }
      else if (!d.status || d.status === 'U') d.status = 'P';
    }
    list.innerHTML = roster.map(st => rowHtml(st, draft.get(st.id), notices.get(st.id), true, sp.color)).join('');
    summary();
    toast('All marked present — adjust individual students if needed');
  });
  $('#saveReg', el)?.addEventListener('click', () => {
    const missing = [...draft.values()].filter(d => !d.status).length;
    if (missing) { toast(`${missing} student(s) not marked yet.`, 'bad'); return; }
    const wasComplete = !!s.registerCompletedAt;
    const changes = [];
    const unexcused = [];
    for (const st of roster) {
      const d = draft.get(st.id);
      const r = existing.get(st.id);
      if (r) {
        if (r.status !== d.status || (r.reason || '') !== d.reason || (r.note || '') !== d.note) {
          changes.push(`${st.name}: ${ATT[r.status].label} → ${ATT[d.status].label}${d.reason ? ' (' + d.reason + ')' : ''}`);
          Object.assign(r, { status: d.status, reason: d.reason || undefined, note: d.note || undefined, by: me().id, at: new Date().toISOString() });
          if (d.status === 'U') unexcused.push(st.id);
        }
      } else {
        db.attendance.push({ sessionId: s.id, studentId: st.id, status: d.status, ...(d.reason ? { reason: d.reason } : {}), ...(d.note ? { note: d.note } : {}), by: me().id, at: new Date().toISOString() });
        if (d.status === 'U') unexcused.push(st.id);
      }
    }
    // Session evaluations (stored separately, staff only)
    let nEval = 0;
    for (const st of roster) {
      const d = draft.get(st.id), id = `${s.id}:${st.id}`;
      const has = (d.status === 'P' || d.status === 'L') && (d.attitude || d.performance || d.evalNote.trim());
      const i = db.evaluations.findIndex(x => x.id === id);
      if (has) {
        const ev = { id, sessionId: s.id, studentId: st.id, clubId: c.id, date: s.date, attitude: d.attitude || null, performance: d.performance || null, ...(d.evalNote.trim() ? { note: d.evalNote.trim() } : {}), by: me().id, at: new Date().toISOString() };
        const old = i >= 0 ? db.evaluations[i] : null;
        if (!old || old.attitude !== ev.attitude || old.performance !== ev.performance || (old.note || '') !== (ev.note || '')) { if (i >= 0) db.evaluations[i] = ev; else db.evaluations.push(ev); nEval++; }
      } else if (i >= 0) { db.evaluations.splice(i, 1); nEval++; }
    }
    if (nEval) audit('Session evaluations recorded', 'attendance', s.id, `${c.name} ${s.date}: ${nEval} evaluation(s)`);
    if (!wasComplete) { s.registerCompletedAt = new Date().toISOString(); s.registerBy = me().id; audit('Register completed', 'attendance', s.id, `${c.name} ${s.date}: ${roster.length} students`); }
    for (const ch of changes) audit('Attendance changed', 'attendance', s.id, ch);
    for (const sid of unexcused) notify(familyUserIds(sid), { type: 'attendance', title: 'Unexcused absence recorded', body: `${get.student(sid).name} was marked absent from ${c.name} on ${fmtDate(s.date)}. Please contact the coach if this is incorrect.`, link: '#/dashboard' });
    // Attendance alert when a student drops below threshold
    for (const st of roster) {
      const stats = attStats(attItems({ studentId: st.id, yearId: s.yearId }));
      if (isBelow(stats) && draft.get(st.id).status === 'U') notify([...adminUserIds(), ...coachUserIds(c)], { type: 'attendance', title: 'Attendance alert', body: `${st.name} is now at ${fmtPct(stats.pct)} attendance (below ${db.settings.threshold}%).`, link: `#/students/${st.id}` });
    }
    commit();
    toast(wasComplete ? `Register updated (${changes.length} change${changes.length === 1 ? '' : 's'})` : 'Register saved');
  });
}

function rateGroup(k, label, val) {
  return `<span class="rate-l">${label}</span><span class="rate" role="group" aria-label="${label}">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-rate="${k}:${n}" class="${val >= n ? 'on' : ''}" title="${n} — ${RATING[n]}" aria-pressed="${val === n}">${n}</button>`).join('')}</span>`;
}
function rowHtml(st, d, notice, editable, color) {
  const flag = notice && notice.status !== 'rejected';
  const needsReason = d.status === 'E' || d.status === 'U' || d.status === 'N';
  const canEval = d.status === 'P' || d.status === 'L';
  const evalHtml = editable && showEval && canEval
    ? `<div class="reg-eval">${rateGroup('attitude', 'Attitude', d.attitude)}${rateGroup('performance', 'Performance', d.performance)}<input name="evalNote" placeholder="Coach comment (staff only)" value="${esc(d.evalNote)}"></div>`
    : !editable && (d.attitude || d.performance) ? `<div class="reg-extra"><small>Attitude <b>${d.attitude || '—'}</b>/5 · Performance <b>${d.performance || '—'}</b>/5${d.evalNote ? ' · ' + esc(d.evalNote) : ''}</small></div>` : '';
  return `<div class="reg-row ${flag ? 'flag' : ''}" data-st="${st.id}">
    <div class="reg-name">${avatar(st.name, color, 'sm')}<div><b>${esc(st.name)}</b><small>Year ${st.grade} · ${esc(st.house)}</small></div></div>
    ${editable ? `<div class="seg" role="group" aria-label="Attendance for ${esc(st.name)}">${Object.keys(ATT).map(k => `<button type="button" data-s="${k}" class="${d.status === k ? 'on' : ''}" title="${esc(ATT[k].label)}" aria-pressed="${d.status === k}">${k}</button>`).join('')}</div>`
      : `<div>${d.status ? badge(ATT[d.status].label, ATT[d.status].cls) : badge('Not marked', 'muted')}${d.reason ? ` <small>${esc(d.reason)}</small>` : ''}</div>`}
    ${flag ? `<div class="reg-note">${icon('inbox')} Absence notice (${esc(notice.status)}): ${esc(notice.reason)}${notice.comment ? ' — ' + esc(notice.comment) : ''} <small>· ${esc(get.user(notice.submittedBy)?.name || '')}</small>${editable && notice.status === 'pending' ? ` <button class="btn btn-sm" data-approve="${notice.id}">Approve & excuse</button>` : ''}</div>` : ''}
    ${evalHtml}
    ${editable && needsReason ? `<div class="reg-extra"><select name="reason">${options(d.status === 'N' ? ['Not scheduled this week', 'Exam period', 'Injured — exempt', 'Other'] : ABSENCE_REASONS, d.reason, { empty: d.status === 'U' ? 'Reason (optional)' : 'Reason…' })}</select><input name="note" placeholder="Note (optional)" value="${esc(d.note)}"></div>` : ''}
  </div>`;
}

/* ---------------- statistics ---------------- */
function statsTab(el, query) {
  initYear(statsState);
  if (query.view) { statsState.view = query.view; }
  if (query.flag) statsState.flag = query.flag;
  const f = scopedFilter(statsState);
  const items = attItems(f);
  const o = attStats(items);
  const views = [['students', 'By student'], ['clubs', 'By club'], ['teams', 'By team'], ['sports', 'By sport'], ['terms', 'By term'], ['years', 'By academic year']];
  const keyFns = {
    students: it => it.r.studentId, clubs: it => it.s.clubId, teams: it => it.c.kind === 'team' ? it.s.clubId : null,
    sports: it => it.c.sportId, terms: it => it.s.termId, years: it => it.s.yearId,
  };
  const label = {
    students: k => get.student(k)?.name, clubs: k => get.club(k)?.name, teams: k => get.club(k)?.name,
    sports: k => get.sport(k)?.name, terms: k => termName(k), years: k => get.year(k)?.name,
  };
  const groups = statsBy(items, keyFns[statsState.view]);
  let rows = [...groups.entries()].map(([k, s]) => ({ k, s, name: label[statsState.view](k) || k }));
  if (statsState.flag === '1') rows = rows.filter(r => isBelow(r.s));
  const S = db.settings;

  el.innerHTML = `
    ${filterBar(stdFilterFields(statsState, ['yearId', 'termId', 'sportId', 'section', 'grade', 'gender', 'house']), statsState)}
    <div class="stats">
      ${statCard({ label: 'Official attendance', value: fmtPct(o.pct, 1), sub: `${o.attended} / ${o.eligible} eligible sessions`, iconName: 'checks', tone: o.pct >= S.threshold ? 'ok' : 'bad' })}
      ${statCard({ label: 'Raw attendance', value: fmtPct(o.rawPct, 1), sub: 'present + late, all recorded sessions', iconName: 'activity', tone: 'info' })}
      ${statCard({ label: 'Excused absences', value: o.excused, sub: fmtPct(o.excusedPct, 1) + ' of sessions', iconName: 'inbox', tone: 'navy' })}
      ${statCard({ label: 'Unexcused absences', value: o.unexcused, sub: fmtPct(o.unexcusedPct, 1) + ' of sessions', iconName: 'alert', tone: 'bad' })}
      ${statCard({ label: 'Late arrivals', value: o.late, sub: fmtPct(o.latePct, 1) + ' of sessions', iconName: 'clock', tone: 'warn' })}
    </div>
    <div class="alert">${icon('info')}<div><b>How attendance is calculated:</b> Attendance % = sessions attended ÷ eligible scheduled sessions × 100. Cancelled sessions and “Not expected” records never count.
      Late arrivals ${S.lateCountsAsAttended ? 'count as attended' : 'do not count as attended'}; excused absences ${S.excludeExcused ? 'are removed from the eligible total' : 'remain in the eligible total'}.
      ${isAdmin() ? '<a href="#/settings/attendance">Change rules</a>' : ''}</div></div>
    <div class="card">
      <div class="card-head"><div class="btn-group">${views.map(([k, l]) => `<button data-v="${k}" class="${statsState.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label class="check" style="margin:0"><input type="checkbox" id="flagOnly" ${statsState.flag === '1' ? 'checked' : ''}> Only below ${S.threshold}%</label></div>
      <div id="statsTable"></div>
    </div>`;
  bindFilters(el, statsState, () => statsTab(el, {}));
  $$('[data-v]', el).forEach(b => b.onclick = () => { statsState.view = b.dataset.v; statsTab(el, {}); });
  $('#flagOnly', el).onchange = e => { statsState.flag = e.target.checked ? '1' : ''; statsTab(el, {}); };
  const isStudent = statsState.view === 'students';
  new DataTable($('#statsTable', el), {
    rows: rows.sort((a, b) => (a.s.pct ?? 999) - (b.s.pct ?? 999)),
    exportName: `attendance-${statsState.view}`,
    onRow: isStudent ? r => { location.hash = `#/students/${r.k}`; } : statsState.view === 'clubs' || statsState.view === 'teams' ? r => { location.hash = `#/clubs/${r.k}`; } : null,
    columns: [
      { label: views.find(v => v[0] === statsState.view)[1].replace('By ', '').replace(/^./, m => m.toUpperCase()), value: r => r.name, render: r => isStudent ? `<div class="cell-main"><b>${esc(r.name)}</b>${isBelow(r.s) ? badge('Below ' + S.threshold + '%', 'bad') : ''}</div>` : `<b>${esc(r.name)}</b>` },
      ...(isStudent ? [{ label: 'Year', value: r => get.student(r.k).grade }, { label: 'House', value: r => get.student(r.k).house }] : []),
      { label: 'Eligible', cls: 'num', value: r => r.s.eligible },
      { label: 'Attended', cls: 'num', value: r => r.s.attended },
      { label: 'Official %', cls: 'num', value: r => r.s.pct, render: r => pctBadge(r.s.pct) },
      { label: 'Raw %', cls: 'num', value: r => r.s.rawPct, render: r => fmtPct(r.s.rawPct) },
      { label: 'Excused', cls: 'num', value: r => r.s.excused },
      { label: 'Unexcused', cls: 'num', value: r => r.s.unexcused },
      { label: 'Late', cls: 'num', value: r => r.s.late },
    ],
  });
}

/* ---------------- absences (staff) ---------------- */
const absState = { status: 'pending' };
function absencesTab(el) {
  const clubIds = visibleClubIds();
  let list = db.absences.filter(a => !clubIds || clubIds.has(a.clubId));
  const counts = { pending: list.filter(a => a.status === 'pending').length };
  if (absState.status) list = list.filter(a => a.status === absState.status);
  list = list.sort((a, b) => absState.status === 'pending' ? a.date.localeCompare(b.date) : b.submittedAt.localeCompare(a.submittedAt));
  el.innerHTML = `
    <div class="row between mb">
      <div class="btn-group">${[['pending', `Pending (${counts.pending})`], ['approved', 'Approved'], ['rejected', 'Not approved'], ['', 'All']].map(([k, l]) => `<button data-st="${k}" class="${absState.status === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn btn-primary" id="newAbs">${icon('plus')} Record absence notice</button>
    </div>
    ${db.settings.autoApproveAbsences ? `<div class="alert">${icon('info')}<div>Absence notifications are currently <b>automatically approved</b> (school setting).</div></div>` : `<div class="alert">${icon('info')}<div>Notifications from families are not counted as excused until approved by authorised staff.</div></div>`}
    <div class="card"><div id="absTable"></div></div>`;
  $$('[data-st]', el).forEach(b => b.onclick = () => { absState.status = b.dataset.st; absencesTab(el); });
  $('#newAbs', el).onclick = () => absenceForm({ staff: true });
  new DataTable($('#absTable', el), {
    rows: list, exportName: 'absence-notifications', empty: 'No notifications',
    columns: [
      { label: 'Student', value: a => get.student(a.studentId).name, render: a => `<b>${studentLink(a.studentId)}</b><br><small>Year ${get.student(a.studentId).grade}</small>` },
      { label: 'Club', value: a => get.club(a.clubId).name, render: a => `${esc(get.club(a.clubId).name)}` },
      { label: 'Session date', value: a => a.date, render: a => fmtDate(a.date) },
      { label: 'Reason', value: a => a.reason, render: a => `${esc(a.reason)}${a.comment ? `<br><small>${esc(a.comment)}</small>` : ''}` },
      { label: 'Submitted', value: a => a.submittedAt, render: a => `${fmtDateTime(a.submittedAt)}<br><small>by ${esc(get.user(a.submittedBy)?.name || '—')}</small>` },
      { label: 'Status', value: a => a.status, render: a => badge(a.status === 'rejected' ? 'Not approved' : a.status[0].toUpperCase() + a.status.slice(1), a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'bad' : 'warn') + (a.reviewedBy ? `<br><small>${esc(get.user(a.reviewedBy)?.name || '')}</small>` : '') },
      { label: '', csv: false, sort: false, render: a => a.status === 'pending' ? `<div class="row"><button class="btn btn-sm btn-primary" data-ok="${a.id}">Approve</button><button class="btn btn-sm" data-no="${a.id}">Decline</button></div>` : '' },
    ],
  });
  el.onclick = async e => {
    const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]');
    if (ok) { reviewAbsence(db.absences.find(a => a.id === ok.dataset.ok), 'approved'); commit(); toast('Absence approved'); }
    if (no) {
      const note = await promptDialog('Decline absence notification', 'Reason (shared with the family)', { placeholder: 'e.g. Not an authorised reason under school policy' });
      if (note === null) return;
      reviewAbsence(db.absences.find(a => a.id === no.dataset.no), 'rejected', note); commit(); toast('Notification declined');
    }
  };
}
