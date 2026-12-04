import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseRoster, readCsv, rosterFromRows } from "./roster-import";

const enc = (s: string) => new TextEncoder().encode(s);

async function xlsx(rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Class List");
  for (const r of rows) ws.addRow(r);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("roster import", () => {
  it("reads CSV with quotes, semicolons and a BOM", () => {
    expect(readCsv('﻿a,"b, c","d ""e"""\r\n1,2,3')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
    expect(readCsv("a;b\n1;2\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("finds the header below title rows, skips blank rows, and keeps file order", async () => {
    const csv = 'Class List - CIT 403,,\n,,\nNo.,Student No.,Name\n1,2021-00001,"SAMPLE, STUDENT ONE"\n,,\n2,2021-00002,"SAMPLE, STUDENT TWO"\n';
    const r = await parseRoster(enc(csv), "list.csv");
    expect(r).toEqual({
      ok: true,
      value: { rows: [{ studentNo: "2021-00001", name: "SAMPLE, STUDENT ONE" }, { studentNo: "2021-00002", name: "SAMPLE, STUDENT TWO" }], warnings: [] },
    });
  });

  it("joins Last / First / Middle name columns and reports bad and duplicate rows", () => {
    const r = rosterFromRows([
      ["ID Number", "Last Name", "First Name", "MI"],
      ["2021-1", "Sample", "Student", "A."],
      ["2021-2", "", "", ""],
      ["", "Nonumber", "Person", ""],
      ["2021-1", "Sample", "Again", ""],
    ]);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.rows).toEqual([{ studentNo: "2021-1", name: "Sample, Student A." }]);
    expect(r.value.warnings).toHaveLength(3);
  });

  it("reads the first sheet of an .xlsx, using formula results, not formulas", async () => {
    const bytes = await xlsx([
      ["Student Number", "Student Name"],
      [20210001, "SAMPLE, ONE"],
      [{ formula: '"2021"&"0002"', result: "20210002" }, { formula: 'UPPER("sample, two")', result: "SAMPLE, TWO" }],
    ]);
    const r = await parseRoster(bytes, "Roster.XLSX");
    if (!r.ok) throw new Error(r.error);
    expect(r.value.rows).toEqual([{ studentNo: "20210001", name: "SAMPLE, ONE" }, { studentNo: "20210002", name: "SAMPLE, TWO" }]);
  });

  it("refuses macro workbooks, fake files, other types and files without a header", async () => {
    const zip = await JSZip.loadAsync(await xlsx([["Student No", "Name"], ["1", "A"]]));
    zip.file("xl/vbaProject.bin", "x");
    const macro = new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
    expect(await parseRoster(macro, "r.xlsx")).toMatchObject({ ok: false, error: expect.stringContaining("Macro") });
    expect(await parseRoster(enc("Student No,Name"), "r.xlsx")).toMatchObject({ ok: false });
    expect(await parseRoster(enc("x"), "r.xls")).toMatchObject({ ok: false, error: expect.stringContaining(".xlsx") });
    expect(await parseRoster(enc("Surname only\nA"), "r.csv")).toMatchObject({ ok: false, error: expect.stringContaining("header") });
    expect(await parseRoster(enc("No.,Name\n1,A"), "r.csv")).toMatchObject({ ok: false }); // "No." is a row number, not a student number
  });
});
