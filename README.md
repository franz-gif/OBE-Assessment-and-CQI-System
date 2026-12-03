# OBE Assess

Student Outcome (SO) assessment, course outcome (CO) assessment and Continuous Quality Improvement (CQI) for an IT program.
Institution, college, program, logo and document codes are settings, so other campuses and programs can use it.

Build plan: [MASTER_PROMPT.md](MASTER_PROMPT.md). Status: **Step 2 done** (Step 1: setup, sign-in, roles, users, settings, audit log. Step 2: Student Outcomes, performance indicators, curriculum map).

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres (Neon) with Drizzle ORM · Auth.js v5 (email + password) · Zod · Vitest.
Without `DATABASE_URL`, the app uses an embedded Postgres (PGlite) in `.data/`, so it runs locally with no database server.

## Run locally

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local      # then fill in AUTH_SECRET, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
npm run db:seed                 # creates tables, settings, the admin (plus sample users if SEED_SAMPLE_PASSWORD is set), SOs and PIs
npm run dev                     # http://localhost:3000
```

Every new account must change its password at the first sign-in.
PGlite allows one process at a time: stop `npm run dev` before running `db:migrate` or `db:seed`.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Unit and database tests (Vitest, in-memory Postgres) |
| `npm run typecheck` | Route types + TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | Production build |
| `npm run db:generate` | New SQL migration in `drizzle/` after changing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Migrate, then create settings, the first admin, SOs and PIs, and import the curriculum map if a copy is in `reference_forms/curriculum_map/` |

## Roles

| Role | Can do now | Later steps |
|---|---|---|
| Faculty (teacher) | Sign in, change own password, view SOs, PIs and the curriculum map, export the map | Enter and import ratings for their own sections, CO scores, CQI drafts |
| SO Committee Chair | Same as Faculty | SO assessment plan, reports, CQI forms |
| Program Chair | Edit SOs and PIs; edit, import and export the curriculum map | Sections and faculty assignment |
| Dean | View SOs, PIs and the map; audit log | Views and approves everything in the college |
| Admin | Users (create, roles, deactivate, reset password), institution settings, audit log, SOs, PIs and the curriculum map | Terms, programs, templates |

A user can have several roles (for example Program Chair + Faculty).
**The Admin never sees student ratings** (RA 10173; MASTER_PROMPT Section 9). The rule is in `src/lib/roles.ts` and tested in `src/lib/roles.test.ts`.
Every page and server action checks access on the server (`src/lib/session.ts`); pages a user may not open return 404.

## Deploy (Vercel + Neon)

1. Create a Neon project and copy the **pooled** connection string.
2. Run the migrations and the seed once against Neon from your computer: put `DATABASE_URL`, `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env.local`, then run `npm run db:seed`.
3. In Vercel, import the repository and set `DATABASE_URL` and `AUTH_SECRET`.

## Privacy (RA 10173, Data Privacy Act of 2012)

- The school's Data Protection Officer should approve hosting student data on Vercel and Neon before real data is entered.
- `reference_forms/`, exports, spreadsheets and Step 0 outputs are in `.gitignore`. Seeds and tests use fake names only.
- Google Drive folders that contain real student names should not be shared by public link.
- The audit log records sign-ins and account and setting changes, never passwords or ratings.

## Outcomes and curriculum map (Step 2)

- **Outcomes & PIs**: SO statements and their performance indicators. Turning an indicator off keeps it under "Older indicators", so earlier reports still show the indicators they used. The 2nd Sem 2025-2026 sets are active; the 1st Sem sets for SO 4 and SO 6 are kept inactive.
- **Curriculum map**: I/E/D for each course and SO, grouped by year level, with syllabus, WLAP and lab manual links (web links only).
- **Import DOCX**: reads the map table (merged cells included), shows what it found, and saves only after you confirm. Courses are matched by code; courses missing from the file are left as they are. Files must be DOCX, 10 MB or less, without macros.
- **Export DOCX**: the map in the program's format, with the institution header from Settings. The names under the map are stored but printed only when switched on.

## Known limits

- No lockout or rate limit after failed sign-ins yet (`shortcut:` comment in `src/server/users.ts`).
- Google sign-in (optional in the plan) is not set up.
- Playwright end-to-end tests are not set up yet; Steps 1 and 2 were checked by hand in the browser.
- Course order inside a year group follows the imported file; new courses go to the end of their group (no drag to reorder).
