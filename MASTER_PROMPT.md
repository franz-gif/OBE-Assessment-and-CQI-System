# Claude Code prompt: OBE Assessment and CQI System (new project, from scratch)

Version 2, 2026-12-03. Revised after reading the school's actual forms:
- SO Assessment Reports, 1st and 2nd Sem S.Y. 2025-2026 (SO1-SO6, DOCX)
- CQI forms (TIP-QA-016, PDF): CITE 006, Information Security, Research, Thesis Guidelines, Audit Checklist, Faculty Coaching
- BSIT SO Mapping and Syllabi (curriculum map, DOCX)

## How to use

1. Create an empty folder, for example `obe-assess`, and open it in VS Code.
2. Make a folder `reference_forms/` inside it and download into it:
   - `reference_forms/so_reports/`: all SO1-SO6 assessment report DOCX files (both semesters)
   - `reference_forms/cqi/`: all CQI PDFs
   - `reference_forms/curriculum_map/`: the "BSIT SO Mapping and Syllabi" DOCX
   - `reference_forms/other/`: anything else (assessment plan, rubrics, class records)
   (In Google Drive: select the files, right-click, Download. Google Docs files: File > Download > Microsoft Word.)
3. Save this file in the folder root as `MASTER_PROMPT.md`.
4. Start Claude Code and send:

```
Read MASTER_PROMPT.md fully and follow it. Start with Step 0 and stop after it for my review.
```

5. After each step, test it yourself, then reply: `Step N approved, continue with Step N+1.`

Important: the SO reports contain real student names and ratings. `reference_forms/` must never be committed to Git (Step 1 adds it to `.gitignore`).

---

## 1. ROLE

Act as a senior full-stack engineer, database designer and outcomes-based education (OBE) assessment specialist. Build a production-ready web application called **OBE Assess** (working name, easy to rename) for the IT program's Student Outcome (SO) assessment, CO assessment and CQI.

It must be deployed and usable by faculty for the **2nd semester, S.Y. 2026-2027** (go-live by late January 2027).

The institution name, college, program, logos, document codes and signatories are **settings**, not hard-coded. The reference forms come from Technological Institute of the Philippines - Manila, College of Computer Studies - Information Technology, BSIT. The system must also work for other campuses and programs (for example Romblon State University - Cajidiocan Campus) by changing settings and templates.

## 2. WHAT THE SYSTEM DOES

Faculty and the SO Committee prepare these reports by hand every term and struggle at every deadline. The system must:

1. Store the program's Student Outcomes (SO 1-6), their **performance indicators (PIs)** with codes (for example 2.1.a, 2.1.b, 2.2, 2.3), and the **curriculum map** (course x SO with I = Introductory, E = Enabling, D = Demonstrative).
2. Store the term's **SO assessment plan**: which courses and sections are the sources of assessment for each SO, each course's level of importance (Xi), and each PI's weight (Wij).
3. Let faculty enter or import each student's **PI ratings (1-6 scale)** for their sections, using a rubric per PI.
4. Compute everything the SO Assessment Report shows, exactly as the reference reports compute it (Section 7).
5. **Generate the SO Assessment Report per SO per term**, matching the reference DOCX exactly (Section 3).
6. **Generate CQI forms (TIP-QA-016)** automatically for unmet targets and weak indicators, and manually for other sources (faculty coaching, research, thesis guidelines, audit, accreditation, etc.).
7. Support **CO (course outcome) assessment** per course, with a report format the users upload, because the school has no official CO format yet.
8. Export the **curriculum map** in the reference format.

## 3. THE REFERENCE FORMS (analyze these first; outputs must match them)

Read every file in `reference_forms/` in Step 0. Parse DOCX tables cell by cell (python-docx or a docx XML parser; plain text extraction loses empty cells and column positions). Parse PDFs with text and table extraction. Never modify the originals.

What I already found in the forms (verify each point against the files and report any difference):

### 3.1 SO Assessment Report (one DOCX per SO per term)

Header: institution name, "College of Computer Studies - Information Technology", title "Summary Result of Student Assessment".

Then **one block per source course**:
- "Student Outcome (N): <SO statement>"
- "Program: Bachelor of Science in Information Technology"
- "Source of Assessment: <course code - title> (Section 1, Section 2)"
- "Level of Contribution: Demonstrative (D)" (from the curriculum map; some older reports omit it)
- "Time of Data Collection: <semester>, SY <year>"
- **Students x Performance Indicators table**: numbered student rows, one column per PI (header shows the PI code and statement), ratings 1-6. When there are several sections, a row like "CBS 404A - Section 1 (24 students)" separates them, and numbering continues across sections.
- Five summary rows under the table:
  - Actual no. of students who were assessed for a given PI (n)
  - Actual no. of students who got a satisfactory rating and higher (P)
  - Percentage of students who got a satisfactory rating and higher (P/n), 2 decimals with %
  - Mean rating (6-point scale), 2 decimals
  - Mean rating (% of maximum score), 2 decimals with %
- **"Summary and Analysis:"** narrative: total students and classes; the rating scale sentence ("six-point Likert scale (Very Poor-1, Poor-2, Unsatisfactory-3, Satisfactory-4, Good-5, Excellent-6). A rating of 4 (Satisfactory) or higher is considered satisfactory."); the list of PIs ("No. 1: ..."); one paragraph per PI with % satisfactory (P out of n), mean and % of max, number of Unsatisfactory ratings, and the number and % of students rated exactly at the threshold (4); then a short course conclusion (weakest PI, section differences, course mean rating).

Then the **"Calculation of Degree of Attainment of Student Outcomes"** section:
- Table 1: Sources of Data | Actual Class Size (N) | Level of Importance (Xi) | Actual no. of students assessed for a given PI (ni) | Virtual Class Size (niXi); last row Σ niXi.
- One table per source course: PI statement | Performance Indicator (P1, P2, ...) | Weight (Wij) | n | P.
- Formula line: Degree of Attainment = [ Σ Xi ( Σ Wij · Pij ) ] ÷ [ Σ Xi · ni ] × 100
- **Solution** with the actual numbers substituted, step by step, exactly like the reference.
- "Supporting measure - Mean Rating Attainment": combined mean rating weighted by virtual class size, out of 6 and as % of maximum, with the explanatory sentence.
- **Comparison of the assessed sources** table: per PI the % Satisfactory and Mean (%) for each course, and a "Course attainment" row.
- "Target Level of Attainment for SO (N): 80% (IT Assessment Plan ...), with each student expected to obtain a rating of Satisfactory (4) or higher."
- "Conclusion:" degree of attainment vs. target, "SO N is ATTAINED" or "NOT ATTAINED"; also flag when attained overall but a course's mean rating is below the expected level, so it still needs CQI.
- "Analysis:" paragraphs (strongest/weakest PI, course comparison, curriculum position, groups of students who need intervention).
- "Continuous Quality Improvement (CQI) Actions:" list.
- Signatory table, 3 columns, configurable per term. The references use: Prepared by (SO Committee Chair), Reviewed by (Program Chair, IT) or Noted by (Department Chair/Dean), Approved by (OIC Dean, CCS, or Assistant Vice President for Academic Affairs).
- Page footer: "SO N Assessment Report - <term> | Page X".

Sources whose sections used non-standard indicators can be **excluded with a stated reason**, which appears in the CQI actions (the references do this).

### 3.2 CQI Form (TIP-QA-016, Revision Status/Date 1/2023 Jan 23)

- Title "CONTINUOUS QUALITY IMPROVEMENT (CQI) FORM", document code TIP-QA-016.
- SOURCE OF IMPROVEMENT checkboxes: Student Outcome, Competition/Contest, Accreditation/Certification, Advisory Board, Benchmarking Visit, Linkage, Others (specify). Note: "Please check and attach a summary report on the assessment and evaluation conducted."
- CURRENT STATE/CONDITION/PRACTICE (paragraph).
- Main table: Particulars | Recommended Improvement | Needed Resource/s (if any) | Implementation Target Date | Responsible | Expected Outcome/Benefits.
- Prepared by / Date Prepared; Endorsed by (Department/Office Head) / Date Submitted; "Signature over Printed Name" lines.
- Recommended Action checkboxes: For Approval, For Disapproval, For Revision, For Deferment.
- Recommended by (Immediate Superior of Department Head); Approved by.
- Footer: Revision Status / Date.

The PDFs are scans/exports, so build the CQI form as a DOCX template that reproduces this layout as closely as possible, and let an admin upload the official DOCX later to replace it (Section 4).

### 3.3 Curriculum map ("Mapping of the BSIT Curriculum to the Attainment of Student Outcomes and WLAP/Syllabi Links")

- Header: institution, "Information Technology", the title above.
- Table columns: Year Level | Courses | Student Outcomes 1-6 (I/E/D per cell) | Syllabi Links | WLAP Links | Lab Manuals.
- Rows grouped by year and semester (1st Year 1st Sem ... 4th Year 2nd Sem, 3rd Year Summer), then Elective Tracks 1-3 and Professional Elective Courses.
- Legend: I - Introductory, E - Enabling, D - Demonstrative.
- Faculty names listed at the end.
- Import this DOCX in Step 2 to seed the real map; the text export of this file shifts cells, so read the table cell by cell and show me the parsed grid to confirm.

### 3.4 CO assessment and other reports (no official format)

The school has no CO report format. Provide a clean default "Course Outcome Assessment Report" labelled **"Proposed format - upload your template to replace it"**, and let users upload their own template (Section 4).

## 4. TEMPLATE UPLOAD (required for every report type)

Every report type (SO Assessment Report, CQI Form, Curriculum Map, CO Assessment Report, and any custom report) has a **default built-in template** that matches Section 3, plus an option to **upload a DOCX template**:

- Admin or Program Chair uploads a DOCX. Check: real ZIP/DOCX signature, 10 MB limit, reject macro-enabled files (.docm, vbaProject.bin), zip-bomb limit.
- Templates use placeholders, e.g. `{{so.number}}`, `{{so.statement}}`, `{{term}}`, `{{#courses}}...{{/courses}}` loops, `{{#students}}` table-row loops, `{{degree_of_attainment}}`, `{{signatories.prepared_by.name}}`. Provide a downloadable placeholder reference (list of all fields per report type) and a sample template.
- Preview with sample data before activating. Templates are versioned; a report records which template version produced it.
- If an uploaded template is missing required placeholders, show which ones, and allow it anyway with a warning.

## 5. TECHNOLOGY STACK

Use this stack unless I say otherwise:

- **Next.js (App Router) + TypeScript**, Tailwind CSS + shadcn/ui
- **Neon Postgres + Drizzle ORM** (migrations in the repo)
- **Auth.js** (email/password, optional Google sign-in)
- **Zod** for all input and AI-output validation
- **ExcelJS** or SheetJS for import and Excel export
- **docxtemplater (open-source core) or the `docx` library** for DOCX output; PDF from the same data. Vercel cannot run LibreOffice, so document any PDF layout differences honestly.
- **Claude API** (Anthropic SDK) server-side only, through one AI service module with a demo/fake provider
- **Vitest** for unit tests, Playwright for a few end-to-end tests
- Deploy on **Vercel** with Neon

API keys only in environment variables. Never in client code or committed files. Provide `.env.example` with empty values.

## 6. USERS AND ROLES

| Role | Can do |
|---|---|
| Faculty | See their own sections; enter/import PI ratings and CO scores; write course-level analysis notes; draft CQI items for their courses |
| SO Committee Chair | Manage the term's SO assessment plan (sources, Xi, Wij); see all ratings for assessed sections; generate and edit SO Assessment Reports; prepare CQI forms |
| Program Chair | Manage SOs, PIs, curriculum map, targets, rubrics; assign faculty to sections; review reports and CQI forms |
| Dean | View everything for the college; approve reports and CQI forms; dashboard |
| Admin | Users, roles, programs, terms, institution settings, templates. No access to student ratings |

The signatory roles printed on each report (Prepared / Reviewed or Noted / Recommended / Endorsed / Approved) are configured per report type and term, with names and titles.

## 7. COMPUTATION RULES (in code, never by AI; must reproduce the reference reports exactly)

Rating scale (configurable): 1 Very Poor, 2 Poor, 3 Unsatisfactory, 4 Satisfactory, 5 Good, 6 Excellent. Satisfactory threshold = 4. Max = 6.

Per source course i (all its included sections pooled) and PI j:
- n_ij = number of students with a rating for PI j
- P_ij = number with rating ≥ threshold
- % satisfactory = P_ij / n_ij × 100
- mean_ij = average rating; mean % = mean_ij / 6 × 100
- at_threshold_ij = number rated exactly 4 (and its %); unsatisfactory_ij = number below 4
- Course attainment (% satisfactory) = Σ_j W_ij · P_ij / n_i × 100 (equals the average of PI percentages when weights are equal)
- Course mean (%) = average of the PI mean percentages (weighted by W_ij)

Per SO:
- N_i = actual class size; n_i = number assessed; X_i = level of importance (default equal, e.g. 0.5 each for two sources); virtual class size = n_i · X_i
- **Degree of Attainment = [ Σ_i X_i ( Σ_j W_ij · P_ij ) ] ÷ [ Σ_i X_i · n_i ] × 100**
- Supporting measure: combined mean rating = Σ_i (n_i X_i · course mean_i) ÷ Σ_i n_i X_i, shown out of 6 and as %.
- Target level (default 80%, configurable per SO and term). SO is ATTAINED when Degree of Attainment ≥ target.
- Expected mean-rating level (default 80%): any source course below it is flagged for CQI even when the SO is attained.

Rounding: compute with full precision; display 2 decimals, exactly as the references (for example 98.01%, 4.45, 74.19%). Show the worked "Solution" with the numbers substituted.

**Acceptance test (required):** build fixtures from the two reference reports below using anonymized names (Student 001, 002, ...) but the same ratings, and assert that every number matches:
- SO 1, 1st Sem SY 2025-2026: CITE 006 (n=80) and CIT 403 (n=84), 2 PIs, W=0.50, X=0.5 each → 100.00%; combined mean 5.22 (86.99%).
- SO 2, 2nd Sem SY 2025-2026: CBS 404A (n=62, P = 62, 57, 62, 58) and CITE 006 (n=51), 4 PIs, W=0.25, X=0.5 each → 98.01%; combined mean 4.87 (81.23%); CBS 404A course attainment 96.37%, mean 78.09%.
Extract the ratings from the DOCX files in `reference_forms/so_reports/` with a script; never commit the real names.

Other rules: students with no rating (dropped, INC, absent) are excluded from n and listed separately for the faculty only; a source section can be excluded with a reason; changing data after a report is approved marks it "out of date" but never changes the approved version (snapshots).

**CO assessment** (per course offering, separate from SO): assessments or rubric criteria tagged to COs; student CO score = points earned ÷ max points × 100; student meets the CO at ≥ passing % (default 70); CO met when ≥ target % of students meet it (default 70). All thresholds configurable.

## 8. AI USE

- AI drafts **text only**: the "Summary and Analysis" course conclusions, the "Analysis" section, CQI actions, and CQI form fields (Current State, Particulars, Recommended Improvement, Needed Resources, Expected Outcome). It never computes or changes numbers.
- The per-PI paragraphs are generated by code from templates, not AI. Every number in AI text must match a computed value; add a check that rejects the draft otherwise.
- Write in the same style as the reference reports (Step 0 extracts example sentences).
- AI receives **aggregates only** (PI statements, n, P, %, means, threshold counts, course names, previous term results and previous CQI actions). Never student names, numbers or individual ratings. A test must fail if any roster value appears in a prompt.
- AI output must match a Zod schema; otherwise nothing is saved. Label it "AI draft - review required" until a person edits or accepts it.
- No API key → demo mode: rule-based drafts from a library of common CQI actions (for example guided exercises with formative feedback before the summative output, checklists, targeted remediation for students at or below the threshold, rubric revision to separate Good from Excellent), clearly labelled.
- **No live AI calls in tests.** Use the fake provider. Ask me before any live call and estimate its cost.

## 9. DATA PRIVACY (RA 10173 - Data Privacy Act of 2012)

The official SO report lists student names and ratings, so privacy depends on strict access:

- Minimum data: student number, name (the official report needs it), section. No other personal fields. A setting lets reports print student numbers or "Student 001" instead of names.
- Ratings are visible only to the section's faculty, the SO Committee Chair, the Program Chair and the Dean. Admin sees none. Anyone else gets 404. All access goes through one server-side helper, with tests per role.
- AI gets aggregates only (Section 8). AI log keeps metadata only.
- Uploads: file signature check, 10 MB limit, reject macros, read values not formulas, delete raw files after import.
- Audit log for imports, rating edits, recomputes, report generation, approvals, and downloads of reports containing names.
- Retention setting for per-student ratings; aggregated results and approved reports remain.
- `reference_forms/`, exports and any file with real names are in `.gitignore`. Seeds and tests use fake names only.
- README note: the school's Data Protection Officer should approve hosting on Vercel/Neon, and Drive folders with real student names should not be shared by public link.

## 10. BUILD STEPS (stop after each step for my review)

For every step: write tests, run all tests, fix failures, report the **actual** results, commit with a clear message, and wait for my approval. Never replace working code with placeholders.

### Step 0 - Analyze the forms and plan (no app code yet)
1. Analyze every file in `reference_forms/`. For each type (SO report, CQI form, curriculum map), confirm or correct Section 3 point by point: sections, table columns, labels, number formats, signatories, page setup (size, margins, orientation, fonts), header/footer.
2. List the differences between the 1st Sem and 2nd Sem SO report versions and propose which one is the standard (2nd Sem adds "Level of Contribution", section grouping, PI codes and "Reviewed by").
3. Extract all SOs, PI statements and codes, the curriculum map grid, and the sources used per SO per term into a JSON summary (no student names) and show it to me.
4. Recompute SO 1 (1st Sem) and SO 2 (2nd Sem) from the extracted ratings and show that you get the same numbers as the reports. If any number differs, stop and explain.
5. Propose the database schema, pages, and template placeholder lists. List your questions. Stop.

### Step 1 - Project setup, auth and roles
Next.js app, Neon + Drizzle, Auth.js, the five roles, access helper, audit log, `.gitignore` (including `reference_forms/`), layout with sidebar and dashboard shell, institution settings (name, college, program, logo, document codes). Seed: one admin and fake sample users only.

### Step 2 - Outcomes, PIs and curriculum map
SOs and PIs (with codes and statements), imported from the Step 0 JSON. Curriculum map grid (course x SO, I/E/D, plus Syllabus/WLAP/Lab Manual links), imported from the reference DOCX and editable. Curriculum map export matching 3.3.

### Step 3 - Terms, courses, sections and the SO assessment plan
Terms, courses, sections with assigned faculty and rosters (CSV/Excel import). SO assessment plan per term: for each SO choose the source courses and sections, X_i per course, W_ij per PI, target level, expected mean level, signatories. Rubric per PI with descriptors for ratings 1-6 (seeded from the scale; editable).

### Step 4 - Rating entry and import
Faculty enter ratings in a grid (students x PIs, 1-6, keyboard friendly) or import Excel/CSV with a column-mapping screen and a validation report (blanks, values outside 1-6, duplicate students, unknown students). Faculty mark a section "Submitted"; the SO Committee Chair sees submission status per SO. Downloadable Excel rating sheet per section, pre-filled with the roster and PI columns, so faculty can fill it offline and upload it back.

### Step 5 - Computation engine
Pure, fully unit-tested functions for Section 7, with the required acceptance tests (SO 1 = 100.00%, SO 2 = 98.01%, and every other number in those reports). Snapshots and "out of date" detection. Results page per SO with drill-down per course, section and PI.

### Step 6 - SO Assessment Report generation
Generate the full SO Assessment Report DOCX per SO per term exactly as Section 3.1, from the default template or an uploaded one: per-course blocks with the student table and summary rows, code-generated per-PI paragraphs, AI/demo-drafted course conclusions and Analysis (editable before export), the Degree of Attainment section with the worked solution, comparison table, target, conclusion, CQI actions, signatories and footer. PDF too. Workflow: Draft → Reviewed → Approved, with comments. Generate all six SO reports for a term in one click (ZIP). Compare the generated SO 2 report with the reference and list every difference.

### Step 7 - CQI
- Auto-create CQI items when an SO is not attained, when any source course's mean rating is below the expected level, or when a PI has Unsatisfactory ratings or a high share at the threshold (configurable rule). Avoid duplicates on recompute.
- Manual CQI items for other sources (Competition/Contest, Accreditation/Certification, Advisory Board, Benchmarking Visit, Linkage, Others such as Faculty Coaching, Research, Thesis Guidelines, Audit Checklist).
- AI/demo drafts for all CQI form fields; faculty edit; workflow Prepared → Endorsed → Recommended (For Approval / Disapproval / Revision / Deferment) → Approved → Implemented (evidence uploads) → Evaluated.
- Closing the loop: when the same SO/course is assessed in a later term, compare PI results and propose Effective / Not effective; Not effective offers a follow-up CQI.
- Generate the CQI Form (TIP-QA-016 layout, Section 3.2) as DOCX/PDF, and a CQI summary list per term. CQI actions also flow into the "Continuous Quality Improvement (CQI) Actions" section of the SO report.

### Step 8 - Template upload and CO assessment
Template upload system (Section 4) for all report types. CO assessment per course offering (assessments/rubrics tagged to COs, score import, CO attainment), with the proposed CO report format and support for an uploaded CO template.

### Step 9 - Dashboard, pilot, documentation and deployment
1. Dashboard: SO x term attainment heatmap, PI trends, submission status per section, overdue CQI items.
2. Pilot: re-run 1st Sem and 2nd Sem S.Y. 2025-2026 from anonymized data and show the generated reports next to the references.
3. README: install, environment variables, database setup, running, testing, roles, the term workflow (plan → rating sheets → submission → compute → reports → CQI), privacy notes, troubleshooting.
4. A 2-page faculty quick guide (DOCX) for orientation.
5. Deploy a preview to Vercel + Neon. Do not deploy to production until I approve.
6. Report what works, what doesn't, and risks for the 2nd-semester rollout.

## 11. QUALITY RULES

- Faculty-friendly UI: plain language, few clicks, works on a laptop and a phone, black and yellow theme.
- Every page loads data through the access helper; test that each role sees only what it should.
- Report honestly: never claim something works without running it. If a generated report differs from the reference, say how.
- Don't make live AI calls without asking me.
- Never commit real student names or `reference_forms/`.
