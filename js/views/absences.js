// Absence notifications: family-facing page + shared form and review logic.
import { db, get, idx, commit, audit, notify, adminUserIds, coachUserIds, familyUserIds } from '../store.js';
import { me, role, myChildren, isAdmin, visibleStudentIds, visibleClubIds, studentMayNotify } from '../auth.js';
import { ABSENCE_REASONS } from '../seed.js';
import { esc, $, $$, fmtDate, fmtDateTime, todayISO, addDays, uid } from '../util.js';
import { icon, badge, modal, toast, options, empty } from '../ui.js';
import { pageHead } from './common.js';

export default function absences(el, params, query) {
  const kids = myChildren();
  if (role() === 'student' && !studentMayNotify()) { el.innerHTML = `${pageHead('Notify Absence')}${empty('Absence notifications must be submitted by a parent or guardian.', 'Ask your parent to use their account, or speak to your coach.')}`; return; }
  const ids = new Set(kids.map(k => k.id));
  const list = db.absences.filter(a => ids.has(a.studentId)).sort((a, b) => b.date.localeCompare(a.date));
  el.innerHTML = `
    ${pageHead('Notify Absence', 'Let coaches know in advance when a training session will be missed', `<button class="btn btn-primary" id="newAbs">${icon('plus')} New absence notification</button>`)}
    <div class="alert">${icon('info')}<div>Notifications are sent to the coach and the Athletic Director. ${db.settings.autoApproveAbsences ? 'They are approved automatically.' : 'An absence is recorded as <b>excused</b> once approved by staff.'}</div></div>
    <div class="card"><div class="card-head"><h3>${icon('inbox')} Submitted notifications</h3></div>
      ${list.length ? `<table class="simple-table"><thead><tr><th>Student</th><th>Club</th><th>Session</th><th>Reason</th><th>Submitted</th><th>Status</th></tr></thead><tbody>
      ${list.map(a => `<tr><td>${esc(get.student(a.studentId).first)}</td><td>${esc(get.club(a.clubId).name)}</td><td>${fmtDate(a.date)}</td><td>${esc(a.reason)}${a.comment ? `<br><small>${esc(a.comment)}</small>` : ''}</td><td>${fmtDateTime(a.submittedAt)}</td><td>${statusBadge(a)}${a.reviewNote ? `<br><small>${esc(a.reviewNote)}</small>` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No notifications submitted yet')}
    </div>`;
  $('#newAbs', el).onclick = () => absenceForm({ preset: query.student });
  if (query.student && !el.dataset.opened) { el.dataset.opened = '1'; absenceForm({ preset: query.student }); }
}

export function statusBadge(a) {
  return badge(a.status === 'rejected' ? 'Not approved' : a.status[0].toUpperCase() + a.status.slice(1), a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'bad' : 'warn');
}

/** Opens the absence notification form. staff=true lets staff record notices for any visible student (incl. recent past). */
export function absenceForm({ staff = false, preset = '' } = {}) {
  const today = todayISO();
  let students;
  if (staff) {
    const v = visibleStudentIds();
    students = db.students.filter(s => s.status === 'Active' && (!v || v.has(s.id)) && (idx.enrByStudent.get(s.id) || []).some(e => e.status === 'active'));
  } else students = myChildren();
  students = students.sort((a, b) => a.name.localeCompare(b.name));
  if (!students.length) { toast('No students available.', 'bad'); return; }
  const from = staff ? addDays(today, -14) : today;
  const vClubs = visibleClubIds();
  const clubsFor = sid => (idx.enrByStudent.get(sid) || []).filter(e => e.status === 'active' && (!staff || !vClubs || vClubs.has(e.clubId))).map(e => get.club(e.clubId));
  const sessionsFor = (sid, cid) => {
    const out = (idx.sessionsByClub.get(cid) || []).filter(s => s.date >= from && s.date <= addDays(today, 60) && s.status !== 'cancelled').sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    return out.filter(s => !db.absences.some(a => a.sessionId === s.id && a.studentId === sid));
  };
  modal({
    title: 'Absence notification',
    body: `<form id="absForm">
      <label class="field"><span>Student <em>*</em></span><select name="studentId" required>${options(students.map(s => [s.id, `${s.name} (Year ${s.grade})`]), preset || students[0].id)}</select></label>
      <label class="field"><span>Club <em>*</em></span><select name="clubId" required></select></label>
      <label class="field"><span>Training session <em>*</em></span><select name="sessionId" required></select></label>
      <label class="check"><input type="checkbox" name="allDay"> Apply to all of this student's sessions on the same day</label>
      <label class="field"><span>Reason for absence <em>*</em></span><select name="reason" required>${options(ABSENCE_REASONS, '', { empty: 'Select a reason…' })}</select></label>
      <label class="field"><span>Comment (optional)</span><textarea name="comment" rows="2" placeholder="Any information the coach should know"></textarea></label>
      <p class="hint">Please do not include detailed medical information — a brief reason is enough.</p>
    </form>`,
    actions: [{ label: 'Cancel' }, { label: 'Send notification', cls: 'btn-primary', onClick: root => submit(root, staff) }],
    onMount: root => {
      const f = $('#absForm', root);
      const fillClubs = () => {
        const cl = clubsFor(f.studentId.value);
        f.clubId.innerHTML = cl.length ? options(cl.map(c => [c.id, c.name])) : '<option value="">No active clubs</option>';
        fillSessions();
      };
      const fillSessions = () => {
        const ss = f.clubId.value ? sessionsFor(f.studentId.value, f.clubId.value) : [];
        f.sessionId.innerHTML = ss.length ? options(ss.map(s => [s.id, `${fmtDate(s.date)} · ${s.start}–${s.end}`])) : '<option value="">No upcoming sessions</option>';
      };
      f.studentId.onchange = fillClubs;
      f.clubId.onchange = fillSessions;
      fillClubs();
    },
  });
}

function submit(root, staff) {
  const f = $('#absForm', root);
  for (const el of [f.studentId, f.clubId, f.sessionId, f.reason]) el.classList.toggle('invalid', !el.value);
  if (!f.sessionId.value || !f.reason.value) { toast('Please choose a session and a reason.', 'bad'); return false; }
  const s = get.session(f.sessionId.value);
  const sid = f.studentId.value;
  let sessions = [s];
  if (f.allDay.checked) {
    const clubIds = new Set((idx.enrByStudent.get(sid) || []).filter(e => e.status === 'active').map(e => e.clubId));
    sessions = db.sessions.filter(x => x.date === s.date && clubIds.has(x.clubId) && x.status !== 'cancelled' && !db.absences.some(a => a.sessionId === x.id && a.studentId === sid));
  }
  const auto = db.settings.autoApproveAbsences;
  for (const x of sessions) {
    const a = {
      id: uid('ab'), studentId: sid, clubId: x.clubId, sessionId: x.id, date: x.date, reason: f.reason.value, comment: f.comment.value.trim(),
      submittedBy: me().id, submittedAt: new Date().toISOString(), status: auto ? 'approved' : 'pending', ...(auto ? { reviewedBy: 'system', reviewedAt: new Date().toISOString() } : {}),
    };
    db.absences.push(a);
    if (auto && staff) applyExcuse(a);
    const club = get.club(x.clubId);
    notify([...adminUserIds(), ...coachUserIds(club)], { type: 'absence', title: 'Absence notification submitted', body: `${get.student(sid).name} — ${club.name} on ${fmtDate(x.date)} (${a.reason})`, link: '#/attendance/absences' });
    audit('Absence notification submitted', 'absence', a.id, `${get.student(sid).name} — ${club.name} ${x.date}`);
  }
  commit();
  toast(sessions.length > 1 ? `${sessions.length} notifications sent` : 'Notification sent to the coach');
}

/** Sets an existing "unexcused / unmarked" attendance record to excused once a notice is approved. */
function applyExcuse(a) {
  const r = (idx.attBySession.get(a.sessionId) || []).find(x => x.studentId === a.studentId) || db.attendance.find(x => x.sessionId === a.sessionId && x.studentId === a.studentId);
  if (r && r.status === 'U') {
    r.status = 'E'; r.reason = a.reason; r.by = me().id; r.at = new Date().toISOString();
    audit('Attendance changed', 'attendance', a.sessionId, `${get.student(a.studentId).name}: Absent — Unexcused → Absent — Excused (approved notice)`);
  }
}

export function reviewAbsence(a, status, note = '', notifyFamily = true) {
  a.status = status; a.reviewedBy = me().id; a.reviewedAt = new Date().toISOString();
  if (note) a.reviewNote = note;
  if (status === 'approved') applyExcuse(a);
  audit(status === 'approved' ? 'Absence approved' : 'Absence not approved', 'absence', a.id, `${get.student(a.studentId).name} — ${get.club(a.clubId).name} ${a.date}${note ? ': ' + note : ''}`);
  if (notifyFamily) notify(familyUserIds(a.studentId), { type: 'absence', title: status === 'approved' ? 'Absence approved' : 'Absence not approved', body: `${get.club(a.clubId).name} on ${fmtDate(a.date)}${note ? ' — ' + note : ''}`, link: role() === 'parent' ? '#/absences' : '#/dashboard' });
}
