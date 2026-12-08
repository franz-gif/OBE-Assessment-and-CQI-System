import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import { planFixture } from "@/test/plan-fixture";
import { pct } from "@/lib/attainment";
import { listAudit } from "./audit";
import { openDocx } from "./docx-read";
import { addComment, draftReport, listComments, nextSteps, reportView, saveNarratives, setReportStatus } from "./reports";
import { getSettings } from "./settings";
import { buildSoReportDocx } from "./so-report-docx";

let f: Awaited<ReturnType<typeof planFixture>>;
let db: DB;
type U = Awaited<ReturnType<typeof f.user>>;
let chair: U, so: U, dean: U;

beforeEach(async () => {
  f = await planFixture();
  db = f.db;
  chair = await f.user("pc@example.edu", ["program_chair"]);
  so = await f.user("so@example.edu", ["so_chair"]);
  dean = await f.user("dean@example.edu", ["dean"], []);
});

describe("SO report workflow", () => {
  it("draft -> reviewed -> approved, with the right people; approval freezes the numbers", async () => {
    expect((await draftReport(db, so.id, f.pid, f.planId)).ok).toBe(true);
    let v = (await reportView(db, f.pid, f.planId))!;
    expect(v.draftedBy).toBe("demo");
    expect(v.narratives.conclusions["CIT 403"]).toMatch(/course mean rating is/);

    expect(nextSteps(so, f.pid, "draft")).toEqual([]);
    // An unedited draft cannot be marked reviewed.
    expect(await setReportStatus(db, chair, f.pid, f.planId, "reviewed")).toMatchObject({ ok: false });
    await saveNarratives(db, so.id, f.planId, { conclusions: { "CIT 403": "Edited conclusion." }, analysis: "Line one\n\nLine two", cqiActions: "Do this" });
    v = (await reportView(db, f.pid, f.planId))!;
    expect(v.narratives).toEqual({ conclusions: { "CIT 403": "Edited conclusion." }, analysis: ["Line one", "Line two"], cqiActions: ["Do this"] });
    expect(v.draftedBy).toBe("");

    expect((await setReportStatus(db, chair, f.pid, f.planId, "reviewed")).ok).toBe(true);
    expect(await saveNarratives(db, so.id, f.planId, { conclusions: {}, analysis: "", cqiActions: "" })).toMatchObject({ ok: false });
    expect(await setReportStatus(db, chair, f.pid, f.planId, "approved")).toMatchObject({ ok: false });
    expect((await setReportStatus(db, dean, f.pid, f.planId, "approved")).ok).toBe(true);

    v = (await reportView(db, f.pid, f.planId))!;
    expect(v.status).toBe("approved");
    expect(pct(v.result.doa)).toBe("66.67%");
    expect(v.outOfDate).toBe(false);

    // A later change marks the approved report out of date, and never changes it.
    await f.rate(f.s1, [["5", "4"], ["4", ""]]);
    v = (await reportView(db, f.pid, f.planId))!;
    expect([pct(v.result.doa), v.outOfDate]).toEqual(["66.67%", true]);

    // Only the Dean reopens; the reopened report shows the live data again.
    expect(nextSteps(chair, f.pid, "approved")).toEqual([]);
    expect((await setReportStatus(db, dean, f.pid, f.planId, "draft")).ok).toBe(true);
    v = (await reportView(db, f.pid, f.planId))!;
    expect([v.status, pct(v.result.doa), v.outOfDate]).toEqual(["draft", "83.33%", false]);

    const actions = (await listAudit(db)).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["report.draft", "report.update", "report.reviewed", "report.approved", "report.reopen", "results.snapshot"]));
  });

  it("a Program Chair of another program has no next steps; comments are kept, not audited", async () => {
    const other = await f.user("other@example.edu", ["program_chair"], [f.pid + 999]);
    expect(nextSteps(other, f.pid, "draft")).toEqual([]);
    await addComment(db, chair.id, f.planId, "Please check PI 2.");
    expect((await listComments(db, f.planId)).map((c) => [c.by, c.body])).toEqual([["Sample pc", "Please check PI 2."]]);
    const audit = (await listAudit(db)).find((a) => a.action === "report.comment")!;
    expect(JSON.stringify(audit)).not.toContain("Please check");
  });

  it("the DOCX has the student table, the worked solution, narratives, exclusions and footer", async () => {
    await draftReport(db, so.id, f.pid, f.planId);
    const v = (await reportView(db, f.pid, f.planId))!;
    const buf = await buildSoReportDocx(await getSettings(db), v.report, v.narratives, { draft: true });
    const r = await openDocx(new Uint8Array(buf));
    if (!r.ok) throw new Error(r.error);
    const xml = await r.value.file("word/document.xml")!.async("string");
    const text = xml.replace(/<w:tab\/>/g, "\t").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "");
    for (const s of [
      "DRAFT – not yet approved",
      "TECHNOLOGICAL INSTITUTE OF THE PHILIPPINES – MANILA",
      "Source of Assessment: CIT 403 – System Integration (Section 1, Section 2)",
      "CIT 403 – Section 2 (2 students)",
      "4. SAMPLE, TWO",
      "Summary and Analysis:",
      "= 2.00 ÷ 3.00 × 100 = 66.67%",
      "Comparison of the Assessed Source",
      "therefore, SO 1 is NOT ATTAINED.",
      "Continuous Quality Improvement (CQI) Actions:",
    ])
      expect(text).toContain(s);
    const footer = Object.keys(r.value.files).find((n) => /word\/footer\d*\.xml/.test(n))!;
    expect((await r.value.file(footer)!.async("string")).replace(/<[^>]+>/g, "")).toContain("SO 1 Assessment Report – 2nd Semester, SY 2025-2026   |   Page");
  });
});
