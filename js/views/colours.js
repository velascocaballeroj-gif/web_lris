import { db, get, idx, commit, audit, notify, currentYearId, adminUserIds, familyUserIds } from '../store.js';
import { isAdmin, role, me, visibleStudentIds } from '../auth.js';
import { coloursEval, evalItems, evalStats, fmtRating } from '../calc.js';
import { esc, $, $$, fmtDate, fmtDateTime, fmtPct, uid, byName } from '../util.js';
import { icon, badge, sportChip, modal, toast, options, DataTable, empty, statCard, tabs, filterBar, bindFilters, promptDialog } from '../ui.js';
import { pageHead, yearOptions, sportOptions, studentLink } from './common.js';

const AWARDS = ['Full Colours', 'Half Colours', 'Special Recognition — Multi-Sport'];
const NOM = { nominated: ['Nominated', 'info'], review: ['Under review', 'warn'], approved: ['Awarded', 'gold'], rejected: ['Not awarded', 'muted'] };
const state = { yearId: '' };

export default function colours(el, params) {
  if (!state.yearId) state.yearId = currentYearId();
  const tab = params[0] || 'nominations';
  const S = db.settings;
  const vis = visibleStudentIds();
  const noms = db.nominations.filter(n => n.yearId === state.yearId && (!vis || vis.has(n.studentId) || n.nominatedBy === me().id));
  el.innerHTML = `
    ${pageHead('Sports Colours', 'Recognition for outstanding commitment, representation and sportsmanship', `<button class="btn btn-primary" id="nominate">${icon('award')} Nominate a student</button>`)}
    ${filterBar([{ key: 'yearId', label: 'Academic year', options: yearOptions(), all: null }], state)}
    <div class="grid g-2-1 mb">
      <div class="card"><div class="card-head"><h3>${icon('info')} Criteria</h3>${isAdmin() ? '<a class="btn btn-sm" href="#/settings/colours">Edit</a>' : ''}</div>
        <div class="grid g2" style="gap:6px 18px">
          <div class="crit ok">${icon('check')}<span>Training attendance ≥ <b>${S.coloursAttendance}%</b> <small>(automatic)</small></span></div>
          <div class="crit ok">${icon('check')}<span>Representation ≥ <b>${S.coloursRepresentation}%</b> of eligible, confirmed opportunities <small>(automatic)</small></span></div>
          <div class="crit ok">${icon('check')}<span>Commitment over <b>${S.coloursYears}</b> consecutive academic years <small>(automatic)</small></span></div>
          <div class="crit manual">${icon('clipboard')}<span>Sporting performance: consistent <small>(coach assessment)</small></span></div>
          <div class="crit manual">${icon('clipboard')}<span>Sportsmanship: exemplary <small>(coach assessment)</small></span></div>
          <div class="crit manual">${icon('star')}<span>Special recognition: represented the school in <b>${S.specialSportsMin}+</b> sports</span></div>
        </div>
        <p class="hint mt">Colours are never awarded automatically. A coach nominates, and the Sports Committee / Athletic Director approves.</p></div>
      <div class="stats" style="grid-template-columns:1fr 1fr;margin:0">
        ${statCard({ label: 'Nominations', value: noms.length, iconName: 'award' })}
        ${statCard({ label: 'Awaiting decision', value: noms.filter(n => n.status === 'nominated' || n.status === 'review').length, iconName: 'clock', tone: 'warn' })}
        ${statCard({ label: 'Awarded', value: noms.filter(n => n.status === 'approved').length, iconName: 'star', tone: 'gold' })}
        ${statCard({ label: 'Special recognition', value: noms.filter(n => n.award.startsWith('Special') && n.status === 'approved').length, iconName: 'trophy', tone: 'navy' })}
      </div>
    </div>
    ${tabs([['nominations', 'Nominations', noms.length], ['candidates', 'Candidate evaluation'], ['special', 'Multi-sport recognition']], tab, '#/colours')}
    <div id="colBody"></div>`;
  bindFilters(el, state, () => colours(el, params));
  $('#nominate', el).onclick = () => nominationForm();
  const body = $('#colBody', el);
  if (tab === 'candidates') return candidates(body, false);
  if (tab === 'special') return candidates(body, true);
  nominationsTab(body, noms);
}

function nominationsTab(el, noms) {
  el.innerHTML = `<div class="card"><div id="nT"></div></div>`;
  new DataTable($('#nT', el), {
    rows: noms.sort((a, b) => b.nominatedAt.localeCompare(a.nominatedAt)), exportName: 'sports-colours', empty: 'No nominations for this year',
    columns: [
      { label: 'Student', value: n => get.student(n.studentId).name, render: n => `<b>${studentLink(n.studentId)}</b><br><small>Year ${get.student(n.studentId).grade}</small>` },
      { label: 'Award', value: n => n.award, render: n => `<b>${esc(n.award)}</b><br>${n.sportIds.map(s => sportChip(s, true)).join(' ')}` },
      { label: 'Measurable criteria', csv: false, value: n => coloursEval(n.studentId, n.yearId).met, render: n => evalChips(coloursEval(n.studentId, n.yearId)) },
      { label: 'Coach assessment', value: n => `${n.performance}/${n.sportsmanship}/${n.commitment}`, render: n => `<small>Performance: <b>${esc(n.performance)}</b><br>Sportsmanship: <b>${esc(n.sportsmanship)}</b><br>Commitment: <b>${esc(n.commitment)}</b></small>` },
      { label: 'Nominated by', value: n => get.user(n.nominatedBy)?.name, render: n => `${esc(get.user(n.nominatedBy)?.name || '—')}<br><small>${fmtDateTime(n.nominatedAt)}</small>` },
      { label: 'Status', value: n => NOM[n.status][0], render: n => badge(NOM[n.status][0], NOM[n.status][1]) + (n.decisionNote ? `<br><small>${esc(n.decisionNote)}</small>` : '') },
      { label: '', csv: false, sort: false, render: n => `<button class="btn btn-sm" data-view="${n.id}">${isAdmin() && (n.status === 'nominated' || n.status === 'review') ? 'Decide' : 'View'}</button>` },
    ],
  });
  el.onclick = e => { const b = e.target.closest('[data-view]'); if (b) decision(db.nominations.find(n => n.id === b.dataset.view)); };
}

function evalChips(ev) {
  const c = (ok, l) => badge(l, ok ? 'ok' : 'muted');
  return `${c(ev.attOk, `Att ${fmtPct(ev.att.pct)}`)} ${c(ev.repOk, `Rep ${ev.rep.offered ? fmtPct(ev.rep.pct) : '—'}`)} ${c(ev.yearsOk, `${ev.years} yr`)}${ev.specialOk ? ' ' + badge(`${ev.sports.length} sports`, 'gold') : ''}`;
}

function candidates(el, special) {
  const S = db.settings;
  const vis = visibleStudentIds();
  const yearId = state.yearId;
  const ids = new Set(db.enrolments.filter(e => get.club(e.clubId)?.yearId === yearId && e.status !== 'withdrawn').map(e => e.studentId));
  let rows = [...ids].filter(id => !vis || vis.has(id)).map(id => ({ s: get.student(id), ev: coloursEval(id, yearId), nom: db.nominations.find(n => n.studentId === id && n.yearId === yearId) }));
  rows = special ? rows.filter(r => r.ev.sports.length >= S.specialSportsMin) : rows.filter(r => r.ev.met >= 2);
  rows.sort((a, b) => b.ev.met - a.ev.met || (b.ev.att.pct || 0) - (a.ev.att.pct || 0));
  el.innerHTML = `<div class="alert">${icon('info')}<div>${special ? `Students who represented the school in <b>${S.specialSportsMin} or more different sports</b> this year.` : 'Students meeting at least two of the three measurable criteria. This list supports — but never replaces — coach nominations and committee judgement.'}</div></div>
    <div class="card"><div id="cdT"></div></div>`;
  new DataTable($('#cdT', el), {
    rows, exportName: special ? 'multi-sport-candidates' : 'colours-candidates', empty: 'No students meet these criteria yet',
    columns: [
      { label: 'Student', value: r => r.s.name, render: r => `<b>${studentLink(r.s.id)}</b><br><small>Year ${r.s.grade} · ${esc(r.s.house)}</small>` },
      { label: 'Attendance', cls: 'num', value: r => r.ev.att.pct, render: r => badge(fmtPct(r.ev.att.pct), r.ev.attOk ? 'ok' : 'muted') },
      { label: 'Representation', cls: 'num', value: r => r.ev.rep.pct, render: r => badge(r.ev.rep.offered ? `${r.ev.rep.done}/${r.ev.rep.offered} (${fmtPct(r.ev.rep.pct)})` : '—', r.ev.repOk ? 'ok' : 'muted') },
      { label: 'Consecutive years', cls: 'num', value: r => r.ev.years, render: r => badge(String(r.ev.years), r.ev.yearsOk ? 'ok' : 'muted') },
      { label: 'Sports represented', value: r => r.ev.sports.length, render: r => r.ev.sports.map(s => sportChip(s, true)).join(' ') || '—' },
      { label: 'Nomination', value: r => r.nom ? NOM[r.nom.status][0] : '', render: r => r.nom ? badge(NOM[r.nom.status][0], NOM[r.nom.status][1]) : `<button class="btn btn-sm" data-nom="${r.s.id}">Nominate</button>` },
    ],
  });
  el.onclick = e => { const b = e.target.closest('[data-nom]'); if (b) nominationForm(b.dataset.nom, special ? AWARDS[2] : ''); };
}

function nominationForm(studentId = '', award = '') {
  const vis = visibleStudentIds();
  const yearId = state.yearId || currentYearId();
  const studs = db.students.filter(s => s.status === 'Active' && (!vis || vis.has(s.id))).sort((a, b) => a.last.localeCompare(b.last));
  const levels = { performance: ['Exceptional', 'Consistent', 'Developing'], sportsmanship: ['Exemplary', 'Good', 'Needs improvement'], commitment: ['Exemplary', 'Good', 'Developing'] };
  modal({
    title: 'Sports Colours nomination', wide: true,
    body: `<form id="nf"><div class="form-grid">
      <label class="field"><span>Student <em>*</em></span><select name="studentId" required>${options(studs.map(s => [s.id, `${s.name} (Y${s.grade})`]), studentId, { empty: 'Select student…' })}</select></label>
      <label class="field"><span>Award <em>*</em></span><select name="award">${options(AWARDS, award || AWARDS[0])}</select></label>
      <label class="field full"><span>Sport(s)</span><select name="sportIds" multiple size="4">${options(sportOptions(), [])}</select></label>
      ${Object.entries(levels).map(([k, l]) => `<label class="field"><span>${k[0].toUpperCase() + k.slice(1)} <small>(coach assessment)</small></span><select name="${k}">${options(l, l[0])}</select></label>`).join('')}
      <label class="field full"><span>Supporting statement <em>*</em></span><textarea name="statement" rows="3" required placeholder="Why does this student deserve recognition?"></textarea></label>
    </div><div id="nfEval"></div></form>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Submit nomination', cls: 'btn-primary', onClick: root => {
        const f = $('#nf', root);
        if (!f.reportValidity()) return false;
        if (db.nominations.some(n => n.studentId === f.studentId.value && n.yearId === yearId && n.award === f.award.value && n.status !== 'rejected')) { toast('This student already has an open nomination for that award.', 'bad'); return false; }
        const n = { id: uid('nom'), studentId: f.studentId.value, yearId, award: f.award.value, sportIds: [...f.sportIds.selectedOptions].map(o => o.value), nominatedBy: me().id, nominatedAt: new Date().toISOString(), performance: f.performance.value, sportsmanship: f.sportsmanship.value, commitment: f.commitment.value, statement: f.statement.value.trim(), status: 'nominated' };
        db.nominations.push(n);
        audit('Sports Colours nomination', 'nomination', n.id, `${get.student(n.studentId).name} — ${n.award}`);
        notify(adminUserIds(), { type: 'colours', title: 'New Sports Colours nomination', body: `${me().name} nominated ${get.student(n.studentId).name} for ${n.award}.`, link: '#/colours' });
        commit(); toast('Nomination submitted');
      },
    }],
    onMount: root => {
      const f = $('#nf', root);
      const upd = () => {
        if (!f.studentId.value) { $('#nfEval', root).innerHTML = ''; return; }
        const ev = coloursEval(f.studentId.value, yearId);
        const se = evalStats(evalItems({ studentId: f.studentId.value, yearId }));
        $('#nfEval', root).innerHTML = `<div class="alert">${icon('info')}<div><b>Automatic evaluation (${esc(get.year(yearId).name)}):</b> ${evalChips(ev)}<br>Session evaluations: attitude ${fmtRating(se.attitude)} · performance ${fmtRating(se.performance)} /5 (${se.n} sessions)</div></div>`;
        if (!f.sportIds.selectedOptions.length) for (const o of f.sportIds.options) o.selected = ev.sports.includes(o.value);
      };
      f.studentId.onchange = upd; upd();
    },
  });
}

function decision(n) {
  const ev = coloursEval(n.studentId, n.yearId);
  const s = get.student(n.studentId);
  const canDecide = isAdmin() && (n.status === 'nominated' || n.status === 'review');
  modal({
    title: `${n.award} — ${s.name}`, wide: true,
    body: `<div class="grid g2">
      <div><h4>Nomination</h4><dl class="kv"><dt>Nominated by</dt><dd>${esc(get.user(n.nominatedBy)?.name || '—')}, ${fmtDate(n.nominatedAt.slice(0, 10))}</dd><dt>Sports</dt><dd>${n.sportIds.map(x => sportChip(x, true)).join(' ') || '—'}</dd><dt>Performance</dt><dd>${esc(n.performance)}</dd><dt>Sportsmanship</dt><dd>${esc(n.sportsmanship)}</dd><dt>Commitment</dt><dd>${esc(n.commitment)}</dd></dl><p class="mt">“${esc(n.statement)}”</p></div>
      <div><h4>Measurable criteria</h4>
        <div class="crit ${ev.attOk ? 'ok' : 'no'}">${icon(ev.attOk ? 'check' : 'x')}<span>Attendance ${fmtPct(ev.att.pct)} (${ev.att.attended}/${ev.att.eligible})</span></div>
        <div class="crit ${ev.repOk ? 'ok' : 'no'}">${icon(ev.repOk ? 'check' : 'x')}<span>Representation ${ev.rep.offered ? `${ev.rep.done}/${ev.rep.offered} (${fmtPct(ev.rep.pct)})` : 'no completed opportunities'}</span></div>
        <div class="crit ${ev.yearsOk ? 'ok' : 'no'}">${icon(ev.yearsOk ? 'check' : 'x')}<span>${ev.years} consecutive year(s)</span></div>
        <div class="crit ${ev.specialOk ? 'ok' : 'manual'}">${icon(ev.specialOk ? 'check' : 'star')}<span>${ev.sports.length} sport(s) represented</span></div>
        ${(() => { const se = evalStats(evalItems({ studentId: n.studentId, yearId: n.yearId })); return `<div class="crit manual">${icon('clipboard')}<span>Session evaluations: attitude <b>${fmtRating(se.attitude)}</b> · performance <b>${fmtRating(se.performance)}</b> /5 (${se.n} sessions)</span></div>`; })()}
        <p class="mt">${badge(NOM[n.status][0], NOM[n.status][1])} ${n.decidedBy ? `<small>${esc(get.user(n.decidedBy)?.name)} · ${fmtDateTime(n.decidedAt)}${n.decisionNote ? ' — ' + esc(n.decisionNote) : ''}</small>` : ''}</p>
        ${canDecide ? `<label class="field mt"><span>Committee note</span><textarea id="decNote" rows="2"></textarea></label>` : ''}
      </div></div>`,
    actions: canDecide ? [
      { label: 'Close' },
      ...(n.status === 'nominated' ? [{ label: 'Mark under review', onClick: root => decide(n, 'review', $('#decNote', root).value) }] : []),
      { label: 'Not awarded', cls: 'btn-danger', onClick: root => decide(n, 'rejected', $('#decNote', root).value) },
      { label: 'Approve award', cls: 'btn-gold', onClick: root => decide(n, 'approved', $('#decNote', root).value) },
    ] : [{ label: 'Close' }],
  });
}

function decide(n, status, note) {
  n.status = status;
  if (status !== 'review') { n.decidedBy = me().id; n.decidedAt = new Date().toISOString(); n.decisionNote = note || (status === 'approved' ? 'Approved by Sports Committee.' : ''); }
  audit(`Sports Colours ${NOM[status][0].toLowerCase()}`, 'nomination', n.id, `${get.student(n.studentId).name} — ${n.award}${note ? ': ' + note : ''}`);
  if (status === 'approved') notify([...familyUserIds(n.studentId), n.nominatedBy], { type: 'colours', title: `${n.award} awarded`, body: `Congratulations — ${get.student(n.studentId).name} has been awarded ${n.award}.`, link: `#/students/${n.studentId}` });
  else if (status === 'rejected') notify([n.nominatedBy], { type: 'colours', title: 'Nomination not approved', body: `${get.student(n.studentId).name} — ${n.award}${note ? ': ' + note : ''}`, link: '#/colours' });
  commit(); toast('Decision recorded');
}
