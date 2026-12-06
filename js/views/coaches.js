import { db, get, idx, commit, audit, notify, currentYearId } from '../store.js';
import { isAdmin, role, myCoach } from '../auth.js';
import { attItems, attStats, statsBy, incompleteRegisters, upcomingComps } from '../calc.js';
import { esc, $, $$, fmtDate, todayISO, uid, DAY_NAMES, addDays, byName } from '../util.js';
import { icon, badge, sportChip, pctBadge, modal, toast, options, DataTable, empty, statCard, avatar } from '../ui.js';
import { pageHead, sportOptions, slotText, compListItem } from './common.js';

export default function coaches(el, params) {
  if (params[0]) return profile(el, params[0]);
  if (!isAdmin()) { location.hash = `#/coaches/${myCoach().id}`; return; }
  const yearId = currentYearId();
  const items = attItems({ yearId });
  const byClub = statsBy(items, it => it.s.clubId);
  const rows = [...db.coaches].sort(byName).map(c => {
    const clubs = db.clubs.filter(x => x.yearId === yearId && x.coachIds.includes(c.id) && x.status === 'active');
    const ids = new Set(clubs.map(x => x.id));
    const st = attStats(items.filter(it => ids.has(it.s.clubId)));
    return { c, clubs, st, inc: incompleteRegisters(ids).length, weekly: clubs.reduce((n, x) => n + x.slots.length, 0) };
  });
  el.innerHTML = `${pageHead('Coaches', `${db.coaches.length} coaches and teachers`, `<button class="btn btn-primary" id="addCoach">${icon('plus')} Add coach</button>`)}
    <div class="card"><div id="cT"></div></div>`;
  new DataTable($('#cT', el), {
    rows, exportName: 'coaches', onRow: r => { location.hash = `#/coaches/${r.c.id}`; },
    columns: [
      { label: 'Coach', value: r => r.c.name, render: r => `<div class="cell-main">${avatar(r.c.name, 'var(--navy)', 'sm')}<span><b>${esc(r.c.name)}</b><small>${esc(r.c.email)}</small></span></div>` },
      { label: 'Sports', value: r => r.c.sportIds.map(s => get.sport(s)?.name).join(', '), render: r => r.c.sportIds.map(s => sportChip(s, true)).join(' ') },
      { label: 'Clubs', cls: 'num', value: r => r.clubs.length },
      { label: 'Weekly sessions', cls: 'num', value: r => r.weekly },
      { label: 'Group attendance', cls: 'num', value: r => r.st.pct, render: r => pctBadge(r.st.pct) },
      { label: 'Registers to complete', cls: 'num', value: r => r.inc, render: r => r.inc ? badge(String(r.inc), 'bad') : badge('0', 'ok') },
    ],
  });
  $('#addCoach', el).onclick = () => coachForm();
}

function profile(el, id) {
  const c = get.coach(id);
  if (!c || (!isAdmin() && myCoach()?.id !== id)) { el.innerHTML = empty('Not found or not accessible'); return; }
  const yearId = currentYearId();
  const clubs = db.clubs.filter(x => x.yearId === yearId && x.coachIds.includes(c.id));
  const ids = new Set(clubs.map(x => x.id));
  const byClub = statsBy(attItems({ yearId, clubIds: ids }), it => it.s.clubId);
  const inc = incompleteRegisters(ids);
  const comps = upcomingComps(40).filter(x => x.staffIds.includes(c.id));
  const today = todayISO();
  const todays = db.sessions.filter(s => s.date === today && ids.has(s.clubId)).sort((a, b) => a.start.localeCompare(b.start));
  const slots = clubs.filter(x => x.status === 'active').flatMap(x => x.slots.map(s => ({ ...s, club: x }))).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  el.innerHTML = `
    <div class="crumbs">${isAdmin() ? '<a href="#/coaches">Coaches</a> › ' : ''}Coach profile</div>
    <div class="card mb"><div class="profile-head">${avatar(c.name, 'var(--navy)', 'lg')}
      <div class="ph-main"><h1>${esc(c.name)}</h1><div class="ph-tags">${c.sportIds.map(s => sportChip(s)).join('')}</div><small>${icon('mail')} ${esc(c.email)} · ${esc(c.phone)}</small></div>
      <div class="page-actions">${isAdmin() ? `${inc.length ? `<button class="btn" id="remind">${icon('bell')} Send register reminder</button>` : ''}<button class="btn" id="editCoach">${icon('edit')} Edit</button>` : ''}</div></div></div>
    <div class="stats">
      ${statCard({ label: 'Assigned clubs', value: clubs.length, iconName: 'layers' })}
      ${statCard({ label: 'Weekly sessions', value: slots.length, iconName: 'calendar', tone: 'gold' })}
      ${statCard({ label: 'Registers to complete', value: inc.length, iconName: 'alert', tone: inc.length ? 'bad' : 'ok' })}
      ${statCard({ label: 'Upcoming competitions', value: comps.length, iconName: 'trophy', tone: 'info' })}
    </div>
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('clock')} Today</h3></div><ul class="list">${todays.map(s => `<li><div class="li-main"><b>${esc(get.club(s.clubId).name)}</b><small>${s.start}–${s.end}</small></div><a class="btn btn-sm" href="#/attendance/session/${s.id}">Register</a></li>`).join('') || `<li>${empty('No sessions today')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('alert')} Registers to complete</h3></div><ul class="list">${inc.slice(0, 8).map(s => `<li><div class="li-main"><b>${esc(get.club(s.clubId).name)}</b><small>${fmtDate(s.date)} · ${s.start}</small></div><a class="btn btn-sm btn-primary" href="#/attendance/session/${s.id}">Open</a></li>`).join('') || `<li>${empty('All complete')}</li>`}</ul></div>
      <div class="card"><div class="card-head"><h3>${icon('calendar')} Weekly schedule</h3></div>
        <table class="simple-table"><tbody>${slots.map(s => `<tr><td><b>${DAY_NAMES[s.day - 1]}</b></td><td>${s.start}–${s.end}</td><td>${esc(s.club.name)}</td><td><small>${esc(get.venue(s.venue)?.name || '')}</small></td></tr>`).join('') || `<tr><td>${empty('No weekly sessions')}</td></tr>`}</tbody></table></div>
      <div class="card"><div class="card-head"><h3>${icon('layers')} Assigned clubs</h3></div><ul class="list">${clubs.map(x => `<li><i class="dot" style="background:${get.sport(x.sportId).color}"></i><div class="li-main"><b><a href="#/clubs/${x.id}">${esc(x.name)}</a></b><small>${esc(slotText(x))} · ${(idx.enrByClub.get(x.id) || []).filter(e => e.status === 'active').length} students</small></div>${pctBadge(byClub.get(x.id)?.pct ?? null)}</li>`).join('') || `<li>${empty('No clubs assigned')}</li>`}</ul></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${icon('trophy')} Upcoming competitions</h3></div><ul class="list">${comps.map(x => compListItem(x)).join('') || `<li>${empty('None assigned')}</li>`}</ul></div>`;
  $('#remind', el)?.addEventListener('click', () => {
    notify([`u-${c.id}`], { type: 'register', title: 'Reminder: incomplete registers', body: `Please complete ${inc.length} attendance register${inc.length === 1 ? '' : 's'}.`, link: '#/attendance' });
    audit('Register reminder sent', 'coach', c.id, c.name); commit(); toast('Reminder sent');
  });
  $('#editCoach', el)?.addEventListener('click', () => coachForm(c));
}

function coachForm(c = null) {
  modal({
    title: c ? `Edit ${c.name}` : 'Add coach',
    body: `<form id="cf"><label class="field"><span>Name <em>*</em></span><input name="name" required value="${esc(c?.name || '')}"></label>
      <label class="field"><span>Email <em>*</em></span><input type="email" name="email" required value="${esc(c?.email || '')}"></label>
      <label class="field"><span>Phone</span><input name="phone" value="${esc(c?.phone || '')}"></label>
      <label class="field"><span>Assigned sports</span><select name="sportIds" multiple size="6">${options(sportOptions(), c?.sportIds || [])}</select></label></form>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', cls: 'btn-primary', onClick: root => {
        const f = $('#cf', root);
        if (!f.reportValidity()) return false;
        const v = { name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), sportIds: [...f.sportIds.selectedOptions].map(o => o.value) };
        if (c) { Object.assign(c, v); const u = get.user(`u-${c.id}`); if (u) Object.assign(u, { name: v.name, email: v.email }); audit('Coach updated', 'coach', c.id, v.name); }
        else { const id = uid('c'); db.coaches.push({ id, ...v }); db.users.push({ id: `u-${id}`, name: v.name, email: v.email, role: 'coach', refId: id, title: 'Coach', active: true }); audit('Coach created', 'coach', id, v.name); }
        commit(); toast('Coach saved');
      },
    }],
  });
}
