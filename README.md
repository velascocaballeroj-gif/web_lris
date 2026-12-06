# Le Régent Sports Hub

A sports management platform for **Le Régent International School** (Crans-Montana). It covers co-curricular clubs, school teams, attendance, absence notifications, competitions, selections, results, Sports Colours, transport and reporting.

> **Demo version.** Everything runs in the browser. The data is fictional, generated on first load and stored only in the visitor's browser (IndexedDB). Real student data must not be entered into this version (see *Going to production*).

## Pilot mode (shared database)

With Supabase configured in `js/config.js`, the site runs in **live pilot mode**: real logins, a shared database with row-level security (`supabase/schema.sql`), live updates between users and a first-run setup wizard for the ski programme. The demo stays available at `?demo`. Step-by-step setup (Spanish): [PILOTO.md](PILOTO.md).

## Publish on GitHub Pages

1. Upload the contents of this folder to the root of the repository (`index.html` must be at the top level).
2. On GitHub, open **Settings → Pages**.
3. Under *Build and deployment*, choose **Deploy from a branch**, select `main` and `/ (root)`, then click **Save**.
4. After about a minute the site is live at `https://<user>.github.io/web_lris/`.

There is no build step and there are no dependencies: it is plain HTML, CSS and JavaScript (ES modules).

To run it locally, use any static server, for example `python3 -m http.server` in this folder, then open `http://localhost:8000`. Opening the file directly with `file://` does not work, because browsers block ES modules there.

## Demo accounts

On the sign-in screen you can choose:

- **Athletic Director**: full access.
- **Coach**: Emma Clarke, who coaches basketball and volleyball.
- **Student**
- **Parent**: a parent with two children.

*Sign in as any other user* lists every account. To regenerate the demo data, use **Settings → Data & privacy → Reset demo data**.

## Features

| Area | Highlights |
|---|---|
| Roles | Administrator, coach, student and parent. Each role sees only what it is authorised to see (parents and students see only their own family's data). |
| Dashboard | 10 KPI cards; charts for attendance by sport, attendance trend, participation by sport, competitions by month and school representation. Filters: year, term, sport, section, year group and gender. Separate dashboards for coaches and for families. |
| Sports Clubs | 17 sports and 22 clubs/teams. Create, edit, archive; multiple weekly sessions; per-date changes, cancellations and extra sessions; enrolment and withdrawal; year rollover. |
| Calendar | Day, week, month and agenda views. Colour-coded by sport. Filters: sport, coach, student, venue and event type. Detects scheduling conflicts (student, coach, venue, competition vs. training), with overrides that require a written reason. Export to `.ics` and Google Calendar links. |
| Attendance | Mobile-friendly register (P / L / E / U / N). *Mark all present*. Absence notices shown on the register. Audit trail of every change. Statistics by student, club, team, sport, term and year, with raw and official figures. Students below 80 % are flagged. |
| Absences | Parents (and authorised students) notify absences in advance. Staff approve or decline them. Auto-approval is configurable. |
| Competitions | Full details. Statuses Draft → Completed / Cancelled. List, calendar and by-sport views. Selection statuses (Proposed … Did Not Attend). Coaches propose students; the administrator confirms. Individual and team results. Medals are added to student achievements automatically. |
| Student profile | Personal data (date of birth only for authorised users), current and previous clubs, timetable, attendance history with reasons, competition history, achievements, Sports Colours and a visual timeline. All statistics are calculated live from the underlying records. |
| Sports Colours | Automatic checks of the measurable criteria (attendance, representation, two consecutive years). Manual coach assessments. Committee approval. Special multi-sport recognition. Colours are never awarded automatically. |
| Coaches | Profiles, weekly schedule, assigned clubs, upcoming competitions and incomplete registers, with reminders. |
| Transport | Vehicles and drivers per trip. Passenger list counts selected students plus staff. Warns when a trip exceeds vehicle capacity. Passenger lists can be exported to CSV or printed. |
| Reports | School, student, club and competition reports, filterable by year and term. Export to Excel/CSV, or print/save as PDF. |
| Settings | Attendance rules (e.g. whether excused absences count), Colours criteria, sports, venues, academic years, users and permissions, CSV import, backup and restore, retention and purge, audit log. |

### Attendance formula

`Attendance % = sessions attended ÷ eligible scheduled sessions × 100`

- Cancelled sessions and *Not expected* records are never counted.
- Whether excused absences stay in the denominator is a school setting.
- Late arrivals count as attended (configurable).

## Project structure

```
index.html            App shell + SVG icon sprite
css/styles.css        Design system (navy / white / gold), responsive
js/app.js             Boot, demo login, navigation, router
js/store.js           In-browser database (IndexedDB), indexes, audit log, notifications
js/seed.js            Fictional demo data generator
js/calc.js            All statistics (attendance, participation, Colours, conflicts)
js/auth.js            Roles & permissions
js/ui.js, charts.js   Components (tables, modals, filters) and SVG charts
js/views/*.js         One module per section
```

## Going to production

The data model and business rules are ready to move to a server. Before the platform holds real data about minors, it needs:

1. **A backend with a relational database** (for example PostgreSQL), hosted in Switzerland or the EU. The entities already used in the code are: users, students, parents, coaches, sports, clubs, enrolments, sessions, attendance, absences, competitions, selections/results, nominations, venues, vehicles, notifications, audit and academic years/terms.
2. **Server-side authentication** through the school's SSO (Microsoft 365 / Google Workspace) with 2FA, and **permissions enforced on the server**.
3. **Encryption, automated backups and retention policies** that comply with the Swiss FADP/nLPD.
4. **Real email delivery** for notifications (currently simulated).
