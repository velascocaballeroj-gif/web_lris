import { db, get, idx, commit, audit, notify, currentYearId, coachUserIds, familyUserIds, adminUserIds } from '../store.js';
import { isAdmin, canManageClub, visibleClubIds, role } from '../auth.js';
import { attItems, attStats, statsBy, attendanceTrend, registerState, rosterForSession, isBelow, evalItems, evalStats, fmtRating } from '../calc.js';
import { esc, $, $$, fmtDate, todayISO, uid, DAY_NAMES, DAY_SHORT, addDays, dow, monthLabel, fmtPct, byName, minutes } from '../util.js';
import { icon, sportChip, badge, pctBadge, bar, modal, toast, formValues, validate, options, filterBar, bindFilters, DataTable, empty, confirmDialog, promptDialog, avatar, printHtml } from '../ui.js';
import { lineChart } from '../charts.js';
import { pageHead, sportOptions, coachOptions, venueOptions, yearOptions, slotText, coachNames, clubStatus, studentLink, myClubs } from './common.js';

const state = { yearId: '', sportId: '', status: 'active', kind: '' };

export default function clubs(el, params) {
  if (params[0]) return clubDetail(el, params[0]);
  if (!state.yearId) state.yearId = currentYearId();
  let list = myClubs(state.yearId);
  if (state.sportId) list = list.filter(c => c.sportId === state.sportId);
  if (state.status) list = list.filter(c => c.status === state.status);
  if (state.kind) list = list.filter(c => c.kind === state.kind);
  list.sort((a, b) => get.sport(a.sportId).name.localeCompare(get.sport(b.sportId).name) || a.name.localeCompare(b.name));
  const stats = statsBy(attItems({ yearId: state.yearId }), it => it.s.clubId);

  el.innerHTML = `
    ${pageHead(isAdmin() ? 'Sports Clubs' : 'My Clubs', `${list.length} club${list.length === 1 ? '' : 's'} · co-curricular clubs and school teams`,
      isAdmin() ? `${rolloverTarget() ? `<button class="btn" id="rollover">${icon('refresh')} Roll over to ${esc(rolloverTarget().name)}</button>` : ''}<button class="btn" id="exportClubs">${icon('download')} Export</button><button class="btn btn-primary" id="newClub">${icon('plus')} New club</button>` : '')}
    ${filterBar([
      { key: 'yearId', label: 'Academic year', options: yearOptions(), all: 'All years' },
      { key: 'sportId', label: 'Sport', options: sportOptions(true), all: 'All sports' },
      { key: 'kind', label: 'Type', options: [['club', 'Club'], ['team', 'School team']], all: 'Clubs & teams' },
      { key: 'status', label: 'Status', options: [['active', 'Active'], ['inactive', 'Inactive'], ['cancelled', 'Cancelled']], all: 'Any status' },
    ], state)}
    <div class="club-grid">${list.map(c => {
      const sp = get.sport(c.sportId);
      const enr = (idx.enrByClub.get(c.id) || []).filter(e => e.status === 'active').length;
      const st = stats.get(c.id);
      return `<a class="club-card" href="#/clubs/${c.id}" style="--c:${sp.color}"><div class="cc-top"></div><div class="cc-body">
        <div class="row between">${sportChip(c.sportId, true)}${c.kind === 'team' ? badge('School team', 'gold') : ''}</div>
        <h3>${esc(c.name)}</h3>
        <div class="cc-meta"><span>${icon('clock')} ${esc(slotText(c))}</span><span>${icon('pin')} ${esc(get.venue(c.venueId)?.name || '')}</span><span>${icon('user')} ${esc(coachNames(c.coachIds))}</span></div>
      </div><div class="cc-foot"><div class="cap"><small>${enr}/${c.capacity} enrolled</small>${bar((enr / c.capacity) * 100, enr >= c.capacity ? 'warn' : 'gold')}</div><div>${c.status === 'active' ? pctBadge(st?.pct ?? null) : clubStatus(c.status)}</div></div></a>`;
    }).join('') || empty('No clubs match these filters')}</div>`;
  bindFilters(el, state, () => clubs(el, params));
  $('#newClub', el)?.addEventListener('click', () => clubForm());
  $('#rollover', el)?.addEventListener('click', rollover);
  $('#exportClubs', el)?.addEventListener('click', () => {
    import('../util.js').then(({ downloadCSV }) => downloadCSV(`clubs-${get.year(state.yearId)?.name || 'all'}.csv`, [
      ['Club', 'Sport', 'Type', 'Coaches', 'Schedule', 'Venue', 'Enrolled', 'Capacity', 'Min year', 'Max year', 'Status', 'Attendance %'],
      ...list.map(c => [c.name, get.sport(c.sportId).name, c.kind, coachNames(c.coachIds), slotText(c), get.venue(c.venueId)?.name, (idx.enrByClub.get(c.id) || []).filter(e => e.status === 'active').length, c.capacity, c.minGrade, c.maxGrade, c.status, stats.get(c.id)?.pct?.toFixed(1) ?? '']),
    ]));
  });
}

/* ---------------- detail ---------------- */
function clubDetail(el, id) {
  const c = get.club(id);
  const vis = visibleClubIds();
  if (!c || (vis && !vis.has(id))) { el.innerHTML = empty('Club not found or not accessible'); return; }
  const sp = get.sport(c.sportId);
  const manage = canManageClub(c);
  const enr = (idx.enrByClub.get(c.id) || []);
  const active = enr.filter(e => e.status === 'active');
  const items = attItems({ clubId: c.id });
  const overall = attStats(items);
  const byStudent = statsBy(items, it => it.r.studentId);
  const trend = attendanceTrend(items, 'month');
  const evByStudent = new Map();
  for (const it of evalItems({ clubId: c.id })) { if (!evByStudent.has(it.e.studentId)) evByStudent.set(it.e.studentId, []); evByStudent.get(it.e.studentId).push(it); }
  const ev = sid => evalStats(evByStudent.get(sid) || []);
  const sessions = (idx.sessionsByClub.get(c.id) || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const today = todayISO();
  const past = sessions.filter(s => s.date <= today).reverse();
  const future = sessions.filter(s => s.date > today);
  const delivered = past.filter(s => s.status !== 'cancelled').length;
  const terms = c.termIds.map(t => get.term(t)?.name).join(', ');
  const minDate = sessions[0]?.date, maxDate = sessions[sessions.length - 1]?.date;

  el.innerHTML = `
    ${pageHead(c.name, `${sportChip(c.sportId)} ${c.kind === 'team' ? badge('School team', 'gold') : badge('Club', 'muted')} ${clubStatus(c.status)}`,
      `<button class="btn" id="printClub">${icon('printer')} Print</button>${isAdmin() ? `<button class="btn" id="editClub">${icon('edit')} Edit</button>` : ''}${manage ? `<button class="btn btn-primary" id="addSession">${icon('plus')} Extra session</button>` : ''}`,
      `<a href="#/clubs">${isAdmin() ? 'Sports Clubs' : 'My Clubs'}</a> › ${esc(get.year(c.yearId).name)}`)}
    <div class="stats">
      <div class="stat"><div class="stat-ico t-navy">${icon('users')}</div><div class="stat-body"><div class="stat-val">${active.length}<small>/${c.capacity}</small></div><div class="stat-lbl">Enrolled students</div></div></div>
      <div class="stat"><div class="stat-ico t-ok">${icon('checks')}</div><div class="stat-body"><div class="stat-val">${fmtPct(overall.pct)}</div><div class="stat-lbl">Average attendance</div><div class="stat-sub">Raw ${fmtPct(overall.rawPct)} · ${overall.late} late</div></div></div>
      <div class="stat"><div class="stat-ico t-gold">${icon('calendar')}</div><div class="stat-body"><div class="stat-val">${delivered}</div><div class="stat-lbl">Sessions delivered</div><div class="stat-sub">${past.filter(s => s.status === 'cancelled').length} cancelled · ${future.length} upcoming</div></div></div>
      <div class="stat"><div class="stat-ico t-bad">${icon('alert')}</div><div class="stat-body"><div class="stat-val">${[...byStudent.values()].filter(isBelow).length}</div><div class="stat-lbl">Below ${db.settings.threshold}%</div></div></div>
    </div>
    <div class="grid g-1-2">
      <div class="card"><div class="card-head"><h3>${icon('info')} Club details</h3></div>
        <p>${esc(c.description || '')}</p>
        <dl class="kv">
          <dt>Sport</dt><dd>${esc(sp.name)}</dd>
          <dt>Coach(es)</dt><dd>${c.coachIds.map(cid => `<a href="#/coaches/${cid}">${esc(get.coach(cid).name)}</a>`).join(', ')}</dd>
          <dt>Weekly sessions</dt><dd>${c.slots.map(s => `${DAY_NAMES[s.day - 1]} ${s.start}–${s.end} <small>(${esc(get.venue(s.venue)?.name)})</small>`).join('<br>')}</dd>
          <dt>Venue</dt><dd>${esc(get.venue(c.venueId)?.name)}</dd>
          <dt>Eligibility</dt><dd>Year ${c.minGrade}–${c.maxGrade}${c.gender ? ` · ${c.gender === 'F' ? 'Girls' : 'Boys'} only` : ''}</dd>
          <dt>Terms</dt><dd>${esc(terms)}</dd>
          <dt>Dates</dt><dd>${fmtDate(c.startDate, false)} – ${fmtDate(c.endDate, false)}</dd>
          <dt>Capacity</dt><dd>${c.capacity}</dd>
        </dl></div>
      <div class="card"><div class="card-head"><h3>${icon('activity')} Attendance trend</h3></div>
        ${lineChart({ labels: trend.map(([k]) => monthLabel(k)), series: [{ name: 'Attendance', color: sp.color, values: trend.map(([, s]) => s.pct) }], unit: '%', max: 100, threshold: db.settings.threshold, height: 220 })}</div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${icon('users')} Roster</h3>${manage ? `<button class="btn btn-sm btn-primary" id="enrol">${icon('plus')} Enrol students</button>` : ''}</div><div id="rosterTable"></div></div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${icon('calendar')} Upcoming sessions</h3></div><div id="futureTable"></div></div>
      <div class="card"><div class="card-head"><h3>${icon('checks')} Past sessions</h3></div><div id="pastTable"></div></div>
    </div>`;

  new DataTable($('#rosterTable', el), {
    rows: enr.slice().sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || get.student(a.studentId).name.localeCompare(get.student(b.studentId).name)),
    exportName: `${c.name}-roster`,
    columns: [
      { label: 'Student', value: e => get.student(e.studentId).name, render: e => `<div class="cell-main">${avatar(get.student(e.studentId).name, sp.color, 'sm')}<span><b>${studentLink(e.studentId)}</b><small>${esc(get.student(e.studentId).studentId)}</small></span></div>` },
      { label: 'Year', value: e => get.student(e.studentId).grade, render: e => 'Y' + get.student(e.studentId).grade },
      { label: 'House', value: e => get.student(e.studentId).house, render: e => esc(get.student(e.studentId).house) },
      { label: 'Enrolled', value: e => e.startDate, render: e => fmtDate(e.startDate, false) + (e.endDate ? ` – ${fmtDate(e.endDate, false)}` : '') },
      { label: 'Status', value: e => e.status, render: e => badge(e.status, e.status === 'active' ? 'ok' : e.status === 'withdrawn' ? 'bad' : 'muted') },
      { label: 'Attendance', cls: 'num', value: e => byStudent.get(e.studentId)?.pct ?? null, render: e => pctBadge(byStudent.get(e.studentId)?.pct ?? null) },
      { label: 'Unexcused', cls: 'num', value: e => byStudent.get(e.studentId)?.unexcused ?? 0 },
      { label: 'Attitude', cls: 'num', value: e => ev(e.studentId).attitude, render: e => `<span class="score">${fmtRating(ev(e.studentId).attitude)}</span>` },
      { label: 'Performance', cls: 'num', value: e => ev(e.studentId).performance, render: e => `<span class="score">${fmtRating(ev(e.studentId).performance)}</span>` },
      ...(manage ? [{ label: '', csv: false, sort: false, render: e => e.status === 'active' ? `<button class="btn btn-sm btn-ghost" data-withdraw="${e.id}">Withdraw</button>` : '' }] : []),
    ],
  });
  const sessCols = (isFuture) => [
    { label: 'Date', value: s => s.date, render: s => `${fmtDate(s.date)}${s.exception ? ' ' + badge('Changed', 'warn') : ''}` },
    { label: 'Time', value: s => s.start, render: s => `${s.start}–${s.end}` },
    { label: 'Status', value: s => s.status, render: s => s.status === 'cancelled' ? badge('Cancelled', 'bad') + (s.note ? ` <small>${esc(s.note)}</small>` : '') : isFuture ? badge('Scheduled', 'info') : regBadge(s) },
    ...(!isFuture ? [{ label: 'Att.', cls: 'num', value: s => attStats(attItems({ sessionId: s.id })).pct, render: s => s.status === 'cancelled' ? '' : pctBadge(attStats(attItems({ sessionId: s.id })).pct) }] : []),
    { label: '', csv: false, sort: false, render: s => `${!isFuture && s.status !== 'cancelled' ? `<a class="btn btn-sm" href="#/attendance/session/${s.id}">Register</a>` : ''}${manage && s.status !== 'cancelled' ? `<button class="btn btn-sm btn-ghost" data-sess="${s.id}">Change</button>` : ''}${manage && s.status === 'cancelled' ? `<button class="btn btn-sm btn-ghost" data-restore="${s.id}">Restore</button>` : ''}` },
  ];
  new DataTable($('#futureTable', el), { rows: future, columns: sessCols(true), pageSize: 8, search: false, empty: 'No upcoming sessions' });
  new DataTable($('#pastTable', el), { rows: past, columns: sessCols(false), pageSize: 8, search: false, empty: 'No sessions yet' });

  el.addEventListener('click', async e => {
    const w = e.target.closest('[data-withdraw]');
    if (w) {
      const en = db.enrolments.find(x => x.id === w.dataset.withdraw);
      if (await confirmDialog('Withdraw student', `Withdraw ${get.student(en.studentId).name} from ${c.name}? Their history is kept.`, 'Withdraw', true)) {
        en.status = 'withdrawn'; en.endDate = todayISO();
        audit('Student withdrawn from club', 'enrolment', en.id, `${get.student(en.studentId).name} — ${c.name}`);
        commit(); toast('Student withdrawn');
      }
    }
    const s = e.target.closest('[data-sess]');
    if (s) sessionChange(get.session(s.dataset.sess));
    const r = e.target.closest('[data-restore]');
    if (r) { const ss = get.session(r.dataset.restore); ss.status = 'scheduled'; ss.note = 'Restored'; audit('Session restored', 'session', ss.id, `${c.name} ${ss.date}`); commit(); toast('Session restored'); }
  });
  $('#enrol', el)?.addEventListener('click', () => enrolForm(c));
  $('#editClub', el)?.addEventListener('click', () => clubForm(c));
  $('#addSession', el)?.addEventListener('click', () => extraSession(c));
  $('#printClub', el).addEventListener('click', () => printHtml(`${c.name} — club report`, `<h1>${esc(c.name)}</h1><p>${esc(sp.name)} · ${esc(coachNames(c.coachIds))} · ${esc(slotText(c))}</p>
    <p>Enrolled: ${active.length}/${c.capacity} · Average attendance: ${fmtPct(overall.pct)} · Sessions delivered: ${delivered}</p>
    <table class="simple-table"><thead><tr><th>Student</th><th>Year</th><th>Status</th><th class="num">Attendance</th><th class="num">Excused</th><th class="num">Unexcused</th><th class="num">Late</th></tr></thead><tbody>
    ${enr.map(e => { const s = get.student(e.studentId), st = byStudent.get(e.studentId); return `<tr><td>${esc(s.name)}</td><td>${s.grade}</td><td>${e.status}</td><td class="num">${fmtPct(st?.pct)}</td><td class="num">${st?.excused ?? 0}</td><td class="num">${st?.unexcused ?? 0}</td><td class="num">${st?.late ?? 0}</td></tr>`; }).join('')}</tbody></table>`));
}

function regBadge(s) {
  const st = registerState(s);
  return st === 'complete' ? badge('Complete', 'ok') : st === 'partial' ? badge('Partial', 'warn') : badge('Not taken', 'bad');
}

/* ---------------- forms ---------------- */
export function clubForm(club = null) {
  const c = club || { name: '', sportId: '', kind: 'club', coachIds: [], minGrade: 3, maxGrade: 13, capacity: 16, venueId: '', slots: [{ day: 1, start: '16:00', end: '17:30' }], termIds: db.terms.filter(t => t.yearId === currentYearId()).map(t => t.id), startDate: '', endDate: '', gender: '', description: '', status: 'active', yearId: currentYearId() };
  const yearTerms = db.terms.filter(t => t.yearId === c.yearId);
  const slotRow = (s, i) => `<div class="field-row slot" data-i="${i}">
      <label class="field"><span>Day</span><select name="day">${options(DAY_NAMES.map((d, k) => [k + 1, d]), s.day)}</select></label>
      <label class="field"><span>Start</span><input type="time" name="start" value="${s.start}" required></label>
      <label class="field"><span>End</span><input type="time" name="end" value="${s.end}" required></label>
      <label class="field"><span>Venue</span><select name="venue">${options(venueOptions(), s.venue || c.venueId, { empty: 'Club venue' })}</select></label>
      <button type="button" class="btn btn-sm btn-ghost" data-rm-slot style="align-self:center">${icon('trash')}</button></div>`;
  const m = modal({
    title: club ? `Edit ${club.name}` : 'New club', wide: true,
    body: `<form id="clubForm"><div class="form-grid">
      <label class="field full"><span>Club name <em>*</em></span><input name="name" value="${esc(c.name)}" required></label>
      <label class="field"><span>Sport <em>*</em></span><select name="sportId" required>${options(sportOptions(), c.sportId, { empty: 'Select sport…' })}</select></label>
      <label class="field"><span>Type</span><select name="kind">${options([['club', 'Co-curricular club'], ['team', 'School team']], c.kind)}</select></label>
      <label class="field full"><span>Description</span><textarea name="description" rows="2">${esc(c.description)}</textarea></label>
      <label class="field"><span>Coach(es) <em>*</em></span><select name="coachIds" multiple size="4" required>${options(coachOptions(), c.coachIds)}</select><small class="hint">Ctrl/Cmd-click to select several</small></label>
      <label class="field"><span>Main venue <em>*</em></span><select name="venueId" required>${options(venueOptions(), c.venueId, { empty: 'Select venue…' })}</select></label>
      <label class="field"><span>Minimum year group</span><select name="minGrade">${options(Array.from({ length: 11 }, (_, i) => [i + 3, `Year ${i + 3}`]), c.minGrade)}</select></label>
      <label class="field"><span>Maximum year group</span><select name="maxGrade">${options(Array.from({ length: 11 }, (_, i) => [i + 3, `Year ${i + 3}`]), c.maxGrade)}</select></label>
      <label class="field"><span>Maximum capacity</span><input type="number" min="1" name="capacity" value="${c.capacity}"></label>
      <label class="field"><span>Restricted to</span><select name="gender">${options([['', 'Mixed / open'], ['F', 'Girls only'], ['M', 'Boys only']], c.gender || '')}</select></label>
      <label class="field"><span>Start date</span><input type="date" name="startDate" value="${c.startDate}"></label>
      <label class="field"><span>End date</span><input type="date" name="endDate" value="${c.endDate}"></label>
      <div class="field full"><span>Academic terms</span><div class="row">${yearTerms.map(t => `<label class="check"><input type="checkbox" name="termIds" data-multi value="${t.id}" ${c.termIds.includes(t.id) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('')}</div></div>
      <label class="field"><span>Status</span><select name="status">${options([['active', 'Active'], ['inactive', 'Inactive'], ['cancelled', 'Cancelled']], c.status)}</select></label>
    </div>
    <h4>Weekly sessions</h4><div id="slots">${c.slots.map(slotRow).join('')}</div>
    <button type="button" class="btn btn-sm" id="addSlot">${icon('plus')} Add weekly session</button>
    ${club ? `<div class="alert mt">${icon('info')}<div>Schedule changes apply to future sessions. Past sessions and their attendance records are preserved.</div></div>` : ''}
    </form>`,
    actions: [{ label: 'Cancel' }, { label: club ? 'Save changes' : 'Create club', cls: 'btn-primary', onClick: root => saveClub(root, club) }],
    onMount: root => {
      $('#addSlot', root).onclick = () => { $('#slots', root).insertAdjacentHTML('beforeend', slotRow({ day: 1, start: '16:00', end: '17:30' }, $$('.slot', root).length)); };
      $('#slots', root).addEventListener('click', e => { if (e.target.closest('[data-rm-slot]') && $$('.slot', root).length > 1) e.target.closest('.slot').remove(); });
    },
  });
  return m;
}

function saveClub(root, club) {
  const form = $('#clubForm', root);
  if (!validate(form)) return false;
  const slots = $$('.slot', form).map(r => ({ day: +$('[name=day]', r).value, start: $('[name=start]', r).value, end: $('[name=end]', r).value, venue: $('[name=venue]', r).value }));
  if (slots.some(s => minutes(s.end) <= minutes(s.start))) { toast('Session end time must be after start time.', 'bad'); return false; }
  const top = {};
  for (const el of $$('[name]', form)) if (!el.closest('.slot')) {
    if (el.multiple) top[el.name] = [...el.selectedOptions].map(o => o.value);
    else if (el.type === 'checkbox') { (top[el.name] ||= []); if (el.checked) top[el.name].push(el.value); }
    else top[el.name] = el.value.trim();
  }
  if (!top.coachIds?.length) { toast('Assign at least one coach.', 'bad'); return false; }
  if (!top.termIds?.length) { toast('Choose at least one term.', 'bad'); return false; }
  const data = {
    name: top.name, sportId: top.sportId, kind: top.kind, description: top.description, coachIds: top.coachIds, venueId: top.venueId,
    minGrade: +top.minGrade, maxGrade: +top.maxGrade, capacity: +top.capacity || 1, gender: top.gender || null, status: top.status, termIds: top.termIds,
    slots: slots.map(s => ({ ...s, venue: s.venue || top.venueId })),
  };
  const terms = data.termIds.map(get.term).sort((a, b) => a.start.localeCompare(b.start));
  data.startDate = top.startDate || terms[0].start;
  data.endDate = top.endDate || terms[terms.length - 1].end;
  if (club) {
    const before = JSON.stringify({ slots: club.slots, status: club.status, coachIds: club.coachIds });
    Object.assign(club, data);
    regenerateFutureSessions(club);
    audit('Club updated', 'club', club.id, `${club.name}${before !== JSON.stringify({ slots: club.slots, status: club.status, coachIds: club.coachIds }) ? ' (schedule/coach/status changed)' : ''}`);
    const members = (idx.enrByClub.get(club.id) || []).filter(e => e.status === 'active').flatMap(e => familyUserIds(e.studentId));
    if (before !== JSON.stringify({ slots: club.slots, status: club.status, coachIds: club.coachIds })) notify([...members, ...coachUserIds(club)], { type: 'schedule', title: 'Schedule change', body: `${club.name}: ${slotText(club)}${club.status !== 'active' ? ` — club ${club.status}` : ''}`, link: `#/schedule` });
    commit(); toast('Club updated');
  } else {
    const id = uid('club');
    const nc = { id, key: id, yearId: currentYearId(), ...data };
    db.clubs.push(nc);
    regenerateFutureSessions(nc, true);
    audit('Club created', 'club', id, nc.name);
    commit(); toast('Club created');
    location.hash = `#/clubs/${id}`;
  }
}

/** Regenerates future scheduled sessions from the weekly slots, keeping past sessions & records untouched. */
export function regenerateFutureSessions(club, all = false) {
  const today = todayISO();
  const keep = db.sessions.filter(s => s.clubId !== club.id || (!all && (s.date < today || idx.attBySession.get(s.id)?.length || s.extra)));
  const kept = new Set(keep.filter(s => s.clubId === club.id).map(s => s.date + s.start));
  const fresh = [];
  if (club.status === 'active') {
    for (const tId of club.termIds) {
      const t = get.term(tId);
      for (let d = [t.start, club.startDate, all ? '' : today].sort().pop(); d <= t.end && d <= club.endDate; d = addDays(d, 1)) {
        if (db.holidays.some(([a, b]) => d >= a && d <= b)) continue;
        for (const s of club.slots) if (s.day === dow(d) && !kept.has(d + s.start)) fresh.push({ id: uid('s'), clubId: club.id, date: d, start: s.start, end: s.end, venueId: s.venue || club.venueId, termId: tId, yearId: club.yearId, status: 'scheduled' });
      }
    }
  }
  db.sessions = [...keep, ...fresh];
}

function enrolForm(c) {
  const enrolled = new Set((idx.enrByClub.get(c.id) || []).filter(e => e.status === 'active').map(e => e.studentId));
  const free = c.capacity - enrolled.size;
  const cands = db.students.filter(s => s.status === 'Active' && !enrolled.has(s.id) && s.grade >= c.minGrade && s.grade <= c.maxGrade && (!c.gender || s.gender === c.gender)).sort(byName);
  modal({
    title: `Enrol students — ${c.name}`, wide: true,
    body: `<p class="muted">${free > 0 ? `${free} place${free === 1 ? '' : 's'} available.` : 'The club is full — enrolling more will exceed capacity.'} Showing eligible students (Year ${c.minGrade}–${c.maxGrade}).</p>
      <label class="search mb">${icon('search')}<input id="enrSearch" type="search" placeholder="Filter by name"></label>
      <div class="check-grid" id="enrList">${cands.map(s => `<label data-n="${esc(s.name.toLowerCase())}"><input type="checkbox" value="${s.id}"> ${esc(s.name)} <small>Y${s.grade}</small></label>`).join('') || empty('No eligible students')}</div>
      <label class="field mt"><span>Start date</span><input type="date" id="enrDate" value="${[todayISO(), c.startDate].sort().pop()}"></label>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Enrol selected', cls: 'btn-primary', onClick: root => {
        const ids = $$('#enrList input:checked', root).map(i => i.value);
        if (!ids.length) { toast('Select at least one student.', 'bad'); return false; }
        const date = $('#enrDate', root).value || todayISO();
        for (const sid of ids) {
          db.enrolments.push({ id: uid('e'), clubId: c.id, studentId: sid, startDate: date, endDate: null, status: 'active' });
          notify(familyUserIds(sid), { type: 'enrolment', title: 'Club enrolment', body: `${get.student(sid).name} has been enrolled in ${c.name} (${slotText(c)}).`, link: '#/schedule' });
        }
        audit('Students enrolled', 'club', c.id, `${ids.length} student(s) → ${c.name}`);
        commit(); toast(`${ids.length} student(s) enrolled`);
      },
    }],
    onMount: root => { $('#enrSearch', root).addEventListener('input', e => { const q = e.target.value.toLowerCase(); $$('#enrList label', root).forEach(l => l.style.display = l.dataset.n.includes(q) ? '' : 'none'); }); },
  });
}

export function sessionChange(s) {
  const c = get.club(s.clubId);
  modal({
    title: `Change session — ${fmtDate(s.date)}`,
    body: `<p class="muted">${esc(c.name)} · currently ${s.start}–${s.end} at ${esc(get.venue(s.venueId)?.name)}</p>
      <label class="field"><span>Action</span><select id="scAct"><option value="move">Change time / venue for this date only</option><option value="cancel">Cancel this session</option></select></label>
      <div id="scMove"><div class="field-row"><label class="field"><span>Start</span><input type="time" id="scStart" value="${s.start}"></label><label class="field"><span>End</span><input type="time" id="scEnd" value="${s.end}"></label></div>
      <label class="field"><span>Venue</span><select id="scVenue">${options(venueOptions(), s.venueId)}</select></label></div>
      <label class="field"><span>Reason / note for families</span><input id="scNote" placeholder="e.g. Pitch unavailable due to snow"></label>
      <label class="check"><input type="checkbox" id="scNotify" checked> Notify students, parents and coaches</label>`,
    actions: [{ label: 'Close' }, {
      label: 'Apply', cls: 'btn-primary', onClick: root => {
        const act = $('#scAct', root).value, note = $('#scNote', root).value.trim();
        if (act === 'cancel') { s.status = 'cancelled'; s.note = note || 'Cancelled'; }
        else { s.start = $('#scStart', root).value; s.end = $('#scEnd', root).value; s.venueId = $('#scVenue', root).value; s.exception = true; s.note = note || 'Changed for this date'; }
        audit(act === 'cancel' ? 'Session cancelled' : 'Session rescheduled', 'session', s.id, `${c.name} ${s.date} ${note}`);
        if ($('#scNotify', root).checked) {
          const members = rosterForSession(s).flatMap(familyUserIds);
          notify([...members, ...coachUserIds(c)], { type: act === 'cancel' ? 'cancellation' : 'schedule', title: act === 'cancel' ? 'Training cancelled' : 'Training time changed', body: `${c.name} on ${fmtDate(s.date)}${act === 'cancel' ? ' is cancelled' : ` now ${s.start}–${s.end}`}${note ? ' — ' + note : ''}.`, link: '#/schedule' });
        }
        commit(); toast(act === 'cancel' ? 'Session cancelled' : 'Session updated');
      },
    }],
    onMount: root => { $('#scAct', root).onchange = e => { $('#scMove', root).style.display = e.target.value === 'move' ? '' : 'none'; }; },
  });
}

function extraSession(c) {
  modal({
    title: `Extra session — ${c.name}`,
    body: `<div class="field-row"><label class="field"><span>Date</span><input type="date" id="exDate" value="${todayISO()}" required></label><label class="field"><span>Start</span><input type="time" id="exStart" value="${c.slots[0].start}"></label><label class="field"><span>End</span><input type="time" id="exEnd" value="${c.slots[0].end}"></label></div>
      <label class="field"><span>Venue</span><select id="exVenue">${options(venueOptions(), c.venueId)}</select></label>
      <label class="field"><span>Note</span><input id="exNote" placeholder="e.g. Pre-competition training"></label>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Add session', cls: 'btn-primary', onClick: root => {
        const date = $('#exDate', root).value;
        const term = db.terms.find(t => date >= t.start && date <= t.end && t.yearId === c.yearId);
        if (!term) { toast('Date must fall within a term of this academic year.', 'bad'); return false; }
        const s = { id: uid('s'), clubId: c.id, date, start: $('#exStart', root).value, end: $('#exEnd', root).value, venueId: $('#exVenue', root).value, termId: term.id, yearId: c.yearId, status: 'scheduled', extra: true, exception: true, note: $('#exNote', root).value || 'Extra session' };
        db.sessions.push(s);
        audit('Extra session added', 'session', s.id, `${c.name} ${date}`);
        notify([...(idx.enrByClub.get(c.id) || []).filter(e => e.status === 'active').flatMap(e => familyUserIds(e.studentId)), ...coachUserIds(c)], { type: 'schedule', title: 'Extra training session', body: `${c.name}: ${fmtDate(date)} ${s.start}–${s.end}.`, link: '#/schedule' });
        commit(); toast('Session added');
      },
    }],
  });
}

/* ---------------- year rollover ---------------- */
function rolloverTarget() {
  const ys = [...db.academicYears].sort((a, b) => a.start.localeCompare(b.start));
  const i = ys.findIndex(y => y.id === currentYearId());
  const next = ys[i + 1];
  return next && !db.clubs.some(c => c.yearId === next.id) ? next : null;
}
async function rollover() {
  const target = rolloverTarget();
  if (!target) return;
  const src = db.clubs.filter(c => c.yearId === currentYearId() && c.status === 'active');
  if (!(await confirmDialog('Roll over clubs', `Copy ${src.length} active clubs (schedules, coaches, capacity) into ${target.name}? Enrolments are not copied — students enrol for the new year.`, 'Roll over'))) return;
  const tTerms = db.terms.filter(t => t.yearId === target.id);
  for (const c of src) {
    const termIds = c.termIds.map(id => tTerms.find(t => t.n === get.term(id).n)?.id).filter(Boolean);
    if (!termIds.length) continue;
    const terms = termIds.map(get.term);
    const nc = { ...JSON.parse(JSON.stringify(c)), id: uid('club'), yearId: target.id, termIds, startDate: terms[0].start, endDate: terms[terms.length - 1].end };
    db.clubs.push(nc);
    regenerateFutureSessions(nc, true);
  }
  audit('Clubs rolled over', 'club', '', `${src.length} clubs → ${target.name}`);
  commit(); toast(`Clubs copied to ${target.name}`);
}
