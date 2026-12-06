// First-run setup for the live pilot: an empty dataset with the ski programme only.
import { addDays, dow, todayISO } from './util.js';
import { DATA_VERSION } from './seed.js';
import { emptyDB } from './remote.js';

export const PILOT_CLUBS = [
  { key: 'skir', name: 'Ski Racing Squad', sportId: 'ski', kind: 'team', minGrade: 5, maxGrade: 13, capacity: 24, slots: [{ day: 3, start: '13:30', end: '17:00' }, { day: 6, start: '09:00', end: '12:30' }], description: 'Competitive alpine racing: gates training, video analysis and race preparation.' },
  { key: 'skij', name: 'Junior Ski Club', sportId: 'ski', kind: 'club', minGrade: 3, maxGrade: 6, capacity: 20, slots: [{ day: 3, start: '13:30', end: '16:00' }], description: 'Technique-focused skiing for Junior School pupils, grouped by level.' },
  { key: 'free', name: 'Freestyle & Freeride Club', sportId: 'free', kind: 'club', minGrade: 7, maxGrade: 13, capacity: 14, slots: [{ day: 6, start: '13:30', end: '16:30' }], description: 'Park, pipe and off-piste safety training.' },
];

const SPORTS = [
  ['ski', 'Ski Racing', '#2563eb', 'Winter'], ['free', 'Freestyle & Freeride Skiing', '#06b6d4', 'Winter'],
  ['golf', 'Golf', '#65a30d', 'Individual'], ['foot', 'Football', '#059669', 'Team'], ['bask', 'Basketball', '#ea580c', 'Team'],
  ['voll', 'Volleyball', '#d97706', 'Team'], ['swim', 'Swimming', '#0284c7', 'Individual'], ['climb', 'Climbing', '#a16207', 'Individual'],
  ['padel', 'Padel', '#db2777', 'Racket'], ['tennis', 'Tennis', '#4d7c0f', 'Racket'], ['mtb', 'Mountain Biking', '#92400e', 'Outdoor'],
  ['horse', 'Horse Riding', '#9333ea', 'Individual'], ['bjj', 'Brazilian Jiu-Jitsu', '#475569', 'Combat'], ['gym', 'Gymnastics', '#e11d48', 'Individual'],
  ['sail', 'Sailing', '#0369a1', 'Outdoor'], ['kart', 'Karting', '#dc2626', 'Motorsport'], ['ath', 'Athletics', '#7c3aed', 'Individual'],
];

/**
 * p = { adminName, adminEmail, seasonStart, seasonEnd, clubKeys[], coach:{name,email}, student:{first,last,email,grade,gender,house,clubKey} }
 */
export function pilotDB(p) {
  const d = emptyDB();
  const now = new Date().toISOString();
  d.meta = { version: DATA_VERSION, mode: 'live', createdAt: now };
  d.academicYears = [{ id: 'y2026', name: '2026–27', start: '2026-08-24', end: '2027-06-25' }];
  d.terms = [
    { id: 'y2026-t1', yearId: 'y2026', n: 1, name: 'Autumn Term', start: '2026-08-24', end: '2026-12-18' },
    { id: 'y2026-t2', yearId: 'y2026', n: 2, name: 'Spring Term', start: '2027-01-06', end: '2027-03-26' },
    { id: 'y2026-t3', yearId: 'y2026', n: 3, name: 'Summer Term', start: '2027-04-12', end: '2027-06-25' },
  ];
  d.holidays = [['2027-02-13', '2027-02-21']];
  d.settings = {
    currentYearId: 'y2026', threshold: 80, excludeExcused: false, lateCountsAsAttended: true, autoApproveAbsences: false,
    studentsCanNotify: true, studentNotifyMinGrade: 3, emailNotifications: false, schoolName: 'Le Régent International School',
    coloursAttendance: 80, coloursRepresentation: 80, coloursYears: 2, specialSportsMin: 3, retentionYears: 7, registerReminderHours: 24,
  };
  d.sports = SPORTS.map(([id, name, color, category]) => ({ id, name, color, category, status: id === 'ski' || id === 'free' ? 'active' : 'archived' }));
  d.venues = [
    { id: 'slopes', name: 'Crans-Montana Ski Area', location: 'Crans-Montana', shared: true },
    { id: 'hall', name: 'Le Régent Sports Hall', location: 'Campus', shared: false },
    { id: 'gymhall', name: 'Gym (dryland training)', location: 'Campus', shared: false },
  ];
  const coachId = 'c1';
  d.coaches = [{ id: coachId, name: p.coach.name, email: p.coach.email.toLowerCase(), phone: '', sportIds: ['ski', 'free'] }];
  const st = p.student;
  const grade = +st.grade;
  d.students = [{
    id: 'st1', studentId: 'P001', first: st.first, last: st.last, name: `${st.first} ${st.last}`, gender: st.gender, dob: '', grade,
    section: grade <= 6 ? 'Junior' : 'Senior', house: st.house, status: 'Active', joinedYearId: 'y2026', boarding: 'Day', medicalNote: '',
  }];
  d.users = [
    { id: 'u-admin', name: p.adminName, email: p.adminEmail.toLowerCase(), role: 'admin', refId: 'admin', title: 'Athletic Director', active: true },
    { id: `u-${coachId}`, name: p.coach.name, email: p.coach.email.toLowerCase(), role: 'coach', refId: coachId, title: 'Ski Coach', active: true },
    { id: 'u-st1', name: `${st.first} ${st.last}`, email: (st.email || '').toLowerCase(), role: 'student', refId: 'st1', active: true },
  ];
  const termIds = d.terms.map(t => t.id);
  const start = p.seasonStart || todayISO();
  const end = p.seasonEnd || '2027-04-18';
  for (const tpl of PILOT_CLUBS.filter(c => p.clubKeys.includes(c.key))) {
    const club = {
      id: `y2026-${tpl.key}`, key: tpl.key, yearId: 'y2026', name: tpl.name, sportId: tpl.sportId, kind: tpl.kind, coachIds: [coachId],
      minGrade: tpl.minGrade, maxGrade: tpl.maxGrade, capacity: tpl.capacity, venueId: 'slopes', slots: tpl.slots.map(s => ({ ...s, venue: 'slopes' })),
      termIds, startDate: start, endDate: end, gender: null, description: tpl.description, status: 'active',
    };
    d.clubs.push(club);
    d.sessions.push(...sessionsFor(club, d.terms, d.holidays));
  }
  const enrolClub = d.clubs.find(c => c.key === st.clubKey) || d.clubs[0];
  if (enrolClub) d.enrolments.push({ id: 'e1', clubId: enrolClub.id, studentId: 'st1', startDate: start, endDate: null, status: 'active' });
  d.audit = [{ id: 'au1', at: now, userId: 'u-admin', action: 'Pilot set up', entity: 'system', entityId: '', details: `${d.clubs.length} ski club(s), season ${start} – ${end}` }];
  return d;
}

export function sessionsFor(club, terms, holidays) {
  const out = [];
  let n = 0;
  for (const tId of club.termIds) {
    const t = terms.find(x => x.id === tId);
    if (!t) continue;
    for (let day = t.start < club.startDate ? club.startDate : t.start; day <= t.end && day <= club.endDate; day = addDays(day, 1)) {
      if (holidays.some(([a, b]) => day >= a && day <= b)) continue;
      for (const s of club.slots) if (s.day === dow(day)) out.push({ id: `${club.key}-${day}-${++n}`, clubId: club.id, date: day, start: s.start, end: s.end, venueId: s.venue || club.venueId, termId: tId, yearId: club.yearId, status: 'scheduled' });
    }
  }
  return out;
}
