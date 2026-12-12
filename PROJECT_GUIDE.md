# Iskra Project Guide

Iskra is a short, non-diagnostic classroom check-in for a pedagogue working with pupils in grades 5–6. Pupils answer on a phone without creating accounts. The pedagogue reviews strengths and belonging responses, follows up on signals, organizes groups, and compares rounds.

The app works without an AI key. Do not use it to diagnose pupils or collect health, religion, surname, gender, or other sensitive personal information.

## Stack and requirements

- Next.js App Router, React, TypeScript, and Tailwind CSS.
- Supabase Postgres and Supabase Auth for persistent, authenticated use.
- All database access is performed by server-side routes; browser components do not connect directly to Supabase.
- Node.js `>=20.12` and npm, as declared in `package.json`.
- Vitest for unit tests.

## Run locally

Install dependencies and start the development server:

```sh
npm ci
npm run dev
```

Open `http://localhost:3000`. With no Supabase credentials, demo mode is available by default. The demo has one simulated class, 25 fictional pupils, two rounds, and the Marko scenario. Its in-memory changes reset when the server process restarts and are not shared or durable across server instances.

Demo pupil access:

| Field | Value |
| --- | --- |
| Class code | `ISKRA6` |
| Marko's personal code | `ISK-001` |
| Other personal codes | `ISK-002` through `ISK-025` |
| Pupil view | `/pupil` |

The educator dashboard is at `/`. These demo credentials are fictional and must not be used for real pupil data.

## Supabase setup

1. Create a Supabase project. Pedagogues can create accounts from the sign-in screen; Supabase email/password authentication must be enabled.
2. Apply the SQL files in `supabase/migrations/` in order: `0001_iskra.sql`, `0002_atomic_operations.sql`, then `0003_expand_quiz_questions.sql`. You can run their contents in the Supabase SQL Editor. The third migration is required for custom quiz questions.
3. Copy `.env.example` to `.env.local` and set the project URL, public anon key, service-role key, and a strong session secret:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<project-anon-or-publishable-key>
   SUPABASE_SERVICE_ROLE_KEY=<server-only-service-role-key>
   SESSION_SECRET=<long-random-secret>
   DEMO_MODE=false
   ```

4. In Supabase Auth URL Configuration, set the production Site URL and add the local and deployed `/auth/confirm` callback URLs to Redirect URLs. In the Confirm signup email template, use `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` as the confirmation link so it returns to the environment where signup started. The app verifies the token server-side and establishes the educator session.

5. Start the app with `npm run dev` and create a pedagogue account from the sign-in screen.

When an authenticated pedagogue has no class yet, the app creates a grade 6 class and its first open round. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only: never rename it to a `NEXT_PUBLIC_` variable or expose it to browser code. `SESSION_SECRET` is required in production; for example, generate one with `openssl rand -base64 32`.

The migrations create these tables: `classes`, `pupils`, `rounds`, `questions`, `answers`, `peer_choices`, `help_requests`, `signals`, `groups`, `group_members`, `activities`, and `class_activities`. Row-level security is enabled and direct grants to `anon` and `authenticated` are revoked; the server uses the service role after validating the relevant educator or pupil session.

### Optional: seed the simulated class in Supabase

The seed script requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. To make the seeded class visible to a particular pedagogue, set `SEED_PEDAGOGUE_ID` to that Supabase Auth user's UUID, then run:

```sh
npm run seed:demo
```

The script creates 25 simulated pupils, two rounds six weeks apart, answers, choices, signals, activities, and the Marko example. It deletes any existing class with code `ISKRA6` before reseeding; that deletion cascades to the class's data. Review the target project and class before running it. The seed is optional and should only be used with fictional data.

## Product flows

### Pedagogue

- Sign in with Supabase email and password, or use the local simulated demo.
- Add pupils using first names only, record parental consent, and print or copy class and personal codes.
- Open quiz rounds and edit their prompts before any pupil has submitted an answer.
- Review each pupil's two strongest strengths without score totals or rankings, and review follow-up signals.
- Review class-level strengths and signals, and pupils without a mutual peer choice.
- Generate suggested groups, move pupils before accepting, and review the educator-only reasons.
- Approve suggested activities and mark them done.
- Compare round 1 with round 2. The comparison reports the share of `always` belonging answers, pupils without a mutual choice, completed activities, and follow-ups completed on time. A change does not prove cause.
- Delete class data from the rounds area.

### Pupil

- Open `/pupil`, choose Macedonian, Albanian, or Turkish, then enter the class code and personal code.
- A pupil's code is rejected unless parental consent is recorded.
- The quiz shows one question per screen with large answer controls and progress. It has six strengths situations, four belonging prompts, and two positive classmate choices; optional prepared and custom questions can extend it.
- Pupils select from answer options; there are no free-text response fields. The pupil can request a conversation with the pedagogue throughout the quiz.
- The pupil receives only their own quiz and the classmates' first names needed for positive work-partner choices, not other pupils' answers.

### Question editor

- The baseline quiz has 12 questions: six strength situations, four belonging questions, and two classmate choices.
- The editor supports translated prompt changes, two optional neutral school-belonging prompts, and custom multiple-choice questions with 2–6 answer options. Questions and answer labels must be supplied in Macedonian, Albanian, and Turkish.
- The total is limited to 30 questions including the two fixed classmate choices. Questions lock after the first answer in a round.
- Custom questions do not contribute strength scores. The optional prepared prompts are neutral rephrases from the school/belonging portion of the supplied PDF; clinical screening and diagnostic content is intentionally excluded.

## Signal and group rules

- A pupil's request to talk creates a `requested` signal due in two weekdays.
- A `talk` signal is created for at least one `rarely` answer and no mutual choice, or `rarely` in two consecutive rounds. It is due in five weekdays.
- Otherwise, at least one `sometimes` or `rarely` creates an `observe` signal due in seven calendar days.
- `I'd rather not say` is not counted. A direct request takes precedence over other signal types. The app records signals but sends no messages and makes no diagnosis.
- Weekday deadlines skip Saturdays and Sundays; there is no school-holiday calendar.
- Suggested groups contain 3–4 pupils. Pupils without mutual choices are prioritized for placement with someone they chose or, when possible, a pupil whose strengths include helping. Remaining pupils are distributed to spread strengths. The pedagogue can adjust the result before accepting it; reasons are educator-only.
- Activity suggestions use deterministic class-level rules, not AI. The 12 activity definitions are in `activity-catalog.json`, with localized text in `i18n/*.json`.

## Languages and data safety

- Macedonian is the default interface language. Albanian and Turkish are available and marked as needing review.
- Interface copy, quiz prompts, activities, and prepared questions are in `i18n/mk.json`, `i18n/sq.json`, and `i18n/tr.json`.
- Pupil records contain a first name, a hashed access code, and a parental-consent flag. The schema has no pupil surname, email, gender, health, or religion fields.
- Pupil access codes are stored as SHA-256 hashes in Supabase. The app issues an `httpOnly`, `SameSite=Lax` signed session cookie; production requires `SESSION_SECRET`.
- Code-entry attempts are rate-limited in process memory. On Vercel, the app relies on the platform-provided client IP headers. In local or self-hosted environments, only trust IP headers from a reverse proxy that overwrites them.
- Security headers, including a Content Security Policy, are configured in `next.config.ts`.

## Project layout

| Path | Purpose |
| --- | --- |
| `app/` | App Router pages and server API routes |
| `app/page.tsx` | Educator dashboard entry point |
| `app/pupil/page.tsx` | Pupil quiz entry point |
| `app/api/` | Auth, dashboard, pupils, rounds, quiz submission, groups, activities, and signal routes |
| `components/iskra-app.tsx` | Educator interface and question editor |
| `components/pupil-quiz.tsx` | Mobile pupil quiz interface |
| `lib/logic.ts` | Signal, strength, mutual-choice, and group-suggestion logic |
| `lib/questions.ts` | Server-side quiz answer validation |
| `lib/server/` | Supabase repository, session handling, request validation, and rate limiting |
| `i18n/` | Macedonian, Albanian, and Turkish interface content |
| `activity-catalog.json` | Activity durations, focus categories, and translation keys |
| `supabase/migrations/` | Postgres schema and database functions |
| `scripts/seed-demo.ts` | Optional fictional Supabase seed |
| `tests/` | Logic, question validation, and rate-limit tests |

## Verify locally

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
```

Tests cover signal rules, group placement, answer validation, and access-code rate limiting.

## Deploy to Vercel

1. Create and configure the Supabase project as described above; apply all three migrations and create the pedagogue Auth users.
2. Import this Git repository into Vercel. Vercel recognizes the Next.js app and uses the package build command, `npm run build`.
3. In the Vercel project's environment-variable settings, add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, and `DEMO_MODE=false` for the deployment environments you use. Add `SEED_PEDAGOGUE_ID` only when intentionally running the seed script.
4. Deploy and verify that an educator can sign in, create or load a class, and that a consented pupil can complete a quiz using their own code.

Do not deploy real pupil data with demo mode enabled. Vercel functions do not provide durable shared process memory for the demo store; use Supabase for persistent data. No RepoRun configuration or AI API key is required.

Official platform guides: [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs), [Vercel environment variables](https://vercel.com/docs/environment-variables), [Supabase server-side Auth](https://supabase.com/docs/guides/auth/server-side), and [Supabase CLI migrations](https://supabase.com/docs/guides/cli).
