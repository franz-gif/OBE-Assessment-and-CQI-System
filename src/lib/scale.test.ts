import { describe, expect, it } from "vitest";
import { formatFraction, parseFraction, parseRating, sumsToOne } from "./scale";

describe("ratings", () => {
  it("accepts 1-6 with up to two decimals and blank as not rated", () => {
    expect(parseRating("4")).toEqual({ value: 4 });
    expect(parseRating(" 4.5 ")).toEqual({ value: 4.5 });
    expect(parseRating("4,5")).toEqual({ value: 4.5 });
    expect(parseRating("5.0")).toEqual({ value: 5 });
    expect(parseRating("4.65")).toEqual({ value: 4.65 });
    expect(parseRating("")).toEqual({ value: null });
  });
  it("refuses values outside 1-6, three decimals and text", () => {
    for (const s of ["0", "7", "6.5", "4.255", "-4", "A", "4a", "1e1"]) expect(parseRating(s)).toHaveProperty("error");
  });
});

describe("weights", () => {
  it("parses decimals, percentages and exact fractions", () => {
    expect(parseFraction("0.25")).toBe(0.25);
    expect(parseFraction(".5")).toBe(0.5);
    expect(parseFraction("25%")).toBe(0.25);
    expect(parseFraction("1/3")).toBe(1 / 3);
    expect(parseFraction(" 2 / 3 ")).toBe(2 / 3);
    expect(parseFraction("1")).toBe(1);
  });
  it("refuses empty, zero, negative, above 1 and junk", () => {
    for (const s of ["", "0", "-0.5", "1.5", "2/1", "abc", "1/0", "0.5.5"]) expect(parseFraction(s)).toBeNull();
  });
  it("formats so the value can be typed back exactly", () => {
    for (const v of [0.25, 0.5, 1, 1 / 3, 2 / 3, 1 / 6, 0.125, 1 / 7]) expect(parseFraction(formatFraction(v))).toBe(v);
    expect(formatFraction(1 / 3)).toBe("1/3");
    expect(formatFraction(0.25)).toBe("0.25");
  });
  it("checks sums with exact thirds", () => {
    expect(sumsToOne([1 / 3, 1 / 3, 1 / 3])).toBe(true);
    expect(sumsToOne([0.33, 0.33, 0.33])).toBe(false);
  });
});
