# OBE Assess

Student Outcome (SO) assessment, course outcome (CO) assessment and Continuous Quality Improvement (CQI) for an IT program.
Institution, college, program, logo and document codes are settings, so other campuses and programs can use it.

Build plan: [MASTER_PROMPT.md](MASTER_PROMPT.md). Status: **Step 1 done** (setup, sign-in, roles, users, settings, audit log).

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres (Neon) with Drizzle ORM · Auth.js v5 (email + password) · Zod · Vitest.
Without `DATABASE_URL`, the app uses an embedded Postgres (PGlite) in `.data/`, so it runs locally with no database server.

## Run locally

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local      # then fill in AUTH_SECRET, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
npm run db:seed                 # creates tables, institution settings and the admin (plus sample users if SEED_SAMPLE_PASSWORD is set)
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
| `npm run db:seed` | Migrate, then create settings and the first admin |

## Roles

| Role | Can do now (Step 1) | Later steps |
|---|---|---|
| Faculty (teacher) | Sign in, dashboard, change own password | Enter and import ratings for their own sections, CO scores, CQI drafts |
| SO Committee Chair | Same as Faculty | SO assessment plan, reports, CQI forms |
| Program Chair | Same as Faculty | SOs, PIs, curriculum map, sections and faculty assignment |
| Dean | Audit log | Views and approves everything in the college |
| Admin | Users (create, roles, deactivate, reset password), institution settings, audit log | Terms, programs, templates |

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

## Known limits (Step 1)

- No lockout or rate limit after failed sign-ins yet (`shortcut:` comment in `src/server/users.ts`).
- Google sign-in (optional in the plan) is not set up.
- Playwright end-to-end tests are not set up yet; Step 1 was checked by hand in the browser.
