import { db, get, idx, commit, audit, resetDB, replaceDB, currentYearId, LIVE } from '../store.js';
import { me, ROLES } from '../auth.js';
import { esc, $, $$, fmtDateTime, fmtDate, uid, download, parseCSV, todayISO, addDays, byName } from '../util.js';
import { icon, badge, sportChip, modal, toast, options, DataTable, empty, tabs, confirmDialog } from '../ui.js';
import { pageHead, yearOptions } from './common.js';

export default function settings(el, params) {
  const tab = params[0] || 'attendance';
  el.innerHTML = `${pageHead('Settings', 'School configuration, users, data management and audit log')}
    ${tabs([['attendance', 'Attendance rules'], ['colours', 'Sports Colours'], ['sports', 'Sports'], ['venues', 'Venues'], ['years', 'Academic years'], ['users', 'Users & permissions'], ['data', 'Data & privacy'], ['audit', 'Audit log']], tab, '#/settings')}
    <div id="sBody"></div>`;
  const body = $('#sBody', el);
  ({ attendance: attendanceTab, colours: coloursTab, sports: sportsTab, venues: venuesTab, years: yearsTab, users: usersTab, data: dataTab, audit: auditTab }[tab] || attendanceTab)(body);
}

function saveSettings(changes, label) {
  const before = {};
  for (const k of Object.keys(changes)) before[k] = db.settings[k];
  Object.assign(db.settings, changes);
  const diff = Object.keys(changes).filter(k => String(before[k]) !== String(changes[k])).map(k => `${k}: ${before[k]} → ${changes[k]}`).join('; ');
  if (diff) audit(`Settings changed (${label})`, 'settings', '', diff);
  commit(); toast('Settings saved');
}

function attendanceTab(el) {
  const S = db.settings;
  el.innerHTML = `<div class="grid g2"><div class="card"><div class="card-head"><h3>${icon('checks')} Attendance calculation</h3></div>
    <form id="af">
      <label class="field"><span>Attendance alert threshold (%)</span><input type="number" min="1" max="100" name="threshold" value="${S.threshold}"></label>
      <label class="check"><input type="checkbox" name="excludeExcused" ${S.excludeExcused ? 'checked' : ''}><span><b>Exclude excused absences from eligible sessions</b><br><small>If ticked, approved/excused absences don't reduce a student's official attendance percentage.</small></span></label>
      <label class="check"><input type="checkbox" name="lateCountsAsAttended" ${S.lateCountsAsAttended ? 'checked' : ''}><span><b>Late arrivals count as attended</b></span></label>
      <hr><h4>Absence notifications</h4>
      <label class="check"><input type="checkbox" name="autoApproveAbsences" ${S.autoApproveAbsences ? 'checked' : ''}><span><b>Automatically approve absence notifications</b><br><small>Off by default: a notification is only counted as excused once approved by staff.</small></span></label>
      <label class="check"><input type="checkbox" name="studentsCanNotify" ${S.studentsCanNotify ? 'checked' : ''}><span><b>Allow students to notify their own absences</b></span></label>
      <label class="field"><span>…from year group</span><select name="studentNotifyMinGrade">${options(Array.from({ length: 11 }, (_, i) => [i + 3, `Year ${i + 3}`]), S.studentNotifyMinGrade)}</select></label>
      <label class="field"><span>Remind coaches about incomplete registers after (hours)</span><input type="number" min="1" name="registerReminderHours" value="${S.registerReminderHours}"></label>
      <hr><h4>Notifications</h4>
      <label class="check"><input type="checkbox" name="emailNotifications" ${S.emailNotifications ? 'checked' : ''}><span><b>Also send email notifications</b><br><small>In this demo, emails are simulated and recorded in the audit log.</small></span></label>
      <label class="field"><span>Current academic year</span><select name="currentYearId">${options(yearOptions(), S.currentYearId)}</select></label>
      <button class="btn btn-primary" type="submit">Save</button>
    </form></div>
    <div class="card"><div class="card-head"><h3>${icon('info')} Formula</h3></div>
      <p><b>Attendance % = (Sessions attended ÷ Eligible scheduled sessions) × 100</b></p>
      <ul><li>Cancelled sessions are never counted.</li><li>“Not expected / not scheduled” records are never counted.</li><li>Excused absences ${S.excludeExcused ? '<b>are removed</b> from' : '<b>remain in</b>'} the eligible total.</li><li>Late arrivals ${S.lateCountsAsAttended ? '<b>count</b>' : '<b>do not count</b>'} as attended.</li><li>Raw attendance (present + late ÷ all recorded sessions) is always shown alongside.</li><li>Students below ${S.threshold}% are flagged (minimum 3 eligible sessions).</li></ul>
    </div></div>`;
  $('#af', el).onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    saveSettings({ threshold: +f.threshold.value, excludeExcused: f.excludeExcused.checked, lateCountsAsAttended: f.lateCountsAsAttended.checked, autoApproveAbsences: f.autoApproveAbsences.checked, studentsCanNotify: f.studentsCanNotify.checked, studentNotifyMinGrade: +f.studentNotifyMinGrade.value, registerReminderHours: +f.registerReminderHours.value, emailNotifications: f.emailNotifications.checked, currentYearId: f.currentYearId.value }, 'attendance');
  };
}

function coloursTab(el) {
  const S = db.settings;
  el.innerHTML = `<div class="card" style="max-width:640px"><div class="card-head"><h3>${icon('award')} Sports Colours criteria</h3></div>
    <form id="cf">
      <label class="field"><span>Minimum training attendance (%)</span><input type="number" min="0" max="100" name="coloursAttendance" value="${S.coloursAttendance}"></label>
      <label class="field"><span>Minimum representation of eligible, confirmed opportunities (%)</span><input type="number" min="0" max="100" name="coloursRepresentation" value="${S.coloursRepresentation}"></label>
      <label class="field"><span>Consecutive academic years of commitment</span><input type="number" min="1" max="7" name="coloursYears" value="${S.coloursYears}"></label>
      <label class="field"><span>Special recognition: minimum number of sports represented</span><input type="number" min="2" max="10" name="specialSportsMin" value="${S.specialSportsMin}"></label>
      <p class="hint">Performance, sportsmanship and commitment are assessed manually by coaches. Awards always require committee approval.</p>
      <button class="btn btn-primary">Save</button></form></div>`;
  $('#cf', el).onsubmit = e => { e.preventDefault(); const f = e.target; saveSettings({ coloursAttendance: +f.coloursAttendance.value, coloursRepresentation: +f.coloursRepresentation.value, coloursYears: +f.coloursYears.value, specialSportsMin: +f.specialSportsMin.value }, 'colours'); };
}

function sportsTab(el) {
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('layers')} Sports</h3><button class="btn btn-primary btn-sm" id="addSport">${icon('plus')} Add sport</button></div><div id="spT"></div></div>`;
  new DataTable($('#spT', el), {
    rows: [...db.sports].sort(byName), search: false, pageSize: 50,
    columns: [
      { label: 'Sport', value: s => s.name, render: s => sportChip(s.id) },
      { label: 'Category', value: s => s.category },
      { label: 'Clubs (current year)', cls: 'num', value: s => db.clubs.filter(c => c.sportId === s.id && c.yearId === currentYearId()).length },
      { label: 'Status', value: s => s.status, render: s => badge(s.status, s.status === 'active' ? 'ok' : 'muted') },
      { label: '', sort: false, render: s => `<button class="btn btn-sm" data-edit="${s.id}">Edit</button> <button class="btn btn-sm btn-ghost" data-tog="${s.id}">${s.status === 'active' ? 'Archive' : 'Re-activate'}</button>` },
    ],
  });
  $('#addSport', el).onclick = () => sportForm();
  el.onclick = async e => {
    const ed = e.target.closest('[data-edit]'); if (ed) sportForm(get.sport(ed.dataset.edit));
    const tg = e.target.closest('[data-tog]');
    if (tg) {
      const s = get.sport(tg.dataset.tog);
      if (s.status === 'active' && !(await confirmDialog('Archive sport', `Archive ${s.name}? Historical records are kept; the sport is hidden from new clubs and competitions.`, 'Archive'))) return;
      s.status = s.status === 'active' ? 'archived' : 'active';
      audit(`Sport ${s.status}`, 'sport', s.id, s.name); commit();
    }
  };
}
function sportForm(s = null) {
  modal({
    title: s ? `Edit ${s.name}` : 'Add sport',
    body: `<form id="sf"><label class="field"><span>Name</span><input name="name" required value="${esc(s?.name || '')}"></label>
      <div class="field-row"><label class="field"><span>Category</span><input name="category" value="${esc(s?.category || '')}" placeholder="e.g. Team, Winter"></label><label class="field"><span>Calendar colour</span><input type="color" name="color" value="${s?.color || '#1d4e89'}"></label></div></form>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', cls: 'btn-primary', onClick: root => {
        const f = $('#sf', root); if (!f.reportValidity()) return false;
        const v = { name: f.name.value.trim(), category: f.category.value.trim(), color: f.color.value };
        if (s) Object.assign(s, v); else db.sports.push({ id: uid('sp'), status: 'active', ...v });
        audit(s ? 'Sport updated' : 'Sport added', 'sport', s?.id || '', v.name); commit(); toast('Saved');
      },
    }],
  });
}

function venuesTab(el) {
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('pin')} Training venues</h3><button class="btn btn-primary btn-sm" id="addV">${icon('plus')} Add venue</button></div><div id="vT"></div></div>`;
  new DataTable($('#vT', el), {
    rows: [...db.venues].sort(byName), search: false, pageSize: 50,
    columns: [
      { label: 'Venue', value: v => v.name, render: v => `<b>${esc(v.name)}</b>` },
      { label: 'Location', value: v => v.location },
      { label: 'Shared / large area', value: v => v.shared ? 'Yes' : 'No', render: v => v.shared ? badge('Shared — no clash checks', 'muted') : badge('Exclusive', 'info') },
      { label: '', sort: false, render: v => `<button class="btn btn-sm" data-v="${v.id}">Edit</button>` },
    ],
  });
  const form = (v = null) => modal({
    title: v ? 'Edit venue' : 'Add venue',
    body: `<form id="vf"><label class="field"><span>Name</span><input name="name" required value="${esc(v?.name || '')}"></label><label class="field"><span>Location</span><input name="location" value="${esc(v?.location || '')}"></label><label class="check"><input type="checkbox" name="shared" ${v?.shared ? 'checked' : ''}> Large/shared area (several groups can train at once)</label></form>`,
    actions: [{ label: 'Cancel' }, { label: 'Save', cls: 'btn-primary', onClick: root => { const f = $('#vf', root); if (!f.reportValidity()) return false; const d = { name: f.name.value.trim(), location: f.location.value.trim(), shared: f.shared.checked }; if (v) Object.assign(v, d); else db.venues.push({ id: uid('ven'), ...d }); audit('Venue saved', 'venue', v?.id || '', d.name); commit(); } }],
  });
  $('#addV', el).onclick = () => form();
  el.onclick = e => { const b = e.target.closest('[data-v]'); if (b) form(get.venue(b.dataset.v)); };
}

function yearsTab(el) {
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('calendar')} Academic years & terms</h3><button class="btn btn-primary btn-sm" id="addY">${icon('plus')} Add academic year</button></div>
    ${[...db.academicYears].sort((a, b) => b.start.localeCompare(a.start)).map(y => `<h4 class="mt">${esc(y.name)} ${y.id === currentYearId() ? badge('Current', 'gold') : ''}</h4>
      <table class="simple-table"><thead><tr><th>Term</th><th>Start</th><th>End</th></tr></thead><tbody>${db.terms.filter(t => t.yearId === y.id).map(t => `<tr><td>${esc(t.name)}</td><td>${fmtDate(t.start)}</td><td>${fmtDate(t.end)}</td></tr>`).join('')}</tbody></table>`).join('')}
    <h4 class="mt">Holidays (no training)</h4><ul>${db.holidays.map(([a, b]) => `<li>${fmtDate(a)} – ${fmtDate(b)}</li>`).join('')}</ul>
    <p class="hint">Historical years are preserved: records, statistics and Sports Colours history remain available across academic years.</p></div>`;
  $('#addY', el).onclick = () => {
    const last = [...db.academicYears].sort((a, b) => b.start.localeCompare(a.start))[0];
    const y0 = +last.start.slice(0, 4) + 1;
    modal({
      title: 'Add academic year',
      body: `<form id="yf"><label class="field"><span>Name</span><input name="name" value="${y0}–${String(y0 + 1).slice(2)}"></label>
        ${[1, 2, 3].map(n => `<div class="field-row"><label class="field"><span>Term ${n} start</span><input type="date" name="s${n}" required value="${addDays(last.start, 364 * 1 + (n - 1) * 0)}"></label><label class="field"><span>Term ${n} end</span><input type="date" name="e${n}" required></label></div>`).join('')}
        <p class="hint">Clubs can then be rolled over into the new year from the Sports Clubs page.</p></form>`,
      actions: [{ label: 'Cancel' }, {
        label: 'Create', cls: 'btn-primary', onClick: root => {
          const f = $('#yf', root); if (!f.reportValidity()) return false;
          const id = `y${y0}`;
          if (get.year(id)) { toast('Year already exists', 'bad'); return false; }
          db.academicYears.push({ id, name: f.name.value, start: f.s1.value, end: f.e3.value });
          ['Autumn Term', 'Spring Term', 'Summer Term'].forEach((nm, i) => db.terms.push({ id: `${id}-t${i + 1}`, yearId: id, n: i + 1, name: nm, start: f[`s${i + 1}`].value, end: f[`e${i + 1}`].value }));
          audit('Academic year created', 'year', id, f.name.value); commit(); toast('Academic year created');
        },
      }],
    });
  };
}

function usersTab(el) {
  const matrix = [
    ['View all sports, students and statistics', 1, 0, 0, 0], ['Create/modify clubs and competitions', 1, 0, 0, 0], ['Manage coaches, students, permissions', 1, 0, 0, 0], ['Generate reports and exports', 1, 0, 0, 0], ['Approve Sports Colours', 1, 0, 0, 0],
    ['View assigned clubs, teams and student lists', 1, 1, 0, 0], ['Record attendance', 1, 1, 0, 0], ['Propose students for competitions', 1, 1, 0, 0], ['Submit results & achievements', 1, 1, 0, 0], ['Nominate for Sports Colours', 1, 1, 0, 0], ['Approve absence notifications', 1, 1, 0, 0],
    ['View own / own child\'s timetable, competitions and attendance', 1, 1, 1, 1], ['Notify absences in advance', 1, 1, '•', 1],
  ];
  el.innerHTML = `<div class="card mb"><div class="card-head"><h3>${icon('shield')} Role permissions</h3></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Permission</th>${Object.values(ROLES).map(r => `<th>${esc(r)}</th>`).join('')}</tr></thead><tbody>${matrix.map(([p, ...v]) => `<tr><td data-label="Permission">${esc(p)}</td>${v.map((x, i) => `<td data-label="${esc(Object.values(ROLES)[i])}">${x === 1 ? icon('check') : x === '•' ? '<small>if authorised</small>' : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="hint mt">Parents and students can never see other students' information. Coaches only see students in their clubs and competitions.</p></div>
    <div class="card"><div class="card-head"><h3>${icon('users')} User accounts</h3></div><div id="uT"></div></div>`;
  new DataTable($('#uT', el), {
    rows: [...db.users].sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)), exportName: 'users', pageSize: 20,
    columns: [
      { label: 'Name', value: u => u.name, render: u => `<b>${esc(u.name)}</b>` },
      { label: 'Email', value: u => u.email },
      { label: 'Role', value: u => ROLES[u.role], render: u => u.id === me().id ? badge(ROLES[u.role], 'gold') : `<select data-role="${u.id}">${options(Object.entries(ROLES).filter(([k]) => k === u.role || ['admin', 'coach'].includes(k) && ['admin', 'coach'].includes(u.role)), u.role)}</select>` },
      { label: 'Active', value: u => u.active ? 'Yes' : 'No', render: u => u.id === me().id ? badge('You', 'muted') : `<label class="check" style="margin:0"><input type="checkbox" data-act="${u.id}" ${u.active ? 'checked' : ''}> Active</label>` },
    ],
  });
  el.onchange = e => {
    const r = e.target.closest('[data-role]');
    if (r) { const u = get.user(r.dataset.role); const old = u.role; u.role = r.value; if (u.role === 'coach' && !u.refId) { const id = uid('c'); db.coaches.push({ id, name: u.name, email: u.email, phone: '', sportIds: [] }); u.refId = id; } audit('User role changed', 'user', u.id, `${u.name}: ${old} → ${u.role}`); commit(); toast('Role updated'); }
    const a = e.target.closest('[data-act]');
    if (a) { const u = get.user(a.dataset.act); u.active = a.checked; audit(u.active ? 'User activated' : 'User deactivated', 'user', u.id, u.name); commit(); }
  };
}

function dataTab(el) {
  const S = db.settings;
  const cutoff = addDays(todayISO(), -365 * S.retentionYears);
  const old = db.sessions.filter(s => s.date < cutoff).length;
  el.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>${icon('upload')} Import students (CSV / Excel)</h3></div>
      <p>Upload a CSV exported from Excel or the school MIS. Required columns: <code>student_id, first_name, last_name, gender, year_group</code>. Optional: <code>email</code> (needed to log in), <code>house</code>, <code>boarding</code>, <code>date_of_birth</code>, and <code>clubs</code> — club names separated by “;” to enrol the student directly.</p>
      <div class="row"><input type="file" id="csvFile" accept=".csv,text/csv" style="max-width:320px"><button class="btn btn-sm" id="tpl">${icon('download')} Template</button></div>
      <div id="impPrev" class="mt"></div></div>
    <div class="card"><div class="card-head"><h3>${icon('shield')} Backup & restore</h3></div>
      <p>Download a full backup of all data (JSON) or restore from a previous backup.</p>
      <div class="row"><button class="btn btn-primary" id="backup">${icon('download')} Download backup</button><label class="btn">${icon('upload')} Restore backup<input type="file" id="restore" accept=".json" hidden></label></div>
      ${LIVE ? `<p class="hint mt">Restoring replaces the shared pilot data for every user.</p></div>` : `<hr><h4>Reset demo</h4><p class="hint">Regenerates the fictional demo dataset. All changes made in this browser are lost.</p>
      <button class="btn btn-danger" id="reset">${icon('refresh')} Reset demo data</button></div>`}
    <div class="card"><div class="card-head"><h3>${icon('lock')} Data retention</h3></div>
      <form id="rf"><label class="field"><span>Keep attendance & participation records for (years)</span><input type="number" min="1" max="25" name="retentionYears" value="${S.retentionYears}"></label><button class="btn btn-sm">Save policy</button></form>
      <p class="mt">${old} session(s) are older than the retention period (before ${fmtDate(cutoff)}).</p>
      <button class="btn btn-sm" id="purge" ${old ? '' : 'disabled'}>Anonymise / purge expired records</button></div>
    <div class="card"><div class="card-head"><h3>${icon('info')} Data protection (Swiss FADP / nLPD)</h3></div>
      <ul>
        <li><b>Role-based access:</b> parents and students only see their own data; coaches only their groups.</li>
        <li><b>Audit logging:</b> attendance edits, selections, settings, exports and approvals are logged.</li>
        <li><b>Data minimisation:</b> absence reasons use categories; detailed medical information should not be entered.</li>
        <li><b>Retention:</b> configurable retention period with purge.</li>
        <li><b>Backups:</b> full export/restore.</li>
        <li><b>Production deployment</b> must use server-side authentication (school SSO + 2FA), encrypted database hosted in Switzerland/EU, and server-enforced permissions. This demo stores fictional data in your browser only.</li>
      </ul></div>
  </div>`;
  $('#tpl', el).onclick = () => download('students-template.csv', '﻿student_id,first_name,last_name,gender,year_group,date_of_birth,house,boarding\r\nLR9001,Ana,Example,F,8,2013-03-14,Eiger,Day\r\n', 'text/csv');
  $('#csvFile', el).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    const rows = parseCSV(await file.text());
    if (rows.length < 2) { toast('The file has no data rows.', 'bad'); return; }
    const head = rows[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
    const col = k => head.indexOf(k);
    const need = ['student_id', 'first_name', 'last_name', 'gender', 'year_group'];
    const missing = need.filter(k => col(k) < 0);
    if (missing.length) { $('#impPrev', el).innerHTML = `<div class="alert bad">${icon('alert')}<div>Missing column(s): ${esc(missing.join(', '))}</div></div>`; return; }
    const recs = rows.slice(1).map((r, i) => {
      const g = k => (col(k) >= 0 ? (r[col(k)] || '').trim() : '');
      const grade = parseInt(g('year_group').replace(/\D/g, ''), 10);
      const gender = /^f/i.test(g('gender')) ? 'F' : /^m/i.test(g('gender')) ? 'M' : '';
      const errs = [];
      if (!g('student_id')) errs.push('no ID'); if (!g('first_name') || !g('last_name')) errs.push('name missing'); if (!grade || grade < 1 || grade > 13) errs.push('invalid year group'); if (!gender) errs.push('gender');
      const existing = db.students.find(s => s.studentId === g('student_id'));
      const clubNames = g('clubs').split(/[;|]/).map(x => x.trim()).filter(Boolean);
      const clubs = clubNames.map(n => db.clubs.find(c => c.yearId === currentYearId() && c.name.toLowerCase() === n.toLowerCase()));
      clubNames.forEach((n, k) => { if (!clubs[k]) errs.push(`unknown club “${n}”`); });
      const email = g('email').toLowerCase();
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errs.push('invalid email');
      return { line: i + 2, studentId: g('student_id'), first: g('first_name'), last: g('last_name'), gender, grade, dob: g('date_of_birth'), house: g('house') || 'Matterhorn', boarding: g('boarding') || 'Day', email, clubs: clubs.filter(Boolean), errs, existing };
    });
    const ok = recs.filter(r => !r.errs.length);
    $('#impPrev', el).innerHTML = `<p><b>${recs.length}</b> rows · <b>${ok.filter(r => !r.existing).length}</b> new · <b>${ok.filter(r => r.existing).length}</b> updates · <b>${recs.length - ok.length}</b> with errors</p>
      <div class="table-wrap" style="max-height:240px"><table class="table"><thead><tr><th>Line</th><th>ID</th><th>Name</th><th>Year</th><th>Clubs</th><th>Result</th></tr></thead><tbody>${recs.slice(0, 200).map(r => `<tr><td>${r.line}</td><td>${esc(r.studentId)}</td><td>${esc(r.first)} ${esc(r.last)}</td><td>${r.grade || ''}</td><td>${esc(r.clubs.map(c => c.name).join(', '))}</td><td>${r.errs.length ? badge(r.errs.join(', '), 'bad') : r.existing ? badge('Update', 'info') : badge('New', 'ok')}</td></tr>`).join('')}</tbody></table></div>
      <button class="btn btn-primary mt" id="doImp" ${ok.length ? '' : 'disabled'}>Import ${ok.length} student(s)</button>`;
    $('#doImp', el).onclick = () => {
      for (const r of ok) {
        const data = { studentId: r.studentId, first: r.first, last: r.last, name: `${r.first} ${r.last}`, gender: r.gender, grade: r.grade, section: r.grade <= 6 ? 'Junior' : 'Senior', house: r.house, boarding: r.boarding, ...(r.dob ? { dob: r.dob } : {}) };
        let sid;
        if (r.existing) { Object.assign(r.existing, data); sid = r.existing.id; const u = get.user(`u-${sid}`); if (u) { u.name = data.name; if (r.email) u.email = r.email; } }
        else { sid = uid('st'); db.students.push({ id: sid, status: 'Active', joinedYearId: currentYearId(), dob: '', medicalNote: '', ...data }); db.users.push({ id: `u-${sid}`, name: data.name, email: r.email, role: 'student', refId: sid, active: true }); }
        for (const c of r.clubs) if (!db.enrolments.some(e => e.clubId === c.id && e.studentId === sid && e.status === 'active')) db.enrolments.push({ id: uid('e'), clubId: c.id, studentId: sid, startDate: [todayISO(), c.startDate].sort().pop(), endDate: null, status: 'active' });
      }
      audit('Students imported (CSV)', 'student', '', `${ok.length} record(s) from ${file.name}`);
      commit(); toast(`${ok.length} student(s) imported`);
    };
  };
  $('#backup', el).onclick = () => { audit('Full backup downloaded', 'system', '', ''); download(`sports-hub-backup-${todayISO()}.json`, JSON.stringify(db), 'application/json'); commit(true); };
  $('#restore', el).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    if (!(await confirmDialog('Restore backup', `Replace all current data with “${file.name}”?`, 'Restore', true))) return;
    try { await replaceDB(JSON.parse(await file.text())); audit('Backup restored', 'system', '', file.name); commit(); toast('Backup restored'); }
    catch (err) { toast(err.message || 'Invalid backup file', 'bad'); }
  };
  $('#reset', el) && ($('#reset', el).onclick = async () => { if (await confirmDialog('Reset demo data', 'This regenerates the demo dataset and discards all changes.', 'Reset', true)) { await resetDB(); commit(); toast('Demo data reset'); } });
  $('#rf', el).onsubmit = e => { e.preventDefault(); saveSettings({ retentionYears: +e.target.retentionYears.value }, 'retention'); };
  $('#purge', el).onclick = async () => {
    if (!(await confirmDialog('Purge expired records', `Delete ${old} session(s) and their attendance records older than ${fmtDate(cutoff)}?`, 'Purge', true))) return;
    const ids = new Set(db.sessions.filter(s => s.date < cutoff).map(s => s.id));
    db.sessions = db.sessions.filter(s => !ids.has(s.id));
    db.attendance = db.attendance.filter(r => !ids.has(r.sessionId));
    audit('Expired records purged', 'system', '', `${ids.size} sessions`); commit(); toast('Records purged');
  };
}

function auditTab(el) {
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('clipboard')} Audit log</h3><small>Important administrative changes</small></div><div id="auT"></div></div>`;
  new DataTable($('#auT', el), {
    rows: db.audit, exportName: 'audit-log', pageSize: 30,
    columns: [
      { label: 'When', value: a => a.at, render: a => `<span class="nowrap">${fmtDateTime(a.at)}</span>` },
      { label: 'User', value: a => get.user(a.userId)?.name || 'System' },
      { label: 'Action', value: a => a.action, render: a => `<b>${esc(a.action)}</b>` },
      { label: 'Area', value: a => a.entity },
      { label: 'Details', value: a => a.details },
    ],
  });
}
