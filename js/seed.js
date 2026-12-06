// Realistic, fully fictional demo data for Le Régent Sports Hub.
// Generated deterministically, relative to the real current date, so the demo always looks "live".
import { rng, addDays, dow, todayISO, parseISO, iso, minutes, hm } from './util.js';

export const DATA_VERSION = 8;

export const ABSENCE_REASONS = ['Medical', 'Academic commitment', 'School trip', 'Family commitment', 'Competition in another sport', 'Other'];

export function seed() {
  const R = rng(20261206);
  const pick = a => a[Math.floor(R() * a.length)];
  const chance = p => R() < p;
  const randInt = (a, b) => a + Math.floor(R() * (b - a + 1));
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const today = todayISO();
  const stamp = (date, time = '18:30') => new Date(`${date}T${time}:00`).toISOString();

  /* ---------- calendar ---------- */
  const academicYears = [
    { id: 'y2025', name: '2025–26', start: '2025-08-25', end: '2026-06-26' },
    { id: 'y2026', name: '2026–27', start: '2026-08-24', end: '2027-06-25' },
  ];
  const terms = [
    { id: 'y2025-t1', yearId: 'y2025', n: 1, name: 'Autumn Term', start: '2025-08-25', end: '2025-12-19' },
    { id: 'y2025-t2', yearId: 'y2025', n: 2, name: 'Spring Term', start: '2026-01-07', end: '2026-03-27' },
    { id: 'y2025-t3', yearId: 'y2025', n: 3, name: 'Summer Term', start: '2026-04-13', end: '2026-06-26' },
    { id: 'y2026-t1', yearId: 'y2026', n: 1, name: 'Autumn Term', start: '2026-08-24', end: '2026-12-18' },
    { id: 'y2026-t2', yearId: 'y2026', n: 2, name: 'Spring Term', start: '2027-01-06', end: '2027-03-26' },
    { id: 'y2026-t3', yearId: 'y2026', n: 3, name: 'Summer Term', start: '2027-04-12', end: '2027-06-25' },
  ];
  const holidays = [['2025-10-18', '2025-10-26'], ['2026-02-14', '2026-02-22'], ['2026-10-17', '2026-10-25'], ['2027-02-13', '2027-02-21']];
  const isHoliday = d => holidays.some(([a, b]) => d >= a && d <= b);
  const currentYearId = today >= '2026-08-01' || today > '2026-06-26' ? 'y2026' : 'y2025';

  /* ---------- sports & venues ---------- */
  const sports = [
    ['ski', 'Ski Racing', '#2563eb', 'Winter'], ['free', 'Freestyle & Freeride Skiing', '#06b6d4', 'Winter'],
    ['golf', 'Golf', '#65a30d', 'Individual'], ['foot', 'Football', '#059669', 'Team'],
    ['bask', 'Basketball', '#ea580c', 'Team'], ['voll', 'Volleyball', '#d97706', 'Team'],
    ['swim', 'Swimming', '#0284c7', 'Individual'], ['climb', 'Climbing', '#a16207', 'Individual'],
    ['padel', 'Padel', '#db2777', 'Racket'], ['tennis', 'Tennis', '#4d7c0f', 'Racket'],
    ['mtb', 'Mountain Biking', '#92400e', 'Outdoor'], ['horse', 'Horse Riding', '#9333ea', 'Individual'],
    ['bjj', 'Brazilian Jiu-Jitsu', '#475569', 'Combat'], ['gym', 'Gymnastics', '#e11d48', 'Individual'],
    ['sail', 'Sailing', '#0369a1', 'Outdoor'], ['kart', 'Karting', '#dc2626', 'Motorsport'],
    ['ath', 'Athletics', '#7c3aed', 'Individual'],
  ].map(([id, name, color, category]) => ({ id, name, color, category, status: 'active' }));

  const venues = [
    ['hall', 'Le Régent Sports Hall', 'Campus', false], ['pitch', 'School Pitch', 'Campus', false],
    ['wall', 'Climbing Wall (Sports Hall Annex)', 'Campus', false], ['gymhall', 'Gymnastics Studio', 'Campus', false],
    ['dojo', 'Dojo', 'Campus', false], ['slopes', 'Crans-Montana Ski Area', 'Crans-Montana', true],
    ['golfc', 'Crans-Montana Golf Course', 'Crans-Montana', true], ['pool', 'Partner Swimming Pool', 'Crans-Montana', false],
    ['padelc', 'Padel Centre', 'Crans-Montana', false], ['tennisc', 'Tennis Courts', 'Crans-Montana', false],
    ['bikepark', 'Bike Park Crans-Montana', 'Crans-Montana', true], ['equi', 'Equestrian Centre', 'Sierre', false],
    ['lake', 'Sailing Base, Lac Léman', 'Lausanne', true], ['karting', 'Karting Circuit', 'Vétroz', false],
    ['track', 'Athletics Track', 'Sierre', false],
  ].map(([id, name, location, shared]) => ({ id, name, location, shared }));

  /* ---------- coaches ---------- */
  const coaches = [
    ['c1', 'Lukas Imboden', ['ski', 'free']], ['c2', 'Chloé Berclaz', ['ski', 'horse']],
    ['c3', 'James Whitfield', ['foot', 'ath']], ['c4', 'Diego Fernández', ['foot', 'padel']],
    ['c5', 'Emma Clarke', ['bask', 'voll']], ['c6', 'Thomas Rey', ['swim', 'sail']],
    ['c7', 'Nina Bonvin', ['climb', 'mtb']], ['c8', 'Oliver Hughes', ['golf', 'tennis']],
    ['c9', 'Rafael Costa', ['bjj']], ['c10', 'Sofia Lindqvist', ['gym', 'ath']],
    ['c11', 'Marc Rossier', ['kart', 'mtb']], ['c12', 'Hannah Keller', ['voll', 'tennis']],
  ].map(([id, name, sportIds]) => ({
    id, name, sportIds,
    email: name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '.') + '@leregent.example',
    phone: `+41 79 ${randInt(100, 999)} ${randInt(10, 99)} ${randInt(10, 99)}`,
  }));

  /* ---------- students & parents ---------- */
  const firstM = ['Alexander', 'Louis', 'Maximilian', 'Leon', 'Hugo', 'Matteo', 'Oscar', 'Theo', 'Nikolai', 'Rafael', 'Arthur', 'Lucas', 'Felix', 'Gabriel', 'Ethan', 'Noah', 'Kai', 'Adrian', 'Viktor', 'Samuel', 'Jules', 'Elias', 'Henry', 'Luca', 'Omar', 'Tomás', 'Ivan', 'Kenji', 'William', 'Sebastian', 'Mateo', 'Benjamin', 'Leonardo', 'Aarav', 'Daniel'];
  const firstF = ['Sofia', 'Charlotte', 'Amelia', 'Léa', 'Isabella', 'Mila', 'Olivia', 'Zoe', 'Anastasia', 'Clara', 'Emma', 'Victoria', 'Alice', 'Chloé', 'Ava', 'Elena', 'Lina', 'Maya', 'Nora', 'Valentina', 'Inès', 'Sienna', 'Freya', 'Yasmin', 'Aiko', 'Hannah', 'Grace', 'Lucía', 'Ella', 'Mia', 'Eva', 'Juliette', 'Ines', 'Priya', 'Camille'];
  const lasts = ['Dubois', 'Müller', 'Rossi', 'Petrov', 'García', 'Schneider', 'Laurent', 'Novak', 'Andersson', 'Bianchi', 'Fischer', 'Moreau', 'Kowalski', 'Van der Berg', 'Ivanova', 'Martin', 'Hoffmann', 'Ferreira', 'Al-Mansour', 'Tanaka', 'Weber', 'Lefèvre', 'Costa', 'Nielsen', 'Romano', 'Keller', 'Okafor', 'Haddad', 'Chen', 'Morales', 'Bauer', 'Fontaine', 'Sokolov', 'Brennan', 'De Luca', 'Lindgren', 'Mehta', 'Sato', 'Jansen', 'Rahman', 'Volkov', 'Duarte', 'Hartmann', 'Ricci', 'Olsen', 'Kaya', 'Marchetti', 'Bertrand', 'Wright', 'Zimmermann'];
  const houses = ['Matterhorn', 'Eiger', 'Jungfrau', 'Weisshorn'];
  const gradePool = [3, 4, 5, 6, 6, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 13, 13];
  const parentFirst = ['Claire', 'Marc', 'Elena', 'Stefan', 'Isabelle', 'Paolo', 'Natalia', 'Andreas', 'Sophie', 'Javier', 'Katarina', 'Pierre', 'Ingrid', 'Hiroshi', 'Fatima', 'Robert', 'Anne', 'Dmitri', 'Lucia', 'Henrik'];

  const students = [], parents = [], usedNames = new Set();
  const traits = {}; // hidden generator traits per student
  let family = null;
  for (let i = 0; i < 148; i++) {
    const gender = chance(0.5) ? 'M' : 'F';
    let last, parent;
    if (family && chance(0.16) && family.kids < 3) { last = family.last; parent = family.parent; family.kids++; }
    else {
      last = pick(lasts);
      parent = { id: `p${parents.length + 1}`, name: `${pick(parentFirst)} ${last}`, studentIds: [] };
      parent.email = parent.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '.') + '@family.example';
      parents.push(parent); family = { last, parent, kids: 1 };
    }
    let first, guard = 0;
    do { first = pick(gender === 'M' ? firstM : firstF); guard++; } while (usedNames.has(first + last) && guard < 30);
    usedNames.add(first + last);
    const grade = pick(gradePool);
    const birthYear = 2026 - grade - 5;
    const bm = randInt(1, 12);
    const dob = iso(new Date(bm >= 9 ? birthYear - 1 : birthYear, bm - 1, randInt(1, 28)));
    const joinedYearId = grade <= 3 || chance(0.18) ? 'y2026' : 'y2025';
    const id = `st${String(i + 1).padStart(3, '0')}`;
    students.push({
      id, studentId: `LR${2600 + i * 7}`, first, last, name: `${first} ${last}`, gender, dob, grade,
      section: grade <= 6 ? 'Junior' : 'Senior', house: pick(houses), status: 'Active', joinedYearId,
      boarding: grade >= 7 && chance(0.55) ? 'Boarding' : 'Day', medicalNote: '',
    });
    parent.studentIds.push(id);
    const sportiness = R();
    const fav = shuffle(sports.map(s => s.id)).slice(0, randInt(2, 5));
    let reliability = 0.8 + R() * 0.19;
    if (chance(0.13)) reliability = 0.58 + R() * 0.2; // a few students below the 80% threshold
    traits[id] = { sportiness, fav, reliability };
  }
  const st = id => students.find(s => s.id === id);

  /* ---------- clubs (templates shared by both academic years) ---------- */
  // [key, name, sport, kind, coachIds, minGrade, maxGrade, capacity, venue, slots, terms, gender]
  const T = (day, start, end, venue) => ({ day, start, end, venue });
  const clubTemplates = [
    ['skir', 'Ski Racing Squad', 'ski', 'team', ['c1'], 5, 13, 24, 'slopes', [T(3, '13:30', '17:00'), T(6, '09:00', '12:30')], [1, 2], null, 'Competitive alpine racing programme: gates training, video analysis and race preparation for SGIS and regional events.', '2026-11-25'],
    ['skij', 'Junior Ski Club', 'ski', 'club', ['c2'], 3, 6, 20, 'slopes', [T(3, '13:30', '16:00')], [2], null, 'Fun technique-focused skiing for Junior School pupils, grouped by level.'],
    ['free', 'Freestyle & Freeride Club', 'free', 'club', ['c1'], 7, 13, 14, 'slopes', [T(6, '13:30', '16:30')], [2], null, 'Park, pipe and off-piste safety training with certified freeride guides.'],
    ['golf', 'Golf Academy', 'golf', 'club', ['c8'], 5, 13, 12, 'golfc', [T(2, '15:45', '17:15')], [1, 3], null, 'Swing technique, short game and course management at the Crans-Montana course.'],
    ['f14', 'U14 Football Team', 'foot', 'team', ['c3'], 7, 9, 20, 'pitch', [T(1, '16:00', '17:30'), T(4, '16:00', '17:30')], [1, 2, 3], null, 'School representative team competing in ADISR and SGIS U14 fixtures.'],
    ['f18', 'U18 Football Team', 'foot', 'team', ['c4', 'c3'], 10, 13, 22, 'pitch', [T(2, '16:00', '17:30'), T(5, '15:45', '17:15')], [1, 2, 3], null, 'Senior representative football squad.'],
    ['fj', 'Junior Football Club', 'foot', 'club', ['c4'], 3, 6, 18, 'pitch', [T(3, '14:00', '15:15')], [1, 3], null, 'Skills, small-sided games and teamwork for Junior School players.'],
    ['b16', 'U16 Basketball Team', 'bask', 'team', ['c5'], 8, 11, 15, 'hall', [T(1, '16:00', '17:30'), T(3, '16:00', '17:30')], [1, 2, 3], null, 'U16 representative team, ADISR league.'],
    ['b19', 'Senior Basketball Team', 'bask', 'team', ['c5'], 10, 13, 15, 'hall', [T(4, '17:00', '18:30')], [1, 2, 3], null, 'U19 representative team.'],
    ['vc', 'Volleyball Club', 'voll', 'club', ['c12'], 8, 13, 18, 'hall', [T(2, '17:00', '18:30')], [1, 2, 3], null, 'Mixed recreational and development volleyball.'],
    ['vg', 'U16 Girls Volleyball Team', 'voll', 'team', ['c12', 'c5'], 8, 11, 14, 'hall', [T(4, '16:00', '17:30')], [1, 2, 3], 'F', 'Girls representative team for SGIS volleyball.'],
    ['swim', 'Swimming Squad', 'swim', 'team', ['c6'], 4, 13, 20, 'pool', [T(1, '17:00', '18:00'), T(4, '07:00', '08:00')], [1, 2, 3], null, 'Stroke technique, endurance and gala preparation.'],
    ['climb', 'Climbing Club', 'climb', 'club', ['c7'], 5, 13, 14, 'wall', [T(4, '16:00', '17:30')], [1, 2, 3], null, 'Bouldering and top-rope climbing, belay certification.'],
    ['padel', 'Padel Club', 'padel', 'club', ['c4'], 7, 13, 12, 'padelc', [T(4, '16:00', '17:30')], [1, 2, 3], null, 'Doubles play and tactics.'],
    ['tennis', 'Tennis Academy', 'tennis', 'club', ['c8', 'c12'], 4, 13, 16, 'tennisc', [T(3, '14:00', '15:30')], [1, 3], null, 'Group coaching for all levels.'],
    ['mtb', 'Mountain Biking Club', 'mtb', 'club', ['c7', 'c11'], 6, 13, 12, 'bikepark', [T(6, '14:00', '17:00')], [1, 3], null, 'Trail riding, technique and bike maintenance.'],
    ['horse', 'Horse Riding Club', 'horse', 'club', ['c2'], 3, 13, 10, 'equi', [T(2, '15:45', '17:30')], [1, 2, 3], null, 'Lessons in dressage and show jumping.'],
    ['bjj', 'Brazilian Jiu-Jitsu', 'bjj', 'club', ['c9'], 6, 13, 16, 'dojo', [T(2, '17:30', '18:30')], [1, 2, 3], null, 'Self-defence, grappling technique and belt progression.'],
    ['gym', 'Gymnastics Club', 'gym', 'club', ['c10'], 3, 9, 16, 'gymhall', [T(1, '16:00', '17:15')], [1, 2, 3], null, 'Floor, vault and beam fundamentals.'],
    ['sail', 'Sailing Club', 'sail', 'club', ['c6'], 7, 13, 10, 'lake', [T(6, '09:00', '15:00')], [1, 3], null, 'Dinghy sailing on Lac Léman.'],
    ['kart', 'Karting Club', 'kart', 'club', ['c11'], 9, 13, 8, 'karting', [T(5, '14:00', '17:00')], [1, 3], null, 'Racecraft and circuit driving.'],
    ['ath', 'Athletics & Cross Country', 'ath', 'team', ['c10'], 5, 13, 24, 'track', [T(2, '16:00', '17:15')], [1, 3], null, 'Track, field and cross-country training.'],
  ];
  // Seasonal ski club in autumn: only starts late November.
  const clubs = [];
  for (const y of academicYears) {
    for (const [key, name, sportId, kind, coachIds, minGrade, maxGrade, capacity, venueId, slots, termNs, gender, description, lateStart] of clubTemplates) {
      const yTerms = terms.filter(t => t.yearId === y.id && termNs.includes(t.n));
      let startDate = yTerms[0].start;
      if (lateStart) startDate = y.id === 'y2026' ? lateStart : addDays(lateStart, -364);
      clubs.push({
        id: `${y.id}-${key}`, key, yearId: y.id, name, sportId, kind, coachIds: [...coachIds], minGrade, maxGrade, capacity,
        venueId, slots: slots.map(s => ({ ...s, venue: s.venue || venueId })), termIds: yTerms.map(t => t.id),
        startDate, endDate: yTerms[yTerms.length - 1].end, gender, description, status: 'active',
      });
    }
  }
  // Emma Clarke also helps out with Girls Volleyball: deliberately creates a coach & venue conflict (Thu 17:00–17:30) for the demo.

  /* ---------- enrolments ---------- */
  const enrolments = [];
  const slotsClash = (a, b) => a.slots.some(x => b.slots.some(y => x.day === y.day && minutes(x.start) < minutes(y.end) && minutes(y.start) < minutes(x.end)));
  let forcedClashes = 0;
  for (const y of academicYears) {
    const gradeShift = y.id === 'y2026' ? 0 : -1;
    const yClubs = clubs.filter(c => c.yearId === y.id);
    const counts = {};
    for (const s of shuffle(students)) {
      if (y.id === 'y2025' && s.joinedYearId === 'y2026') continue;
      const g = s.grade + gradeShift;
      if (g < 3) continue;
      const t = traits[s.id];
      const want = t.sportiness < 0.08 ? 0 : t.sportiness < 0.3 ? 1 : t.sportiness < 0.65 ? 2 : t.sportiness < 0.9 ? 3 : 4;
      const eligible = yClubs.filter(c => g >= c.minGrade && g <= c.maxGrade && (!c.gender || c.gender === s.gender) && (counts[c.id] || 0) < c.capacity);
      const ordered = [...shuffle(eligible.filter(c => t.fav.includes(c.sportId))), ...shuffle(eligible.filter(c => !t.fav.includes(c.sportId)))];
      const chosen = [];
      for (const c of ordered) {
        if (chosen.length >= want) break;
        if (chosen.some(x => x.sportId === c.sportId)) continue;
        if (chosen.some(x => slotsClash(x, c))) {
          if (y.id === 'y2026' && forcedClashes < 2 && chosen.length) forcedClashes++; else continue;
        }
        chosen.push(c);
      }
      for (const c of chosen) {
        counts[c.id] = (counts[c.id] || 0) + 1;
        const withdrawn = chance(0.035);
        enrolments.push({
          id: `e${enrolments.length + 1}`, clubId: c.id, studentId: s.id, startDate: c.startDate,
          endDate: withdrawn ? addDays(c.startDate, randInt(30, 70)) : null, status: withdrawn ? 'withdrawn' : 'active',
        });
      }
    }
  }
  // Year-end close of previous year's enrolments
  for (const e of enrolments) if (e.clubId.startsWith('y2025') && e.status === 'active') e.status = 'completed';

  /* ---------- sessions & attendance ---------- */
  const sessions = [], attendance = [], absences = [], evaluations = [];
  const users = [];
  const enrByClub = {};
  for (const e of enrolments) (enrByClub[e.clubId] ||= []).push(e);
  const cancelReasons = ['Bad weather', 'Venue unavailable', 'Coach unavailable', 'School event'];
  let sn = 0;
  for (const c of clubs) {
    for (const tId of c.termIds) {
      const t = terms.find(x => x.id === tId);
      let d = t.start < c.startDate ? c.startDate : t.start;
      for (; d <= t.end && d <= c.endDate; d = addDays(d, 1)) {
        if (isHoliday(d)) continue;
        const wd = dow(d);
        for (const slot of c.slots) {
          if (slot.day !== wd) continue;
          const s = { id: `s${++sn}`, clubId: c.id, date: d, start: slot.start, end: slot.end, venueId: slot.venue, termId: tId, yearId: c.yearId, status: 'scheduled' };
          if (chance(0.028)) { s.status = 'cancelled'; s.note = pick(cancelReasons); }
          else if (chance(0.012)) { s.exception = true; const shift = pick([-30, 30, 45]); s.start = hm(minutes(s.start) + shift); s.end = hm(minutes(s.end) + shift); s.note = 'Time moved for this week only'; }
          sessions.push(s);
        }
      }
    }
  }
  // Attendance for past sessions. A handful of recent registers are left incomplete on purpose.
  const recentCut = addDays(today, -4);
  for (const s of sessions) {
    if (s.status === 'cancelled' || s.date > today) continue;
    if (s.date === today) continue;
    if (s.date >= recentCut && chance(0.25)) continue;
    const c = clubs.find(x => x.id === s.clubId);
    const coach = c.coachIds[0];
    for (const e of enrByClub[s.clubId] || []) {
      if (s.date < e.startDate || (e.endDate && s.date > e.endDate)) continue;
      const t = traits[e.studentId];
      const x = R();
      let status, reason = null;
      if (x < 0.008) { status = 'N'; reason = 'Not scheduled this week'; }
      else if (x < t.reliability) status = chance(0.06) ? 'L' : 'P';
      else if (chance(0.55)) { status = 'E'; reason = pick(ABSENCE_REASONS); }
      else { status = 'U'; }
      const rec = { sessionId: s.id, studentId: e.studentId, status, by: `u-${coach}`, at: stamp(s.date, s.end) };
      if (reason) rec.reason = reason;
      attendance.push(rec);
      if ((status === 'P' || status === 'L') && chance(0.6)) {
        const base = 2.6 + t.sportiness * 1.8 + (t.reliability - 0.8) * 3;
        const clamp = v => Math.max(1, Math.min(5, Math.round(v)));
        const ev = { id: `${s.id}:${e.studentId}`, sessionId: s.id, studentId: e.studentId, clubId: s.clubId, date: s.date, attitude: clamp(base + 0.4 + (R() - 0.5) * 1.6), performance: clamp(base + (R() - 0.5) * 1.8), by: `u-${coach}`, at: stamp(s.date, s.end) };
        if (chance(0.12)) ev.note = pick(['Great focus in gates today.', 'Needs to work on line choice.', 'Very supportive of team-mates.', 'Distracted, chatty during drills.', 'Strong improvement in technique.', 'Arrived without full equipment.']);
        evaluations.push(ev);
      }
      if (status === 'E' && chance(0.7)) {
        const p = parents.find(pp => pp.studentIds.includes(e.studentId));
        absences.push({
          id: `ab${absences.length + 1}`, studentId: e.studentId, clubId: s.clubId, sessionId: s.id, date: s.date, reason,
          comment: reason === 'Medical' ? 'Unwell, resting at home.' : '', submittedBy: `u-${p.id}`, submittedAt: stamp(addDays(s.date, -randInt(1, 3)), '20:15'),
          status: 'approved', reviewedBy: `u-${coach}`, reviewedAt: stamp(addDays(s.date, -1), '08:10'),
        });
      }
    }
    s.registerCompletedAt = stamp(s.date, s.end);
    s.registerBy = `u-${coach}`;
  }
  // Pending absence notifications for the coming week
  const upcoming = sessions.filter(s => s.status !== 'cancelled' && s.date >= today && s.date <= addDays(today, 8));
  const comments = ['Dentist appointment.', 'Maths mock exam revision session.', 'Travelling home for a family celebration.', 'Physio advised rest this week.', 'Drama rehearsal clash.', ''];
  for (const s of shuffle(upcoming).slice(0, 9)) {
    const e = (enrByClub[s.clubId] || []).find(x => x.status === 'active' && !absences.some(a => a.sessionId === s.id && a.studentId === x.studentId));
    if (!e) continue;
    const p = parents.find(pp => pp.studentIds.includes(e.studentId));
    const bySelf = st(e.studentId).grade >= 11 && chance(0.4);
    absences.push({
      id: `ab${absences.length + 1}`, studentId: e.studentId, clubId: s.clubId, sessionId: s.id, date: s.date,
      reason: pick(ABSENCE_REASONS), comment: pick(comments), submittedBy: bySelf ? `u-${e.studentId}` : `u-${p.id}`,
      submittedAt: new Date(Date.now() - randInt(1, 40) * 3600000).toISOString(), status: 'pending',
    });
  }

  /* ---------- competitions ---------- */
  const hosts = ['Lakeview International School', 'Alpenrose College', 'Rhône Valley International School', 'Montreux Lake Academy', 'Lausanne Hill School'];
  // [key, name, sport, organiser, date(current year), start, end, venue, location, host, format, ageCats, size, gradeMin, gradeMax, gender, transport]
  const compTemplates = [
    ['xc', 'SGIS Cross Country Championships', 'ath', 'SGIS', '2026-09-23', '10:00', '14:30', 'Parc de Vidy', 'Lausanne', hosts[4], 'individual', 'U12, U14, U16, U19', 14, 5, 13, null, 'Coach'],
    ['golfo', 'Valais Junior Golf Open', 'golf', 'External', '2026-10-03', '08:30', '16:00', 'Crans-Montana Golf Course', 'Crans-Montana', 'Valais Golf Association', 'individual', 'U16, U18', 6, 7, 13, null, 'Parents'],
    ['f14a', 'ADISR U14 Football Tournament', 'foot', 'ADISR', '2026-10-07', '09:30', '15:30', 'Stade Municipal', 'Aigle', hosts[1], 'team', 'U14 Mixed', 14, 7, 9, null, 'Minibus'],
    ['f18a', 'ADISR U18 Football League — Round 1', 'foot', 'ADISR', '2026-10-14', '14:00', '17:00', 'School Pitch', 'Crans-Montana', 'Le Régent', 'team', 'U18 Boys', 16, 10, 13, null, 'Home'],
    ['swg', 'SGIS Swimming Gala', 'swim', 'SGIS', '2026-10-28', '09:00', '15:00', 'Piscine de Montreux', 'Montreux', hosts[3], 'individual', 'U12, U14, U16, U19', 12, 4, 13, null, 'Minibus'],
    ['b16a', 'ADISR U16 Basketball Tournament', 'bask', 'ADISR', '2026-11-04', '10:00', '16:00', 'Salle Omnisport', 'Sion', hosts[2], 'team', 'U16 Mixed', 11, 8, 11, null, 'Minibus'],
    ['climbc', 'Swiss Schools Climbing Cup', 'climb', 'External', '2026-11-11', '09:00', '16:00', 'Bloc Centre', 'Lausanne', 'Swiss Schools Sport', 'individual', 'U14, U18', 8, 5, 13, null, 'Minibus'],
    ['padeli', 'Le Régent Invitational Padel', 'padel', 'School', '2026-11-18', '14:00', '18:00', 'Padel Centre', 'Crans-Montana', 'Le Régent', 'individual', 'U16, U19 (pairs)', 8, 7, 13, null, 'Home'],
    ['vga', 'SGIS U16 Girls Volleyball', 'voll', 'SGIS', '2026-11-21', '09:30', '16:00', 'Sports Centre', 'Geneva', hosts[0], 'team', 'U16 Girls', 10, 8, 11, 'F', 'Minibus'],
    ['b19a', 'ADISR Senior Basketball League', 'bask', 'ADISR', '2026-11-25', '15:00', '18:00', 'Salle des Sports', 'Montreux', hosts[3], 'team', 'U19 Mixed', 10, 10, 13, null, 'Minibus', 'cancelled'],
    ['gymd', 'SGIS Gymnastics Competition', 'gym', 'SGIS', '2026-12-02', '10:00', '15:00', 'Salle de Gym', 'Aigle', hosts[1], 'individual', 'U11, U14', 9, 3, 9, null, 'Minibus'],
    ['f18b', 'ADISR U18 Football League — Round 2', 'foot', 'ADISR', '2026-12-09', '13:30', '17:00', 'Stade de la Tuilière', 'Lausanne', hosts[4], 'team', 'U18 Boys', 16, 10, 13, null, 'Minibus'],
    ['skio', 'Season Opener Giant Slalom', 'ski', 'External', '2026-12-12', '08:30', '14:00', 'Crans-Montana Ski Area', 'Crans-Montana', 'Valais Ski Association', 'individual', 'U12, U14, U16', 12, 5, 13, null, 'Home'],
    ['swr', 'SGIS Swimming Relays', 'swim', 'SGIS', '2026-12-16', '13:00', '17:00', 'Piscine de Montreux', 'Montreux', hosts[3], 'team', 'U14, U19 Mixed', 8, 6, 13, null, 'Minibus'],
    ['skisl', 'SGIS Ski Championships — Slalom', 'ski', 'SGIS', '2027-01-20', '09:00', '14:00', 'Crans-Montana Ski Area', 'Crans-Montana', 'Le Régent', 'individual', 'U12, U14, U16, U19', 16, 5, 13, null, 'Home'],
    ['frq', 'Junior Freeride Qualifier', 'free', 'External', '2027-01-30', '08:00', '15:00', 'Verbier', 'Verbier', 'Freeride Junior Tour', 'individual', 'U16, U18', 5, 8, 13, null, 'Minibus'],
    ['b16f', 'ADISR U16 Basketball Finals', 'bask', 'ADISR', '2027-02-03', '10:00', '16:00', 'Salle Omnisport', 'Sion', hosts[2], 'team', 'U16 Mixed', 11, 8, 11, null, 'Minibus'],
    ['skigs', 'SGIS Ski Championships — Giant Slalom', 'ski', 'SGIS', '2027-02-24', '09:00', '14:00', 'Villars Ski Area', 'Villars', hosts[1], 'individual', 'U12, U14, U16, U19', 16, 5, 13, null, 'Coach'],
    ['vt', 'ADISR Volleyball Tournament', 'voll', 'ADISR', '2027-03-10', '10:00', '16:00', 'Sports Centre', 'Geneva', hosts[0], 'team', 'U19 Mixed', 10, 9, 13, null, 'Minibus'],
    ['bjjo', 'Swiss Schools BJJ Open', 'bjj', 'External', '2027-03-17', '09:00', '15:00', 'Halle Polyvalente', 'Fribourg', 'Swiss Schools Sport', 'individual', 'U14, U18 by weight', 6, 6, 13, null, 'Minibus'],
    ['reg', 'Lac Léman Schools Regatta', 'sail', 'External', '2027-04-24', '09:00', '17:00', 'Sailing Base', 'Lausanne', 'Lake Schools Sailing', 'individual', 'U16, U19', 6, 7, 13, null, 'Minibus'],
    ['athc', 'SGIS Athletics Championships', 'ath', 'SGIS', '2027-05-05', '09:00', '16:00', 'Stade Pierre de Coubertin', 'Lausanne', hosts[4], 'individual', 'U12, U14, U16, U19', 18, 5, 13, null, 'Coach'],
    ['tc', 'Valais Schools Tennis Cup', 'tennis', 'External', '2027-05-12', '09:30', '16:00', 'Tennis Club', 'Sion', 'Valais Tennis', 'individual', 'U14, U18', 6, 4, 13, null, 'Minibus'],
    ['f14f', 'SGIS U14 Football Finals', 'foot', 'SGIS', '2027-05-19', '09:30', '15:30', 'Stade Municipal', 'Aigle', hosts[1], 'team', 'U14 Mixed', 14, 7, 9, null, 'Minibus'],
    ['mtbe', 'Junior Enduro Series — Round 3', 'mtb', 'External', '2027-05-29', '09:00', '16:00', 'Bike Park', 'Crans-Montana', 'Valais Cycling', 'individual', 'U15, U17', 6, 6, 13, null, 'Home'],
    ['kartj', 'Junior Karting Challenge', 'kart', 'External', '2027-06-02', '13:00', '17:30', 'Karting Circuit', 'Vétroz', 'Valais Karting', 'individual', 'U16, U19', 6, 9, 13, null, 'Minibus'],
    ['horsej', 'Schools Show Jumping', 'horse', 'External', '2027-06-09', '09:00', '15:00', 'Equestrian Centre', 'Sierre', 'Valais Equestrian', 'individual', 'U12, U16', 6, 3, 13, null, 'Parents'],
    ['golfd', 'Le Régent Golf Day', 'golf', 'School', '2027-06-12', '08:30', '14:00', 'Crans-Montana Golf Course', 'Crans-Montana', 'Le Régent', 'individual', 'Open', 10, 5, 13, null, 'Home', 'draft'],
  ];

  const vehicles = [
    { id: 'v1', name: 'School Minibus 1', type: 'Minibus', seats: 17, plate: 'VS 102 345' },
    { id: 'v2', name: 'School Minibus 2', type: 'Minibus', seats: 17, plate: 'VS 102 346' },
    { id: 'v3', name: 'School Van', type: 'Van', seats: 8, plate: 'VS 88 410' },
    { id: 'v4', name: 'Hired Coach (49 seats)', type: 'Coach', seats: 49, plate: 'Hire' },
  ];
  const drivers = ['Patrick Emery (school driver)', 'Jean-Luc Mabillard (school driver)', 'Hired coach driver'];

  const competitions = [], selections = [];
  let selN = 0;
  const enrolledInSport = (yearId, sportId) => {
    const ids = new Set();
    for (const e of enrolments) {
      const c = clubs.find(x => x.id === e.clubId);
      if (c.yearId === yearId && c.sportId === sportId && e.status !== 'withdrawn') ids.add(e.studentId);
    }
    return [...ids];
  };
  for (const y of academicYears) {
    const shift = y.id === 'y2026' ? 0 : -364;
    const gradeShift = y.id === 'y2026' ? 0 : -1;
    for (const tpl of compTemplates) {
      const [key, name, sportId, organiser, date0, start, end, venue, location, host, format, ageCats, size, gMin, gMax, gender, transportType, forced] = tpl;
      const date = addDays(date0, shift);
      const isPast = date < today;
      let status;
      if (isPast) status = forced === 'cancelled' && y.id === 'y2026' ? 'cancelled' : 'completed';
      else if (forced === 'draft') status = 'draft';
      else {
        const dd = (parseISO(date) - parseISO(today)) / 86400000;
        status = dd <= 10 ? 'confirmed' : dd <= 45 ? 'registration' : 'planned';
      }
      if (y.id === 'y2025' && key === 'b19a') status = 'completed';
      const sportCoaches = coaches.filter(c => c.sportIds.includes(sportId)).map(c => c.id);
      const startM = minutes(start);
      const comp = {
        id: `${y.id}-${key}`, key, yearId: y.id, name, sportId, organiser, date, start, end, venue, location, host,
        format, ageCategories: ageCats, regDeadline: addDays(date, -10), maxParticipants: size, gradeMin: gMin, gradeMax: gMax, gender,
        staffIds: sportCoaches.slice(0, format === 'team' || size > 10 ? 2 : 1), status,
        description: `${organiser === 'School' ? 'Le Régent hosted event' : organiser + ' fixture'} — ${ageCats}.`,
        transport: transportType === 'Home' || transportType === 'Parents'
          ? { type: transportType === 'Home' ? 'None (home fixture)' : 'Parents', departureLocation: '', departureTime: '', returnTime: '', assignments: [], notes: transportType === 'Parents' ? 'Parents drive students directly to the venue.' : '' }
          : {
            type: transportType, departureLocation: 'Le Régent main entrance', departureTime: hm(startM - 90), returnTime: hm(minutes(end) + 90), notes: '',
            assignments: transportType === 'Coach' ? [{ vehicleId: 'v4', driver: drivers[2] }] : key === 'swr' ? [{ vehicleId: 'v3', driver: drivers[1] }] : [{ vehicleId: 'v1', driver: drivers[0] }],
          },
        teamResult: null,
      };
      if (status === 'cancelled') comp.cancelReason = 'Host school closed due to heavy snowfall';
      competitions.push(comp);
      if (status === 'draft') continue;
      // Selection pool
      let pool = enrolledInSport(y.id, sportId).filter(id => { const s = st(id); const g = s.grade + gradeShift; return g >= gMin && g <= gMax && (!gender || s.gender === gender); });
      pool = pool.sort((a, b) => (traits[b].sportiness + R() * 0.5) - (traits[a].sportiness + R() * 0.5));
      const nSel = Math.min(pool.length, size);
      const chosen = pool.slice(0, nSel), reserves = pool.slice(nSel, nSel + 2);
      const field = format === 'team' ? 8 : randInt(18, 60);
      for (const sid of chosen) {
        let status2;
        if (status === 'completed') { const x = R(); status2 = x < 0.86 ? 'participated' : x < 0.9 ? 'dna' : x < 0.95 ? 'withdrawn' : 'declined'; }
        else if (status === 'cancelled') status2 = 'confirmed';
        else if (status === 'confirmed') status2 = chance(0.92) ? 'confirmed' : 'selected';
        else if (status === 'registration') status2 = chance(0.55) ? 'selected' : 'proposed';
        else status2 = 'proposed';
        const sel = { id: `sel${++selN}`, competitionId: comp.id, studentId: sid, status: status2, updatedAt: stamp(addDays(date, -12), '12:00') };
        if (status2 === 'participated' && format === 'individual') {
          const skill = traits[sid].sportiness;
          const pos = Math.max(1, Math.round((1 - skill) * field * (0.4 + R() * 0.8)));
          sel.result = { position: pos, category: pick(ageCats.split(', ')), medal: pos === 1 ? 'Gold' : pos === 2 ? 'Silver' : pos === 3 ? 'Bronze' : '' };
          if (sportId === 'ski' || sportId === 'free') sel.result.timeScore = `${randInt(48, 75)}.${randInt(10, 99)}s`;
          if (sportId === 'swim') sel.result.timeScore = `${randInt(29, 48)}.${randInt(10, 99)}s (50m)`;
          if (sportId === 'ath') sel.result.timeScore = `${randInt(9, 19)}:${String(randInt(0, 59)).padStart(2, '0')}`;
          if (sportId === 'golf') sel.result.timeScore = `${randInt(72, 96)} strokes`;
          if (chance(0.15)) sel.result.achievement = 'Personal best';
          if (chance(0.2)) sel.result.comment = pick(['Excellent focus throughout.', 'Strong finish, great attitude.', 'Showed real improvement since last event.', 'Supportive team-mate all day.']);
        }
        selections.push(sel);
      }
      for (const sid of reserves) {
        let status2 = 'reserve';
        if (status === 'completed' && chance(0.4)) status2 = 'participated';
        selections.push({ id: `sel${++selN}`, competitionId: comp.id, studentId: sid, status: status2, updatedAt: stamp(addDays(date, -12), '12:00') });
      }
      if (status === 'completed' && format === 'team') {
        const pos = randInt(1, 6);
        const games = [];
        for (let g = 0; g < 4; g++) { const a = randInt(0, 4), b = randInt(0, 3); games.push(`${a > b ? 'W' : a === b ? 'D' : 'L'} ${a}–${b}`); }
        comp.teamResult = { position: pos, outOf: randInt(6, 10), summary: games.join(', '), medal: pos <= 3 ? ['Gold', 'Silver', 'Bronze'][pos - 1] : '' };
      }
    }
  }
  // Make the next football fixture exceed minibus capacity (demo of capacity alert)
  const f18b = competitions.find(c => c.id === 'y2026-f18b');
  if (f18b && f18b.date >= today) {
    const extra = enrolledInSport('y2026', 'foot').filter(id => st(id).grade >= 10 && !selections.some(s => s.competitionId === f18b.id && s.studentId === id));
    for (const sid of extra.slice(0, 2)) selections.push({ id: `sel${++selN}`, competitionId: f18b.id, studentId: sid, status: 'confirmed', updatedAt: new Date().toISOString() });
  }

  /* ---------- other calendar events ---------- */
  const events = [
    { id: 'ev1', title: 'Autumn Ski Camp — Saas-Fee Glacier', type: 'camp', sportId: 'ski', date: '2026-10-19', endDate: '2026-10-23', start: '08:00', end: '17:00', location: 'Saas-Fee', notes: 'Half-term glacier training camp for the Ski Racing Squad.' },
    { id: 'ev2', title: 'Inter-House Swimming Gala', type: 'internal', sportId: 'swim', date: '2026-12-17', start: '13:30', end: '16:00', location: 'Partner Swimming Pool', notes: 'All four Houses compete.' },
    { id: 'ev3', title: 'Inter-House Ski Race', type: 'internal', sportId: 'ski', date: '2027-02-08', start: '13:00', end: '16:30', location: 'Crans-Montana Ski Area', notes: '' },
    { id: 'ev4', title: 'Sports Awards Evening', type: 'special', sportId: null, date: '2027-03-25', start: '18:00', end: '20:30', location: 'Le Régent Theatre', notes: 'Sports Colours presentation.' },
    { id: 'ev5', title: 'Sports Day', type: 'special', sportId: 'ath', date: '2027-06-18', start: '09:00', end: '15:30', location: 'Athletics Track, Sierre', notes: 'Whole-school athletics day.' },
    { id: 'ev6', title: 'Spring Climbing Camp — Ticino', type: 'camp', sportId: 'climb', date: '2027-04-14', endDate: '2027-04-16', start: '08:00', end: '18:00', location: 'Ticino', notes: '' },
    { id: 'ev7', title: 'Inter-House Football Tournament', type: 'internal', sportId: 'foot', date: '2026-09-30', start: '14:00', end: '17:00', location: 'School Pitch', notes: '' },
  ];

  /* ---------- users ---------- */
  users.push({ id: 'u-admin', name: 'Sarah Mitchell', email: 'sarah.mitchell@leregent.example', role: 'admin', title: 'Athletic Director', active: true });
  users.push({ id: 'u-admin2', name: 'David Morel', email: 'david.morel@leregent.example', role: 'admin', title: 'Deputy Head (Pastoral)', active: true });
  for (const c of coaches) users.push({ id: `u-${c.id}`, name: c.name, email: c.email, role: 'coach', refId: c.id, title: 'Coach', active: true });
  for (const s of students) users.push({ id: `u-${s.id}`, name: s.name, email: `${s.first.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${s.studentId.toLowerCase()}@students.leregent.example`, role: 'student', refId: s.id, active: true });
  for (const p of parents) users.push({ id: `u-${p.id}`, name: p.name, email: p.email, role: 'parent', refId: p.id, active: true });

  /* ---------- Sports Colours ---------- */
  const nominations = [];
  const awardTypes = ['Full Colours', 'Half Colours'];
  const sporty = students.filter(s => s.joinedYearId === 'y2025').sort((a, b) => traits[b.id].sportiness - traits[a.id].sportiness);
  sporty.slice(0, 5).forEach((s, i) => nominations.push({
    id: `nom${nominations.length + 1}`, studentId: s.id, yearId: 'y2025', award: i < 2 ? 'Full Colours' : 'Half Colours', sportIds: traits[s.id].fav.slice(0, 2),
    nominatedBy: 'u-c1', nominatedAt: stamp('2026-05-20'), performance: 'Exceptional', sportsmanship: 'Exemplary', commitment: 'Exemplary',
    statement: 'Outstanding contribution to school sport throughout the year.', status: 'approved', decidedBy: 'u-admin', decidedAt: stamp('2026-06-05'), decisionNote: 'Approved by Sports Committee.',
  }));
  const statuses = ['nominated', 'nominated', 'review', 'nominated', 'review', 'approved', 'nominated', 'rejected'];
  sporty.slice(2, 10).forEach((s, i) => {
    const sportId = traits[s.id].fav[0];
    const coach = coaches.find(c => c.sportIds.includes(sportId)) || coaches[0];
    nominations.push({
      id: `nom${nominations.length + 1}`, studentId: s.id, yearId: 'y2026', award: i === 3 ? 'Special Recognition — Multi-Sport' : pick(awardTypes),
      sportIds: [sportId], nominatedBy: `u-${coach.id}`, nominatedAt: stamp(addDays(today, -randInt(3, 30)), '16:40'),
      performance: pick(['Exceptional', 'Consistent', 'Consistent']), sportsmanship: pick(['Exemplary', 'Exemplary', 'Good']), commitment: pick(['Exemplary', 'Good']),
      statement: pick(['Leads by example at every session and has represented the school with distinction.', 'Consistently selected and a positive influence on younger athletes.', 'Huge commitment across several sports this year.']),
      status: statuses[i], ...(statuses[i] === 'approved' || statuses[i] === 'rejected' ? { decidedBy: 'u-admin', decidedAt: stamp(addDays(today, -2)), decisionNote: statuses[i] === 'rejected' ? 'Representation criterion not yet met — please re-nominate in Term 3.' : 'Approved.' } : {}),
    });
  });

  const achievements = [
    { id: 'ach1', studentId: sporty[0].id, date: '2026-09-15', sportId: traits[sporty[0].id].fav[0], title: 'Selected for regional development squad', description: 'Invited to the Valais regional development programme.' },
    { id: 'ach2', studentId: sporty[1].id, date: '2026-10-30', sportId: traits[sporty[1].id].fav[0], title: 'Team captain', description: 'Appointed captain for the 2026–27 season.' },
    { id: 'ach3', studentId: sporty[3].id, date: '2026-11-20', sportId: 'bjj', title: 'Blue belt promotion', description: 'Promoted after grading.' },
  ];

  /* ---------- notifications ---------- */
  const notifications = [];
  const nAt = h => new Date(Date.now() - h * 3600000).toISOString();
  const pend = absences.filter(a => a.status === 'pending');
  pend.slice(0, 4).forEach((a, i) => {
    const s = st(a.studentId); const c = clubs.find(x => x.id === a.clubId);
    for (const uid of ['u-admin', ...c.coachIds.map(id => `u-${id}`)]) notifications.push({ id: `n${notifications.length + 1}`, userId: uid, type: 'absence', title: 'Absence notification submitted', body: `${s.name} — ${c.name} on ${a.date} (${a.reason})`, link: '#/attendance/absences', at: a.submittedAt, read: false });
  });
  notifications.push({ id: `n${notifications.length + 1}`, userId: 'u-admin', type: 'deadline', title: 'Registration deadline approaching', body: 'Season Opener Giant Slalom — registration closes soon.', link: '#/competitions/y2026-skio', at: nAt(20), read: false });
  notifications.push({ id: `n${notifications.length + 1}`, userId: 'u-admin', type: 'colours', title: 'New Sports Colours nomination', body: 'A coach has nominated a student for Sports Colours.', link: '#/colours', at: nAt(50), read: true });
  for (const sel of selections.filter(x => x.competitionId === 'y2026-f18b').slice(0, 30)) {
    const comp = competitions.find(c => c.id === sel.competitionId);
    notifications.push({ id: `n${notifications.length + 1}`, userId: `u-${sel.studentId}`, type: 'selection', title: 'You have been selected', body: `${comp.name} on ${comp.date}`, link: `#/competitions/${comp.id}`, at: nAt(70), read: false });
    const p = parents.find(pp => pp.studentIds.includes(sel.studentId));
    notifications.push({ id: `n${notifications.length + 1}`, userId: `u-${p.id}`, type: 'selection', title: 'Competition selection', body: `${st(sel.studentId).name} has been selected for ${comp.name} (${comp.date}).`, link: `#/competitions/${comp.id}`, at: nAt(70), read: false });
  }

  const audit = [
    { id: 'au1', at: nAt(240), userId: 'u-admin', action: 'Data seeded', entity: 'system', entityId: '', details: 'Demo dataset generated.' },
  ];

  return {
    meta: { version: DATA_VERSION, seededAt: new Date().toISOString(), seededFor: today },
    settings: {
      currentYearId, threshold: 80, excludeExcused: false, lateCountsAsAttended: true, autoApproveAbsences: false,
      studentsCanNotify: true, studentNotifyMinGrade: 10, emailNotifications: false, schoolName: 'Le Régent International School',
      coloursAttendance: 80, coloursRepresentation: 80, coloursYears: 2, specialSportsMin: 3, retentionYears: 7, registerReminderHours: 24,
    },
    academicYears, terms, holidays, sports, venues, coaches, students, parents, users, clubs, enrolments, sessions, attendance,
    absences, competitions, selections, events, vehicles, nominations, achievements, notifications, audit, conflictOverrides: [], evaluations,
  };
}
