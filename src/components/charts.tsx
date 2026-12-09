import Link from "next/link";
import { pct, type Q } from "@/lib/attainment";

// Dashboard charts, server-rendered (no chart library). Colors follow the dataviz reference palette and were
// checked with its validator: the heatmap uses one hue in five ordinal steps (light end 2.06:1 on white), the
// trend lines categorical slots 1-4 in fixed order. Every value is also printed (cell text, table view).

const RAMP = [
  { min: 90, fill: "#0f4a96", ink: "#ffffff" },
  { min: 80, fill: "#1b64be", ink: "#ffffff" },
  { min: 70, fill: "#257de0", ink: "#ffffff" },
  { min: 60, fill: "#519ced", ink: "#191919" },
  { min: -1, fill: "#84b9f3", ink: "#191919" },
];
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const step = (q: Q) => RAMP.find((r) => q.toNumber() >= r.min)!;

type Cell = { planId: number; doa: Q | null; attained: boolean | null; target: Q } | null;

/** SO x term degree of attainment. A cell below the SO's target says so in words (and a ▼), not by color alone. */
export function AttainmentHeatmap({ terms, rows }: { terms: { id: number; label: string; short: string }[]; rows: { so: { id: number; number: number; statement: string }; cells: Cell[] }[] }) {
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left text-xs font-medium text-neutral-500">SO</th>
              {terms.map((t) => (
                <th key={t.id} title={t.label} className="min-w-24 px-2 py-1 text-center text-xs font-medium whitespace-nowrap text-neutral-500">
                  {t.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ so, cells }) => (
              <tr key={so.id}>
                <th scope="row" title={so.statement} className="px-2 py-1 text-left font-medium whitespace-nowrap">SO {so.number}</th>
                {cells.map((c, i) =>
                  c?.doa ? (
                    <td key={terms[i].id} className="rounded p-0 text-center" style={{ background: step(c.doa).fill, color: step(c.doa).ink }}>
                      <Link
                        href={`/results/${c.planId}`}
                        title={`SO ${so.number}, ${terms[i].label}: ${pct(c.doa)} (target ${c.target.fmt(0)}%)${c.attained ? "" : " – below target"}`}
                        className="block px-2 py-1.5 tabular-nums hover:underline focus-visible:outline-2 focus-visible:outline-neutral-900"
                      >
                        {pct(c.doa)}
                        {!c.attained && <span className="block text-[10px] font-medium">▼ below target</span>}
                      </Link>
                    </td>
                  ) : (
                    <td key={terms[i].id} className="px-2 py-1.5 text-center text-neutral-400" title={`SO ${so.number}, ${terms[i].label}: not assessed`}>
                      —
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-neutral-500" aria-label="Color scale">
        <span>Degree of attainment:</span>
        {[...RAMP].reverse().map((r, i, a) => (
          <span key={r.fill} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: r.fill }} />
            {i === 0 ? "< 60%" : i === a.length - 1 ? "≥ 90%" : `${r.min}–${r.min + 10}%`}
          </span>
        ))}
        <span>· — not assessed</span>
      </div>
    </div>
  );
}

/** % satisfactory per PI across terms, one small chart per SO. One y-axis, 0-100%. */
export function PiTrend({ title, terms, series }: { title: string; terms: { id: number; label: string; short: string }[]; series: { label: string; statement: string; values: (Q | null)[] }[] }) {
  const shown = series.slice(0, SERIES.length);
  const W = 300, H = 180, L = 36, R = 52, T = 12, B = 26;
  const x = (i: number) => (terms.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (terms.length - 1));
  const y = (v: number) => T + ((100 - v) * (H - T - B)) / 100;
  const label = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);
  // Direct labels at each line's last point, nudged apart so close values do not overlap.
  const ends = shown
    .map((s, k) => {
      const i = s.values.findLastIndex((v) => v);
      return i < 0 ? null : { k, x: x(i), y: y(s.values[i]!.toNumber()) + 3 };
    })
    .filter((e) => e !== null)
    .sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 12) e.y = ends[i - 1].y + 12; });
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-sm font-medium">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="max-w-full" role="img" aria-label={`${title}: % of students satisfactory per performance indicator by term. Values in the table below.`}>
        {[0, 50, 100].map((g) => (
          <g key={g}>
            <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} stroke={g === 0 ? "#c2c2c2" : "#e7e7e7"} strokeWidth={1} />
            <text x={L - 6} y={y(g) + 3} textAnchor="end" fontSize={11} fill="#666666">{g}%</text>
          </g>
        ))}
        {terms.map((t, i) => (
          <text key={t.id} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#666666">{t.short}</text>
        ))}
        {shown.map((s, k) => {
          const pts = s.values.map((v, i) => (v ? { x: x(i), y: y(v.toNumber()), v, i } : null)).filter((p) => p !== null);
          const path = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("");
          return (
            <g key={k}>
              {pts.length > 1 && <path d={path} fill="none" stroke={SERIES[k]} strokeWidth={2} strokeLinejoin="round" />}
              {pts.map((p) => (
                <g key={p.i}>
                  <circle cx={p.x} cy={p.y} r={4} fill={SERIES[k]} stroke="#ffffff" strokeWidth={2}>
                    <title>{`${s.label} (${s.statement}), ${terms[p.i].label}: ${pct(p.v)}`}</title>
                  </circle>
                  {/* a larger invisible hit area for the hover tooltip */}
                  <circle cx={p.x} cy={p.y} r={12} fill="transparent"><title>{`${s.label} (${s.statement}), ${terms[p.i].label}: ${pct(p.v)}`}</title></circle>
                </g>
              ))}
            </g>
          );
        })}
        {shown.length <= 4 && ends.map((e) => <text key={e.k} x={e.x + 8} y={e.y} fontSize={11} fill="#191919">{label(shown[e.k].label)}</text>)}
      </svg>
      {shown.length > 1 && (
        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-neutral-600">
          {shown.map((s, k) => (
            <li key={k} className="flex items-center gap-1" title={s.statement}>
              <span className="inline-block h-0.5 w-3" style={{ background: SERIES[k] }} />
              {label(s.label)}
            </li>
          ))}
        </ul>
      )}
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-neutral-500">Table</summary>
        <table className="mt-1 w-full tabular-nums">
          <thead>
            <tr className="text-neutral-500"><th className="text-left font-medium">PI</th>{terms.map((t) => <th key={t.id} className="text-right font-medium">{t.short}</th>)}</tr>
          </thead>
          <tbody>
            {series.map((s, k) => (
              <tr key={k}><td className="pr-2" title={s.statement}>{s.label}</td>{s.values.map((v, i) => <td key={i} className="text-right">{v ? pct(v) : "—"}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
