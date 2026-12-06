import { db, get, idx, commit } from '../store.js';
import { me, role, myCoach, visibleClubIds, myChildren } from '../auth.js';
import { incompleteRegisters, upcomingComps } from '../calc.js';
import { esc, $, $$, fmtDateTime, todayISO, addDays, fmtDate } from '../util.js';
import { icon, empty, badge } from '../ui.js';
import { pageHead } from './common.js';

const ICONS = { absence: 'inbox', selection: 'trophy', competition: 'trophy', cancellation: 'x', schedule: 'calendar', attendance: 'alert', register: 'checks', deadline: 'clock', colours: 'award', enrolment: 'layers' };
let filter = 'all';

export default function notifications(el) {
  const u = me();
  let list = db.notifications.filter(n => n.userId === u.id);
  const unread = list.filter(n => !n.read).length;
  if (filter === 'unread') list = list.filter(n => !n.read);
  const alerts = liveAlerts();
  el.innerHTML = `
    ${pageHead('Notifications', `${unread} unread`, `<button class="btn" id="readAll" ${unread ? '' : 'disabled'}>${icon('check')} Mark all as read</button>`)}
    ${alerts.length ? `<div class="card mb"><div class="card-head"><h3>${icon('alert')} Action needed</h3><small>Live alerts</small></div>${alerts.map(a => `<a class="notif" href="${a.link}" style="color:inherit;text-decoration:none"><div class="n-ico" style="background:var(--${a.tone}-soft);color:var(--${a.tone})">${icon(a.icon)}</div><div class="n-body"><div class="n-title">${esc(a.title)}</div><div class="muted">${esc(a.body)}</div></div>${icon('right')}</a>`).join('')}</div>` : ''}
    <div class="card flush"><div class="card-head"><div class="btn-group"><button data-f="all" class="${filter === 'all' ? 'on' : ''}">All</button><button data-f="unread" class="${filter === 'unread' ? 'on' : ''}">Unread (${unread})</button></div></div>
      <div class="mt">${list.slice(0, 150).map(n => `<a class="notif ${n.read ? '' : 'unread'}" href="${esc(n.link || '#/notifications')}" data-id="${n.id}" style="color:inherit;text-decoration:none"><div class="n-ico">${icon(ICONS[n.type] || 'bell')}</div><div class="n-body"><div class="n-title">${esc(n.title)}</div><div class="muted">${esc(n.body)}</div><small>${fmtDateTime(n.at)}</small></div></a>`).join('') || empty('No notifications')}</div>
    </div>
    <p class="hint mt">${db.settings.emailNotifications ? 'Email notifications are enabled (simulated in this demo).' : 'In-app notifications only. Email notifications can be enabled by the administrator.'} You only receive notifications relevant to your role.</p>`;
  $('#readAll', el).onclick = () => { for (const n of db.notifications) if (n.userId === u.id) n.read = true; commit(); };
  $$('[data-f]', el).forEach(b => b.onclick = () => { filter = b.dataset.f; notifications(el); });
  $$('[data-id]', el).forEach(a => a.addEventListener('click', () => { const n = db.notifications.find(x => x.id === a.dataset.id); if (n && !n.read) { n.read = true; commit(true); } }));
}

function liveAlerts() {
  const r = role();
  const out = [];
  const t = todayISO();
  if (r === 'admin' || r === 'coach') {
    const clubIds = visibleClubIds();
    const inc = incompleteRegisters(clubIds);
    if (inc.length) out.push({ icon: 'checks', tone: 'bad', title: `${inc.length} incomplete attendance register${inc.length === 1 ? '' : 's'}`, body: 'Complete them so attendance statistics stay accurate.', link: '#/attendance' });
    const pend = db.absences.filter(a => a.status === 'pending' && (!clubIds || clubIds.has(a.clubId))).length;
    if (pend) out.push({ icon: 'inbox', tone: 'warn', title: `${pend} absence notification${pend === 1 ? '' : 's'} awaiting review`, body: 'Approve or decline to update attendance records.', link: '#/attendance/absences' });
    const coach = myCoach();
    for (const c of db.competitions) {
      if (c.regDeadline >= t && c.regDeadline <= addDays(t, 7) && ['planned', 'registration'].includes(c.status) && (r === 'admin' || c.staffIds.includes(coach?.id))) out.push({ icon: 'clock', tone: 'info', title: `Registration deadline ${fmtDate(c.regDeadline)}`, body: c.name, link: `#/competitions/${c.id}/roster` });
    }
  } else {
    const kids = new Set(myChildren().map(k => k.id));
    for (const s of db.selections) {
      if (!kids.has(s.studentId) || !['selected', 'confirmed'].includes(s.status)) continue;
      const c = get.comp(s.competitionId);
      if (c && c.date >= t && c.date <= addDays(t, 7) && c.status !== 'cancelled') out.push({ icon: 'trophy', tone: 'info', title: `Competition ${c.date === t ? 'today' : 'on ' + fmtDate(c.date)}`, body: `${get.student(s.studentId).first}: ${c.name}${c.transport?.departureTime ? ` — departs ${c.transport.departureTime}` : ''}`, link: `#/competitions/${c.id}` });
    }
  }
  return out;
}
