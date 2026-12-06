import { db, get, idx, commit, audit, notify, currentYearId, familyUserIds, adminUserIds } from '../store.js';
import { isAdmin, role, me, myCoach, myChildren, canSeeComp, isCompStaff, visibleStudentIds } from '../auth.js';
import { SEL, COMP_STATUS, isParticipation, participations, attItems, attStats } from '../calc.js';
import { esc, $, $$, fmtDate, todayISO, uid, monthKey, monthLabel, groupBy, byName, downloadCSV, ordinal, addDays, fmtDateTime } from '../util.js';
import { icon, badge, sportChip, modal, toast, options, filterBar, bindFilters, DataTable, empty, statCard, tabs, confirmDialog, avatar, printHtml, pctBadge } from '../ui.js';
import { pageHead, sportOptions, yearOptions, termOptions, coachOptions, compStatus, studentLink, compTile, coachNames } from './common.js';
import { transportSummary } from './transport.js';

const state = { yearId: '', sportId: '', status: '', organiser: '', gender: '', ageCat: '', view: 'list' };
const ORGANISERS = ['SGIS', 'ADISR', 'School', 'External'];

export default function competitions(el, params, query) {
  if (params[0]) return detail(el, params[0], params[1] || 'overview');
  if (!state.yearId) state.yearId = currentYearId();
  if (query.status && !state._q) { state.status = query.status; state._q = true; }
  const staff = role() === 'admin' || role() === 'coach';
  let list = db.competitions.filter(c => canSeeComp(c) && (c.status !== 'draft' || isAdmin()));
  if (state.yearId) list = list.filter(c => c.yearId === state.yearId);
  if (state.sportId) list = list.filter(c => c.sportId === state.sportId);
  if (state.status) list = list.filter(c => c.status === state.status);
  if (state.organiser) list = list.filter(c => c.organiser === state.organiser);
  if (state.gender) list = list.filter(c => state.gender === 'mixed' ? !c.gender : c.gender === state.gender);
  if (state.ageCat) list = list.filter(c => c.ageCategories.includes(state.ageCat));
  list.sort((a, b) => a.date.localeCompare(b.date));
  const kids = new Set(myChildren().map(k => k.id));
  const parts = list.reduce((n, c) => n + (idx.selByComp.get(c.id) || []).filter(s => isParticipation(s, c) && (staff || kids.has(s.studentId))).length, 0);

  el.innerHTML = `
    ${pageHead('Competitions', 'Fixtures, selections, results and school representation', `${isAdmin() ? `<button class="btn btn-primary" id="newComp">${icon('plus')} New competition</button>` : ''}`)}
    ${filterBar([
      { key: 'yearId', label: 'Academic year', options: yearOptions(), all: 'All years' },
      { key: 'sportId', label: 'Sport', options: sportOptions(true), all: 'All sports' },
      { key: 'status', label: 'Status', options: Object.entries(COMP_STATUS).filter(([k]) => k !== 'draft' || isAdmin()).map(([k, v]) => [k, v.label]), all: 'Any status' },
      { key: 'organiser', label: 'Organiser', options: ORGANISERS.map(o => [o, o === 'School' ? 'Le Régent' : o]), all: 'All organisers' },
      { key: 'ageCat', label: 'Age category', options: ['U11', 'U12', 'U14', 'U15', 'U16', 'U17', 'U18', 'U19', 'Open'].map(a => [a, a]), all: 'All ages' },
      { key: 'gender', label: 'Gender', options: [['F', 'Girls'], ['M', 'Boys'], ['mixed', 'Mixed / open']], all: 'All' },
    ], state)}
    <div class="stats">
      ${statCard({ label: 'Competitions', value: list.length, iconName: 'trophy' })}
      ${statCard({ label: 'Upcoming', value: list.filter(c => c.date >= todayISO() && !['cancelled', 'completed'].includes(c.status)).length, iconName: 'clock', tone: 'info' })}
      ${statCard({ label: 'Completed', value: list.filter(c => c.status === 'completed').length, iconName: 'check', tone: 'ok' })}
      ${statCard({ label: staff ? 'Student participations' : 'Participations', value: parts, iconName: 'users', tone: 'gold' })}
    </div>
    <div class="card">
      <div class="card-head"><div class="btn-group">${[['list', 'List'], ['calendar', 'Calendar'], ['sport', 'By sport']].map(([k, l]) => `<button data-view="${k}" class="${state.view === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div id="compBody"></div>
    </div>`;
  bindFilters(el, state, () => competitions(el, params, {}));
  $$('[data-view]', el).forEach(b => b.onclick = () => { state.view = b.dataset.view; competitions(el, params, {}); });
  $('#newComp', el)?.addEventListener('click', () => compForm());
  const body = $('#compBody', el);
  const selCount = c => (idx.selByComp.get(c.id) || []).filter(s => !['declined', 'withdrawn', 'proposed'].includes(s.status)).length;
  if (state.view === 'list') {
    new DataTable(body, {
      rows: list, exportName: 'competitions', onRow: c => { location.hash = `#/competitions/${c.id}`; },
      columns: [
        { label: 'Date', value: c => c.date, render: c => `<span class="nowrap">${fmtDate(c.date)}</span>` },
        { label: 'Competition', value: c => c.name, render: c => `<b>${esc(c.name)}</b><br><small>${esc(c.ageCategories)}</small>` },
        { label: 'Sport', value: c => get.sport(c.sportId).name, render: c => sportChip(c.sportId, true) },
        { label: 'Organiser', value: c => c.organiser },
        { label: 'Location', value: c => c.location },
        ...(staff ? [{ label: 'Squad', cls: 'num', value: c => selCount(c) }] : [{ label: 'My status', value: c => myStatus(c), render: c => myStatus(c, true) }]),
        { label: 'Status', value: c => COMP_STATUS[c.status].label, render: c => compStatus(c.status) },
      ],
    });
  } else if (state.view === 'calendar') {
    const byMonth = groupBy(list, c => monthKey(c.date));
    body.innerHTML = [...byMonth.entries()].map(([m, cs]) => `<h3 class="mt mb">${monthLabel(m, true)}</h3><ul class="list">${cs.map(c => `<li>${compTile(c)}<div class="li-main"><b><a href="#/competitions/${c.id}">${esc(c.name)}</a></b><small>${sportChip(c.sportId, true)} ${esc(c.location)} · ${c.start}–${c.end} · ${esc(c.organiser)}</small></div>${staff ? `<small>${selCount(c)} students</small>` : myStatus(c, true)}${compStatus(c.status)}</li>`).join('')}</ul>`).join('') || empty('No competitions');
  } else {
    const bySport = groupBy(list, c => c.sportId);
    body.innerHTML = `<div class="grid g2">${[...bySport.entries()].sort((a, b) => get.sport(a[0]).name.localeCompare(get.sport(b[0]).name)).map(([sid, cs]) => `<div class="card"><div class="card-head"><h3>${sportChip(sid)}</h3><small>${cs.length} event${cs.length === 1 ? '' : 's'}</small></div><ul class="list">${cs.map(c => `<li>${compTile(c)}<div class="li-main"><b><a href="#/competitions/${c.id}">${esc(c.name)}</a></b><small>${esc(c.location)}</small></div>${compStatus(c.status)}</li>`).join('')}</ul></div>`).join('') || empty('No competitions')}</div>`;
  }
}

function myStatus(c, html = false) {
  const kids = new Set(myChildren().map(k => k.id));
  const s = (idx.selByComp.get(c.id) || []).filter(x => kids.has(x.studentId) && x.status !== 'proposed');
  if (!html) return s.map(x => SEL[x.status].label).join(', ');
  return s.map(x => badge(`${myChildren().length > 1 ? get.student(x.studentId).first + ': ' : ''}${SEL[x.status].label}`, SEL[x.status].cls)).join(' ');
}

/* ---------------- detail ---------------- */
function detail(el, id, tab) {
  const c = get.comp(id);
  if (!c || !canSeeComp(c)) { el.innerHTML = empty('Competition not found or not accessible'); return; }
  const staff = role() === 'admin' || role() === 'coach';
  if (!staff) return familyDetail(el, c);
  const sels = (idx.selByComp.get(c.id) || []);
  const countBy = st => sels.filter(s => s.status === st).length;
  const canResult = isAdmin() || isCompStaff(c) || myCoach()?.sportIds.includes(c.sportId);
  el.innerHTML = `
    ${pageHead(c.name, `${sportChip(c.sportId)} ${compStatus(c.status)} ${c.gender ? badge(c.gender === 'F' ? 'Girls' : 'Boys', 'muted') : ''} · ${fmtDate(c.date)} · ${esc(c.location)}`,
      `<button class="btn" id="printRoster">${icon('printer')} Print</button>${isAdmin() ? `<button class="btn" id="editComp">${icon('edit')} Edit</button><button class="btn btn-primary" id="statusComp">${icon('flag')} Change status</button>` : ''}`,
      `<a href="#/competitions">Competitions</a> › ${esc(get.year(c.yearId).name)}`)}
    ${c.status === 'cancelled' ? `<div class="alert bad">${icon('alert')}<div>Cancelled${c.cancelReason ? ` — ${esc(c.cancelReason)}` : ''}. Selections for cancelled events are not counted as participations.</div></div>` : ''}
    <div class="stats">
      ${statCard({ label: 'Selected / confirmed', value: countBy('selected') + countBy('confirmed'), sub: `${countBy('proposed')} proposed · ${countBy('reserve')} reserves`, iconName: 'users' })}
      ${statCard({ label: 'Participated', value: countBy('participated'), sub: `${countBy('dna')} did not attend · ${countBy('withdrawn')} withdrawn`, iconName: 'check', tone: 'ok' })}
      ${statCard({ label: 'Maximum participants', value: c.maxParticipants, sub: c.regDeadline ? `Registration deadline ${fmtDate(c.regDeadline, false)}` : '', iconName: 'flag', tone: 'gold' })}
      ${statCard({ label: 'Medals', value: sels.filter(s => s.result?.medal).length + (c.teamResult?.medal ? 1 : 0), sub: c.teamResult ? `Team: ${ordinal(c.teamResult.position)} of ${c.teamResult.outOf}` : '', iconName: 'award', tone: 'navy' })}
    </div>
    ${tabs([['overview', 'Overview'], ['roster', 'Selection & roster', sels.length], ['results', 'Results']], tab, `#/competitions/${c.id}`)}
    <div id="ctab"></div>`;
  const body = $('#ctab', el);
  if (tab === 'roster') rosterTab(body, c);
  else if (tab === 'results') resultsTab(body, c, canResult);
  else overviewTab(body, c);
  $('#editComp', el)?.addEventListener('click', () => compForm(c));
  $('#statusComp', el)?.addEventListener('click', () => statusForm(c));
  $('#printRoster', el).onclick = () => printHtml(`${c.name} — squad list`, `<h1>${esc(c.name)}</h1><p>${fmtDate(c.date)} · ${c.start}–${c.end} · ${esc(c.venue)}, ${esc(c.location)}</p><p>Staff: ${esc(coachNames(c.staffIds))}</p>
    ${c.transport?.departureTime ? `<p>Departure ${c.transport.departureTime} from ${esc(c.transport.departureLocation)} · Return ${c.transport.returnTime}</p>` : ''}
    <table class="simple-table"><thead><tr><th>Student</th><th>Year</th><th>Status</th><th>Category</th><th>Result</th></tr></thead><tbody>${sels.filter(s => !['declined', 'proposed'].includes(s.status)).map(s => { const st = get.student(s.studentId); return `<tr><td>${esc(st.name)}</td><td>${st.grade}</td><td>${SEL[s.status].label}</td><td>${esc(s.result?.category || '')}</td><td>${s.result?.position ? ordinal(s.result.position) : ''} ${esc(s.result?.timeScore || '')} ${esc(s.result?.medal || '')}</td></tr>`; }).join('')}</tbody></table>`);
}

function overviewTab(el, c) {
  el.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>${icon('info')} Competition details</h3></div>
      <dl class="kv">
        <dt>Sport</dt><dd>${esc(get.sport(c.sportId).name)}</dd>
        <dt>Organiser</dt><dd>${esc(c.organiser === 'School' ? 'Le Régent (school event)' : c.organiser)}</dd>
        <dt>Date & time</dt><dd>${fmtDate(c.date)} · ${c.start}–${c.end}</dd>
        <dt>Venue</dt><dd>${esc(c.venue)}</dd>
        <dt>Location</dt><dd>${esc(c.location)}</dd>
        <dt>Host school</dt><dd>${esc(c.host)}</dd>
        <dt>Format</dt><dd>${c.format === 'team' ? 'Team competition' : 'Individual competition'}</dd>
        <dt>Age categories</dt><dd>${esc(c.ageCategories)}</dd>
        <dt>Eligibility</dt><dd>Year ${c.gradeMin}–${c.gradeMax}${c.gender ? ` · ${c.gender === 'F' ? 'Girls' : 'Boys'}` : ''}</dd>
        <dt>Registration deadline</dt><dd>${fmtDate(c.regDeadline)}${c.regDeadline >= todayISO() && c.regDeadline <= addDays(todayISO(), 7) ? ' ' + badge('Closing soon', 'warn') : ''}</dd>
        <dt>Max participants</dt><dd>${c.maxParticipants}</dd>
        <dt>Staff</dt><dd>${c.staffIds.map(s => `<a href="#/coaches/${s}">${esc(get.coach(s).name)}</a>`).join(', ') || '—'}</dd>
        ${c.description ? `<dt>Notes</dt><dd>${esc(c.description)}</dd>` : ''}
      </dl></div>
    <div class="card"><div class="card-head"><h3>${icon('bus')} Transport & logistics</h3>${role() === 'admin' ? `<a class="btn btn-sm" href="#/transport/${c.id}">Manage</a>` : ''}</div>${transportSummary(c)}</div>
  </div>`;
}

function rosterTab(el, c) {
  const admin = isAdmin();
  const coach = role() === 'coach';
  const sels = (idx.selByComp.get(c.id) || []).slice().sort((a, b) => Object.keys(SEL).indexOf(a.status) - Object.keys(SEL).indexOf(b.status) || get.student(a.studentId).name.localeCompare(get.student(b.studentId).name));
  const active = sels.filter(s => ['selected', 'confirmed'].includes(s.status)).length;
  const allowed = admin ? Object.keys(SEL) : [];
  el.innerHTML = `
    ${active > c.maxParticipants ? `<div class="alert warn">${icon('alert')}<div>${active} students selected/confirmed — above the maximum of ${c.maxParticipants}.</div></div>` : ''}
    <div class="card">
      <div class="card-head"><h3>${icon('users')} Competition roster</h3>
        <div class="row">${admin || coach ? `<button class="btn btn-sm btn-primary" id="addSel">${icon('plus')} ${admin ? 'Add students' : 'Propose students'}</button>` : ''}
        ${admin && c.status === 'completed' && sels.some(s => s.status === 'confirmed' || s.status === 'selected') ? `<button class="btn btn-sm btn-gold" id="markPart">${icon('check')} Mark confirmed as participated</button>` : ''}
        ${admin && sels.some(s => s.status === 'proposed') ? `<button class="btn btn-sm" id="selectAll">Select all proposed</button>` : ''}</div></div>
      <p class="hint">Selection is distinct from participation: only students marked <b>Participated</b> in a <b>completed</b> event count towards representation totals. ${coach ? 'Coaches can propose students; the Athletic Director confirms selections.' : ''}</p>
      <div id="rosterT"></div>
    </div>`;
  new DataTable($('#rosterT', el), {
    rows: sels, exportName: `${c.name}-roster`, empty: 'No students selected yet',
    columns: [
      { label: 'Student', value: s => get.student(s.studentId).name, render: s => `<div class="cell-main">${avatar(get.student(s.studentId).name, get.sport(c.sportId).color, 'sm')}<span><b>${studentLink(s.studentId)}</b><small>${esc(get.student(s.studentId).studentId)}</small></span></div>` },
      { label: 'Year', value: s => get.student(s.studentId).grade, render: s => 'Y' + get.student(s.studentId).grade },
      { label: 'Gender', value: s => get.student(s.studentId).gender },
      { label: 'Season att.', cls: 'num', csv: false, value: s => attStats(attItems({ studentId: s.studentId, yearId: c.yearId, sportId: c.sportId })).pct, render: s => pctBadge(attStats(attItems({ studentId: s.studentId, yearId: c.yearId, sportId: c.sportId })).pct) },
      { label: 'Status', value: s => SEL[s.status].label, render: s => admin ? `<select data-sel="${s.id}" class="btn-sm">${options(allowed.map(k => [k, SEL[k].label]), s.status)}</select>` : badge(SEL[s.status].label, SEL[s.status].cls) },
      { label: 'Updated', value: s => s.updatedAt, render: s => `<small>${fmtDateTime(s.updatedAt)}</small>` },
      ...(admin ? [{ label: '', csv: false, sort: false, render: s => `<button class="btn btn-sm btn-ghost" data-rm="${s.id}" title="Remove">${icon('trash')}</button>` }] : []),
    ],
  });
  el.onchange = e => {
    const sel = e.target.closest('[data-sel]');
    if (!sel) return;
    const s = db.selections.find(x => x.id === sel.dataset.sel);
    setSelStatus(c, s, sel.value);
    commit(); toast(`${get.student(s.studentId).name}: ${SEL[s.status].label}`);
  };
  el.onclick = async e => {
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      const s = db.selections.find(x => x.id === rm.dataset.rm);
      if (await confirmDialog('Remove from roster', `Remove ${get.student(s.studentId).name} from this competition's roster? Use “Withdrawn” instead to keep a record.`, 'Remove', true)) {
        db.selections = db.selections.filter(x => x !== s);
        audit('Removed from competition roster', 'competition', c.id, get.student(s.studentId).name);
        commit();
      }
    }
  };
  $('#addSel', el)?.addEventListener('click', () => addSelections(c));
  $('#markPart', el)?.addEventListener('click', () => {
    let n = 0;
    for (const s of sels) if (s.status === 'confirmed' || s.status === 'selected') { setSelStatus(c, s, 'participated', false); n++; }
    audit('Bulk participation recorded', 'competition', c.id, `${n} student(s)`);
    commit(); toast(`${n} marked as participated`);
  });
  $('#selectAll', el)?.addEventListener('click', () => {
    let n = 0;
    for (const s of sels) if (s.status === 'proposed') { setSelStatus(c, s, 'selected'); n++; }
    commit(); toast(`${n} student(s) selected and notified`);
  });
}

function setSelStatus(c, s, status, withNotify = true) {
  const old = s.status;
  if (old === status) return;
  s.status = status; s.updatedAt = new Date().toISOString(); s.updatedBy = me().id;
  audit('Selection status changed', 'competition', c.id, `${get.student(s.studentId).name}: ${SEL[old].label} → ${SEL[status].label}`);
  if (withNotify && ['selected', 'confirmed', 'reserve'].includes(status) && c.date >= todayISO()) {
    notify(familyUserIds(s.studentId), { type: 'selection', title: status === 'reserve' ? 'Named as reserve' : 'Competition selection', body: `${get.student(s.studentId).name} — ${SEL[status].label} for ${c.name} (${fmtDate(c.date)}).`, link: `#/competitions/${c.id}` });
  }
}

function addSelections(c) {
  const admin = isAdmin();
  const already = new Set((idx.selByComp.get(c.id) || []).map(s => s.studentId));
  const inSport = new Set(db.enrolments.filter(e => e.status === 'active' && get.club(e.clubId).yearId === c.yearId && get.club(e.clubId).sportId === c.sportId).map(e => e.studentId));
  const v = visibleStudentIds();
  const cands = db.students.filter(s => s.status === 'Active' && !already.has(s.id) && (!v || v.has(s.id) || inSport.has(s.id)));
  const render = (onlySport, onlyElig, q) => cands.filter(s => (!onlySport || inSport.has(s.id)) && (!onlyElig || (s.grade >= c.gradeMin && s.grade <= c.gradeMax && (!c.gender || s.gender === c.gender))) && (!q || s.name.toLowerCase().includes(q)))
    .sort((a, b) => (inSport.has(b.id) - inSport.has(a.id)) || a.name.localeCompare(b.name))
    .map(s => `<label><input type="checkbox" value="${s.id}"> ${esc(s.name)} <small>Y${s.grade}${inSport.has(s.id) ? ' · ' + esc(get.sport(c.sportId).name) : ''}</small></label>`).join('') || empty('No students match');
  modal({
    title: admin ? 'Add students to the roster' : 'Propose students', wide: true,
    body: `<div class="row mb"><label class="search grow">${icon('search')}<input id="asQ" type="search" placeholder="Search students"></label>
      <label class="check" style="margin:0"><input type="checkbox" id="asSport" checked> ${esc(get.sport(c.sportId).name)} club members</label>
      <label class="check" style="margin:0"><input type="checkbox" id="asElig" checked> Eligible age/gender</label></div>
      <div class="check-grid" id="asList" style="max-height:340px">${render(true, true, '')}</div>
      ${admin ? `<label class="field mt"><span>Initial status</span><select id="asStatus">${options(['proposed', 'selected', 'confirmed', 'reserve'].map(k => [k, SEL[k].label]), 'selected')}</select></label>` : ''}`,
    actions: [{ label: 'Cancel' }, {
      label: admin ? 'Add to roster' : 'Propose', cls: 'btn-primary', onClick: root => {
        const ids = $$('#asList input:checked', root).map(i => i.value);
        if (!ids.length) { toast('Select at least one student.', 'bad'); return false; }
        const status = admin ? $('#asStatus', root).value : 'proposed';
        for (const sid of ids) {
          const s = { id: uid('sel'), competitionId: c.id, studentId: sid, status: 'proposed', updatedAt: new Date().toISOString(), proposedBy: me().id };
          db.selections.push(s);
          if (status !== 'proposed') setSelStatus(c, s, status);
        }
        audit(admin ? 'Students added to competition' : 'Students proposed for competition', 'competition', c.id, `${ids.length} student(s)`);
        if (!admin) notify(adminUserIds(), { type: 'selection', title: 'Students proposed for competition', body: `${me().name} proposed ${ids.length} student(s) for ${c.name}.`, link: `#/competitions/${c.id}/roster` });
        commit(); toast(`${ids.length} student(s) ${admin ? 'added' : 'proposed'}`);
      },
    }],
    onMount: root => {
      const re = () => { $('#asList', root).innerHTML = render($('#asSport', root).checked, $('#asElig', root).checked, $('#asQ', root).value.toLowerCase()); };
      $('#asQ', root).oninput = re; $('#asSport', root).onchange = re; $('#asElig', root).onchange = re;
    },
  });
}

function resultsTab(el, c, canEdit) {
  const sels = (idx.selByComp.get(c.id) || []).filter(s => ['participated', 'dna', 'confirmed', 'selected'].includes(s.status)).sort((a, b) => (a.result?.position || 999) - (b.result?.position || 999));
  const editable = canEdit && c.date <= todayISO() && c.status !== 'cancelled';
  const cats = c.ageCategories.split(',').map(x => x.trim());
  el.innerHTML = `
    ${!editable && c.date > todayISO() ? `<div class="alert">${icon('info')}<div>Results can be entered on or after the competition date.</div></div>` : ''}
    ${c.format === 'team' ? `<div class="card mb"><div class="card-head"><h3>${icon('users')} Team result</h3></div>
      ${editable ? `<div class="field-row"><label class="field"><span>Final position</span><input type="number" min="1" id="trPos" value="${c.teamResult?.position || ''}"></label><label class="field"><span>Out of (teams)</span><input type="number" min="1" id="trOut" value="${c.teamResult?.outOf || ''}"></label><label class="field"><span>Medal / award</span><select id="trMedal">${options([['', 'None'], 'Gold', 'Silver', 'Bronze', 'Trophy', 'Fair Play Award'], c.teamResult?.medal || '')}</select></label></div>
      <label class="field"><span>Scores / summary</span><input id="trSum" value="${esc(c.teamResult?.summary || '')}" placeholder="e.g. W 2–1, D 0–0, L 1–3"></label>
      <label class="field"><span>Coach comments</span><textarea id="trCom" rows="2">${esc(c.teamResult?.comment || '')}</textarea></label>
      <button class="btn btn-primary" id="saveTeam">Save team result</button>`
      : c.teamResult ? `<dl class="kv"><dt>Position</dt><dd>${ordinal(c.teamResult.position)} of ${c.teamResult.outOf}</dd><dt>Scores</dt><dd>${esc(c.teamResult.summary || '—')}</dd>${c.teamResult.medal ? `<dt>Award</dt><dd>${medal(c.teamResult.medal)} ${esc(c.teamResult.medal)}</dd>` : ''}${c.teamResult.comment ? `<dt>Comments</dt><dd>${esc(c.teamResult.comment)}</dd>` : ''}</dl>` : empty('No team result recorded')}
    </div>` : ''}
    <div class="card"><div class="card-head"><h3>${icon('award')} Individual results</h3>${editable ? '<button class="btn btn-primary btn-sm" id="saveRes">Save results</button>' : ''}</div>
      ${sels.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Student</th><th>Attended</th><th>Position</th><th>Time / score</th><th>Category</th><th>Medal / award</th><th>Personal achievement</th><th>Coach comments</th></tr></thead><tbody>
      ${sels.map(s => { const r = s.result || {}; return editable ? `<tr data-r="${s.id}">
        <td data-label="Student"><b>${esc(get.student(s.studentId).name)}</b></td>
        <td data-label="Attended"><select name="att">${options([['participated', 'Participated'], ['dna', 'Did not attend'], ...(s.status === 'confirmed' || s.status === 'selected' ? [[s.status, '— not recorded —']] : [])], s.status)}</select></td>
        <td data-label="Position"><input name="position" type="number" min="1" style="width:76px" value="${r.position || ''}"></td>
        <td data-label="Time / score"><input name="timeScore" style="width:120px" value="${esc(r.timeScore || '')}"></td>
        <td data-label="Category"><select name="category">${options(cats, r.category || '', { empty: '—' })}</select></td>
        <td data-label="Medal"><select name="medal">${options([['', '—'], 'Gold', 'Silver', 'Bronze', 'Trophy', 'Award'], r.medal || '')}</select></td>
        <td data-label="Achievement"><input name="achievement" value="${esc(r.achievement || '')}" placeholder="e.g. Personal best"></td>
        <td data-label="Comments"><input name="comment" value="${esc(r.comment || '')}"></td></tr>`
        : `<tr><td data-label="Student"><b>${studentLink(s.studentId)}</b></td><td data-label="Attended">${badge(SEL[s.status].label, SEL[s.status].cls)}</td><td data-label="Position">${r.position ? ordinal(r.position) : '—'}</td><td data-label="Time">${esc(r.timeScore || '—')}</td><td data-label="Category">${esc(r.category || '—')}</td><td data-label="Medal">${r.medal ? medal(r.medal) + ' ' + esc(r.medal) : '—'}</td><td data-label="Achievement">${esc(r.achievement || '—')}</td><td data-label="Comments">${esc(r.comment || '—')}</td></tr>`; }).join('')}
      </tbody></table></div>` : empty('No participants yet')}
    </div>`;
  $('#saveTeam', el)?.addEventListener('click', () => {
    c.teamResult = { position: +$('#trPos', el).value || null, outOf: +$('#trOut', el).value || null, medal: $('#trMedal', el).value, summary: $('#trSum', el).value.trim(), comment: $('#trCom', el).value.trim() };
    audit('Team result recorded', 'competition', c.id, `${c.teamResult.position ? ordinal(c.teamResult.position) : ''} ${c.teamResult.summary}`);
    commit(); toast('Team result saved');
  });
  $('#saveRes', el)?.addEventListener('click', () => {
    let n = 0;
    for (const tr of $$('[data-r]', el)) {
      const s = db.selections.find(x => x.id === tr.dataset.r);
      const v = k => $(`[name=${k}]`, tr).value.trim();
      const att = v('att');
      if (att !== s.status) setSelStatus(c, s, att, false);
      const r = { position: +v('position') || null, timeScore: v('timeScore'), category: v('category'), medal: v('medal'), achievement: v('achievement'), comment: v('comment') };
      if (Object.values(r).some(Boolean)) { if (JSON.stringify(r) !== JSON.stringify(s.result || {})) n++; s.result = r; }
      if (r.medal && att === 'participated' && !db.achievements.some(a => a.studentId === s.studentId && a.competitionId === c.id)) {
        db.achievements.push({ id: uid('ach'), studentId: s.studentId, competitionId: c.id, date: c.date, sportId: c.sportId, title: `${r.medal} — ${c.name}`, description: [r.category, r.timeScore].filter(Boolean).join(' · ') });
      }
    }
    audit('Results submitted', 'competition', c.id, `${n} result(s) updated by ${me().name}`);
    commit(); toast('Results saved');
  });
}

const medal = m => ['Gold', 'Silver', 'Bronze'].includes(m) ? `<span class="medal ${m}">${m[0]}</span>` : icon('award');

/* ---------------- family view ---------------- */
function familyDetail(el, c) {
  const kids = new Set(myChildren().map(k => k.id));
  const mine = (idx.selByComp.get(c.id) || []).filter(s => kids.has(s.studentId) && s.status !== 'proposed');
  el.innerHTML = `
    ${pageHead(c.name, `${sportChip(c.sportId)} ${compStatus(c.status)} · ${fmtDate(c.date)}`, '', `<a href="#/competitions">Competitions</a>`)}
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>${icon('info')} Details</h3></div>
        <dl class="kv"><dt>Date & time</dt><dd>${fmtDate(c.date)} · ${c.start}–${c.end}</dd><dt>Venue</dt><dd>${esc(c.venue)}, ${esc(c.location)}</dd><dt>Organiser</dt><dd>${esc(c.organiser)}</dd><dt>Host</dt><dd>${esc(c.host)}</dd><dt>Categories</dt><dd>${esc(c.ageCategories)}</dd><dt>Staff</dt><dd>${esc(coachNames(c.staffIds))}</dd></dl></div>
      <div class="card"><div class="card-head"><h3>${icon('bus')} Travel</h3></div>${transportSummary(c, false)}</div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${icon('user')} ${role() === 'parent' ? 'Your child' : 'Your selection'}</h3></div>
      ${mine.map(s => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line-2)"><b>${esc(get.student(s.studentId).name)}</b>${badge(SEL[s.status].label, SEL[s.status].cls)}${s.result ? `<span>${s.result.position ? ordinal(s.result.position) : ''} ${esc(s.result.timeScore || '')} ${s.result.medal ? medal(s.result.medal) : ''} ${esc(s.result.achievement || '')}</span>` : ''}</div>${s.result?.comment ? `<p class="muted">Coach: “${esc(s.result.comment)}”</p>` : ''}`).join('') || empty('No selection')}
      ${c.teamResult ? `<p class="mt"><b>Team result:</b> ${ordinal(c.teamResult.position)} of ${c.teamResult.outOf} · ${esc(c.teamResult.summary || '')}</p>` : ''}
    </div>`;
}

/* ---------------- forms ---------------- */
function compForm(comp = null) {
  const c = comp || { name: '', sportId: '', organiser: 'SGIS', date: addDays(todayISO(), 30), start: '09:00', end: '15:00', venue: '', location: '', host: '', format: 'individual', ageCategories: '', regDeadline: '', maxParticipants: 12, gradeMin: 5, gradeMax: 13, gender: '', staffIds: [], status: 'draft', description: '' };
  modal({
    title: comp ? `Edit ${comp.name}` : 'New competition', wide: true,
    body: `<form id="cf"><div class="form-grid">
      <label class="field full"><span>Competition name <em>*</em></span><input name="name" required value="${esc(c.name)}"></label>
      <label class="field"><span>Sport <em>*</em></span><select name="sportId" required>${options(sportOptions(), c.sportId, { empty: 'Select…' })}</select></label>
      <label class="field"><span>Organiser</span><select name="organiser">${options([['SGIS', 'SGIS'], ['ADISR', 'ADISR'], ['School', 'Le Régent (school)'], ['External', 'External organisation']], c.organiser)}</select></label>
      <label class="field"><span>Date <em>*</em></span><input type="date" name="date" required value="${c.date}"></label>
      <div class="field-row"><label class="field"><span>Start</span><input type="time" name="start" value="${c.start}"></label><label class="field"><span>End</span><input type="time" name="end" value="${c.end}"></label></div>
      <label class="field"><span>Venue <em>*</em></span><input name="venue" required value="${esc(c.venue)}"></label>
      <label class="field"><span>Location (town) <em>*</em></span><input name="location" required value="${esc(c.location)}"></label>
      <label class="field"><span>Host school / organisation</span><input name="host" value="${esc(c.host)}"></label>
      <label class="field"><span>Format</span><select name="format">${options([['individual', 'Individual'], ['team', 'Team']], c.format)}</select></label>
      <label class="field"><span>Age categories</span><input name="ageCategories" value="${esc(c.ageCategories)}" placeholder="e.g. U14, U16"></label>
      <label class="field"><span>Registration deadline</span><input type="date" name="regDeadline" value="${c.regDeadline}"></label>
      <label class="field"><span>Maximum participants</span><input type="number" name="maxParticipants" min="1" value="${c.maxParticipants}"></label>
      <div class="field-row"><label class="field"><span>Min year</span><input type="number" name="gradeMin" min="1" max="13" value="${c.gradeMin}"></label><label class="field"><span>Max year</span><input type="number" name="gradeMax" min="1" max="13" value="${c.gradeMax}"></label></div>
      <label class="field"><span>Gender</span><select name="gender">${options([['', 'Mixed / open'], ['F', 'Girls'], ['M', 'Boys']], c.gender || '')}</select></label>
      <label class="field"><span>Assigned staff</span><select name="staffIds" multiple size="4">${options(coachOptions(), c.staffIds)}</select></label>
      <label class="field"><span>Status</span><select name="status">${options(Object.entries(COMP_STATUS).map(([k, v]) => [k, v.label]), c.status)}</select></label>
      <label class="field full"><span>Notes</span><textarea name="description" rows="2">${esc(c.description || '')}</textarea></label>
    </div><p class="hint">Transport details are managed in the Transport module after saving.</p></form>`,
    actions: [{ label: 'Cancel' }, {
      label: comp ? 'Save' : 'Create competition', cls: 'btn-primary', onClick: root => {
        const f = $('#cf', root);
        if (!f.reportValidity()) return false;
        const v = {};
        for (const el of $$('[name]', f)) v[el.name] = el.multiple ? [...el.selectedOptions].map(o => o.value) : el.value.trim();
        const year = db.academicYears.find(y => v.date >= y.start && v.date <= y.end) || get.year(currentYearId());
        Object.assign(v, { maxParticipants: +v.maxParticipants, gradeMin: +v.gradeMin, gradeMax: +v.gradeMax, gender: v.gender || null, yearId: year.id, regDeadline: v.regDeadline || addDays(v.date, -10) });
        if (comp) {
          const changed = comp.date !== v.date || comp.start !== v.start;
          const oldStatus = comp.status;
          Object.assign(comp, v);
          audit('Competition updated', 'competition', comp.id, comp.name);
          if (changed || (oldStatus !== v.status && v.status === 'cancelled')) {
            const fam = (idx.selByComp.get(comp.id) || []).filter(s => ['selected', 'confirmed', 'reserve'].includes(s.status)).flatMap(s => familyUserIds(s.studentId));
            notify([...fam, ...comp.staffIds.map(s => `u-${s}`)], { type: 'schedule', title: v.status === 'cancelled' ? 'Competition cancelled' : 'Competition details changed', body: `${comp.name}: ${fmtDate(comp.date)} ${comp.start}–${comp.end}`, link: `#/competitions/${comp.id}` });
          }
          commit(); toast('Competition saved');
        } else {
          const id = uid('comp');
          db.competitions.push({ id, key: id, ...v, transport: { type: 'Minibus', departureLocation: 'Le Régent main entrance', departureTime: '', returnTime: '', assignments: [], notes: '' }, teamResult: null });
          audit('Competition created', 'competition', id, v.name);
          commit(); toast('Competition created');
          location.hash = `#/competitions/${id}/roster`;
        }
      },
    }],
  });
}

function statusForm(c) {
  modal({
    title: 'Change competition status',
    body: `<label class="field"><span>Status</span><select id="cs">${options(Object.entries(COMP_STATUS).map(([k, v]) => [k, v.label]), c.status)}</select></label>
      <label class="field" id="csReasonWrap"><span>Reason (for cancellations)</span><input id="csReason" value="${esc(c.cancelReason || '')}"></label>
      <label class="check"><input type="checkbox" id="csNotify" checked> Notify selected students, families and staff</label>
      <p class="hint">Completing a competition lets you record participation and results. Cancelled events never count as participations.</p>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Update status', cls: 'btn-primary', onClick: root => {
        const st = $('#cs', root).value;
        const old = c.status;
        c.status = st;
        if (st === 'cancelled') c.cancelReason = $('#csReason', root).value.trim();
        audit('Competition status changed', 'competition', c.id, `${COMP_STATUS[old].label} → ${COMP_STATUS[st].label}`);
        if ($('#csNotify', root).checked && old !== st && ['cancelled', 'confirmed', 'registration'].includes(st)) {
          const fam = (idx.selByComp.get(c.id) || []).filter(s => ['selected', 'confirmed', 'reserve'].includes(s.status)).flatMap(s => familyUserIds(s.studentId));
          notify([...fam, ...c.staffIds.map(s => `u-${s}`)], { type: st === 'cancelled' ? 'cancellation' : 'competition', title: st === 'cancelled' ? 'Competition cancelled' : `Competition ${COMP_STATUS[st].label.toLowerCase()}`, body: `${c.name} (${fmtDate(c.date)})${st === 'cancelled' && c.cancelReason ? ' — ' + c.cancelReason : ''}`, link: `#/competitions/${c.id}` });
        }
        commit(); toast('Status updated');
        if (st === 'completed') location.hash = `#/competitions/${c.id}/roster`;
      },
    }],
  });
}
