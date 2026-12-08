# OBE Assess

Student Outcome (SO) assessment, course outcome (CO) assessment and Continuous Quality Improvement (CQI) for the programs of a college (BSIT, BSCS, BSEMC, ...).
Institution, college, logo and document codes are settings; programs are added by the Admin, each with its own SOs, PIs and curriculum map.

Build plan: [MASTER_PROMPT.md](MASTER_PROMPT.md). Status: **Step 8 done** (Step 1: setup, sign-in, roles, users, settings, audit log. Step 2: Student Outcomes, performance indicators, curriculum map; several programs. Step 3: terms, sections, class lists, SO assessment plans, PI rubrics. Step 4: rating entry, offline sheet, upload, submit. Step 5: computation engine, SO results, snapshots. Step 6: SO Assessment Report generation. Step 7: CQI. Step 8: report templates and CO assessment).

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
| Faculty (teacher) | View SOs, PIs, the map, sections and SO plans; class lists, ratings and CO assessment of their own sections (enter, download/upload sheet, submit); CQI items of the courses they teach (edit, upload evidence) | |
| SO Committee Chair | SO assessment plans; class lists, ratings, SO results and SO reports (draft the text) of their programs; CQI items (create, edit) | |
| Program Chair | For their own programs: SOs, PIs, rubrics, curriculum map, sections and faculty, SO plans, class lists, ratings, SO results; marks SO reports Reviewed; endorses and evaluates CQI items; course outcomes; report templates of their programs | |
| Dean | Everything a Program Chair can do, for every program; terms; audit log; recommends and approves CQI items | |
| Admin | Programs, terms, users, institution settings, audit log; SOs, PIs, map, sections and SO plans of every program; CQI rules in Settings; report templates (all programs and college-wide). **No class lists, ratings, CO scores, results, reports or CQI items** | |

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
- Ratings are 1-6 with **at most two decimals** (the reference reports contain 4.3 and 4.65; `RATING_DECIMALS` in `src/lib/scale.ts`). A blank cell means "not rated". One invalid value and nothing is saved; what was typed stays on screen.
- **Offline**: download the rating sheet (.xlsx with the class list, one column per PI and 1-6 data validation), fill it, upload it. Columns are matched to PIs automatically and can be changed; rows are matched by student number. Every problem is listed by row before anything is imported; blank cells leave ratings unchanged. The file is read and not kept.
- **Submit** locks the section's ratings until it is reopened. SO plans show "ratings submitted k/n sections" and a Submitted mark per section.
- Same visibility as class lists: the Admin gets 404. Audit entries hold counts only, never values.

## Computation and SO results (Step 5)

- `src/lib/attainment.ts`: pure functions for MASTER_PROMPT Section 7, in exact fractions (the references round half-up on the exact value, and print 1/3 as 0.33).
  Per PI: n, P, % satisfactory, mean, mean %, below 4, at 4. Per source: N, n, n·X, course attainment (Σ W·P/n), course mean (Σ W·mean %). Per SO: Degree of Attainment, combined mean, verdict, sources below the expected mean, and the worked Solution lines.
- Rules the references needed: students with no rating are left out of n; "at 4" counts 4 ≤ rating < 4.5 (the 2nd Sem SO 6 report counts a 4.3 there); n of a source = students with at least one rating.
- **Acceptance tests** (`src/lib/attainment.test.ts`): all 10 reference reports, every printed number (summary rows, per-PI paragraphs, Table 1, weight tables, each Solution line, combined mean, comparison table, verdict), including the two required: SO 1 1st Sem = 100.00%, 5.22 (86.99%); SO 2 2nd Sem = 98.01%, 4.87 (81.23%), CBS 404A 96.37% / 78.09%. Fixtures in `src/lib/__fixtures__/so-reports/` come from `tools/step0/extract_so.py`: ratings only, students renamed Student 001… and shuffled within their section.
- **SO results** (SO Chair, Program Chair, Dean; not the Admin or faculty): live Degree of Attainment per SO, with drill-down per source, section and PI, the Solution, excluded sections and students not rated.
- **Snapshots** freeze the data (including names and ratings) and the numbers. When ratings, class lists or the plan change later, the snapshot is marked "out of date" and keeps its numbers. Resubmitting unchanged ratings does not mark it out of date.

## SO Assessment Report (Step 6)

- SO results → an SO → **SO Assessment Report**. The layout and wording follow the reference reports (MASTER_PROMPT 3.1, Step 0): course blocks with the student table and the five summary rows, the "Summary and Analysis" with code-generated per-PI paragraphs, the Degree of Attainment section with the worked Solution, the supporting measure, the comparison table, target, conclusion, Analysis, CQI actions (excluded sections are added automatically), signatories and footer.
- Downloads: Word (.docx, default template), a print view (the browser's "Save as PDF" gives the PDF), and all SO reports of a term in one ZIP.
- Course conclusions, Analysis and CQI actions are text fields. **Draft the text** fills them in demo mode: rule-based text from the computed aggregates, labelled "Demo draft – review required" until someone saves it. Drafts see aggregates only (`narrativeInput`), must match a schema, and are refused if they contain a number that was not computed. These rules are tested, including that no student name or number reaches the prompt. No AI provider is connected yet.
- Workflow: Draft → Reviewed (Program Chair or Dean; not while the text is an unedited draft) → Approved (Dean), with comments. Approving freezes a snapshot; the approved report is always generated from it and is flagged when the live data changes later. The Dean can reopen it.
- Same visibility as SO results (SO Chair, Program Chair, Dean). Comment text and report contents stay out of the audit log.
- Compared with the reference 2nd Sem SO 2 report (`tools/step6/compare_so2.py`, run locally against `reference_forms/`): 93 of 105 text lines are identical, including every number, the per-PI paragraphs, tables, Solution, page setup and footer. The rest are the narratives written by people, the signatory names, "which barely meets the target" in the conclusion, and the CIT 403 S2 exclusion (that course is not a source in the fixture).

## CQI (Step 7)

- **CQI → Create items from the SO results** (SO Chair, Program Chair, Dean) makes one item per finding: an SO not attained, a source course below the expected mean, and a PI with Unsatisfactory ratings or a high share at the threshold. The PI rules are set in Admin → Settings → "Automatic CQI items" (default: any Unsatisfactory rating; 40% or more exactly at the threshold). Each finding has a fixed key, so running it again never duplicates an item.
- Generated items come with a demo draft of every form field, built from the computed numbers only and labelled "Demo draft – review required". A draft must be read and saved before it can be endorsed. **New CQI item** adds items from other sources (Competition/Contest, Accreditation/Certification, Advisory Board, Benchmarking Visit, Linkage, Others).
- Workflow: Prepared → Endorsed (Program Chair or Dean) → Recommended For Approval / Disapproval / Revision / Deferment (Dean; For Revision returns the item to Prepared) → Approved (Dean) → Implemented (needs at least one evidence file) → Evaluated (Program Chair or Dean).
- Closing the loop: when the same SO is assessed in a later term, the item page proposes Effective or Not effective from the course's and PI's new results. Not effective offers a follow-up item for the next term.
- Downloads: the CQI Form (TIP-QA-016 layout) as Word and as a print view (save as PDF), and a summary list per term. Saved CQI items flow into the SO report's "CQI Actions" (disapproved items and unsaved drafts are left out; approved reports keep the list frozen at approval).
- Faculty see and edit only the items of courses they teach in that term. The Admin gets 404. Evidence is checked by its real file type (PDF, PNG, JPEG, DOCX, XLSX; macros refused; 10 MB), always downloaded as an attachment, and stored in the database (`shortcut:` in `src/db/schema.ts`: move it to object storage if it grows large). Don't upload class lists or ratings as evidence.

## Report templates (Step 8)

- **Templates** (Admin, Dean, Program Chair): every report type (SO Assessment Report, CQI Form, Curriculum Map, CO Assessment Report) uses its built-in layout until a Word template is uploaded and activated. Tab **ALL** holds college-wide templates (Admin, Dean); a program's own active template wins over them.
- Placeholders in double braces: `{{so.number}}`, loops `{{#courses}} … {{/courses}}`, and table-row loops (both loop tags in one table row repeat the row, e.g. one row per student). The page lists every placeholder per type, and **Sample template** downloads a .docx that uses all of them, as a starting point.
- Uploads are checked like every DOCX (real ZIP/DOCX, 10 MB, no macros, zip-bomb limit) and parsed: a broken loop is refused with the reason; missing required placeholders are shown as a warning and the template can still be used. New versions start inactive: **Preview with sample data** (anonymized) first, then **Activate**. **Use the built-in layout** switches back. Versions are kept.
- Each download records the template version in the audit log. An approved SO report keeps the template version (or built-in) it was approved with, like its data; reopening it picks up the current one.
- Rendering uses [docxtemplater](https://docxtemplater.com) (MIT). If a template fails to render, the built-in layout is used and the audit entry says so.

## CO assessment (Step 8)

- Course outcomes are kept per course (Curriculum map → course → **Course outcomes**).
- Section → **CO assessment**: add assessments or rubric criteria, each tagged to one CO with its maximum points; enter points in the grid or with the score sheet (.xlsx download/upload, all or nothing, the file is not kept).
- Student CO score = points earned ÷ maximum points × 100 over the CO's assessments the student was scored on (a blank cell leaves that assessment out; enter 0 for work not submitted). A student meets the CO at ≥ the passing % (default 70); the CO is met when ≥ the target % of students meet it (default 70). Both are set per section.
- **CO Assessment Report (.docx)**: the proposed format (labelled "Proposed format – upload your template to replace it") or the uploaded CO template. The Analysis defaults to one computed sentence per CO.
- Same visibility as ratings: the section's faculty, the program's SO Chair and Program Chair, and the Dean. The Admin gets 404. Audit entries hold counts only.

## Known limits

- No lockout or rate limit after failed sign-ins yet (`shortcut:` comment in `src/server/users.ts`).
- Google sign-in (optional in the plan) is not set up.
- Templates: no image placeholder (the logo stays as typed in the template) and no column loops (one column per PI or SO); those are joined into one cell (`pi_headers`, `levels`, `values`) or written as `{{so1}}`…`{{so9}}`.
- The CO report has no print view (Word only).
- PDF is the browser's print-to-PDF of the print view, not a server-generated file.
- Playwright end-to-end tests are not set up yet; Steps 1 to 4 were checked by hand in the browser.
- Course order inside a year group follows the imported file; new courses go to the end of their group (no drag to reorder).
