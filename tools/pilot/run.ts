// Step 9 pilot: re-runs 1st and 2nd Sem SY 2025-2026 in a separate local database, from the anonymized
// fixtures (Student 001...; the same ratings as the reference reports), through the app's own services:
// program, SOs/PIs, courses, terms, sections and class lists, SO plans (sources, X, W, PI sets, excluded
// sections), ratings, submission, CQI generation, and the SO reports (demo-drafted text).
// Then compares each generated report with its reference in reference_forms/ (local only, never committed).
//
// Usage: npx tsx tools/pilot/run.ts            (creates .data/pilot-db and .data/pilot/)
// Browse it: PGLITE_DIR=.data/pilot-db npm run dev, then sign in with the accounts printed at the end.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

if (process.env.DATABASE_URL) {
  console.error("DATABASE_URL is set: the pilot only runs on a local PGlite database. Unset it.");
  process.exit(1);
}
const DB_DIR = ".data/pilot-db";
const OUT = ".data/pilot";
process.env.PGLITE_DIR = DB_DIR;

type Fx = {
  term: string; // "1st Sem SY 2025-2026"
  so: number;
  courses: { source: string; pis: string[]; students: { id: string; group: string | null; ratings: string[] }[] }[];
  expected: { degree_of_attainment: string; combined_mean: string; combined_mean_pct: string };
  reported: { table1: { label: string; N: number; X: string; block: number; students: string[] }[]; pi_tables: { W: string }[][]; target: number };
};

const FIX = "src/lib/__fixtures__/so-reports";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const sectionOf = (g: string | null) => (g ? /[–-] (.+) \(\d+ students?\)$/.exec(g)![1] : "Section 1");
const codeOf = (label: string) => /\(([^)]+)\)/.exec(label)![1];
const ok = <T,>(r: { ok: true; value: T } | { ok: false; error: string }, what: string): T => {
  if (!r.ok) throw new Error(`${what}: ${r.error}`);
  return r.value;
};

void (async () => {
  rmSync(DB_DIR, { recursive: true, force: true });
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, "reports"), { recursive: true });

  const { runMigrations } = await import("../../src/db/migrate");
  const { getDb } = await import("../../src/db");
  const { OUTCOMES } = await import("../../src/db/seed-data/outcomes");
  const { createUser } = await import("../../src/server/users");
  const { saveProgram } = await import("../../src/server/programs");
  const { seedOutcomes, listOutcomes } = await import("../../src/server/outcomes");
  const { applyCurriculumImport, getCurriculum } = await import("../../src/server/curriculum");
  const { saveTerm, listTerms } = await import("../../src/server/terms");
  const { saveSection, applyRoster, getRoster, getSection } = await import("../../src/server/sections");
  const { createPlan, addSource, saveSource, savePlanSettings, getPlan, DEFAULT_SIGNATORIES } = await import("../../src/server/plans");
  const { saveRatings, setSubmitted } = await import("../../src/server/ratings");
  const { generateCqi } = await import("../../src/server/cqi");
  const { draftReport, reportView } = await import("../../src/server/reports");
  const { renderSoReport } = await import("../../src/server/so-report-docx");
  const { getSettings } = await import("../../src/server/settings");
  const { pct, fmt2 } = await import("../../src/lib/attainment");

  await runMigrations();
  const db = getDb();
  const files = readdirSync(FIX).filter((f) => f.endsWith(".json")).sort();
  const fixtures = files.map((f) => ({ file: f, fx: JSON.parse(readFileSync(join(FIX, f), "utf8")) as Fx }));

  // Accounts (random passwords, printed once; each must be changed at first sign-in).
  const pw = () => randomBytes(9).toString("base64url");
  const accounts: [string, string, string[]][] = [
    ["admin@pilot.local", "Pilot Admin", ["admin"]],
    ["chair@pilot.local", "Pilot Program Chair", ["program_chair", "so_chair"]],
    ["dean@pilot.local", "Pilot Dean", ["dean"]],
  ];
  const creds: string[] = [];
  const ids: Record<string, string> = {};
  const account = async ([email, name, roles]: [string, string, string[]], programIds: number[]) => {
    const password = pw();
    ids[roles[0]] = ok(await createUser(db, null, { email, name, roles, programIds, password }), email).id;
    creds.push(`${email}  ${password}`);
  };
  await account(accounts[0], []);
  const admin = ids.admin;
  const pid = ok(await saveProgram(db, admin, null, { code: "BSIT", name: "Bachelor of Science in Information Technology", department: "Information Technology", active: true }), "program").id;
  for (const a of accounts.slice(1)) await account(a, [pid]);
  await seedOutcomes(db, pid, OUTCOMES);

  // Courses: every source course, mapped D to the SOs it is a source of.
  const courseLevels = new Map<string, { title: string; levels: Record<string, "D"> }>();
  for (const { fx } of fixtures)
    for (const t of fx.reported.table1) {
      const code = codeOf(t.label);
      const c = courseLevels.get(code) ?? { title: t.label.replace(/ \([^)]+\).*$/, ""), levels: {} };
      c.levels[String(fx.so)] = "D";
      courseLevels.set(code, c);
    }
  ok(
    await applyCurriculumImport(db, admin, pid, {
      courses: [...courseLevels].map(([code, c]) => ({ yearGroup: "4th Year", code, title: c.title, levels: c.levels, syllabusUrl: null, wlapUrl: null, labManualUrl: null })),
      names: [],
    }),
    "curriculum",
  );
  const courseId = new Map((await getCurriculum(db, pid)).courses.map((c) => [c.code, c.id]));

  // Terms.
  const termOf = new Map<string, number>();
  for (const label of [...new Set(fixtures.map((f) => f.fx.term))].sort()) {
    const [, sem, sy] = /^(\d\w\w) Sem SY (\d{4}-\d{4})$/.exec(label)!;
    termOf.set(label, ok(await saveTerm(db, admin, null, { semester: `${sem} Semester`, schoolYear: sy, isCurrent: sem === "2nd" }), label).id);
  }

  // Pass 1: sections and class lists (a section's roster = the most students any report lists for it).
  const sizes = new Map<string, number>();
  const key = (term: string, code: string, sec: string) => `${term}|${code}|${sec}`;
  for (const { fx } of fixtures)
    for (const t of fx.reported.table1) {
      const inT = new Set(t.students);
      const counts = new Map<string, number>();
      for (const s of fx.courses[t.block].students.filter((s) => inT.has(s.id))) counts.set(sectionOf(s.group), (counts.get(sectionOf(s.group)) ?? 0) + 1);
      for (const [sec, n] of counts) sizes.set(key(fx.term, codeOf(t.label), sec), Math.max(n, sizes.get(key(fx.term, codeOf(t.label), sec)) ?? 0));
    }
  const sectionId = new Map<string, number>();
  for (const [k, n] of sizes) {
    const [term, code, sec] = k.split("|");
    const id = ok(await saveSection(db, admin, pid, null, { termId: termOf.get(term)!, courseId: courseId.get(code)!, name: sec, facultyId: "" }), k).id;
    const tag = `${term.slice(0, 3)}-${code.replace(/\s/g, "")}-${sec.replace(/\s/g, "")}`;
    await applyRoster(db, admin, id, Array.from({ length: n }, (_, i) => ({ studentNo: `PILOT-${tag}-${String(i + 1).padStart(3, "0")}`, name: `STUDENT ${String(i + 1).padStart(3, "0")}` })), false);
    sectionId.set(k, id);
  }

  // Pass 2: one plan per report.
  const plans: { file: string; fx: Fx; planId: number }[] = [];
  const sos = await listOutcomes(db, pid);
  for (const { file, fx } of fixtures) {
    const termId = termOf.get(fx.term)!;
    const so = sos.find((s) => s.number === fx.so)!;
    const planId = ok(await createPlan(db, admin, pid, termId, so.id), file).id;
    ok(
      await savePlanSettings(db, admin, pid, planId, {
        targetPct: fx.reported.target,
        expectedMeanPct: 80,
        targetSource: "IT Assessment Plan, expected level of attainment of SOs for SY 2023-2024 onward",
        signatories: DEFAULT_SIGNATORIES,
      }),
      file,
    );
    for (const [k, t] of fx.reported.table1.entries()) {
      const code = codeOf(t.label);
      const sourceId = ok(await addSource(db, admin, pid, planId, courseId.get(code)!), `${file} source`).id;
      const inT = new Set(t.students);
      const studs = fx.courses[t.block].students.filter((s) => inT.has(s.id));
      const used = new Set(studs.map((s) => sectionOf(s.group)));
      const plan = (await getPlan(db, pid, planId))!;
      const src = plan.sources.find((s) => s.id === sourceId)!;
      const headers = fx.courses[t.block].pis;
      const W = fx.reported.pi_tables[k].map((r) => r.W);
      const equal = new Set(W).size === 1;
      const chosen = headers.map((raw) => {
        const h = raw.replace(/^\d+\.\s+/, ""); // "2. Make informed..." (a list number, not a PI code)
        const m = /^(\d+(?:\.\d+)*(?:\.[a-z])?) (.+)$/.exec(h);
        const pi = plan.pis.find((p) => (m ? p.code === m[1] : !p.code && norm(p.statement) === norm(h))) ?? plan.pis.find((p) => norm(p.statement) === norm(m ? m[2] : h));
        if (!pi) throw new Error(`${file}: no PI for "${h}"`);
        return pi.id;
      });
      ok(
        await saveSource(db, admin, pid, sourceId, {
          label: t.label,
          x: t.X,
          sections: src.sections.map((s) => ({ sectionId: s.id, included: used.has(s.name), excludedReason: used.has(s.name) ? "" : "Not a source of this SO in the reference report" })),
          pis: chosen.map((piId, j) => ({ piId, included: true, weight: equal ? `1/${W.length}` : W[j] })),
        }),
        `${file} source ${k}`,
      );
      // Ratings: the j-th student of a section in the fixture is the j-th student of the class list.
      const piIds = chosen;
      for (const sec of used) {
        const id = sectionId.get(key(fx.term, code, sec))!;
        const roster = await getRoster(db, id);
        const mine = studs.filter((s) => sectionOf(s.group) === sec);
        const section = (await getSection(db, id))!;
        ok(
          await saveRatings(db, admin, section, roster.map((r) => r.id), mine.flatMap((s, j) => s.ratings.map((raw, p) => ({ studentId: roster[j].id, piId: piIds[p], raw })))),
          `${file} ratings ${sec}`,
        );
      }
    }
    plans.push({ file, fx, planId });
  }
  for (const id of sectionId.values()) await setSubmitted(db, admin, id, true);
  const cqi = [];
  for (const termId of termOf.values()) cqi.push(await generateCqi(db, ids.program_chair, pid, termId));

  // Reports and comparison.
  const settings = await getSettings(db);
  const rows: string[] = [];
  const hasPython = (() => {
    try {
      execFileSync("python", ["-c", "import docx"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  for (const { file, fx, planId } of plans) {
    await draftReport(db, ids.program_chair, pid, planId);
    const v = (await reportView(db, pid, planId))!;
    const { buf } = await renderSoReport(db, settings, pid, v);
    const [sem] = fx.term.split(" Sem");
    const name = `SO${fx.so}_Assessment_Report_${sem}_Sem_SY_2025-2026.docx`;
    const gen = join(OUT, "reports", name);
    writeFileSync(gen, buf);
    const ref = join("reference_forms/so_reports", `${sem.toLowerCase()}_sem`, name);
    let lines = "reference not found";
    if (existsSync(ref) && hasPython) {
      const out = execFileSync("python", ["tools/pilot/compare.py", ref, gen], { encoding: "utf8" });
      writeFileSync(join(OUT, `diff-${name.replace(/\.docx$/, "")}.txt`), out);
      lines = out.split("\n")[0];
    } else if (existsSync(ref)) lines = "python-docx not installed";
    const r = v.result;
    rows.push(
      `| ${fx.term} SO ${fx.so} | ${fx.expected.degree_of_attainment} | ${pct(r.doa)} | ${fx.expected.combined_mean} (${fx.expected.combined_mean_pct}) | ${fmt2(r.combinedMean)} (${pct(r.combinedMeanPct)}) | ${pct(r.doa) === fx.expected.degree_of_attainment && fmt2(r.combinedMean) === fx.expected.combined_mean ? "same" : "DIFFERENT"} | ${lines} |`,
    );
    void file;
  }
  const summary = [
    "# Pilot: 1st and 2nd Sem SY 2025-2026, re-run from anonymized data",
    "",
    `Generated ${new Date().toISOString().slice(0, 10)} by tools/pilot/run.ts. Reports: ${OUT}/reports/. Text differences per report: ${OUT}/diff-*.txt.`,
    "",
    "| Report | Reference DoA | App DoA | Reference combined mean | App combined mean | Numbers | Text lines (compare.py) |",
    "|---|---|---|---|---|---|---|",
    ...rows,
    "",
    `CQI items created from the results: ${cqi.map((c, i) => `${[...termOf.keys()][i]}: ${c.created}`).join("; ")}.`,
    `Terms: ${(await listTerms(db)).map((t) => `${t.semester} ${t.schoolYear}`).join(", ")}.`,
  ].join("\n");
  writeFileSync(join(OUT, "summary.md"), summary);
  console.log(summary);
  console.log(`\nPilot database: ${DB_DIR}. Browse it with PGLITE_DIR=${DB_DIR} npm run dev and these accounts (change the password at first sign-in):\n${creds.join("\n")}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
