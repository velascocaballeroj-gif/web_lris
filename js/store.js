// In-browser database: whole dataset kept in memory, persisted to IndexedDB (falls back to memory only).
import { seed, DATA_VERSION } from './seed.js';
import { uid, todayISO } from './util.js';
import { LIVE, loadRemote, pushChanges, emptyDB } from './remote.js';
export { LIVE };

export let db = null;
export const idx = {};
let listeners = [];

const IDB_NAME = 'leregent-sports-hub';
const STORE = 'kv';

function idbOpen() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no idb'));
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(key) {
  try {
    const d = await idbOpen();
    return await new Promise((res, rej) => { const t = d.transaction(STORE).objectStore(STORE).get(key); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
  } catch { return null; }
}
async function idbSet(key, val) {
  try {
    const d = await idbOpen();
    await new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
    return true;
  } catch { return false; }
}

export async function loadDB() {
  let d = await idbGet('db');
  if (!d || !d.meta || d.meta.version !== DATA_VERSION) {
    d = seed();
    await idbSet('db', d);
  }
  db = d;
  reindex();
}

/** Live mode: load the shared data the signed-in user is allowed to see. */
export async function loadLive() {
  db = await loadRemote();
  reindex();
}
/** Live mode: replace the in-memory data (e.g. first-run setup); persist() then uploads it. */
export function setDB(data) { db = data; reindex(); }
export { emptyDB };

export async function resetDB() {
  if (LIVE) throw new Error('Not available in live mode');
  db = seed();
  reindex();
  await idbSet('db', db);
}

export async function replaceDB(data) {
  if (!data || !data.meta || !Array.isArray(data.students)) throw new Error('This file is not a Sports Hub backup.');
  db = data;
  db.meta.version = DATA_VERSION;
  reindex();
  if (LIVE) { persist(); return; }
  await idbSet('db', db);
}

let saveTimer = null;
export function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (LIVE) pushChanges(db, { isAdmin: getCurrentUserRole() === 'admin' });
    else idbSet('db', db);
  }, LIVE ? 150 : 250);
}

/** Call after any mutation: rebuilds indexes, persists, notifies UI. */
export function commit(silent = false) {
  reindex();
  persist();
  if (!silent) listeners.forEach(f => f());
}
export function onChange(f) { listeners.push(f); }

function mapBy(arr, key = 'id') { const m = new Map(); for (const x of arr) m.set(x[key], x); return m; }
function multi(arr, key) { const m = new Map(); for (const x of arr) { const k = x[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; }

export function reindex() {
  db.evaluations ||= [];
  for (const k of ['sports', 'venues', 'coaches', 'students', 'parents', 'users', 'clubs', 'sessions', 'competitions', 'vehicles', 'academicYears', 'terms', 'events', 'nominations']) idx[k] = mapBy(db[k]);
  idx.sessionsByClub = multi(db.sessions, 'clubId');
  idx.attBySession = multi(db.attendance, 'sessionId');
  idx.attByStudent = multi(db.attendance, 'studentId');
  idx.enrByClub = multi(db.enrolments, 'clubId');
  idx.enrByStudent = multi(db.enrolments, 'studentId');
  idx.selByComp = multi(db.selections, 'competitionId');
  idx.selByStudent = multi(db.selections, 'studentId');
  idx.absBySession = multi(db.absences, 'sessionId');
  idx.evalBySession = multi(db.evaluations, 'sessionId');
  idx.evalByStudent = multi(db.evaluations, 'studentId');
  idx.parentOf = new Map();
  for (const p of db.parents) for (const sid of p.studentIds) idx.parentOf.set(sid, p);
}

/* ---------- accessors ---------- */
export const get = {
  sport: id => idx.sports.get(id),
  venue: id => idx.venues.get(id),
  coach: id => idx.coaches.get(id),
  student: id => idx.students.get(id),
  parent: id => idx.parents.get(id),
  user: id => idx.users.get(id),
  club: id => idx.clubs.get(id),
  session: id => idx.sessions.get(id),
  comp: id => idx.competitions.get(id),
  vehicle: id => idx.vehicles.get(id),
  year: id => idx.academicYears.get(id),
  term: id => idx.terms.get(id),
  event: id => idx.events.get(id),
};

export function currentYearId() { return db && db.settings ? db.settings.currentYearId : null; }
export function currentTerm() {
  const t = todayISO();
  const yt = db.terms.filter(x => x.yearId === currentYearId());
  return yt.find(x => t >= x.start && t <= x.end) || yt.find(x => t < x.start) || yt[yt.length - 1];
}
export function termOf(date) { return db.terms.find(t => date >= t.start && date <= t.end) || null; }
export function yearOf(date) { return db.academicYears.find(y => date >= y.start && date <= y.end) || null; }

/* ---------- audit & notifications ---------- */
let currentUserId = null;
export function setCurrentUserId(id) { currentUserId = id; }
export function getCurrentUserId() { return currentUserId; }
function getCurrentUserRole() { return currentUserId ? idx.users?.get(currentUserId)?.role : null; }

export function audit(action, entity, entityId, details = '') {
  db.audit.unshift({ id: uid('au'), at: new Date().toISOString(), userId: currentUserId, action, entity, entityId, details });
  if (db.audit.length > 3000) db.audit.length = 3000;
}

export function notify(userIds, { type, title, body, link }) {
  const at = new Date().toISOString();
  for (const userId of new Set(userIds)) {
    if (!userId) continue;
    db.notifications.unshift({ id: uid('n'), userId, type, title, body, link, at, read: false });
    if (db.settings.emailNotifications) {
      const u = get.user(userId);
      if (u) audit('Email notification queued (simulated)', 'notification', userId, `${u.email}: ${title}`);
    }
  }
}

export function adminUserIds() { return db.users.filter(u => u.role === 'admin' && u.active).map(u => u.id); }
export function coachUserIds(club) { return (club?.coachIds || []).map(id => `u-${id}`); }
export function familyUserIds(studentId) {
  const p = idx.parentOf.get(studentId);
  return [`u-${studentId}`, p ? `u-${p.id}` : null].filter(Boolean);
}
