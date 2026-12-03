import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { createUser } from "./users";
import { listOutcomes, savePi, seedOutcomes, updateOutcome } from "./outcomes";

let db: DB;
let admin: string;
beforeEach(async () => {
  db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "admin-pass-123" });
  if (!a.ok) throw new Error(a.error);
  admin = a.value.id;
});

describe("outcomes and PIs", () => {
  it("seeds the 6 SOs once, with the 2nd Sem PI sets active and older sets inactive", async () => {
    expect(await seedOutcomes(db, OUTCOMES)).toBe(true);
    expect(await seedOutcomes(db, OUTCOMES)).toBe(false);
    const sos = await listOutcomes(db);
    expect(sos.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6]);
    const active = (n: number) => sos[n - 1].pis.filter((p) => p.active).map((p) => p.code ?? p.statement);
    expect(active(2)).toEqual(["2.1.a", "2.1.b", "2.2", "2.3"]);
    expect(active(4)).toEqual(["4.1", "4.2"]);
    expect(active(6)).toEqual(["6.1", "6.2"]);
    expect(sos[3].pis.filter((p) => !p.active).map((p) => p.code)).toEqual(["1.a", "1.b", "2."]);
  });

  it("edits SO statements and PIs, adds PIs, and validates", async () => {
    await seedOutcomes(db, OUTCOMES);
    const [so1] = await listOutcomes(db);
    expect((await updateOutcome(db, admin, so1.id, "  New statement for SO 1.  ")).ok).toBe(true);
    expect((await updateOutcome(db, admin, so1.id, "")).ok).toBe(false);

    const pi = so1.pis[0];
    expect((await savePi(db, admin, { id: pi.id }, { code: "1.1", statement: pi.statement, active: true, note: "" })).ok).toBe(true);
    const added = await savePi(db, admin, { soId: so1.id }, { code: "", statement: "A third indicator", active: true, note: "" });
    expect(added.ok).toBe(true);

    const after = (await listOutcomes(db))[0];
    expect(after.statement).toBe("New statement for SO 1.");
    expect(after.pis.map((p) => p.code)).toEqual(["1.1", null, null]);
    expect(after.pis[2].statement).toBe("A third indicator");
    expect((await savePi(db, admin, { soId: 9999 }, { code: "", statement: "x y z", active: true, note: "" })).ok).toBe(false);
  });
});
