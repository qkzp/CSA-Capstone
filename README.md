# MOT Carline

Car-rider dismissal tracking for MOT (K-8). An installable web app (React + Vite +
Mantine PWA) on Firebase: Firestore, Auth, Cloud Functions, Storage, Hosting.

> **Test data only.** Do not load real student names or photos until the school/district
> has approved it (FERPA). Everything here runs against the `demo-mot-carline` emulator
> project, which cannot reach real Firebase.

## How a day works
| When | What happens | Where |
|---|---|---|
| 6:00 AM | Today's plan is created from each student's usual way home | `morningSetup` |
| Until 2:00 PM | Office records changes ("going with grandma", "walker today") | Same-day changes screen |
| 2:00 PM | Changes lock (the rules also check the clock, in case the job fails) | `lockChanges` |
| Dismissal | Scan tag → car appears in the gym → "Send out" → photo check at the car → released | Scanner, Gym queue, Gym display, Handoff |
| 4:00 PM | Close out: car riders not picked up are flagged, the day's log is written | `closeOut` |
| July 1 | Last year's daily data is deleted (unless the school keeps history) | `purgeOldData` |

## Screens (by role)
| Screen | URL | Roles |
|---|---|---|
| Scanner (camera + glove-friendly keypad) | `#/scan` | scanner, admin |
| Gym queue (send students out) | `#/gym` | gym, admin |
| Gym display for the TV (view only, dark) | `#/display` | gym, admin |
| Handoff photo check | `#/handoff/{familyId}` | gym, scanner, admin |
| Number lookup | `#/lookup` | everyone |
| Same-day changes | `#/changes` | office, admin |
| Admin: today, roster & photos, CSV import, staff, logs | `#/admin` | admin |
| Car tag printing | `#/tags` | admin |

## Prerequisites
- Node 22+ and Java 21+ (`winget install Microsoft.OpenJDK.21`), needed by the emulators

## Run locally
```bash
npm run install:all
npm run emulators          # terminal 1: emulator UI at http://127.0.0.1:4000
npm run seed               # terminal 2: made-up families, students, today's plan, staff invites
npm --prefix web run dev   # terminal 3: app at http://localhost:5173
```
Sign in with the emulator's Google popup → "Add new account" as `admin@mot.test`,
`office@mot.test`, `gym@mot.test` or `scanner@mot.test`. Other emails are rejected.

Seeded car tags (for testing the scanner): open `#/tags` as admin and point a phone at the
screen, or type car numbers 1, 7, 42, 63, 99 on the keypad. To use a phone on your Wi-Fi,
set `VITE_EMULATOR_HOST=<your PC's LAN IP>` in `web/.env.development.local`.
Note that phone cameras need HTTPS everywhere except `localhost`.

## Tests
```bash
npm test                 # everything below, in throwaway emulators on separate ports
npm run test:rules       # Firestore + Storage security rules, plus web dismissal logic
npm run test:functions   # day lifecycle, changes, CSV import, time zones, sign-in
npm run test:e2e         # a whole school day through Auth, Functions, Firestore, Storage
```
Tests use `firebase.test.json` (ports 14400-19199), so they run fine while your dev emulators are open.

## Roster CSV
Columns: `family_id, student_id, student_name, grade, homeroom, default_mode` (required),
`guardians` (names separated by `;`) and `car_number` (both optional). Admin › Import CSV
has a template. "Check file" validates everything and saves nothing; "Import" only runs
when there are zero problems. Other columns are ignored and never stored.

## Going live (checklist)
1. FERPA / district approval for storing student names and photos.
2. Create a Firebase project on the **Blaze** plan (scheduled functions require it).
   Create Firestore in **us-east1** (the functions run there; Firestore triggers need the same region).
3. Turn on **Identity Platform** (Authentication › Settings) so the sign-in blocking functions run,
   and enable the Google sign-in provider.
4. `functions/.env.<project-id>`: `SCHOOL_ID=mot` and `ALLOWED_EMAIL_DOMAIN=<school domain>`.
5. `web/.env.production` from `web/.env.production.example`.
6. Point `.firebaserc` at the project, then `npx firebase deploy`.
7. In the Firebase console, create the school doc `schools/mot` with `{ name, timezone: "America/New_York", cutoff: "14:00" }`
   and the first invite `schools/mot/staffInvites/<your-email>` with `{ role: "admin", name: "<you>" }`.
8. Set a Cloud Monitoring alert on `job.close` log entries at WARNING (children not picked up)
   and on errors from `morningSetup` / `closeOut`.

## Layout
| Path | What |
|---|---|
| `firestore.rules`, `storage.rules` | Server-enforced access; role table at the top of `firestore.rules` |
| `functions/src/` | `onboarding` (sign-in), `day` (setup/lock/close/log/purge), `changes`, `roster` (CSV), `index` (wiring) |
| `web/src/data/` | Live data provider (read-only) and `actions.ts` (every write the app makes) |
| `web/src/pages/` | Screens |
| `tests/`, `functions/test/` | Rules, web-logic and end-to-end tests; function tests |
| `scripts/seed-emulator.mjs` | Fake data for the emulator (refuses non-`demo-` projects) |
