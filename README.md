# OBE Assess

Student Outcome (SO) assessment, course outcome (CO) assessment and Continuous Quality Improvement (CQI) for the programs of a college (BSIT, BSCS, BSEMC, ...).
Institution, college, logo and document codes are settings; programs are added by the Admin, each with its own SOs, PIs and curriculum map.

Build plan: [MASTER_PROMPT.md](MASTER_PROMPT.md). Status: **Step 4 done** (Step 1: setup, sign-in, roles, users, settings, audit log. Step 2: Student Outcomes, performance indicators, curriculum map; several programs. Step 3: terms, sections, class lists, SO assessment plans, PI rubrics. Step 4: rating entry, offline sheet, upload, submit).

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres (Neon) with Drizzle ORM · Auth.js v5 (email + password) · Zod · Vitest.
Without `DATABASE_URL`, the app uses an embedded Postgres (PGlite) in `.data/`, so it runs locally with no database server.

## Run locally

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local      # then fill in AUTH_SECRET, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
npm run db:seed                 # creates tables, settings, the CCS programs (BSIT, BSCS, BSEMC, BSDSA), the admin (plus sample users if SEED_SAMPLE_PASSWORD is set), SOs and PIs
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
| Faculty (teacher) | View SOs, PIs, the map, sections and SO plans; class lists and ratings of their own sections (enter, download/upload sheet, submit) | CO scores, CQI drafts |
| SO Committee Chair | SO assessment plans; class lists and ratings of their programs | Reports, CQI forms |
| Program Chair | For their own programs: SOs, PIs, rubrics, curriculum map, sections and faculty, SO plans, class lists and ratings | Reviews reports and CQI |
| Dean | Everything a Program Chair can do, for every program; terms; audit log | Views and approves everything in the college |
| Admin | Programs, terms, users, institution settings, audit log; SOs, PIs, map, sections and SO plans of every program. **No class lists or ratings** | Templates |

A user can have several roles (for example Program Chair + Faculty) and work in several programs.
Program Chairs edit only the programs assigned to them under Users; the Dean and the Admin edit every program. Everyone can view every program's SOs and map.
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

## Programs

The Admin adds programs under **Programs** (code, name, department). Each program has its own Student Outcomes, PIs, curriculum map and names under the map; pages switch programs with the tabs at the top. A course shared by two programs (e.g. a GE course) appears in each program's map.
A new program can start by importing its curriculum map DOCX: the SO columns in the file are created with a placeholder statement, to fill in under Outcomes & PIs.

## Outcomes and curriculum map (Step 2)

- **Outcomes & PIs**: SO statements and their performance indicators. Turning an indicator off keeps it under "Older indicators", so earlier reports still show the indicators they used. The 2nd Sem 2025-2026 sets are active; the 1st Sem sets for SO 4 and SO 6 are kept inactive.
- **Curriculum map**: I/E/D for each course and SO, grouped by year level, with syllabus, WLAP and lab manual links (web links only).
- **Import DOCX**: reads the map table (merged cells included), shows what it found, and saves only after you confirm. Courses are matched by code; courses missing from the file are left as they are. Files must be DOCX, 10 MB or less, without macros.
- **Export DOCX**: the map in the program's format, with the institution header from Settings. The names under the map are stored but printed only when switched on.

## Terms, sections and SO plans (Step 3)

- **Terms** (Admin, Dean): college-wide, e.g. "2nd Semester, SY 2026-2027"; one is the current term.
- **Sections**: per program and term, with the assigned faculty. Class lists (student number and name only) are imported from Excel (.xlsx) or CSV with a preview, or added one at a time. The file is read and not kept. Class lists are visible only to the section's faculty, the program's SO Chair and Program Chair, and the Dean (`canSeeStudents` in `src/lib/roles.ts`, tested per role).
- **SO assessment plan** per SO and term: sources (a course, or the same course twice for per-section sources), level of importance X, included sections with the reason for any exclusion, the PI set and weights W per source, target and expected mean levels (default 80%), and up to four signatories. Weights accept fractions (`1/3` is stored exactly). The page warns when X or W do not add up to 1.
- **Rubrics**: each PI can have a descriptor per rating 1-6 (under Outcomes & PIs).

## Ratings (Step 4)

- A section is rated on the PIs of every SO plan source of its course in its term that does not exclude it (Sections → a section → Ratings).
- Ratings are 1-6 with **at most one decimal** (the Step 0 reports contain values like 4.5; `RATING_DECIMALS` in `src/lib/scale.ts`). A blank cell means "not rated". One invalid value and nothing is saved; what was typed stays on screen.
- **Offline**: download the rating sheet (.xlsx with the class list, one column per PI and 1-6 data validation), fill it, upload it. Columns are matched to PIs automatically and can be changed; rows are matched by student number. Every problem is listed by row before anything is imported; blank cells leave ratings unchanged. The file is read and not kept.
- **Submit** locks the section's ratings until it is reopened. SO plans show "ratings submitted k/n sections" and a Submitted mark per section.
- Same visibility as class lists: the Admin gets 404. Audit entries hold counts only, never values.

## Known limits

- No lockout or rate limit after failed sign-ins yet (`shortcut:` comment in `src/server/users.ts`).
- Google sign-in (optional in the plan) is not set up.
- Playwright end-to-end tests are not set up yet; Steps 1 to 4 were checked by hand in the browser.
- Course order inside a year group follows the imported file; new courses go to the end of their group (no drag to reorder).
