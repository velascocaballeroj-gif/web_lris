// Live mode: Supabase backend (auth, shared database, realtime updates).
// The app keeps working on an in-memory copy of the data; this module loads it,
// pushes local changes (diffed per record) and applies other users' changes.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const demoRequested = new URLSearchParams(location.search).has('demo');
export const LIVE = !demoRequested && (!!(SUPABASE_URL && SUPABASE_ANON_KEY) || !!window.__fakeSupabaseCreateClient);

const CONFIG = ['settings', 'meta', 'holidays'];
export const COLLECTIONS = ['academicYears', 'terms', 'sports', 'venues', 'coaches', 'students', 'parents', 'users', 'clubs', 'enrolments',
  'sessions', 'attendance', 'absences', 'competitions', 'selections', 'events', 'vehicles', 'nominations', 'achievements', 'notifications', 'audit', 'conflictOverrides', 'evaluations'];

export function keyOf(coll, item) {
  if (coll === 'attendance') return `${item.sessionId}:${item.studentId}`;
  if (coll === 'conflictOverrides') return item.key;
  return item.id;
}
const K = (c, id) => `${c}\u0001${id}`;
// Canonical JSON (sorted keys): the database returns objects with its own key order.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

let sb = null;
let snapshot = new Map(); // K(collection,id) -> JSON string last known on the server
let channel = null;
let pushing = null, again = false, retryTimer = null, retryDelay = 3000;
const state = { status: 'idle', error: '' };
const stateListeners = [];
export function syncState() { return state; }
export function onSyncState(f) { stateListeners.push(f); }
function setState(status, error = '') { state.status = status; state.error = error; stateListeners.forEach(f => f(state)); }

export async function client() {
  if (sb) return sb;
  const createClient = window.__fakeSupabaseCreateClient || (await import(SUPABASE_JS)).createClient;
  sb = createClient(SUPABASE_URL || 'https://fake.local', SUPABASE_ANON_KEY || 'fake', { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return sb;
}

/* ---------- (de)serialisation ---------- */
function toRows(db) {
  const m = new Map();
  for (const c of CONFIG) if (db[c] !== undefined && db[c] !== null) m.set(K('config', c), canon({ value: db[c] }));
  for (const c of COLLECTIONS) for (const item of db[c] || []) { const id = keyOf(c, item); if (id) m.set(K(c, id), canon(item)); }
  return m;
}
export function emptyDB() {
  const d = { settings: null, meta: null, holidays: [] };
  for (const c of COLLECTIONS) d[c] = [];
  return d;
}
function fromRows(rows) {
  const d = emptyDB();
  for (const r of rows) {
    if (r.collection === 'config') { if (CONFIG.includes(r.id)) d[r.id] = r.data?.value ?? null; continue; }
    if (d[r.collection]) d[r.collection].push(r.data);
  }
  d.audit.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  d.notifications.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  return d;
}

/* ---------- load & push ---------- */
export async function loadRemote() {
  const s = await client();
  const rows = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await s.from('records').select('collection,id,data').order('collection').order('id').range(from, from + page - 1);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < page) break;
  }
  const d = fromRows(rows);
  snapshot = toRows(d);
  return d;
}

/** Push every record that differs from the last known server state. */
export function pushChanges(db, { isAdmin = false } = {}) {
  if (pushing) { again = true; return pushing; }
  pushing = (async () => {
    try {
      do {
        again = false;
        await pushOnce(db, isAdmin);
      } while (again);
      setState('saved');
      retryDelay = 3000;
    } catch (e) {
      setState('error', e.message || String(e));
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => pushChanges(db, { isAdmin }), retryDelay);
      retryDelay = Math.min(retryDelay * 2, 60000);
    } finally { pushing = null; }
  })();
  return pushing;
}

async function pushOnce(db, isAdmin) {
  const cur = toRows(db);
  const ups = [], dels = [];
  for (const [k, v] of cur) if (snapshot.get(k) !== v) ups.push(k);
  for (const k of snapshot.keys()) if (!cur.has(k)) dels.push(k);
  if (!ups.length && !dels.length) return;
  setState('saving');
  const s = await client();
  for (let i = 0; i < ups.length; i += 400) {
    const chunk = ups.slice(i, i + 400);
    const rows = chunk.map(k => { const [collection, id] = k.split('\u0001'); return { collection, id, data: JSON.parse(cur.get(k)) }; });
    const { error } = await s.from('records').upsert(rows, { onConflict: 'collection,id' });
    if (error) throw new Error(error.message);
    for (const k of chunk) snapshot.set(k, cur.get(k));
  }
  const byColl = new Map();
  for (const k of dels) { const [c, id] = k.split('\u0001'); if (!byColl.has(c)) byColl.set(c, []); byColl.get(c).push(id); }
  for (const [c, ids] of byColl) for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const { error } = await s.from('records').delete().eq('collection', c).in('id', part);
    if (error) throw new Error(error.message);
    for (const id of part) snapshot.delete(K(c, id));
  }
  if (isAdmin && [...ups, ...dels].some(k => k.startsWith('users\u0001') || k.startsWith('parents\u0001'))) await syncMembers(db);
}

/** Keeps the server's list of allowed logins in line with the app's user accounts (admin only). */
export async function syncMembers(db) {
  const s = await client();
  const wanted = db.users.filter(u => u.active && u.email && /@/.test(u.email)).map(u => ({ email: u.email.toLowerCase(), role: u.role, ref_id: u.refId || (u.role === 'admin' ? 'admin' : null) }));
  const { data: existing, error } = await s.from('members').select('email');
  if (error) throw new Error(error.message);
  const keep = new Set(wanted.map(w => w.email));
  if (wanted.length) {
    const { error: e2 } = await s.from('members').upsert(wanted, { onConflict: 'email' });
    if (e2) throw new Error(e2.message);
  }
  const me = (await s.auth.getUser()).data.user?.email?.toLowerCase();
  const remove = (existing || []).map(r => r.email).filter(e => !keep.has(e) && e !== me);
  if (remove.length) { const { error: e3 } = await s.from('members').delete().in('email', remove); if (e3) throw new Error(e3.message); }
}

export async function myMembership(email) {
  const s = await client();
  const { data, error } = await s.from('members').select('role,ref_id').eq('email', email.toLowerCase()).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/* ---------- realtime ---------- */
export async function subscribe(db, onApplied) {
  const s = await client();
  if (channel) await s.removeChannel(channel);
  channel = s.channel('records-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, p => {
    const row = p.eventType === 'DELETE' ? p.old : p.new;
    if (!row || !row.collection || !row.id) return;
    const k = K(row.collection, row.id);
    if (p.eventType === 'DELETE') {
      if (!snapshot.has(k)) return;
      snapshot.delete(k);
      if (row.collection !== 'config' && db[row.collection]) db[row.collection] = db[row.collection].filter(x => keyOf(row.collection, x) !== row.id);
    } else {
      const json = canon(row.data);
      if (snapshot.get(k) === json) return; // our own change echoing back
      snapshot.set(k, json);
      if (row.collection === 'config') db[row.id] = row.data.value;
      else if (db[row.collection]) {
        const arr = db[row.collection];
        const i = arr.findIndex(x => keyOf(row.collection, x) === row.id);
        if (i >= 0) arr[i] = row.data; else (row.collection === 'audit' || row.collection === 'notifications' ? arr.unshift(row.data) : arr.push(row.data));
      }
    }
    onApplied(row);
  }).subscribe();
}

/* ---------- auth ---------- */
export async function signIn(email, password) {
  const s = await client();
  const { data, error } = await s.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  return data.session;
}
export async function signOut() { const s = await client(); await s.auth.signOut(); }
export async function currentSession() { const s = await client(); return (await s.auth.getSession()).data.session; }
export async function resetPassword(email) {
  const s = await client();
  const { error } = await s.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(error.message);
}
export async function updatePassword(password) {
  const s = await client();
  const { error } = await s.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}
