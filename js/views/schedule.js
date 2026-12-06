import { db, get, idx, commit, audit, currentYearId } from '../store.js';
import { isAdmin, role, visibleClubIds, myChildren, me, canManageClub, canSeeComp } from '../auth.js';
import { detectConflicts, registerState, rosterForSession } from '../calc.js';
import { esc, $, $$, todayISO, addDays, addMonths, startOfWeek, startOfMonth, dow, fmtDate, fmtShort, DAY_SHORT, DAY_NAMES, minutes, parseISO, monthLabel, download, uid } from '../util.js';
import { icon, badge, sportChip, modal, toast, filterBar, bindFilters, empty, promptDialog, options } from '../ui.js';
import { pageHead, sportOptions, coachOptions, venueOptions, compStatus } from './common.js';
import { sessionChange } from './clubs.js';

const state = { view: 'week', date: todayISO(), sportId: '', coachId: '', studentId: '', venueId: '', type: '' };
const H0 = 7, H1 = 21, PX = 46; // calendar hours & pixels per hour

const TYPES = [['training', 'Club training'], ['competition', 'Competitions'], ['camp', 'Training camps'], ['internal', 'Internal tournaments'], ['special', 'Special events'], ['cancelled', 'Cancelled sessions']];

export default function schedule(el) {
  if (window.innerWidth < 700 && state.view === 'week' && !state._touched) state.view = 'agenda';
  const r = role();
  const staff = r === 'admin' || r === 'coach';
  const { from, to, title } = range();
  const evs = collect(from, to);
  const conflicts = staff ? detectConflicts().filter(c => isAdmin() || c.refs.some(ref => visibleClubIds()?.has(ref))) : [];
  const open = conflicts.filter(c => !c.override);
  const kids = myChildren();
  const fields = [
    { key: 'sportId', label: 'Sport', options: sportOptions(true), all: 'All sports' },
    ...(staff ? [{ key: 'coachId', label: 'Coach', options: coachOptions(), all: 'All coaches' }] : []),
    ...(staff ? [{ key: 'studentId', label: 'Student', options: studentOpts(), all: 'All students' }] : kids.length > 1 ? [{ key: 'studentId', label: 'Child', options: kids.map(k => [k.id, k.name]), all: 'All children' }] : []),
    ...(staff ? [{ key: 'venueId', label: 'Venue', options: venueOptions(), all: 'All venues' }] : []),
    { key: 'type', label: 'Event type', options: TYPES, all: 'All events' },
  ];

  el.innerHTML = `
    ${pageHead(r === 'student' ? 'My Timetable' : r === 'parent' ? 'Sports Timetable' : 'Weekly Schedule', 'Unified calendar of training, competitions, camps and events',
      `<button class="btn" id="ics">${icon('download')} Export calendar (.ics)</button>`)}
    ${filterBar(fields, state)}
    ${staff && open.length ? `<div class="alert bad">${icon('alert')}<div><b>${open.length} scheduling conflict${open.length === 1 ? '' : 's'} detected.</b> <a href="#" id="toConf">Review below</a></div></div>` : ''}
    <div class="card">
      <div class="cal-toolbar">
        <div class="cal-nav"><button class="btn btn-sm" data-nav="-1" aria-label="Previous">${icon('left')}</button><button class="btn btn-sm" data-nav="0">Today</button><button class="btn btn-sm" data-nav="1" aria-label="Next">${icon('right')}</button><h2>${esc(title)}</h2></div>
        <div class="btn-group">${['day', 'week', 'month', 'agenda'].map(v => `<button data-view="${v}" class="${state.view === v ? 'on' : ''}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>
      </div>
      <div id="cal">${state.view === 'month' ? monthView(evs) : state.view === 'agenda' ? agendaView(evs, from, to) : gridView(evs, from, state.view === 'day' ? 1 : 7)}</div>
      <div class="cal-legend">${legendChips(evs)}</div>
    </div>
    ${staff ? `<div class="card mt" id="conflicts"><div class="card-head"><h3>${icon('alert')} Scheduling conflicts</h3><small>Students in two simultaneous clubs, coach double-bookings, venue clashes, competitions overlapping training</small></div>
      ${conflicts.length ? conflicts.map(c => `<div class="conflict ${c.override ? 'overridden' : ''}"><div class="c-ico">${icon(c.type === 'coach' ? 'clipboard' : c.type === 'venue' ? 'pin' : c.type === 'student' ? 'user' : 'trophy')}</div><div class="grow"><b>${esc(c.title)}</b><div class="muted">${esc(c.detail)}</div>${c.override ? `<small>Override by ${esc(get.user(c.override.by)?.name || '')}: “${esc(c.override.reason)}”</small>` : ''}</div>${isAdmin() ? (c.override ? `<button class="btn btn-sm" data-unover="${esc(c.key)}">Re-open</button>` : `<button class="btn btn-sm" data-over="${esc(c.key)}">Override…</button>`) : (c.override ? badge('Overridden', 'muted') : badge('Open', 'bad'))}</div>`).join('') : empty('No conflicts detected')}
    </div>` : ''}`;

  bindFilters(el, state, () => schedule(el));
  $$('[data-view]', el).forEach(b => b.onclick = () => { state.view = b.dataset.view; state._touched = true; schedule(el); });
  $$('[data-nav]', el).forEach(b => b.onclick = () => {
    const n = +b.dataset.nav;
    if (!n) state.date = todayISO();
    else if (state.view === 'month') state.date = addMonths(state.date, n);
    else state.date = addDays(state.date, n * (state.view === 'day' ? 1 : state.view === 'agenda' ? 14 : 7));
    schedule(el);
  });
  $('#toConf', el)?.addEventListener('click', e => { e.preventDefault(); $('#conflicts').scrollIntoView({ behavior: 'smooth' }); });
  $('#cal', el).addEventListener('click', e => {
    const t = e.target.closest('[data-ev]');
    if (t) { const ev = evs.find(x => x.uid === t.dataset.ev); if (ev) eventModal(ev); }
    const d = e.target.closest('[data-day]');
    if (d && !t) { state.date = d.dataset.day; state.view = 'day'; state._touched = true; schedule(el); }
  });
  $('#ics', el).onclick = () => exportICS(collect(addDays(todayISO(), -7), addDays(todayISO(), 120)));
  $$('[data-over]', el).forEach(b => b.onclick = async () => {
    const reason = await promptDialog('Override conflict', 'Explain why this conflict is acceptable (recorded in the audit log)', { placeholder: 'e.g. Coach assistant covers the second session' });
    if (!reason) return;
    db.conflictOverrides.push({ key: b.dataset.over, reason, by: me().id, at: new Date().toISOString() });
    audit('Scheduling conflict overridden', 'conflict', b.dataset.over, reason);
    commit(); toast('Conflict overridden');
  });
  $$('[data-unover]', el).forEach(b => b.onclick = () => {
    db.conflictOverrides = db.conflictOverrides.filter(o => o.key !== b.dataset.unover);
    audit('Conflict override removed', 'conflict', b.dataset.unover);
    commit();
  });
  if (state.view === 'week' || state.view === 'day') { const wrap = $('.week', el); if (wrap) wrap.scrollTop = 0; }
}

function studentOpts() {
  const v = visibleClubIds();
  const ids = new Set();
  for (const e of db.enrolments) if (e.status === 'active' && (!v || v.has(e.clubId)) && get.club(e.clubId).yearId === currentYearId()) ids.add(e.studentId);
  return [...ids].map(get.student).sort((a, b) => a.name.localeCompare(b.name)).map(s => [s.id, s.name]);
}

function range() {
  const d = state.date;
  if (state.view === 'day') return { from: d, to: d, title: fmtDate(d) };
  if (state.view === 'month') { const f = startOfMonth(d); const t = addDays(addMonths(f, 1), -1); return { from: startOfWeek(f), to: addDays(startOfWeek(t), 6), title: monthLabel(d.slice(0, 7), true), month: d.slice(0, 7) }; }
  if (state.view === 'agenda') return { from: d, to: addDays(d, 13), title: `${fmtShort(d)} – ${fmtShort(addDays(d, 13))}` };
  const f = startOfWeek(d);
  return { from: f, to: addDays(f, 6), title: `Week of ${fmtShort(f)} ${f.slice(0, 4)}` };
}

/** Normalised events within range, after role scoping and filters. */
function collect(from, to) {
  const r = role();
  const vis = visibleClubIds();
  const kids = myChildren();
  const studentFilter = state.studentId || (r === 'student' ? kids[0]?.id : '');
  const studentClubs = studentFilter ? new Set((idx.enrByStudent.get(studentFilter) || []).filter(e => e.status !== 'withdrawn').map(e => e.clubId)) : null;
  const famIds = new Set(kids.map(k => k.id));
  const out = [];
  const t = state.type;
  if (!t || t === 'training' || t === 'cancelled') {
    for (const s of db.sessions) {
      if (s.date < from || s.date > to) continue;
      if (t === 'cancelled' && s.status !== 'cancelled') continue;
      if (vis && !vis.has(s.clubId)) continue;
      if (studentClubs && !studentClubs.has(s.clubId)) continue;
      const c = get.club(s.clubId);
      if (state.sportId && c.sportId !== state.sportId) continue;
      if (state.coachId && !c.coachIds.includes(state.coachId)) continue;
      if (state.venueId && s.venueId !== state.venueId) continue;
      if (studentFilter) { const e = (idx.enrByStudent.get(studentFilter) || []).find(x => x.clubId === c.id); if (!e || s.date < e.startDate || (e.endDate && s.date > e.endDate)) continue; }
      const sp = get.sport(c.sportId);
      out.push({ uid: 's:' + s.id, kind: 'session', ref: s, date: s.date, start: s.start, end: s.end, title: c.name, sub: get.venue(s.venueId)?.name || '', color: sp.color, cancelled: s.status === 'cancelled', changed: s.exception, sportId: c.sportId, type: 'training' });
    }
  }
  if (!t || t === 'competition') {
    for (const c of db.competitions) {
      if (c.date < from || c.date > to) continue;
      if (c.status === 'draft' && !isAdmin()) continue;
      if (!canSeeComp(c)) continue;
      if (state.sportId && c.sportId !== state.sportId) continue;
      if (state.coachId && !c.staffIds.includes(state.coachId)) continue;
      if (state.venueId) continue;
      if (studentFilter || (r === 'parent')) {
        const ids = studentFilter ? new Set([studentFilter]) : famIds;
        if (!(idx.selByComp.get(c.id) || []).some(s => ids.has(s.studentId) && s.status !== 'proposed')) continue;
      }
      out.push({ uid: 'c:' + c.id, kind: 'comp', ref: c, date: c.date, start: c.start, end: c.end, title: c.name, sub: c.location, color: get.sport(c.sportId).color, cancelled: c.status === 'cancelled', sportId: c.sportId, type: 'competition' });
    }
  }
  for (const e of db.events) {
    if (t && t !== e.type) continue;
    if (state.sportId && e.sportId !== state.sportId) continue;
    if (state.venueId || state.coachId) continue;
    if ((r === 'student' || r === 'parent' || studentFilter) && e.type === 'camp') {
      const sids = studentFilter ? [studentFilter] : [...famIds];
      if (!sids.some(sid => (idx.enrByStudent.get(sid) || []).some(en => get.club(en.clubId).sportId === e.sportId && en.status === 'active'))) continue;
    }
    for (let d = e.date; d <= (e.endDate || e.date); d = addDays(d, 1)) {
      if (d < from || d > to) continue;
      out.push({ uid: `e:${e.id}:${d}`, kind: 'event', ref: e, date: d, start: e.start, end: e.end, title: e.title, sub: e.location, color: e.type === 'special' ? '#c9a227' : e.sportId ? get.sport(e.sportId).color : '#64748b', sportId: e.sportId, type: e.type });
    }
  }
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

function legendChips(evs) {
  const ids = [...new Set(evs.map(e => e.sportId).filter(Boolean))];
  return ids.map(id => sportChip(id, true)).join('') + (evs.some(e => e.kind === 'comp') ? `<span class="badge b-navy">${icon('trophy')} Competition</span>` : '') + (evs.some(e => e.cancelled) ? badge('Cancelled', 'muted') : '');
}

function gridView(evs, from, days) {
  const today = todayISO();
  const height = (H1 - H0) * PX;
  const cols = [];
  for (let i = 0; i < days; i++) cols.push(addDays(from, i));
  let html = `<div class="week" style="grid-template-columns:54px repeat(${days},minmax(${days === 1 ? 240 : 150}px,1fr))"><div class="week-head"></div>`;
  html += cols.map(d => `<div class="week-head ${d === today ? 'today' : ''}" data-day="${d}" style="cursor:pointer">${DAY_SHORT[dow(d) - 1]}<small>${fmtShort(d)}</small></div>`).join('');
  html += `<div class="wk-times" style="height:${height}px">${Array.from({ length: H1 - H0 }, (_, i) => `<span style="top:${i * PX}px">${String(H0 + i).padStart(2, '0')}:00</span>`).join('')}</div>`;
  for (const d of cols) {
    const dayEvs = evs.filter(e => e.date === d);
    // lane assignment for overlapping events
    const lanes = [];
    const placed = dayEvs.map(e => {
      const s = Math.max(minutes(e.start), H0 * 60), en = Math.min(Math.max(minutes(e.end), s + 30), H1 * 60);
      let lane = lanes.findIndex(endM => endM <= s);
      if (lane === -1) { lane = lanes.length; lanes.push(en); } else lanes[lane] = en;
      return { e, s, en, lane };
    });
    const n = Math.max(1, lanes.length);
    html += `<div class="wk-col" style="height:${height}px;background-size:100% ${PX}px">${placed.map(({ e, s, en, lane }) => `<div class="ev ${e.cancelled ? 'cancelled' : ''} ${e.kind === 'comp' ? 'comp' : ''}" data-ev="${esc(e.uid)}" style="--c:${e.color};top:${((s - H0 * 60) / 60) * PX}px;height:${((en - s) / 60) * PX - 2}px;left:calc(${(lane / n) * 100}% + 2px);width:calc(${100 / n}% - 4px);right:auto" title="${esc(e.title)} ${e.start}–${e.end}"><b>${e.kind === 'comp' ? '🏆 ' : ''}${esc(e.title)}</b>${e.start}–${e.end}${e.changed ? ' · changed' : ''}<br>${esc(e.sub)}</div>`).join('')}</div>`;
  }
  return html + '</div>';
}

function monthView(evs) {
  const { from, month } = range();
  const today = todayISO();
  let html = `<div class="month">${DAY_SHORT.map(d => `<div class="mh">${d}</div>`).join('')}`;
  for (let i = 0; i < 42; i++) {
    const d = addDays(from, i);
    if (i >= 35 && d.slice(0, 7) !== month) break;
    const dayEvs = evs.filter(e => e.date === d);
    const shown = dayEvs.slice(0, 4);
    html += `<div class="mday ${d.slice(0, 7) !== month ? 'out' : ''} ${d === today ? 'today' : ''}" data-day="${d}"><span class="mnum">${parseISO(d).getDate()}</span>
      ${shown.map(e => `<span class="mev ${e.kind === 'comp' ? 'comp' : ''} ${e.cancelled ? 'cancelled' : ''}" style="--c:${e.color}" data-ev="${esc(e.uid)}">${e.start} ${esc(e.title)}</span>`).join('')}
      ${dayEvs.length > 4 ? `<span class="mmore">+${dayEvs.length - 4} more</span>` : ''}</div>`;
  }
  return html + '</div>';
}

function agendaView(evs, from, to) {
  const today = todayISO();
  let html = '';
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dayEvs = evs.filter(e => e.date === d);
    if (!dayEvs.length) continue;
    html += `<div class="agenda-day"><h4 class="${d === today ? 'today' : ''}">${d === today ? 'Today · ' : ''}${fmtDate(d)}</h4>${dayEvs.map(e => `<div class="ag-item ${e.cancelled ? 'cancelled' : ''}" style="--c:${e.color}" data-ev="${esc(e.uid)}"><span class="ag-time">${e.start}–${e.end}</span><div class="grow"><b>${e.kind === 'comp' ? '🏆 ' : ''}${esc(e.title)}</b><br><small>${esc(e.sub)}${e.changed ? ' · time changed' : ''}</small></div>${e.cancelled ? badge('Cancelled', 'bad') : e.kind === 'comp' ? compStatus(e.ref.status) : e.type !== 'training' ? badge(TYPES.find(t => t[0] === e.type)?.[1] || e.type, 'gold') : ''}</div>`).join('')}</div>`;
  }
  return html || empty('Nothing scheduled in this period');
}

function gcalLink(e) {
  const fmt = (d, t) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${fmt(e.date, e.start)}/${fmt(e.date, e.end)}`, ctz: 'Europe/Zurich', location: e.sub || '', details: 'Le Régent Sports Hub' });
  return `https://calendar.google.com/calendar/render?${p}`;
}

function eventModal(e) {
  let body = '', actions = [{ label: 'Close' }];
  if (e.kind === 'session') {
    const s = e.ref, c = get.club(s.clubId);
    const staff = role() === 'admin' || role() === 'coach';
    body = `<dl class="kv"><dt>Club</dt><dd>${staff ? `<a href="#/clubs/${c.id}">${esc(c.name)}</a>` : esc(c.name)}</dd><dt>Sport</dt><dd>${sportChip(c.sportId, true)}</dd><dt>Date</dt><dd>${fmtDate(s.date)}</dd><dt>Time</dt><dd>${s.start}–${s.end}${s.exception ? ' ' + badge('Changed', 'warn') : ''}</dd><dt>Venue</dt><dd>${esc(get.venue(s.venueId)?.name)}</dd><dt>Coach(es)</dt><dd>${esc(c.coachIds.map(id => get.coach(id).name).join(', '))}</dd>${s.note ? `<dt>Note</dt><dd>${esc(s.note)}</dd>` : ''}<dt>Status</dt><dd>${s.status === 'cancelled' ? badge('Cancelled', 'bad') : badge('Scheduled', 'info')}</dd>${staff ? `<dt>Students</dt><dd>${rosterForSession(s).length}</dd>` : ''}</dl>`;
    if (staff && s.status !== 'cancelled' && s.date <= todayISO()) actions.unshift({ label: 'Open register', cls: 'btn-primary', onClick: () => { location.hash = `#/attendance/session/${s.id}`; } });
    if (canManageClub(c) && s.status !== 'cancelled') actions.unshift({ label: 'Change / cancel', onClick: () => { setTimeout(() => sessionChange(s), 10); } });
  } else if (e.kind === 'comp') {
    const c = e.ref;
    body = `<dl class="kv"><dt>Sport</dt><dd>${sportChip(c.sportId, true)}</dd><dt>Date</dt><dd>${fmtDate(c.date)} · ${c.start}–${c.end}</dd><dt>Venue</dt><dd>${esc(c.venue)}, ${esc(c.location)}</dd><dt>Organiser</dt><dd>${esc(c.organiser)} · host ${esc(c.host)}</dd><dt>Status</dt><dd>${compStatus(c.status)}</dd>${c.transport?.departureTime ? `<dt>Departure</dt><dd>${c.transport.departureTime} from ${esc(c.transport.departureLocation)} · return ${c.transport.returnTime}</dd>` : ''}</dl>`;
    actions.unshift({ label: 'Open competition', cls: 'btn-primary', onClick: () => { location.hash = `#/competitions/${c.id}`; } });
  } else {
    const ev = e.ref;
    body = `<dl class="kv"><dt>Type</dt><dd>${esc(TYPES.find(t => t[0] === ev.type)?.[1] || ev.type)}</dd><dt>Date</dt><dd>${fmtDate(ev.date)}${ev.endDate ? ' – ' + fmtDate(ev.endDate) : ''}</dd><dt>Time</dt><dd>${ev.start}–${ev.end}</dd><dt>Location</dt><dd>${esc(ev.location)}</dd>${ev.notes ? `<dt>Notes</dt><dd>${esc(ev.notes)}</dd>` : ''}</dl>`;
  }
  body += `<div class="row mt"><a class="btn btn-sm" target="_blank" rel="noopener" href="${gcalLink(e)}">${icon('link')} Add to Google Calendar</a><button class="btn btn-sm" id="oneIcs">${icon('download')} .ics</button></div>`;
  modal({ title: e.title, body, actions, onMount: root => { $('#oneIcs', root).onclick = () => exportICS([e], e.title); } });
}

function exportICS(evs, name = 'le-regent-sports') {
  const fmt = (d, t) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
  const escI = s => String(s || '').replace(/[,;\\]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Le Regent Sports Hub//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Le Régent Sports'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  for (const e of evs) {
    if (e.cancelled) continue;
    lines.push('BEGIN:VEVENT', `UID:${e.uid.replace(/[^a-z0-9:-]/gi, '')}@leregent-sports`, `DTSTAMP:${stamp}`, `DTSTART;TZID=Europe/Zurich:${fmt(e.date, e.start)}`, `DTEND;TZID=Europe/Zurich:${fmt(e.date, e.end)}`, `SUMMARY:${escI(e.title)}`, `LOCATION:${escI(e.sub)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  download(`${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`, lines.join('\r\n'), 'text/calendar');
  toast('Calendar file downloaded');
}
