# Iskra

Iskra is a short class check-in for a pedagogue working with pupils in grades 5–6. It shows strengths and belonging responses, signals that need a human follow-up, suggested groups, and classroom activities. It does not diagnose pupils or send messages.

The interface defaults to Macedonian. Albanian and Turkish are available and marked for review. Localized activity text is in `i18n/*.json`; the 12-activity metadata and durations are in `activity-catalog.json`.

## Run locally

Requirements: Node.js 20.12 or newer and npm.

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. Without Supabase credentials, Iskra opens a simulated class with 25 made-up pupils and two rounds. The demo is held in server memory and resets when the server restarts. The pupil view is at `/pupil`.

Simulated pupil codes:

- Class code: `ISKRA6`
- Marko: `ISK-001`
- Remaining pupils: `ISK-002` through `ISK-025`

All demo pupils have parental consent enabled. In the roster, a pedagogue can add a pupil with consent off; that pupil's code will not start the quiz until consent is recorded.

## Supabase setup

1. Create a Supabase project and a pedagogue account in Supabase Auth.
2. Apply every migration in `supabase/migrations/` (`0001_iskra.sql`, `0002_atomic_operations.sql`, then `0003_expand_quiz_questions.sql`) in the Supabase SQL editor or with the Supabase CLI.
3. Copy `.env.example` to `.env.local` and set the Supabase URL, anon key, service role key, and a long random `SESSION_SECRET`.
4. Set `DEMO_MODE=false` to require email/password sign-in and disable the simulated educator session.
5. Start the app and sign in. A new account receives an empty grade 6 class and a first open quiz round.

The Supabase service role key is used only by server routes and the seed script. Never expose it as a `NEXT_PUBLIC_` variable. Browser code does not connect to Supabase. RLS is enabled and direct table grants are revoked; server routes validate the educator or signed pupil session before using the service key.

### Seed the simulated Supabase class

Set `SEED_PEDAGOGUE_ID` to the Auth user UUID for the pedagogue, then run:

```sh
npm run seed:demo
```

The script replaces the simulated class with class code `ISKRA6`, 25 fictional first names, two rounds six weeks apart, answers, peer choices, signals, activities, and one completed activity. It includes the Marko scenario: rarely and no mutual choice in round 1; sometimes and a mutual choice in round 2. Running the script deletes any existing class using class code `ISKRA6` first.

## Database schema

| Table | Purpose |
| --- | --- |
| `classes` | Class code, grade, simulated flag, and pedagogue owner |
| `pupils` | First name, hashed personal code, and parental consent |
| `rounds` | Quiz round number, date, and open/closed status |
| `questions` | Localized prompt and answer option data for each round |
| `answers` | Situation and belonging answers, with an optional strength key |
| `peer_choices` | First and second positive work-partner choices |
| `help_requests` | Pupil requests to talk to the pedagogue |
| `signals` | Signal type, deadline, and pedagogue follow-up time |
| `groups` | Pedagogue-owned suggested groups and approval state |
| `group_members` | Group membership and private educator-only reasons |
| `activities` | Twelve localized activity definitions |
| `class_activities` | Suggested, approved, and completed class activities |

Pupil codes are stored as SHA-256 hashes. Printing codes in a Supabase-backed class issues new codes and invalidates previously printed personal codes. The schema does not include pupil surnames, email addresses, gender, health, or religion. No pupil free-text response is collected.

## Main flows

- Pedagogue: overview, pupils and consent, printable codes, quiz rounds, signals and follow-ups, group suggestions with drag-and-drop edits, activity approval, and round comparison.
- Quiz builder: edit the active round before responses arrive, add optional school-belonging prompts, and create multilingual multiple-choice questions with 2–6 answers. Added questions are not scored for strengths; pupil answers remain choice-only. Health-screening and diagnostic sections of the source PDF are excluded.
- Pupil: language choice, class and personal codes, consent check, one question per screen, progress, two positive classmate choices, and a persistent request-to-talk control.
- Pupil endpoints return only that pupil's quiz questions and the classmate first names needed for choices. Educator data endpoints reject a signed pupil session.
- Signals: a talk request is due in two school days; Talk is due in five school days; Observe is due in seven calendar days. "I'd rather not say" is excluded. The pedagogue records follow-up manually.
- Group suggestions place pupils without mutual choices beside a chosen classmate when possible, otherwise with a pupil whose strength includes helping, then distribute strengths across groups of three or four. The pedagogue can change the result before accepting it.
- Activities are suggested by clear class-level rules: a pupil without a mutual choice suggests a connection activity; a signal suggests a belonging activity; otherwise a cooperation activity is suggested. The pedagogue approves activities and marks them done.
- Round comparison reports the share of always answers, pupils without mutual choices, activities completed, and follow-ups completed by their deadlines. A change does not establish cause.

## Verify

```sh
npm test
npm run build
```

The test suite covers school-day deadlines, the seven-day Observe deadline, signal precedence, excluded answers, mutual choices, group size and placement rules, and the access-code rate limiter.

## Deploy

Deploy as a Node.js Next.js application on Vercel or another Next.js host. Configure the five environment variables from `.env.example` in the host. For a live school deployment, set `DEMO_MODE=false`, use a Supabase project, apply the migrations, and use a pedagogue-owned class. Set `SEED_PEDAGOGUE_ID` only when intentionally loading the fictional seed class.

The app sets a Content-Security-Policy and related security headers on every response. The access-code rate limiter keys on `x-real-ip` / `x-forwarded-for`: on Vercel these are set by the platform, but on a self-hosted Node deployment put the app behind a reverse proxy that overwrites those headers from the connection address, otherwise clients can spoof them and reset their own attempt bucket.

The app works without an AI key. Local demo state is process memory; use Supabase for persistent deployments and shared demo sessions.
