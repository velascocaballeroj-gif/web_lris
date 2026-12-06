import { db, get, idx, commit, audit, notify, familyUserIds } from '../store.js';
import { isAdmin, role, myCoach, canSeeComp } from '../auth.js';
import { esc, $, $$, fmtDate, todayISO, uid, downloadCSV, addDays } from '../util.js';
import { icon, badge, sportChip, modal, toast, options, DataTable, empty, statCard, bar, printHtml, confirmDialog } from '../ui.js';
import { pageHead, compStatus } from './common.js';

const TRAVEL_STATUSES = ['selected', 'confirmed', 'participated'];

export function passengers(c) {
  const students = (idx.selByComp.get(c.id) || []).filter(s => TRAVEL_STATUSES.includes(s.status)).map(s => get.student(s.studentId)).filter(Boolean).sort((a, b) => a.last.localeCompare(b.last));
  const staff = c.staffIds.map(get.coach).filter(Boolean);
  return { students, staff, total: students.length + staff.length };
}
export function seats(c) { return (c.transport?.assignments || []).reduce((n, a) => n + (get.vehicle(a.vehicleId)?.seats || 0), 0); }
export function needsVehicles(c) { const t = c.transport?.type || ''; return !/home|none|parents|public/i.test(t); }
export function overCapacity(c) { return needsVehicles(c) && passengers(c).total > seats(c); }

export function transportSummary(c, staffView = true) {
  const t = c.transport || {};
  if (!needsVehicles(c)) return `<p>${badge(t.type || 'No transport', 'muted')}</p>${t.notes ? `<p class="muted">${esc(t.notes)}</p>` : ''}`;
  const p = passengers(c), cap = seats(c);
  return `<dl class="kv">
    <dt>Transport</dt><dd>${esc(t.type)}</dd>
    <dt>Departure</dt><dd>${esc(t.departureTime || 'TBC')} from ${esc(t.departureLocation || 'TBC')}</dd>
    <dt>Return</dt><dd>${esc(t.returnTime || 'TBC')} (approx.)</dd>
    ${staffView ? `<dt>Vehicles</dt><dd>${(t.assignments || []).map(a => `${esc(get.vehicle(a.vehicleId)?.name)} <small>(${get.vehicle(a.vehicleId)?.seats} seats · ${esc(a.driver || 'driver TBC')})</small>`).join('<br>') || 'Not assigned'}</dd>
    <dt>Passengers</dt><dd>${p.total} (${p.students.length} students + ${p.staff.length} staff) / ${cap} seats ${p.total > cap ? badge('Over capacity', 'bad') : badge('OK', 'ok')}</dd>` : ''}
    ${t.notes ? `<dt>Notes</dt><dd>${esc(t.notes)}</dd>` : ''}
  </dl>`;
}

export default function transport(el, params) {
  if (params[0]) return detail(el, params[0]);
  const today = todayISO();
  const coach = myCoach();
  const comps = db.competitions.filter(c => c.date >= addDays(today, -14) && c.status !== 'cancelled' && c.status !== 'draft' && (isAdmin() || c.staffIds.includes(coach?.id))).sort((a, b) => a.date.localeCompare(b.date));
  const travelling = comps.filter(needsVehicles);
  const over = travelling.filter(c => c.date >= today && overCapacity(c));
  const unassigned = travelling.filter(c => c.date >= today && !(c.transport?.assignments || []).length);
  el.innerHTML = `
    ${pageHead('Transport & Logistics', 'Vehicles, drivers and passenger lists for away fixtures', isAdmin() ? `<button class="btn" id="addVeh">${icon('plus')} Add vehicle</button>` : '')}
    <div class="stats">
      ${statCard({ label: 'Away trips (upcoming)', value: travelling.filter(c => c.date >= today).length, iconName: 'bus' })}
      ${statCard({ label: 'Over capacity', value: over.length, iconName: 'alert', tone: over.length ? 'bad' : 'ok' })}
      ${statCard({ label: 'Vehicles not assigned', value: unassigned.length, iconName: 'flag', tone: unassigned.length ? 'warn' : 'ok' })}
      ${statCard({ label: 'Fleet', value: db.vehicles.length, sub: `${db.vehicles.reduce((n, v) => n + v.seats, 0)} seats in total`, iconName: 'layers', tone: 'gold' })}
    </div>
    ${over.length ? `<div class="alert bad">${icon('alert')}<div><b>Capacity exceeded:</b> ${over.map(c => `<a href="#/transport/${c.id}">${esc(c.name)}</a>`).join(', ')}</div></div>` : ''}
    <div class="card"><div class="card-head"><h3>${icon('trophy')} Competition travel</h3></div><div id="tTable"></div></div>
    <div class="card mt"><div class="card-head"><h3>${icon('bus')} Vehicle fleet</h3></div><div id="vTable"></div></div>`;
  new DataTable($('#tTable', el), {
    rows: comps, exportName: 'competition-transport', onRow: c => { location.hash = `#/transport/${c.id}`; },
    columns: [
      { label: 'Date', value: c => c.date, render: c => fmtDate(c.date) },
      { label: 'Competition', value: c => c.name, render: c => `<b>${esc(c.name)}</b><br>${sportChip(c.sportId, true)}` },
      { label: 'Destination', value: c => c.location },
      { label: 'Transport', value: c => c.transport?.type },
      { label: 'Departure', value: c => c.transport?.departureTime || '', render: c => needsVehicles(c) ? `${esc(c.transport.departureTime || 'TBC')} → ${esc(c.transport.returnTime || 'TBC')}` : '—' },
      { label: 'Vehicles', value: c => (c.transport?.assignments || []).map(a => get.vehicle(a.vehicleId)?.name).join(', '), render: c => needsVehicles(c) ? ((c.transport?.assignments || []).map(a => esc(get.vehicle(a.vehicleId)?.name)).join('<br>') || badge('Not assigned', 'warn')) : '—' },
      { label: 'Passengers / seats', value: c => passengers(c).total, render: c => { if (!needsVehicles(c)) return '—'; const p = passengers(c).total, s = seats(c); return `<div class="capacity"><span>${p} / ${s}</span>${bar(s ? (p / s) * 100 : 100, p > s ? 'bad' : 'ok')}</div>`; } },
      { label: 'Status', value: c => c.status, render: c => compStatus(c.status) },
    ],
  });
  new DataTable($('#vTable', el), {
    rows: db.vehicles, search: false,
    columns: [
      { label: 'Vehicle', value: v => v.name, render: v => `<b>${esc(v.name)}</b>` },
      { label: 'Type', value: v => v.type },
      { label: 'Passenger seats', cls: 'num', value: v => v.seats },
      { label: 'Registration', value: v => v.plate },
      { label: 'Next trip', value: v => nextTrip(v)?.date || '', render: v => { const n = nextTrip(v); return n ? `${fmtDate(n.date, false)} — ${esc(n.name)}` : '—'; } },
      ...(isAdmin() ? [{ label: '', csv: false, sort: false, render: v => `<button class="btn btn-sm btn-ghost" data-ev="${v.id}">${icon('edit')}</button>` }] : []),
    ],
  });
  $('#addVeh', el)?.addEventListener('click', () => vehicleForm());
  el.querySelector('#vTable').onclick = e => { const b = e.target.closest('[data-ev]'); if (b) vehicleForm(get.vehicle(b.dataset.ev)); };
}

function nextTrip(v) { const t = todayISO(); return db.competitions.filter(c => c.date >= t && c.status !== 'cancelled' && (c.transport?.assignments || []).some(a => a.vehicleId === v.id)).sort((a, b) => a.date.localeCompare(b.date))[0]; }

function detail(el, id) {
  const c = get.comp(id);
  if (!c || !(isAdmin() || c.staffIds.includes(myCoach()?.id))) { el.innerHTML = empty('Not found or not accessible'); return; }
  const t = c.transport ||= { type: 'Minibus', departureLocation: '', departureTime: '', returnTime: '', assignments: [], notes: '' };
  const p = passengers(c), cap = seats(c);
  const admin = isAdmin();
  const busy = new Set(db.competitions.filter(x => x.id !== c.id && x.date === c.date && x.status !== 'cancelled').flatMap(x => (x.transport?.assignments || []).map(a => a.vehicleId)));
  el.innerHTML = `
    ${pageHead(`Transport — ${c.name}`, `${sportChip(c.sportId)} ${fmtDate(c.date)} · ${esc(c.venue)}, ${esc(c.location)}`,
      `<button class="btn" id="csvP">${icon('download')} Passenger list (CSV)</button><button class="btn" id="printP">${icon('printer')} Print</button>`,
      `<a href="#/transport">Transport</a> › <a href="#/competitions/${c.id}">Competition</a>`)}
    ${needsVehicles(c) && p.total > cap ? `<div class="alert bad">${icon('alert')}<div><b>Vehicle capacity exceeded:</b> ${p.total} passengers for ${cap} seats. Assign another vehicle or reduce the squad.</div></div>` : ''}
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('bus')} Travel arrangements</h3></div>
        <form id="tf">
          <label class="field"><span>Transport type</span><select name="type" ${admin ? '' : 'disabled'}>${options(['Minibus', 'Coach', 'Van', 'Public transport', 'Parents', 'None (home fixture)'], t.type)}</select></label>
          <label class="field"><span>Departure location</span><input name="departureLocation" value="${esc(t.departureLocation)}" ${admin ? '' : 'disabled'}></label>
          <div class="field-row"><label class="field"><span>Departure time</span><input type="time" name="departureTime" value="${t.departureTime}" ${admin ? '' : 'disabled'}></label><label class="field"><span>Return time</span><input type="time" name="returnTime" value="${t.returnTime}" ${admin ? '' : 'disabled'}></label></div>
          <h4>Vehicles & drivers</h4>
          <div id="asg">${(t.assignments.length ? t.assignments : []).map((a, i) => asgRow(a, busy, admin)).join('')}</div>
          ${admin ? `<button type="button" class="btn btn-sm" id="addAsg">${icon('plus')} Assign vehicle</button>` : ''}
          <label class="field mt"><span>Notes for families</span><textarea name="notes" rows="2" ${admin ? '' : 'disabled'}>${esc(t.notes || '')}</textarea></label>
          ${admin ? `<label class="check"><input type="checkbox" id="tNotify"> Notify travelling students and families of changes</label><button class="btn btn-primary" type="submit">Save logistics</button>` : ''}
        </form></div>
      <div class="card"><div class="card-head"><h3>${icon('users')} Passenger list</h3><span class="badge ${p.total > cap && needsVehicles(c) ? 'b-bad' : 'b-ok'}">${p.total} / ${cap} seats</span></div>
        <h4>Staff attending (${p.staff.length})</h4>
        <ul class="list">${p.staff.map(s => `<li><div class="li-main"><b>${esc(s.name)}</b><small>${esc(s.phone)}</small></div></li>`).join('') || `<li>${empty('No staff assigned')}</li>`}</ul>
        <h4 class="mt">Students (${p.students.length})</h4>
        <table class="simple-table"><thead><tr><th>#</th><th>Student</th><th>Year</th><th>House</th></tr></thead><tbody>${p.students.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${s.grade}</td><td>${esc(s.house)}</td></tr>`).join('') || `<tr><td colspan="4">${empty('No students selected yet')}</td></tr>`}</tbody></table>
        <p class="hint mt">Passengers = students selected/confirmed for the competition plus assigned staff. Drivers are not counted.</p>
      </div>
    </div>`;
  if (admin) {
    $('#addAsg', el).onclick = () => $('#asg', el).insertAdjacentHTML('beforeend', asgRow({ vehicleId: '', driver: '' }, busy, true));
    $('#asg', el).onclick = e => { if (e.target.closest('[data-rm]')) e.target.closest('.asg').remove(); };
    $('#tf', el).onsubmit = e => {
      e.preventDefault();
      const f = e.target;
      const assignments = $$('.asg', f).map(r => ({ vehicleId: $('[name=vehicleId]', r).value, driver: $('[name=driver]', r).value.trim() })).filter(a => a.vehicleId);
      Object.assign(t, { type: f.type.value, departureLocation: f.departureLocation.value.trim(), departureTime: f.departureTime.value, returnTime: f.returnTime.value, notes: f.notes.value.trim(), assignments });
      audit('Transport updated', 'competition', c.id, `${assignments.length} vehicle(s), departure ${t.departureTime}`);
      if ($('#tNotify', el).checked) notify([...p.students.flatMap(s => familyUserIds(s.id)), ...c.staffIds.map(s => `u-${s}`)], { type: 'schedule', title: 'Travel arrangements updated', body: `${c.name}: depart ${t.departureTime || 'TBC'} from ${t.departureLocation || 'TBC'}, return ${t.returnTime || 'TBC'}.`, link: `#/competitions/${c.id}` });
      commit(); toast(overCapacity(c) ? 'Saved — capacity still exceeded' : 'Logistics saved', overCapacity(c) ? 'bad' : 'ok');
    };
  }
  const rows = () => [['Role', 'Name', 'Year', 'House', 'Student ID', 'Emergency contact'], ...p.staff.map(s => ['Staff', s.name, '', '', '', s.phone]), ...p.students.map(s => ['Student', s.name, s.grade, s.house, s.studentId, idx.parentOf.get(s.id)?.name || ''])];
  $('#csvP', el).onclick = () => { downloadCSV(`passengers-${c.name.replace(/\W+/g, '-')}.csv`, rows()); audit('Passenger list exported', 'competition', c.id, ''); };
  $('#printP', el).onclick = () => printHtml(`Passenger list — ${c.name}`, `<h1>${esc(c.name)}</h1><p>${fmtDate(c.date)} · Depart ${esc(t.departureTime || 'TBC')} from ${esc(t.departureLocation || 'TBC')} · Return ${esc(t.returnTime || 'TBC')}</p><p>Vehicles: ${(t.assignments || []).map(a => `${esc(get.vehicle(a.vehicleId)?.name)} (${esc(a.driver || 'driver TBC')})`).join(', ') || '—'}</p><table class="simple-table"><thead><tr>${rows()[0].map(h => `<th>${h}</th>`).join('')}<th>✓ Out</th><th>✓ Back</th></tr></thead><tbody>${rows().slice(1).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}<td>☐</td><td>☐</td></tr>`).join('')}</tbody></table><p>Total passengers: ${p.total} / ${cap} seats</p>`);
}

function asgRow(a, busy, admin) {
  return `<div class="field-row asg"><label class="field"><span>Vehicle</span><select name="vehicleId" ${admin ? '' : 'disabled'}>${options(db.vehicles.map(v => [v.id, `${v.name} (${v.seats} seats)${busy.has(v.id) ? ' — busy that day' : ''}`]), a.vehicleId, { empty: 'Select…' })}</select></label>
    <label class="field"><span>Driver</span><input name="driver" value="${esc(a.driver || '')}" ${admin ? '' : 'disabled'}></label>${admin ? `<button type="button" class="btn btn-sm btn-ghost" data-rm style="align-self:center">${icon('trash')}</button>` : ''}</div>`;
}

function vehicleForm(v = null) {
  modal({
    title: v ? 'Edit vehicle' : 'Add vehicle',
    body: `<form id="vf"><label class="field"><span>Name</span><input name="name" required value="${esc(v?.name || '')}"></label>
      <div class="field-row"><label class="field"><span>Type</span><select name="type">${options(['Minibus', 'Van', 'Coach', 'Car'], v?.type || 'Minibus')}</select></label><label class="field"><span>Passenger seats</span><input type="number" min="1" name="seats" required value="${v?.seats || 8}"></label></div>
      <label class="field"><span>Registration</span><input name="plate" value="${esc(v?.plate || '')}"></label></form>`,
    actions: [
      ...(v ? [{ label: 'Delete', cls: 'btn-danger', onClick: async () => { if (db.competitions.some(c => (c.transport?.assignments || []).some(a => a.vehicleId === v.id) && c.date >= todayISO())) { toast('Vehicle is assigned to upcoming trips.', 'bad'); return false; } db.vehicles = db.vehicles.filter(x => x !== v); audit('Vehicle deleted', 'vehicle', v.id, v.name); commit(); } }] : []),
      { label: 'Cancel' },
      {
        label: 'Save', cls: 'btn-primary', onClick: root => {
          const f = $('#vf', root);
          if (!f.reportValidity()) return false;
          const data = { name: f.name.value.trim(), type: f.type.value, seats: +f.seats.value, plate: f.plate.value.trim() };
          if (v) Object.assign(v, data); else db.vehicles.push({ id: uid('v'), ...data });
          audit(v ? 'Vehicle updated' : 'Vehicle added', 'vehicle', v?.id || '', data.name);
          commit(); toast('Vehicle saved');
        },
      },
    ],
  });
}
