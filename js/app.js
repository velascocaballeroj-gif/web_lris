// App shell: boot, demo login, role-aware navigation, hash router.
import { loadDB, db, get, idx, onChange, commit, currentYearId } from './store.js';
import { restore, me, login, logout, role, ROLES, myCoach, myStudent, can, studentMayNotify } from './auth.js';
import { $, $$, esc, fmtDateTime } from './util.js';
import { icon, avatar, initTooltips, toast } from './ui.js';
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
        <div class="demo-note">${icon('shield')}<span>Demo mode · fictional data stored only in this browser</span></div>
      </div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menuBtn" aria-label="Open menu">${icon('menu')}</button>
        <div class="top-title"><span class="year-pill">${icon('calendar')} Academic Year ${esc(year?.name || '')}</span></div>
        <div class="top-actions">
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
    <button data-um="switch">${icon('swap')} Switch demo user</button>
    <button data-um="logout">${icon('logout')} Sign out</button>`;
  document.body.appendChild(m);
  const off = e => { if (!m.contains(e.target) && !e.target.closest('#userBtn')) { m.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off));
  $$('[data-um]', m).forEach(b => b.onclick = () => { m.remove(); logout(); location.hash = '#/login'; render(); });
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
  if (!u) { loginView(); return; }
  if (!raw || raw === 'login') { location.replace('#/dashboard'); return; }
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const route = ROUTES[parts[0]];
  const y = window.scrollY;
  shell();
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

async function boot() {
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
