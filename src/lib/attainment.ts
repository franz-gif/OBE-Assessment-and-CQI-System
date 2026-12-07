// SO attainment computation (MASTER_PROMPT Section 7). Pure functions, no I/O.
// All arithmetic is exact (bigint fractions): the reference reports round half-up on the exact value
// (4.925 -> 4.93, weights shown as 0.33 are 1/3), which floating point gets wrong.

export class Q {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error("division by zero");
    if (d < 0n) [n, d] = [-n, -d];
    const g = gcd(n < 0n ? -n : n, d);
    this.n = n / g;
    this.d = d / g;
  }
  /** A stored number (rating 4.3, weight 0.25, or 1/3 stored as a double) as the exact value it stands for. */
  static of(x: number): Q {
    if (Number.isInteger(x)) return new Q(BigInt(x));
    for (let d = 2; d <= 1000; d++) {
      const n = Math.round(x * d);
      if (Math.abs(n / d - x) < 1e-9) return new Q(BigInt(n), BigInt(d));
    }
    throw new Error(`Cannot read ${x} as an exact value`);
  }
  add(o: Q) { return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  mul(o: Q | number) { const q = typeof o === "number" ? Q.of(o) : o; return new Q(this.n * q.n, this.d * q.d); }
  div(o: Q | number) { const q = typeof o === "number" ? Q.of(o) : o; return new Q(this.n * q.d, this.d * q.n); }
  cmp(o: Q) { const a = this.n * o.d, b = o.n * this.d; return a < b ? -1 : a > b ? 1 : 0; }
  toNumber() { return Number(this.n) / Number(this.d); }
  /** Half-up (away from zero) to `places` decimals, as text: fmt(4.925) = "4.93". */
  fmt(places = 2): string {
    const scale = 10n ** BigInt(places);
    const neg = this.n < 0n;
    const a = (neg ? -this.n : this.n) * scale;
    const r = (2n * a + this.d) / (2n * this.d);
    const s = r.toString().padStart(places + 1, "0");
    return (neg && r ? "-" : "") + (places ? `${s.slice(0, -places)}.${s.slice(-places)}` : s);
  }
}
function gcd(a: bigint, b: bigint): bigint { while (b) [a, b] = [b, a % b]; return a || 1n; }
const sum = (xs: Q[]) => xs.reduce((a, b) => a.add(b), new Q(0n));

export type Scale = { threshold: number; max: number };
export const DEFAULT_SCALE: Scale = { threshold: 4, max: 6 };

/** Display rules of the references: 2 decimals; "98.01%"; X as "0.5"; W as "0.50". */
export const pct = (q: Q | null) => (q ? `${q.fmt(2)}%` : "—");
export const fmt2 = (q: Q | null) => (q ? q.fmt(2) : "—");
export const fmtX = (q: Q) => q.fmt(2).replace(/0+$/, "").replace(/\.$/, "");

export type PiStats = {
  n: number; // students with a rating
  P: number; // rated at or above the threshold
  pct: Q | null; // P / n x 100
  mean: Q | null;
  meanPct: Q | null; // mean / max x 100
  unsat: number; // below the threshold
  /**
   * Rated "at the threshold": threshold <= x < threshold + 0.5, i.e. ratings that round to 4. The 2nd Sem SO 6
   * reference counts 4.3 here; for whole-number ratings this is exactly 4.
   */
  atThreshold: number;
  atThresholdPct: Q | null;
};

export function piStats(values: (number | null)[], scale: Scale = DEFAULT_SCALE): PiStats {
  const v = values.filter((x): x is number => x !== null).map(Q.of);
  const n = v.length;
  const t = Q.of(scale.threshold), tHalf = t.add(new Q(1n, 2n));
  const P = v.filter((x) => x.cmp(t) >= 0).length;
  const at = v.filter((x) => x.cmp(t) >= 0 && x.cmp(tHalf) < 0).length;
  const mean = n ? sum(v).div(n) : null;
  return {
    n,
    P,
    pct: n ? new Q(BigInt(P * 100), BigInt(n)) : null,
    mean,
    meanPct: mean ? mean.mul(100).div(scale.max) : null,
    unsat: n - P,
    atThreshold: at,
    atThresholdPct: n ? new Q(BigInt(at * 100), BigInt(n)) : null,
  };
}

export type SourceInput = {
  label: string;
  X: number; // level of importance
  weights: number[]; // W per PI
  classSize: number; // N: students enrolled in the included sections
  ratings: (number | null)[][]; // per student, per PI; null = not rated
};

export type SourceResult = {
  label: string;
  N: number;
  n: number; // students with at least one rating
  X: Q;
  W: Q[];
  pis: PiStats[];
  nX: Q; // virtual class size
  sumWP: Q; // Σ_j W_ij · P_ij
  xSumWP: Q; // X_i · Σ_j W_ij · P_ij (the Solution's per-source term)
  attainment: Q | null; // Σ_j W_ij · P_ij / n_ij x 100
  meanPct: Q | null; // Σ_j W_ij · mean%_ij
  notRated: number; // students with no rating at all (dropped, INC, absent)
};

export function sourceResult(s: SourceInput, scale: Scale = DEFAULT_SCALE): SourceResult {
  const X = Q.of(s.X);
  const W = s.weights.map(Q.of);
  const pis = W.map((_, j) => piStats(s.ratings.map((r) => r[j] ?? null), scale));
  const n = s.ratings.filter((r) => r.some((x) => x !== null && x !== undefined)).length;
  const sumWP = sum(W.map((w, j) => w.mul(pis[j].P)));
  const rated = pis.every((p) => p.n > 0);
  return {
    label: s.label,
    N: s.classSize,
    n,
    X,
    W,
    pis,
    nX: X.mul(n),
    sumWP,
    xSumWP: X.mul(sumWP),
    attainment: rated ? sum(W.map((w, j) => w.mul(pis[j].pct!))) : null,
    meanPct: rated ? sum(W.map((w, j) => w.mul(pis[j].meanPct!))) : null,
    notRated: s.ratings.length - n,
  };
}

export type SoResult = {
  sources: SourceResult[];
  numerator: Q; // Σ X_i Σ W_ij P_ij
  denominator: Q; // Σ X_i n_i
  doa: Q | null; // Degree of Attainment, %
  combinedMeanPct: Q | null; // Σ n_i X_i · mean%_i / Σ n_i X_i
  combinedMean: Q | null; // the same out of the scale maximum
  target: Q;
  expectedMean: Q;
  attained: boolean | null;
  belowExpected: string[]; // sources whose mean rating is below the expected level: CQI even when attained
  solution: string[];
};

export function soResult(
  inputs: SourceInput[],
  opts: { targetPct: number; expectedMeanPct: number },
  scale: Scale = DEFAULT_SCALE,
): SoResult {
  const sources = inputs.map((s) => sourceResult(s, scale));
  const numerator = sum(sources.map((s) => s.xSumWP));
  const denominator = sum(sources.map((s) => s.nX));
  const ok = denominator.n !== 0n;
  const doa = ok ? numerator.div(denominator).mul(100) : null;
  const meansKnown = ok && sources.every((s) => s.meanPct || s.n === 0);
  const combinedMeanPct = meansKnown ? sum(sources.filter((s) => s.meanPct).map((s) => s.nX.mul(s.meanPct!))).div(denominator) : null;
  const target = Q.of(opts.targetPct), expectedMean = Q.of(opts.expectedMeanPct);
  return {
    sources,
    numerator,
    denominator,
    doa,
    combinedMeanPct,
    combinedMean: combinedMeanPct ? combinedMeanPct.mul(scale.max).div(100) : null,
    target,
    expectedMean,
    attained: doa ? doa.cmp(target) >= 0 : null,
    belowExpected: sources.filter((s) => s.meanPct && s.meanPct.cmp(expectedMean) < 0).map((s) => s.label),
    solution: doa ? solutionLines(sources, numerator, denominator, doa) : [],
  };
}

/** The worked "Solution", with the numbers substituted exactly as the reference reports print it. */
function solutionLines(sources: SourceResult[], num: Q, den: Q, doa: Q): string[] {
  const terms = sources.map((s) => `${fmtX(s.X)}{ ${s.W.map((w, j) => `${w.fmt(2)}(${s.pis[j].P})`).join(" + ")} }`);
  const dens = sources.map((s) => `${fmtX(s.X)}(${s.n})`);
  return [
    "Degree of Attainment = [ Σ Xᵢ ( Σ Wᵢⱼ · Pᵢⱼ ) ] ÷ [ Σ Xᵢ · nᵢ ] × 100",
    `Degree of Attainment = [ ${terms.join(" + ")} ] ÷ [ ${dens.join(" + ")} ] × 100`,
    `= ( ${sources.map((s) => s.xSumWP.fmt(2)).join(" + ")} ) ÷ ${den.fmt(2)} × 100`,
    `= ${num.fmt(2)} ÷ ${den.fmt(2)} × 100 = ${doa.fmt(2)}%`,
  ];
}
