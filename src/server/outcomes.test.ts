import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { createUser } from "./users";
import { addOutcome, listOutcomes, savePi, seedOutcomes, updateOutcome } from "./outcomes";
import { saveProgram } from "./programs";

let db: DB;
let admin: string;
let it1: number;
let cs: number;
beforeEach(async () => {
  db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "admin-pass-123" });
  if (!a.ok) throw new Error(a.error);
  admin = a.value.id;
  const prog = async (code: string) => {
    const r = await saveProgram(db, admin, null, { code, name: `${code} program name`, department: "", active: true });
    if (!r.ok) throw new Error(r.error);
    return r.value.id;
  };
  it1 = await prog("BSIT");
  cs = await prog("BSCS");
});

describe("outcomes and PIs", () => {
  it("seeds the 6 SOs once, with the 2nd Sem PI sets active and older sets inactive", async () => {
    expect(await seedOutcomes(db, it1, OUTCOMES)).toBe(true);
    expect(await seedOutcomes(db, it1, OUTCOMES)).toBe(false);
    const sos = await listOutcomes(db, it1);
    expect(sos.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6]);
    const active = (n: number) => sos[n - 1].pis.filter((p) => p.active).map((p) => p.code ?? p.statement);
    expect(active(2)).toEqual(["2.1.a", "2.1.b", "2.2", "2.3"]);
    expect(active(4)).toEqual(["4.1", "4.2"]);
    expect(active(6)).toEqual(["6.1", "6.2"]);
    expect(sos[3].pis.filter((p) => !p.active).map((p) => p.code)).toEqual(["1.a", "1.b", "2."]);
  });

  it("edits SO statements and PIs, adds PIs, and validates", async () => {
    await seedOutcomes(db, it1, OUTCOMES);
    const [so1] = await listOutcomes(db, it1);
    expect((await updateOutcome(db, admin, it1, so1.id, "  New statement for SO 1.  ")).ok).toBe(true);
    expect((await updateOutcome(db, admin, it1, so1.id, "")).ok).toBe(false);

    const pi = so1.pis[0];
    expect((await savePi(db, admin, it1, { id: pi.id }, { code: "1.1", statement: pi.statement, active: true, note: "" })).ok).toBe(true);
    const added = await savePi(db, admin, it1, { soId: so1.id }, { code: "", statement: "A third indicator", active: true, note: "" });
    expect(added.ok).toBe(true);

    const after = (await listOutcomes(db, it1))[0];
    expect(after.statement).toBe("New statement for SO 1.");
    expect(after.pis.map((p) => p.code)).toEqual(["1.1", null, null]);
    expect(after.pis[2].statement).toBe("A third indicator");
    expect((await savePi(db, admin, it1, { soId: 9999 }, { code: "", statement: "x y z", active: true, note: "" })).ok).toBe(false);
  });

  it("keeps programs apart: each has its own SOs, and edits through another program are refused", async () => {
    await seedOutcomes(db, it1, OUTCOMES);
    expect(await listOutcomes(db, cs)).toEqual([]);
    expect(await seedOutcomes(db, cs, OUTCOMES.slice(0, 2))).toBe(true);
    expect((await listOutcomes(db, cs)).map((s) => s.number)).toEqual([1, 2]);

    const [itSo1] = await listOutcomes(db, it1);
    expect((await updateOutcome(db, admin, cs, itSo1.id, "Hijacked through BSCS")).ok).toBe(false);
    expect((await savePi(db, admin, cs, { id: itSo1.pis[0].id }, { code: "", statement: "Hijacked", active: true, note: "" })).ok).toBe(false);
    expect((await savePi(db, admin, cs, { soId: itSo1.id }, { code: "", statement: "Hijacked", active: true, note: "" })).ok).toBe(false);

    expect((await addOutcome(db, admin, cs, { number: 3, statement: "A third CS outcome." })).ok).toBe(true);
    expect((await addOutcome(db, admin, cs, { number: 3, statement: "Duplicate number." })).ok).toBe(false);
    expect((await listOutcomes(db, it1))[0].statement).toBe(itSo1.statement);
  });
});
