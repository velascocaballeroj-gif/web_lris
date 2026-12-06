// App shell: boot, demo login, role-aware navigation, hash router.
import { loadDB, loadLive, setDB, LIVE, db, get, idx, onChange, commit, persist, currentYearId } from './store.js';
import { client, currentSession, signIn, signOut, resetPassword, updatePassword, myMembership, subscribe, syncState, onSyncState, syncMembers } from './remote.js';
import { pilotDB, PILOT_CLUBS } from './pilot.js';
import { restore, me, login, loginByEmail, logout, role, ROLES, myCoach, myStudent, can, studentMayNotify } from './auth.js';
import { $, $$, esc, fmtDateTime } from './util.js';
import { icon, avatar, initTooltips, toast, options } from './ui.js';
import { incompleteRegisters } from './calc.js';

import dashboard from './views/dashboard.js';
import clubs from './views/clubs.js';
import schedule from './views/schedule.js';
import attendance from './views/attendance.js';
import competitions from './views/competitions.js';
import students from './views/students.js';
import coaches from './views/coaches.js';
import colours from './views/colours.js';
import transport from './views/transport.js';
import reports from './views/reports.js';
import settings from './views/settings.js';
import notifications from './views/notifications.js';
import absences from './views/absences.js';

const ALL = ['admin', 'coach', 'student', 'parent'];
const STAFF = ['admin', 'coach'];
const ROUTES = {
  dashboard: { view: dashboard, roles: ALL },
  clubs: { view: clubs, roles: STAFF },
  schedule: { view: schedule, roles: ALL },
  attendance: { view: attendance, roles: STAFF },
  competitions: { view: competitions, roles: ALL },
  students: { view: students, roles: ALL },
  coaches: { view: coaches, roles: STAFF },
  colours: { view: colours, roles: STAFF },
  transport: { view: transport, roles: STAFF },
  reports: { view: reports, roles: ['admin'] },
  settings: { view: settings, roles: ['admin'] },
  notifications: { view: notifications, roles: ALL },
  absences: { view: absences, roles: ['student', 'parent'] },
};

function navItems() {
  const r = role();
  if (r === 'admin') return [
    ['dashboard', 'Dashboard', 'grid'], ['clubs', 'Sports Clubs', 'layers'], ['schedule', 'Weekly Schedule', 'calendar'],
    ['attendance', 'Attendance', 'checks'], ['competitions', 'Competitions', 'trophy'], ['students', 'Students', 'users'],
    ['coaches', 'Coaches', 'clipboard'], ['colours', 'Sports Colours', 'award'], ['transport', 'Transport', 'bus'],
    ['reports', 'Reports', 'chart'], ['settings', 'Settings', 'settings'],
  ];
  if (r === 'coach') return [
    ['dashboard', 'My Dashboard', 'grid'], ['clubs', 'My Clubs', 'layers'], ['schedule', 'Weekly Schedule', 'calendar'],
    ['attendance', 'Attendance', 'checks'], ['competitions', 'Competitions', 'trophy'], ['students', 'My Students', 'users'],
    [`coaches/${myCoach().id}`, 'My Profile', 'clipboard'], ['colours', 'Sports Colours', 'award'], ['transport', 'Transport', 'bus'],
  ];
  if (r === 'student') return [
    ['dashboard', 'My Sports', 'home'], [`students/${myStudent().id}`, 'My Profile', 'user'], ['schedule', 'My Timetable', 'calendar'],
    ['competitions', 'Competitions', 'trophy'], ...(studentMayNotify() ? [['absences', 'Notify Absence', 'send']] : []),
  ];
  return [['dashboard', 'Family Dashboard', 'home'], ['schedule', 'Timetable', 'calendar'], ['competitions', 'Competitions', 'trophy'], ['absences', 'Notify Absence', 'send']];
}

function unreadCount() { const u = me(); return u ? db.notifications.filter(n => n.userId === u.id && !n.read).length : 0; }

function navBadge(key) {
  if (key === 'attendance') {
    const coach = myCoach();
    const clubIds = coach ? new Set(db.clubs.filter(c => c.coachIds.includes(coach.id)).map(c => c.id)) : null;
    const n = incompleteRegisters(clubIds).length;
    return n ? `<span class="nav-badge" title="Incomplete registers">${n}</span>` : '';
  }
  return '';
}

function shell() {
  const u = me();
  const cur = location.hash.slice(2).split('?')[0];
  const year = get.year(currentYearId());
  $('#app').innerHTML = `
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="#/dashboard">${logo()}<span><b>Le Régent</b><small>Sports Hub</small></span></a>
      <nav class="nav">${navItems().map(([k, label, ic]) => `<a href="#/${k}" class="${cur === k || cur.startsWith(k + '/') ? 'active' : ''}" data-nav="${k}">${icon(ic)}<span>${esc(label)}</span>${navBadge(k)}</a>`).join('')}</nav>
      <div class="side-foot">
        ${LIVE ? `<div class="demo-note">${icon('shield')}<span>Pilot · shared database · use fictional names only</span></div>` : `<div class="demo-note">${icon('shield')}<span>Demo mode · fictional data stored only in this browser</span></div>`}
      </div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menuBtn" aria-label="Open menu">${icon('menu')}</button>
        <div class="top-title"><span class="year-pill">${icon('calendar')} Academic Year ${esc(year?.name || '')}</span></div>
        <div class="top-actions">${LIVE ? `<span class="sync-pill" id="syncPill"></span>` : ''}
          <a class="icon-btn bell" href="#/notifications" aria-label="Notifications">${icon('bell')}${unreadCount() ? `<span class="dot-count">${unreadCount()}</span>` : ''}</a>
          <button class="user-btn" id="userBtn">${avatar(u.name, u.role === 'admin' ? 'var(--gold)' : 'var(--navy)')}<span class="user-meta"><b>${esc(u.name)}</b><small>${esc(u.title || ROLES[u.role])}</small></span></button>
        </div>
      </header>
      <main id="view" class="view" tabindex="-1"></main>
    </div>`;
  $('#menuBtn').onclick = () => document.body.classList.toggle('nav-open');
  $('#scrim').onclick = () => document.body.classList.remove('nav-open');
  $('#userBtn').onclick = userMenu;
}

function userMenu() {
  const existing = $('.user-menu');
  if (existing) { existing.remove(); return; }
  const u = me();
  const m = document.createElement('div');
  m.className = 'user-menu';
  m.innerHTML = `<div class="um-head"><b>${esc(u.name)}</b><small>${esc(u.email)}</small><span class="badge b-gold">${esc(ROLES[u.role])}</span></div>
    ${LIVE ? '' : `<button data-um="switch">${icon('swap')} Switch demo user</button>`}
    <button data-um="logout">${icon('logout')} Sign out</button>`;
  document.body.appendChild(m);
  const off = e => { if (!m.contains(e.target) && !e.target.closest('#userBtn')) { m.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off));
  $$('[data-um]', m).forEach(b => b.onclick = async () => {
    m.remove(); logout();
    if (LIVE) { await signOut(); liveLogin(); return; }
    location.hash = '#/login'; render();
  });
}

export function logo(size = 38) {
  return `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2l15 5v11c0 10-7 17-15 20C12 35 5 28 5 18V7z" fill="#0b2545" stroke="#c9a227" stroke-width="2"/><text x="20" y="24" text-anchor="middle" font-family="Georgia,serif" font-size="13" font-weight="700" fill="#c9a227">LR</text></svg>`;
}

/* ---------------- login ---------------- */
function loginView() {
  const featured = [
    { id: 'u-admin', label: 'Athletic Director', desc: 'Full access to clubs, competitions, reports and settings.', ic: 'shield' },
    { id: 'u-c5', label: 'Coach', desc: 'Basketball & Volleyball coach — registers, selections, results.', ic: 'clipboard' },
  ];
  const famParent = db.parents.find(p => p.studentIds.length >= 2) || db.parents[0];
  const keenStudent = [...db.students].filter(s => s.grade >= 10).sort((a, b) => (idx.selByStudent.get(b.id)?.length || 0) - (idx.selByStudent.get(a.id)?.length || 0))[0];
  featured.push({ id: `u-${keenStudent.id}`, label: 'Student', desc: `${keenStudent.name}, Year ${keenStudent.grade} — personal timetable and statistics.`, ic: 'user' });
  featured.push({ id: `u-${famParent.id}`, label: 'Parent', desc: `${famParent.name} — ${famParent.studentIds.length} children at the school.`, ic: 'home' });
  $('#app').innerHTML = `
    <div class="login">
      <div class="login-hero">
        <div class="login-brand">${logo(56)}<div><h1>Le Régent Sports Hub</h1><p>Clubs · Attendance · Competitions · Recognition</p></div></div>
        <div class="login-peaks" aria-hidden="true"></div>
        <p class="login-claim">One place to run the whole school sports programme — from Monday training to the Sports Awards Evening.</p>
      </div>
      <div class="login-panel">
        <h2>Sign in to the demo</h2>
        <p class="muted">Choose a role to explore. All people and data are fictional and stay in your browser.</p>
        <div class="role-cards">${featured.map(f => `<button class="role-card" data-login="${f.id}">${icon(f.ic)}<span><b>${esc(f.label)}</b><small>${esc(get.user(f.id).name)}</small><em>${esc(f.desc)}</em></span>${icon('right')}</button>`).join('')}</div>
        <details class="login-more"><summary>Sign in as any other user</summary>
          <div class="field-row">
            <label class="field"><span>Role</span><select id="lgRole">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
            <label class="field grow"><span>User</span><select id="lgUser"></select></label>
          </div>
          <button class="btn btn-primary" id="lgGo">Sign in</button>
        </details>
        <p class="login-foot">${icon('lock')} In production this screen is replaced by the school's single sign-on (e.g. Microsoft 365 / Google Workspace) with two-factor authentication.</p>
      </div>
    </div>`;
  const fill = () => { const r = $('#lgRole').value; $('#lgUser').innerHTML = db.users.filter(u => u.role === r && u.active).sort((a, b) => a.name.localeCompare(b.name)).map(u => `<option value="${u.id}">${esc(u.name)}${u.role === 'student' ? ' — Year ' + get.student(u.refId).grade : ''}</option>`).join(''); };
  $('#lgRole').onchange = fill; fill();
  $('#lgGo').onclick = () => doLogin($('#lgUser').value);
  $$('[data-login]').forEach(b => b.onclick = () => doLogin(b.dataset.login));
}
function doLogin(id) {
  if (!login(id)) { toast('This account is inactive.', 'bad'); return; }
  location.hash = '#/dashboard';
  render();
}

/* ---------------- router ---------------- */
let renderToken = 0;
export function render(keepScroll = false) {
  const token = ++renderToken;
  const u = me();
  const raw = location.hash.replace(/^#\/?/, '');
  if (!u) { if (LIVE) liveLogin(); else loginView(); return; }
  if (!raw || raw === 'login') { location.replace('#/dashboard'); return; }
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const route = ROUTES[parts[0]];
  const y = window.scrollY;
  shell();
  paintSync();
  document.body.classList.remove('nav-open');
  const el = $('#view');
  if (!route) { el.innerHTML = notFound('Page not found'); return; }
  if (!route.roles.includes(u.role)) { el.innerHTML = notFound('You do not have access to this page.'); return; }
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  try {
    route.view(el, parts.slice(1), query);
  } catch (err) {
    console.error(err);
    el.innerHTML = `<div class="card"><h3>Something went wrong</h3><pre class="err">${esc(err.stack || err.message)}</pre></div>`;
  }
  if (token === renderToken) {
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
    document.title = `${$('#view h1')?.textContent || 'Sports Hub'} · Le Régent Sports Hub`;
  }
}
function notFound(msg) { return `<div class="card empty-page">${icon('lock')}<h2>${esc(msg)}</h2><a class="btn btn-primary" href="#/dashboard">Back to dashboard</a></div>`; }

window.addEventListener('hashchange', () => render());

/* ---------------- sync indicator ---------------- */
function paintSync() {
  const el = $('#syncPill');
  if (!el) return;
  const s = syncState();
  const map = { idle: ['Connected', 'ok'], saved: ['All changes saved', 'ok'], saving: ['Saving…', 'muted'], error: ['Not saved — retrying', 'bad'] };
  const [label, cls] = map[s.status] || map.idle;
  el.className = `sync-pill s-${cls}`;
  el.innerHTML = `${icon(s.status === 'error' ? 'alert' : s.status === 'saving' ? 'refresh' : 'check')}<span>${label}</span>`;
  el.title = s.error || '';
}

/* ---------------- live mode: login & first-run setup ---------------- */
function liveShell(inner) {
  $('#app').innerHTML = `<div class="login"><div class="login-hero"><div class="login-brand">${logo(56)}<div><h1>Le Régent Sports Hub</h1><p>Ski programme pilot</p></div></div><div class="login-peaks" aria-hidden="true"></div>
    <p class="login-claim">Training registers, absences and race selections for the ski teams — shared live between director, coaches and students.</p></div>
    <div class="login-panel">${inner}</div></div>`;
}

function liveLogin(msg = '') {
  liveShell(`<h2>Sign in</h2><p class="muted">Use the email and password created for you by the Athletic Director.</p>
    ${msg ? `<div class="alert bad">${icon('alert')}<div>${msg}</div></div>` : ''}
    <form id="lf" class="mt">
      <label class="field"><span>Email</span><input type="email" name="email" autocomplete="username" required></label>
      <label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn btn-primary btn-lg" type="submit" style="width:100%">Sign in</button>
    </form>
    <p class="mt"><a href="#" id="forgot">Forgot your password?</a> · <a href="?demo">Open the fictional demo</a></p>
    <p class="login-foot">${icon('lock')} Pilot version — please use fictional names only.</p>`);
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('button');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try { const session = await signIn(f.email.value.trim(), f.password.value); await afterAuth(session); }
    catch (err) { liveLogin(esc(err.message === 'Invalid login credentials' ? 'Email or password is not correct.' : err.message)); }
  };
  $('#forgot').onclick = async e => {
    e.preventDefault();
    const email = $('#lf').email.value.trim();
    if (!email) { toast('Type your email first.', 'bad'); return; }
    try { await resetPassword(email); toast('If the account exists, a reset link has been emailed.'); } catch (err) { toast(err.message, 'bad'); }
  };
}

function newPasswordView(session) {
  liveShell(`<h2>Choose a new password</h2><form id="pf" class="mt"><label class="field"><span>New password (min. 8 characters)</span><input type="password" name="p" minlength="8" required autocomplete="new-password"></label><button class="btn btn-primary btn-lg" style="width:100%">Save password</button></form>`);
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    try { await updatePassword(e.target.p.value); toast('Password updated'); await afterAuth(session); } catch (err) { toast(err.message, 'bad'); }
  };
}

function setupWizard(session) {
  const today = new Date().toISOString().slice(0, 10);
  liveShell(`<h2>Set up the ski pilot</h2><p class="muted">The database is empty. This creates the ski clubs, one coach and one pilot student. You can add more later. <b>Use fictional names.</b></p>
    <form id="wz" class="mt">
      <label class="field"><span>Your name (as shown in the app)</span><input name="adminName" required value="Athletic Director"></label>
      <div class="field-row"><label class="field"><span>Season start</span><input type="date" name="seasonStart" value="${today}" required></label><label class="field"><span>Season end</span><input type="date" name="seasonEnd" value="2027-04-18" required></label></div>
      <div class="field"><span>Ski clubs to create (schedules can be edited afterwards)</span>${PILOT_CLUBS.map(c => `<label class="check"><input type="checkbox" name="clubKeys" value="${c.key}" ${c.key !== 'skij' ? 'checked' : ''}> ${esc(c.name)} <small>${c.slots.map(s => ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][s.day] + ' ' + s.start + '–' + s.end).join(', ')}</small></label>`).join('')}</div>
      <h4>Coach</h4>
      <div class="field-row"><label class="field"><span>Name</span><input name="coachName" required placeholder="e.g. Marc Coach"></label><label class="field"><span>Email (login)</span><input type="email" name="coachEmail" required></label></div>
      <h4>Pilot student (fictional name)</h4>
      <div class="field-row"><label class="field"><span>First name</span><input name="first" required></label><label class="field"><span>Last name</span><input name="last" required></label></div>
      <div class="field-row"><label class="field"><span>Email (login)</span><input type="email" name="studentEmail" required></label><label class="field"><span>Year group</span><select name="grade">${options(Array.from({ length: 11 }, (_, i) => [i + 3, 'Year ' + (i + 3)]), 10)}</select></label></div>
      <div class="field-row"><label class="field"><span>Gender</span><select name="gender">${options([['F', 'Female'], ['M', 'Male']], 'F')}</select></label><label class="field"><span>House</span><select name="house">${options(['Matterhorn', 'Eiger', 'Jungfrau', 'Weisshorn'], 'Eiger')}</select></label><label class="field"><span>Enrol in</span><select name="clubKey">${options(PILOT_CLUBS.map(c => [c.key, c.name]), 'skir')}</select></label></div>
      <button class="btn btn-gold btn-lg" style="width:100%" type="submit">Create pilot</button>
    </form>`);
  $('#wz').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    const clubKeys = [...f.querySelectorAll('[name=clubKeys]:checked')].map(x => x.value);
    if (!clubKeys.length) { toast('Choose at least one club.', 'bad'); return; }
    if (!clubKeys.includes(f.clubKey.value)) clubKeys.push(f.clubKey.value);
    const emails = [session.user.email, f.coachEmail.value, f.studentEmail.value].map(x => x.trim().toLowerCase());
    if (new Set(emails).size < 3) { toast('The three accounts need three different emails.', 'bad'); return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Creating…';
    const data = pilotDB({
      adminName: f.adminName.value.trim(), adminEmail: session.user.email, seasonStart: f.seasonStart.value, seasonEnd: f.seasonEnd.value, clubKeys,
      coach: { name: f.coachName.value.trim(), email: emails[1] },
      student: { first: f.first.value.trim(), last: f.last.value.trim(), email: emails[2], grade: +f.grade.value, gender: f.gender.value, house: f.house.value, clubKey: f.clubKey.value },
    });
    setDB(data);
    loginByEmail(session.user.email);
    persist();
    try { await syncMembers(db); } catch (err) { toast('Accounts list not saved: ' + err.message, 'bad'); }
    await startApp();
    toast('Pilot created. Now create the coach and student logins in Supabase (see PILOTO.md).');
  };
}

async function afterAuth(session) {
  $('#app').innerHTML = `<div class="boot"><div class="boot-logo">LR</div><p>Loading data…</p></div>`;
  const email = session.user.email;
  let member;
  try { member = await myMembership(email); } catch (err) { liveLogin(esc(err.message)); return; }
  if (!member) { await signOut(); liveLogin(`The account ${esc(email)} has not been given access yet. Ask the Athletic Director.`); return; }
  try { await loadLive(); } catch (err) { liveLogin('Could not load data: ' + esc(err.message)); return; }
  if (!db.settings) {
    if (member.role === 'admin') { setupWizard(session); return; }
    await signOut(); liveLogin('The pilot has not been set up yet. The Athletic Director must sign in first.'); return;
  }
  if (!loginByEmail(email)) { await signOut(); liveLogin(`No active profile is linked to ${esc(email)}. Ask the Athletic Director.`); return; }
  await startApp();
}

let started = false;
async function startApp() {
  if (!started) {
    started = true;
    initTooltips();
    onChange(() => render(true));
    onSyncState(paintSync);
    window.addEventListener('online', () => persist());
    if (LIVE) await subscribe(db, () => {
      commit(true);
      const busy = document.querySelector('.modal-back') || location.hash.includes('/session/') || document.activeElement?.matches?.('input,textarea,select');
      if (busy) toast('Updated by another user'); else render(true);
    });
  }
  if (!location.hash || location.hash === '#/login' || location.hash.includes('access_token')) history.replaceState(null, '', location.pathname + location.search + '#/dashboard');
  render();
}

async function boot() {
  if (LIVE) {
    try {
      const recovery = location.hash.includes('type=recovery');
      await client();
      const session = await currentSession();
      if (location.hash.includes('access_token')) history.replaceState(null, '', location.pathname + location.search + '#/dashboard');
      if (!session) { liveLogin(); return; }
      if (recovery) { newPasswordView(session); return; }
      await afterAuth(session);
    } catch (e) {
      $('#app').innerHTML = `<div class="boot"><p>Could not connect: ${esc(e.message)}</p><p><a href="?demo">Open the demo instead</a></p></div>`;
    }
    return;
  }
  try {
    await loadDB();
  } catch (e) {
    $('#app').innerHTML = `<div class="boot"><p>Could not start: ${esc(e.message)}</p></div>`;
    return;
  }
  initTooltips();
  onChange(() => render(true));
  restore();
  render();
}
boot();

