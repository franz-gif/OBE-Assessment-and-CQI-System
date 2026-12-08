import { eq } from "drizzle-orm";
import JSZip from "jszip";
import { beforeEach, describe, expect, it } from "vitest";
import { sections } from "@/db/schema";
import { planFixture } from "@/test/plan-fixture";
import { listAudit } from "./audit";
import {
  addEvidence,
  cqiAccess,
  cqiSteps,
  createManualCqi,
  evaluateCqi,
  findLoop,
  followUpCqi,
  generateCqi,
  getCqi,
  listCqi,
  nextTermLabel,
  saveCqiFields,
  setCqiStatus,
  sniffEvidence,
} from "./cqi";
import { buildCqiDocx } from "./cqi-docx";
import { addSource, createPlan } from "./plans";
import { reportView } from "./reports";
import { getCurriculum } from "./curriculum";
import { applyRoster, saveSection } from "./sections";
import { getSettings } from "./settings";
import { saveTerm } from "./terms";

let f: Awaited<ReturnType<typeof planFixture>>;
type U = Awaited<ReturnType<typeof f.user>>;
let chair: U, so: U, dean: U, teacher: U;
const PDF = new TextEncoder().encode("%PDF-1.4 sample");
const fields = { currentState: "State.", particulars: "Do this.", neededResources: "", targetDate: "Next term", responsible: "Faculty", expectedOutcome: "Better.", sources: ["student_outcome"], othersSpecify: "" };

beforeEach(async () => {
  f = await planFixture();
  chair = await f.user("pc@example.edu", ["program_chair"]);
  so = await f.user("so@example.edu", ["so_chair"]);
  dean = await f.user("dean@example.edu", ["dean"], []);
  teacher = await f.user("t@example.edu", ["faculty"]);
});

describe("CQI", () => {
  it("creates items from the results once; recomputing does not duplicate them", async () => {
    // SO 1 is 66.67% (not attained); P1 has an Unsatisfactory rating; P2 has 1 of 2 students at the threshold (50%).
    expect(await generateCqi(f.db, so.id, f.pid, f.termId)).toEqual({ created: 3, existing: 0 });
    expect(await generateCqi(f.db, so.id, f.pid, f.termId)).toEqual({ created: 0, existing: 3 });
    const items = await listCqi(f.db, f.pid, f.termId);
    expect(items.map((i) => i.title)).toEqual([
      "SO 1 not attained: 66.67% against the 80% target",
      "CIT 403 PI No. 1 (SO 1): 1 Unsatisfactory",
      "CIT 403 PI No. 2 (SO 1): 1 (50.00%) at the threshold",
    ]);
    expect(items[1]).toMatchObject({ draftedBy: "demo", sources: ["student_outcome"], targetDate: "1st Semester, SY 2026-2027" });
    expect(items[1].currentState).toBe(
      "In the 2nd Semester, SY 2025-2026, 2 of 3 students (66.67%) in CIT 403 obtained a satisfactory rating or higher in PI No. 1 (analyze a complex computing problem), with a mean rating of 4.67 (77.78%). 1 student obtained an Unsatisfactory rating.",
    );
  });

  it("Prepared -> Endorsed -> Recommended (revision sends it back) -> Approved -> Implemented -> Evaluated", async () => {
    await generateCqi(f.db, so.id, f.pid, f.termId);
    const id = (await listCqi(f.db, f.pid, f.termId))[1].id;
    // The section's faculty can open and edit the items of their course; others cannot.
    expect(await cqiAccess(f.db, teacher, (await getCqi(f.db, id))!)).toBeNull();
    await f.db.update(sections).set({ facultyId: teacher.id }).where(eq(sections.id, f.s1));
    expect(await cqiAccess(f.db, teacher, (await getCqi(f.db, id))!)).toBe("faculty");

    expect(await setCqiStatus(f.db, chair, id, "endorsed")).toMatchObject({ ok: false }); // unedited demo draft
    expect((await saveCqiFields(f.db, teacher.id, id, fields)).ok).toBe(true);
    expect(await setCqiStatus(f.db, so, id, "endorsed")).toMatchObject({ ok: false }); // SO Chair does not endorse
    expect((await setCqiStatus(f.db, chair, id, "endorsed")).ok).toBe(true);
    expect(await saveCqiFields(f.db, teacher.id, id, fields)).toMatchObject({ ok: false });
    expect((await setCqiStatus(f.db, dean, id, "recommended", "revision")).ok).toBe(true);
    expect((await getCqi(f.db, id))!.status).toBe("prepared");
    expect((await setCqiStatus(f.db, chair, id, "endorsed")).ok).toBe(true);
    expect(await setCqiStatus(f.db, chair, id, "recommended", "approval")).toMatchObject({ ok: false });
    expect((await setCqiStatus(f.db, dean, id, "recommended", "approval")).ok).toBe(true);
    expect((await setCqiStatus(f.db, dean, id, "approved")).ok).toBe(true);

    expect(await setCqiStatus(f.db, teacher, id, "implemented")).toMatchObject({ ok: false, error: "Upload at least one piece of evidence first." });
    expect(await addEvidence(f.db, teacher.id, id, { name: "x.exe", bytes: new Uint8Array([0x4d, 0x5a, 1]) })).toMatchObject({ ok: false });
    expect((await addEvidence(f.db, teacher.id, id, { name: "minutes.pdf", bytes: PDF })).ok).toBe(true);
    expect((await setCqiStatus(f.db, teacher, id, "implemented")).ok).toBe(true);
    expect(await evaluateCqi(f.db, teacher, id, true, "")).toMatchObject({ ok: false });
    expect((await evaluateCqi(f.db, chair, id, false, "No change yet.")).ok).toBe(true);

    const follow = await followUpCqi(f.db, chair.id, id);
    if (!follow.ok) throw new Error(follow.error);
    const fu = (await getCqi(f.db, follow.value.id))!;
    expect(fu).toMatchObject({ status: "prepared", followUpOf: id, title: "Follow-up: CIT 403 PI No. 1 (SO 1): 1 Unsatisfactory" });
    expect((await followUpCqi(f.db, chair.id, id)).ok).toBe(true); // no second copy
    expect((await listAudit(f.db)).map((a) => a.action)).toEqual(expect.arrayContaining(["cqi.generate", "cqi.endorsed", "cqi.recommended", "cqi.approved", "cqi.evidence", "cqi.implemented", "cqi.evaluate", "cqi.follow_up"]));
    expect(cqiSteps(dean, (await getCqi(f.db, id))!, "manage")).toEqual([]);
  });

  it("closing the loop: compares with the same SO, course and PI in a later term", async () => {
    await generateCqi(f.db, so.id, f.pid, f.termId);
    const item = (await listCqi(f.db, f.pid, f.termId))[1];
    expect(await findLoop(f.db, item)).toBeNull();

    const t2 = await saveTerm(f.db, f.admin, null, { semester: "1st Semester", schoolYear: "2026-2027", isCurrent: false });
    if (!t2.ok) throw new Error(t2.error);
    const cur = await getCurriculum(f.db, f.pid);
    const sec = await saveSection(f.db, f.admin, f.pid, null, { termId: t2.value.id, courseId: cur.courses[0].id, name: "Section 1", facultyId: "" });
    if (!sec.ok) throw new Error(sec.error);
    await applyRoster(f.db, f.admin, sec.value.id, [{ studentNo: "N-1", name: "SAMPLE, NEW" }, { studentNo: "N-2", name: "SAMPLE, NEWER" }], false);
    const plan = await createPlan(f.db, f.admin, f.pid, t2.value.id, cur.sos.find((s) => s.number === 1)!.id);
    if (!plan.ok) throw new Error(plan.error);
    await addSource(f.db, f.admin, f.pid, plan.value.id, cur.courses[0].id);
    await f.rate(sec.value.id, [["5", "5"], ["6", "5"]]);

    expect(await findLoop(f.db, item)).toEqual({
      term: "1st Semester, SY 2026-2027",
      effective: true,
      text: "CIT 403 PI No. 1: satisfactory 66.67% → 100.00%, mean 4.67 → 5.50, Unsatisfactory 1 → 0, at the threshold 0.00% → 0.00%.",
    });
  });

  it("manual items for other sources; the CQI form DOCX; saved items flow into the SO report", async () => {
    expect(await createManualCqi(f.db, chair.id, f.pid, f.termId, { ...fields, title: "Coaching", sources: ["others"] })).toMatchObject({ ok: false, error: "Specify the other source." });
    const m = await createManualCqi(f.db, chair.id, f.pid, f.termId, { ...fields, title: "Faculty coaching", sources: ["others", "advisory_board"], othersSpecify: "Faculty Coaching", particulars: "Peer coaching.\nMonthly sessions." });
    if (!m.ok) throw new Error(m.error);
    const item = (await getCqi(f.db, m.value.id))!;
    const buf = await buildCqiDocx(await getSettings(f.db), item, { preparedBy: "pc", endorsedBy: "", recommendedBy: "", approvedBy: "" });
    const xml = (await (await JSZip.loadAsync(buf)).file("word/document.xml")!.async("string")).replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "");
    for (const s of ["TIP-QA-016", "CONTINUOUS QUALITY IMPROVEMENT (CQI) FORM", "☑ Advisory Board", "☐ Student Outcome", "☑ Others (specify) Faculty Coaching", "Peer coaching.\nMonthly sessions.", "☐ For Approval"])
      expect(xml).toContain(s);

    await generateCqi(f.db, so.id, f.pid, f.termId);
    const auto = (await listCqi(f.db, f.pid, f.termId)).find((i) => i.ruleKey?.endsWith(":so"))!;
    expect((await reportView(f.db, f.pid, f.planId))!.cqiItemActions).toEqual([]); // unedited drafts stay out
    await saveCqiFields(f.db, so.id, auto.id, { ...fields, particulars: "Review the SO 1 rubric." });
    expect((await reportView(f.db, f.pid, f.planId))!.exportNarratives.cqiActions).toEqual(["Review the SO 1 rubric."]);
  });

  it("evidence must really be the type it claims; next term labels", async () => {
    expect((await sniffEvidence(new TextEncoder().encode("%PDF-"), "a.pdf")).ok).toBe(true);
    expect((await sniffEvidence(new TextEncoder().encode("PK\x03\x04junk"), "a.docx")).ok).toBe(false);
    expect((await sniffEvidence(new Uint8Array(11 * 1024 * 1024), "a.pdf")).ok).toBe(false);
    expect(nextTermLabel({ semester: "2nd Semester", schoolYear: "2025-2026" })).toBe("1st Semester, SY 2026-2027");
    expect(nextTermLabel({ semester: "1st Semester", schoolYear: "2025-2026" })).toBe("2nd Semester, SY 2025-2026");
  });
});
