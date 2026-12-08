import JSZip from "jszip";
import { Document, Packer, Paragraph } from "docx";
import { describe, expect, it } from "vitest";
import { TEMPLATE_TYPES } from "@/db/schema";
import { requiredTags } from "@/lib/template-fields";
import { planFixture } from "@/test/plan-fixture";
import { activateTemplate, activeTemplate, canManageTemplates, fillTemplate, inspectTemplate, listTemplates, renderReport, sampleData, sampleTemplate, uploadTemplate } from "./templates";

const docx = async (...lines: string[]) => new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children: lines.map((l) => new Paragraph(l)) }] })));
const text = async (buf: Buffer) => (await (await JSZip.loadAsync(buf)).file("word/document.xml")!.async("string")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("report templates", () => {
  it("each type's sample template uses every required placeholder and fills with sample data", async () => {
    const expected = {
      so_report: ["SO 2", "98.01%", "ATTAINED", "CBS 404A", "4.87"],
      cqi_form: ["student outcome: ☑", "Guided exercises", "Sample Dean", "May 3, 2026"],
      curriculum_map: ["CIT 403", "System Integration and Architecture 2", "D"],
      co_report: ["CO1", "Design an integrated system", "66.67%", "Student 001", "90.00%"],
    };
    for (const type of TEMPLATE_TYPES) {
      const bytes = new Uint8Array(await sampleTemplate(type));
      const tags = await inspectTemplate(bytes);
      expect(tags.ok, type).toBe(true);
      if (!tags.ok) continue;
      expect(requiredTags(type).filter((t) => !tags.value.includes(t)), type).toEqual([]);
      const out = await text(fillTemplate(bytes, sampleData(type)));
      for (const s of expected[type]) expect(out, `${type}: ${s}`).toContain(s);
      expect(out).not.toContain("{{");
    }
  });

  it("table-row loops repeat the row, one per student", async () => {
    const out = await text(fillTemplate(new Uint8Array(await sampleTemplate("so_report")), sampleData("so_report")));
    expect(out.match(/Student \d{3}/g)!.length).toBeGreaterThan(100); // CBS 404A 62 + CITE 006 51
  });

  it("refuses macros, broken loops and other files; reports missing placeholders", async () => {
    const good = await docx("SO {{so.number}}");
    const z = await JSZip.loadAsync(good);
    z.file("word/vbaProject.bin", "x");
    expect(await inspectTemplate(await z.generateAsync({ type: "uint8array" }))).toMatchObject({ ok: false, error: expect.stringContaining("Macro") });
    expect(await inspectTemplate(await docx("{{#courses}} never closed"))).toMatchObject({ ok: false, error: expect.stringContaining('The loop with tag "courses" is unclosed') });
    expect(await inspectTemplate(new TextEncoder().encode("not a zip"))).toMatchObject({ ok: false });

    const { db, admin } = await planFixture();
    expect(await uploadTemplate(db, admin, "so_report", null, { name: "t.docm", bytes: good })).toMatchObject({ ok: false });
    const r = await uploadTemplate(db, admin, "so_report", null, { name: "mine.docx", bytes: good });
    expect(r).toMatchObject({ ok: true, value: { version: 1, missing: ["so.statement", "courses", "degree_of_attainment", "verdict", "conclusion"] } });
  });

  it("versions: program template > college-wide > built-in; approved reports can pin a version", async () => {
    const { db, admin, pid } = await planFixture();
    const v1 = await uploadTemplate(db, admin, "cqi_form", null, { name: "a.docx", bytes: await docx("college {{particulars}}") });
    const v2 = await uploadTemplate(db, admin, "cqi_form", null, { name: "b.docx", bytes: await docx("college v2 {{particulars}}") });
    const p1 = await uploadTemplate(db, admin, "cqi_form", pid, { name: "c.docx", bytes: await docx("program {{particulars}}") });
    if (!v1.ok || !v2.ok || !p1.ok) throw new Error("upload");
    expect(v2.value.version).toBe(2);
    expect(p1.value.version).toBe(1); // versions count per scope
    expect(await activeTemplate(db, "cqi_form", pid)).toBeNull(); // uploads start inactive

    await activateTemplate(db, admin, "cqi_form", null, v1.value.id);
    await activateTemplate(db, admin, "cqi_form", null, v2.value.id);
    expect((await listTemplates(db, "cqi_form", null)).filter((t) => t.active).map((t) => t.version)).toEqual([2]);
    expect((await activeTemplate(db, "cqi_form", pid))!.id).toBe(v2.value.id);
    await activateTemplate(db, admin, "cqi_form", pid, p1.value.id);
    expect((await activeTemplate(db, "cqi_form", pid))!.id).toBe(p1.value.id);
    expect(await activateTemplate(db, admin, "cqi_form", null, p1.value.id)).toMatchObject({ ok: false }); // wrong scope

    const data = () => ({ particulars: "Do X" });
    const builtin = async () => Buffer.from("builtin");
    expect(await text((await renderReport(db, "cqi_form", pid, data, builtin)).buf)).toContain("program Do X");
    expect((await renderReport(db, "cqi_form", pid, data, builtin, v1.value.id)).templateId).toBe(v1.value.id);
    expect((await renderReport(db, "cqi_form", pid, data, builtin, null)).buf.toString()).toBe("builtin");
    await activateTemplate(db, admin, "cqi_form", pid, null);
    expect((await renderReport(db, "cqi_form", pid, data, builtin)).templateId).toBe(v2.value.id);
  });

  it("who manages templates", () => {
    const u = (roles: string[], programIds: number[] = [1]) => ({ id: "x", roles: roles as never, programIds });
    expect(canManageTemplates(u(["admin"]), null)).toBe(true);
    expect(canManageTemplates(u(["dean"]), 7)).toBe(true);
    expect(canManageTemplates(u(["program_chair"]), 1)).toBe(true);
    expect(canManageTemplates(u(["program_chair"]), 2)).toBe(false);
    expect(canManageTemplates(u(["program_chair"]), null)).toBe(false);
    expect(canManageTemplates(u(["faculty", "so_chair"]), 1)).toBe(false);
  });
});
