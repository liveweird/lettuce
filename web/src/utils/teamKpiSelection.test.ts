import { describe, expect, test } from "vitest";
import { CATEGORY_PALETTE } from "./chartColors";
import { formatKpiIds, MAX_SELECTED_KPIS, parseKpiIds } from "./teamKpiSelection";

describe("parseKpiIds", () => {
  test("reads comma-separated positive integers in order", () => {
    expect(parseKpiIds("12,15,19")).toEqual([12, 15, 19]);
  });

  test("ignores junk, zero, negatives, decimals and leading zeros instead of failing", () => {
    expect(parseKpiIds("12,abc,,0,-3,1.5,007,15, 4,x9")).toEqual([12, 15]);
  });

  test("a missing or empty value is no selection", () => {
    expect(parseKpiIds(null)).toEqual([]);
    expect(parseKpiIds("")).toEqual([]);
  });

  test("drops duplicates, keeping the first-seen order", () => {
    expect(parseKpiIds("5,3,5,9,3")).toEqual([5, 3, 9]);
  });

  test("cuts silently to the cap, which is the palette length", () => {
    expect(MAX_SELECTED_KPIS).toBe(CATEGORY_PALETTE.length);
    expect(parseKpiIds("1,2,3,4,5,6,7,8,9")).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseKpiIds("1,2,3", 2)).toEqual([1, 2]);
  });

  test("a token wider than ten digits is junk", () => {
    expect(parseKpiIds("12345678901,7")).toEqual([7]);
  });

  test("ids are unsigned 32-bit: the largest is kept, a ten-digit token above it is junk", () => {
    expect(parseKpiIds("4294967295,4294967296,9999999999,7")).toEqual([4294967295, 7]);
  });
});

describe("formatKpiIds", () => {
  test("is the inverse of parse", () => {
    expect(formatKpiIds([4, 2, 9])).toBe("4,2,9");
    expect(parseKpiIds(formatKpiIds([4, 2, 9]))).toEqual([4, 2, 9]);
  });
});
