// Step 6: generates the 2nd Sem SO 2 report from the anonymized fixture, for compare_so2.py.
// Usage: npx tsx tools/step6/generate-so2.ts <out.docx>
import { writeFileSync } from "node:fs";
import { soResult } from "../../src/lib/attainment";
import { demoProvider, narrativeInput } from "../../src/lib/narratives";
import { buildReport, type Narratives } from "../../src/lib/so-report";
import { so2Data } from "../../src/lib/__fixtures__/so-data";
import { DEFAULT_SETTINGS } from "../../src/server/settings";
import { buildSoReportDocx } from "../../src/server/so-report-docx";

const d = so2Data();
const r = soResult(
  d.sources.map((s) => ({ label: s.label, X: s.x, weights: s.pis.map((p) => p.weight), classSize: s.students.length, ratings: s.students.map((x) => x.ratings) })),
  { targetPct: d.targetPct, expectedMeanPct: d.expectedMeanPct },
);
const rep = buildReport(d, r);
void (async () => {
  const narr = (await demoProvider("", narrativeInput(d, r, rep))) as Narratives;
  writeFileSync(process.argv[2], await buildSoReportDocx(DEFAULT_SETTINGS, rep, narr, { draft: false }));
})();
