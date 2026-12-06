// Demo authentication & role-based access control.
// NOTE: this is a client-side demo. Real deployments must enforce these rules on a server.
import { db, get, idx, setCurrentUserId, LIVE } from './store.js';

let user = null;
const KEY = 'lrsh-user';

export const ROLES = {
  admin: 'Administrator / Athletic Director',
  coach: 'Coach / Teacher',
  student: 'Student',
  parent: 'Parent / Guardian',
};

const PERMS = {
  admin: ['*'],
  coach: ['dashboard', 'clubs.view', 'schedule.view', 'attendance.take', 'attendance.stats', 'absences.review', 'absences.submit',
    'competitions.view', 'competitions.propose', 'results.submit', 'students.view', 'colours.view', 'colours.nominate', 'coaches.self', 'transport.view'],
  student: ['dashboard', 'schedule.view', 'competitions.view', 'absences.submit.self'],
  parent: ['dashboard', 'schedule.view', 'competitions.view', 'absences.submit'],
};

export function login(userId) {
  const u = get.user(userId);
  if (!u || !u.active) return false;
  user = u;
  if (!LIVE) try { localStorage.setItem(KEY, userId); } catch { /* storage blocked */ }
  setCurrentUserId(userId);
  return true;
}
export function loginByEmail(email) {
  const u = db.users.find(x => (x.email || '').toLowerCase() === (email || '').toLowerCase() && x.active);
  return u ? login(u.id) : false;
}
export function logout() { user = null; try { localStorage.removeItem(KEY); } catch { /* ignore */ } setCurrentUserId(null); }
export function restore() {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (id && get.user(id)) login(id);
  return user;
}
export function me() { return user; }
export function role() { return user?.role; }
export function isAdmin() { return user?.role === 'admin'; }

export function can(p) {
  if (!user) return false;
  const list = PERMS[user.role] || [];
  if (list.includes('*')) return true;
  if (list.includes(p)) return true;
  if (p === 'absences.submit' && user.role === 'student') return studentMayNotify();
  return false;
}
export function studentMayNotify() {
  const s = myStudent();
  return !!(s && db.settings.studentsCanNotify && s.grade >= db.settings.studentNotifyMinGrade);
}

export function myCoach() { return user?.role === 'coach' ? get.coach(user.refId) : null; }
export function myStudent() { return user?.role === 'student' ? get.student(user.refId) : null; }
export function myParent() { return user?.role === 'parent' ? get.parent(user.refId) : null; }
export function myChildren() {
  if (user?.role === 'parent') return (myParent()?.studentIds || []).map(get.student).filter(Boolean);
  if (user?.role === 'student') return [myStudent()];
  return [];
}

/** null = unrestricted */
export function visibleClubIds() {
  if (!user || user.role === 'admin') return null;
  if (user.role === 'coach') return new Set(db.clubs.filter(c => c.coachIds.includes(user.refId)).map(c => c.id));
  const ids = new Set();
  for (const s of myChildren()) for (const e of idx.enrByStudent.get(s.id) || []) ids.add(e.clubId);
  return ids;
}

export function visibleStudentIds() {
  if (!user || user.role === 'admin') return null;
  if (user.role === 'coach') {
    const ids = new Set();
    const clubs = visibleClubIds();
    for (const cid of clubs) for (const e of idx.enrByClub.get(cid) || []) ids.add(e.studentId);
    for (const comp of db.competitions) if (comp.staffIds.includes(user.refId)) for (const s of idx.selByComp.get(comp.id) || []) ids.add(s.studentId);
    return ids;
  }
  return new Set(myChildren().map(s => s.id));
}

export function canSeeStudent(id) { const v = visibleStudentIds(); return v === null || v.has(id); }
export function canManageClub(club) { return isAdmin() || (user?.role === 'coach' && club.coachIds.includes(user.refId)); }
export function canSeeComp(comp) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'coach') return comp.staffIds.includes(user.refId) || myCoach().sportIds.includes(comp.sportId);
  const kids = new Set(myChildren().map(s => s.id));
  return (idx.selByComp.get(comp.id) || []).some(s => kids.has(s.studentId) && s.status !== 'proposed');
}
export function canEditComp(comp) { return isAdmin(); }
export function isCompStaff(comp) { return user?.role === 'coach' && comp.staffIds.includes(user.refId); }
