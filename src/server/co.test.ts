import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { pct } from "@/lib/attainment";
import { coReportData } from "@/lib/template-fields";
import { planFixture } from "@/test/plan-fixture";
import { listAudit } from "./audit";
import { addAssessment, buildScoreSheet, coView, deleteCo, getScores, importScores, listAssessments, listCos, saveCo, saveCoSettings, saveScores } from "./co";
import { buildCoReportDocx } from "./co-report-docx";
import { getRoster, getSection } from "./sections";

async function setup() {
  const f = await planFixture();
  const section = (await getSection(f.db, f.s1))!;
  expect(await saveCo(f.db, f.admin, section.courseId, null, { code: "co1", statement: "Design an integrated system" })).toMatchObject({ ok: true });
  expect(await saveCo(f.db, f.admin, section.courseId, null, { code: "CO2", statement: "Evaluate architectures" })).toMatchObject({ ok: true });
  const cos = await listCos(f.db, section.courseId);
  return { ...f, section, cos, roster: await getRoster(f.db, f.s1) };
}

describe("CO assessment", () => {
  it("course outcomes: codes upper-cased, unique per course; in use ones cannot be deleted", async () => {
    const { db, admin, section, cos } = await setup();
    expect(cos.map((c) => c.code)).toEqual(["CO1", "CO2"]);
    expect(await saveCo(db, admin, section.courseId, null, { code: "CO1", statement: "Again the same" })).toMatchObject({ ok: false, error: "CO1 already exists for this course." });
    await addAssessment(db, admin, section, { name: "Quiz 1", coId: cos[0].id, maxPoints: 20 });
    expect(await deleteCo(db, admin, section.courseId, cos[0].id)).toMatchObject({ ok: false });
    expect(await deleteCo(db, admin, section.courseId, cos[1].id)).toMatchObject({ ok: true });
  });

  it("scores: checked against max points and the class list; results, settings and report", async () => {
    const { db, admin, section, cos, roster, s2 } = await setup();
    expect(await addAssessment(db, admin, section, { name: "Quiz 1", coId: cos[0].id, maxPoints: 20 })).toMatchObject({ ok: true });
    expect(await addAssessment(db, admin, section, { name: "quiz 1", coId: cos[0].id, maxPoints: 5 })).toMatchObject({ ok: false });
    expect(await addAssessment(db, admin, section, { name: "Other", coId: 99999, maxPoints: 5 })).toMatchObject({ ok: false, error: "Choose a CO of this course." });
    await addAssessment(db, admin, section, { name: "Lab", coId: cos[1].id, maxPoints: 10 });
    const [quiz, lab] = await listAssessments(db, section.id);
    const [one, two] = roster;
    expect(await saveScores(db, admin, section.id, [{ studentId: one.id, assessmentId: quiz.id, raw: "21" }])).toMatchObject({ ok: false, error: "21 is more than the maximum of 20 points." });
    const other = (await getRoster(db, s2))[0];
    expect(await saveScores(db, admin, section.id, [{ studentId: other.id, assessmentId: quiz.id, raw: "5" }])).toMatchObject({ ok: false });
    const r = await saveScores(db, admin, section.id, [
      { studentId: one.id, assessmentId: quiz.id, raw: "18" },
      { studentId: two.id, assessmentId: quiz.id, raw: "12,5" },
      { studentId: one.id, assessmentId: lab.id, raw: "7" },
      { studentId: two.id, assessmentId: lab.id, raw: "" },
    ]);
    expect(r).toMatchObject({ ok: true, value: { changed: 3 } });

    let v = await coView(db, section);
    expect(v.result.cos.map((c) => [c.code, c.n, c.met, pct(c.metPct), pct(c.meanScorePct), c.verdict])).toEqual([
      ["CO1", 2, 1, "50.00%", "76.25%", "Not met"], // 90% and 62.5%
      ["CO2", 1, 1, "100.00%", "70.00%", "Met"],
    ]);
    expect(await saveCoSettings(db, admin, section.id, { coPassing: 60, coTarget: 70, coAnalysis: "", coActions: "Remedial lab." })).toMatchObject({ ok: true });
    const updated = (await getSection(db, section.id))!;
    v = await coView(db, updated);
    expect(v.result.cos[0].verdict).toBe("Met");

    // Audit: counts only, never names or scores.
    const audit = JSON.stringify((await listAudit(db)).filter((a) => a.action.startsWith("co.")));
    expect(audit).not.toContain("SAMPLE");
    expect(audit).not.toContain("12.5");

    const data = coReportData(
      { institutionName: "X", campus: "", college: "C", department: "", programCode: "BSIT", programName: "BSIT program", term: "T", docCode: "" },
      { course: { code: "CIT 403", title: "System Integration" }, section: "Section 1", faculty: "", passing: 60, target: 70, result: v.result, analysis: v.summary.join("\n"), actions: "Remedial lab." },
      { proposed: true },
    );
    expect(data.students[1]).toMatchObject({ display_name: "SAMPLE, TWO", scores: "62.50% | —" });
    const docx = await buildCoReportDocx(data);
    expect(docx.length).toBeGreaterThan(5000);
  });

  it("score sheet round trip; bad files import nothing", async () => {
    const { db, admin, section, cos, roster } = await setup();
    await addAssessment(db, admin, section, { name: "Quiz 1", coId: cos[0].id, maxPoints: 20 });
    const sheet = await buildScoreSheet("t", section.id, db);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(sheet as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    expect(ws.getRow(4).getCell(4).value).toBe("Quiz 1 (max 20)");
    ws.getRow(5).getCell(4).value = 15;
    ws.getRow(6).getCell(4).value = 25; // over max
    const bad = new Uint8Array(await wb.xlsx.writeBuffer());
    const r1 = await importScores(db, admin, section.id, { name: "s.xlsx", bytes: bad });
    expect(r1).toMatchObject({ ok: false, error: expect.stringContaining("Nothing was imported") });
    expect(await getScores(db, section.id)).toEqual([]);
    ws.getRow(6).getCell(4).value = null; // blank: unchanged
    const r2 = await importScores(db, admin, section.id, { name: "s.xlsx", bytes: new Uint8Array(await wb.xlsx.writeBuffer()) });
    expect(r2).toMatchObject({ ok: true, value: { changed: 1, columns: 1 } });
    expect(await getScores(db, section.id)).toEqual([{ studentId: roster[0].id, assessmentId: (await listAssessments(db, section.id))[0].id, points: 15 }]);
  });
});
