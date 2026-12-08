import type { SoData } from "@/server/results";
// Imported, not read from disk: the app bundles it as the template preview's sample data (anonymized, 28 KB).
import so2 from "./so-reports/2nd_Sem_SY_2025-2026_SO2.json";

// A reference report's anonymized fixture (see attainment.test.ts) turned into the app's SoData.
type Fx = {
  courses: { source: string; pis: string[]; students: { id: string; group: string; ratings: string[] }[] }[];
  reported: { table1: { label: string; N: number; X: string; block: number; students: string[] }[]; pi_tables: { W: string }[][] };
};
export const SO2_STATEMENT = "Design, implement, and evaluate a computing-based solution to meet a given set of computing requirements in the context of the program’s discipline.";

/** 2nd Sem SY 2025-2026 SO 2, with the reference's target source and the default signatory labels. */
export function so2Data(): SoData {
  const fx = so2 as unknown as Fx;
  return {
    program: { code: "BSIT", name: "Bachelor of Science in Information Technology", department: "Information Technology" },
    term: "2nd Semester, SY 2025-2026",
    so: { number: 2, statement: SO2_STATEMENT },
    targetPct: 80,
    expectedMeanPct: 80,
    targetSource: "IT Assessment Plan, expected level of attainment of SOs for SY 2023-2024 onward",
    signatories: [{ label: "Prepared by:", name: "Sample Chair", title: "SO Committee Chair" }],
    sources: fx.reported.table1.map((t, k) => {
      const block = fx.courses[t.block];
      const code = /\(([^)]+)\)$/.exec(t.label)![1];
      const studs = block.students.map((s) => ({
        studentNo: s.id,
        name: s.id,
        section: /– (.+) \(\d+ students\)/.exec(s.group)![1],
        ratings: s.ratings.map((v) => (v === "" ? null : Number(v))),
      }));
      const secs = [...new Set(studs.map((s) => s.section))];
      return {
        label: t.label,
        courseId: k + 1,
        courseCode: code,
        courseTitle: t.label.replace(/ \([^)]+\)$/, ""),
        level: "D" as const,
        x: Number(t.X),
        pis: block.pis.map((h, j) => {
          const m = /^(\d+(?:\.\d+)*(?:\.[a-z])?) (.+)$/.exec(h)!;
          return { id: 10 * (k + 1) + j, code: m[1], statement: m[2], weight: 1 / fx.reported.pi_tables[k].length };
        }),
        sections: secs.map((name) => ({ name, faculty: null, submitted: true, size: studs.filter((s) => s.section === name).length })),
        excluded: [],
        students: studs,
      };
    }),
  };
}
