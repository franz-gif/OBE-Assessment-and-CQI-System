import { describe, expect, it } from "vitest";
import { pct } from "@/lib/attainment";
import { planFixture } from "@/test/plan-fixture";
import { createManualCqi } from "./cqi";
import { attainmentHistory, overdueCqi, submissionStatus } from "./dashboard";
import { listTerms, saveTerm } from "./terms";

const fields = { title: "Item", sources: ["others"], othersSpecify: "Audit", currentState: "x", particulars: "y", neededResources: "", targetDate: "", responsible: "", expectedOutcome: "" };

describe("dashboard data", () => {
  it("SO x term grid and PI trends from the live results", async () => {
    const { db, pid, s1, s2 } = await planFixture();
    const h = await attainmentHistory(db, pid);
    expect(h.terms.map((t) => t.short)).toEqual(["2nd Sem 25–26"]);
    const so1 = h.rows.find((r) => r.so.number === 1)!;
    expect(so1.cells[0]?.doa).not.toBeNull();
    expect(h.rows.filter((r) => r.cells[0]).length).toBe(1); // only SO 1 is planned
    // PI 1: ratings 5, 3, 6 -> 2 of 3; PI 2: 4, 6 -> 2 of 2
    expect(so1.pis.map((p) => pct(p.values[0]))).toEqual(["66.67%", "100.00%"]);
    const st = await submissionStatus(db, pid, h.terms[0].id);
    expect(st.map((s) => [s.id, s.cells, s.rated, s.submitted])).toEqual([[s1, 4, 3, false], [s2, 4, 2, false]]);
  });

  it("a CQI item is overdue once the term after its own has passed, unless disapproved or deferred", async () => {
    const { db, admin, pid, termId } = await planFixture();
    const item = await createManualCqi(db, admin, pid, termId, fields);
    if (!item.ok) throw new Error(item.error);
    const add = async (semester: string, schoolYear: string) => {
      const r = await saveTerm(db, admin, null, { semester, schoolYear, isCurrent: false });
      if (!r.ok) throw new Error(r.error);
      return (await listTerms(db)).find((t) => t.id === r.value.id)!;
    };
    const t2 = await add("1st Semester", "2026-2027"); // the item's target term
    const t3 = await add("2nd Semester", "2026-2027");
    const now = (await listTerms(db)).find((t) => t.id === termId)!;
    expect(await overdueCqi(db, [pid], now)).toEqual([]);
    expect(await overdueCqi(db, [pid], t2)).toEqual([]); // due this term, not overdue yet
    expect((await overdueCqi(db, [pid], t3)).map((i) => i.id)).toEqual([item.value.id]);
    // Faculty: only items of courses they teach (a manual item has no course).
    expect(await overdueCqi(db, [pid], t3, admin)).toEqual([]);
  });
});
