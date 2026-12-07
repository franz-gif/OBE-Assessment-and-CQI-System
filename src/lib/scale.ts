// Rating scale of the reference reports (MASTER_PROMPT Section 7).
export const SCALE_LABELS = ["Very Poor", "Poor", "Unsatisfactory", "Satisfactory", "Good", "Excellent"] as const;
export const SCALE_MAX = 6;
export const SATISFACTORY = 4;
// The reference reports contain ratings like 4.3 and 4.65, so up to two decimals are allowed. 0 = whole numbers only.
export const RATING_DECIMALS: number = 2;

/** A typed or imported rating: "" is "not rated" (null); otherwise 1-6 with at most RATING_DECIMALS decimals. */
export function parseRating(raw: string): { value: number | null } | { error: string } {
  const s = raw.trim().replace(",", ".");
  if (s === "") return { value: null };
  const v = Number(s);
  const decimals = s.includes(".") ? s.split(".")[1].replace(/0+$/, "").length : 0;
  if (!/^\d+(\.\d+)?$/.test(s) || v < 1 || v > SCALE_MAX || decimals > RATING_DECIMALS)
    return { error: `"${raw.trim()}" is not a rating from 1 to ${SCALE_MAX}${RATING_DECIMALS ? ` (at most ${RATING_DECIMALS} decimal${RATING_DECIMALS === 1 ? "" : "s"})` : ""}.` };
  return { value: v };
}

/**
 * Reads a weight or level of importance: "0.25", "25%", or a fraction such as "1/3". Fractions stay exact,
 * because the references compute with 1/3 while printing 0.33 (0.33 would turn 100.00% into 99.00%).
 */
export function parseFraction(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  let v: number;
  const f = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s);
  if (f) v = Number(f[1]) / Number(f[2]);
  else if (/^\d+(?:\.\d+)?\s*%$/.test(s)) v = Number(s.replace("%", "")) / 100;
  else if (/^\d*\.?\d+$/.test(s)) v = Number(s);
  else return null;
  return Number.isFinite(v) && v > 0 && v <= 1 ? v : null;
}

/** Shows a stored weight the way it can be typed back: "0.25", or "1/3" when no short decimal is exact. */
export function formatFraction(v: number): string {
  const d = Math.round(v * 1e4) / 1e4;
  if (Math.abs(d - v) < 1e-12) return String(d);
  for (let den = 2; den <= 24; den++) {
    const num = Math.round(v * den);
    if (Math.abs(num / den - v) < 1e-12) return `${num}/${den}`;
  }
  return String(v);
}

/** True when the values add up to 1 (allowing for floating point). */
export const sumsToOne = (values: number[]) => Math.abs(values.reduce((a, b) => a + b, 0) - 1) < 1e-9;
