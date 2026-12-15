import { describe, expect, it } from "vitest";
import {
  MAX_SHOE_COUNT,
  MIN_SHOE_COUNT,
  RULES_STORAGE_KEY,
  SIMULATION_CONFIG_STORAGE_KEY,
  clampShoeCount,
  sanitizeRules,
  sanitizeSimulationConfig,
} from "@/lib/settings";
import { DEFAULT_RULES } from "@/lib/types";

describe("constants", () => {
  it("has expected values", () => {
    expect(RULES_STORAGE_KEY).toBe("blackjack-rules");
    expect(SIMULATION_CONFIG_STORAGE_KEY).toBe("simulation-config");
    expect(MIN_SHOE_COUNT).toBe(1);
    expect(MAX_SHOE_COUNT).toBe(100000000);
  });
});

describe("clampShoeCount", () => {
  it("clamps and rounds", () => {
    expect(clampShoeCount(0)).toBe(1);
    expect(clampShoeCount(-5)).toBe(1);
    expect(clampShoeCount(2.6)).toBe(3);
    expect(clampShoeCount(0.4)).toBe(1);
    expect(clampShoeCount(200000000)).toBe(100000000);
    expect(clampShoeCount(NaN)).toBe(100000);
    expect(clampShoeCount(Infinity)).toBe(100000);
  });
});

describe("sanitizeRules", () => {
  it("returns defaults for bad input", () => {
    expect(sanitizeRules(null)).toEqual(DEFAULT_RULES);
    expect(sanitizeRules("x")).toEqual(DEFAULT_RULES);
    expect(sanitizeRules([])).toEqual(DEFAULT_RULES);
    expect(sanitizeRules({})).toEqual(DEFAULT_RULES);
  });
  it("fixes penetration for deck count", () => {
    const r = sanitizeRules({ deckCount: 1, penetration: 2 });
    expect(r.deckCount).toBe(1);
    expect(r.penetration).toBe(0.5);
  });
  it("fixes invalid deck count", () => {
    expect(sanitizeRules({ deckCount: 3 }).deckCount).toBe(6);
  });
  it("fixes wrong types", () => {
    expect(sanitizeRules({ lateSurrender: "yes" }).lateSurrender).toBe(false);
  });
  it("drops unknown keys", () => {
    const r = sanitizeRules({ lateSurrender: true, extra: 1 });
    expect(r.lateSurrender).toBe(true);
    expect("extra" in r).toBe(false);
  });
  it("has exact keys and is a new object", () => {
    const r = sanitizeRules({});
    expect(Object.keys(r).sort()).toEqual(Object.keys(DEFAULT_RULES).sort());
    const d = sanitizeRules(DEFAULT_RULES);
    expect(d).not.toBe(DEFAULT_RULES);
    expect(d).toEqual(DEFAULT_RULES);
  });
});

describe("sanitizeSimulationConfig", () => {
  it("sanitizes", () => {
    expect(sanitizeSimulationConfig({})).toEqual({ shoeCount: 100000 });
    expect(sanitizeSimulationConfig({ shoeCount: 0 }).shoeCount).toBe(1);
    expect(sanitizeSimulationConfig({ shoeCount: 5000.4 }).shoeCount).toBe(5000);
    expect(sanitizeSimulationConfig({ shoeCount: "5000" }).shoeCount).toBe(100000);
    expect(sanitizeSimulationConfig({ shoeCount: 1e12 }).shoeCount).toBe(100000000);
    expect(sanitizeSimulationConfig(null)).toEqual({ shoeCount: 100000 });
  });
});
