import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import { planFixture } from "@/test/plan-fixture";
import { fmt2, pct } from "@/lib/attainment";
import { listAudit } from "./audit";
import { getPlan, saveSource } from "./plans";
import { computeSo, getSnapshot, hashSoData, listSnapshots, loadSoData, saveSnapshot } from "./results";

let db: DB, admin: string, pid: number, planId: number, s1: number;
let rate: (sectionId: number, rows: string[][]) => Promise<void>;

beforeEach(async () => {
  ({ db, admin, pid, planId, s1, rate } = await planFixture());
});

describe("SO results", () => {
  it("pools the included sections of each source; unrated students are excluded from n", async () => {
    const d = (await loadSoData(db, pid, planId))!;
    expect(d.sources).toHaveLength(1);
    const s = d.sources[0];
    expect(s.label).toBe("System Integration (CIT 403)");
    expect(s.sections.map((x) => [x.name, x.size])).toEqual([["Section 1", 2], ["Section 2", 2]]);
    expect(s.students.map((x) => x.ratings)).toEqual([[5, 4], [3, null], [6, 6], [null, null]]);
    const r = computeSo(d);
    const src = r.sources[0];
    expect([src.N, src.n, src.notRated]).toEqual([4, 3, 1]);
    expect(src.pis.map((p) => [p.n, p.P])).toEqual([[3, 2], [2, 2]]);
    // X = 1, W = 0.5 each: [ 1{ 0.50(2) + 0.50(2) } ] / [ 1(3) ] x 100
    expect(r.solution.slice(1)).toEqual(["Degree of Attainment = [ 1{ 0.50(2) + 0.50(2) } ] ÷ [ 1(3) ] × 100", "= ( 2.00 ) ÷ 3.00 × 100", "= 2.00 ÷ 3.00 × 100 = 66.67%"]);
    expect(pct(r.doa)).toBe("66.67%");
    expect(r.attained).toBe(false);
    expect(fmt2(r.combinedMean)).toBe("4.83"); // W-weighted mean %: (77.78 + 83.33) / 2 = 80.56% of 6
  });

  it("an excluded section is left out", async () => {
    const src = (await getPlan(db, pid, planId))!.sources[0];
    await saveSource(db, admin, pid, src.id, {
      label: "",
      x: "1",
      sections: src.sections.map((s) => ({ sectionId: s.id, included: s.id === s1, excludedReason: "Used course-specific indicators" })),
      pis: src.pis.map((x) => ({ piId: x.piId, included: true, weight: String(x.weight) })),
    });
    const d = (await loadSoData(db, pid, planId))!;
    expect(d.sources[0].excluded).toEqual([{ name: "Section 2", reason: "Used course-specific indicators" }]);
    expect(d.sources[0].students).toHaveLength(2);
    expect(pct(computeSo(d).doa)).toBe("50.00%"); // [ 1{ 0.50(1) + 0.50(1) } ] / [ 1(2) ]
  });

  it("a snapshot keeps its data; changes to ratings make it out of date, resubmitting does not", async () => {
    const id = (await saveSnapshot(db, admin, pid, planId))!;
    const snap = (await getSnapshot(db, planId, id))!;
    expect(hashSoData((await loadSoData(db, pid, planId))!)).toBe(snap.hash);

    const { setSubmitted } = await import("./ratings");
    await setSubmitted(db, admin, s1, true);
    expect(hashSoData((await loadSoData(db, pid, planId))!)).toBe(snap.hash);
    await setSubmitted(db, admin, s1, false);

    await rate(s1, [["5", "4"], ["4", ""]]);
    const live = (await loadSoData(db, pid, planId))!;
    expect(hashSoData(live)).not.toBe(snap.hash);
    expect(pct(computeSo(live).doa)).toBe("83.33%");
    // The snapshot still gives the old result.
    const again = (await getSnapshot(db, planId, id))!;
    expect(pct(computeSo(again.data).doa)).toBe("66.67%");
    expect((await listSnapshots(db, planId)).map((s) => s.id)).toEqual([id]);

    const audit = (await listAudit(db)).find((e) => e.action === "results.snapshot")!;
    expect(JSON.stringify(audit.meta)).not.toMatch(/SAMPLE|"ratings"/);
  });
});
