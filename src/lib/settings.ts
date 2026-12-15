import {
  BlackjackRules,
  SimulationConfig,
  DEFAULT_RULES,
  DEFAULT_SIMULATION_CONFIG,
  VALID_PENETRATIONS,
  PEEK_STYLES,
} from "@/lib/types";

export const RULES_STORAGE_KEY = "blackjack-rules";
export const SIMULATION_CONFIG_STORAGE_KEY = "simulation-config";
export const MIN_SHOE_COUNT = 1;
export const MAX_SHOE_COUNT = 100000000;

export interface RunSettings {
  rules: BlackjackRules;
  simulationConfig: SimulationConfig;
}

export function clampShoeCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SIMULATION_CONFIG.shoeCount;
  return Math.min(MAX_SHOE_COUNT, Math.max(MIN_SHOE_COUNT, Math.round(value)));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizeRules(value: unknown): BlackjackRules {
  if (!isPlainObject(value)) return { ...DEFAULT_RULES };
  const defaults = DEFAULT_RULES as unknown as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_RULES)) {
    result[key] =
      typeof value[key] === typeof defaults[key] ? value[key] : defaults[key];
  }
  const deckCount =
    value.deckCount === 1 || value.deckCount === 2 || value.deckCount === 6
      ? value.deckCount
      : DEFAULT_RULES.deckCount;
  const allowed = VALID_PENETRATIONS[deckCount];
  const penetration = allowed.includes(value.penetration as number)
    ? (value.penetration as number)
    : allowed[allowed.length - 1];
  result.peekStyle = PEEK_STYLES.includes(value.peekStyle as BlackjackRules["peekStyle"])
    ? value.peekStyle
    : DEFAULT_RULES.peekStyle;
  result.deckCount = deckCount;
  result.penetration = penetration;
  return result as unknown as BlackjackRules;
}

export function sanitizeSimulationConfig(value: unknown): SimulationConfig {
  if (!isPlainObject(value)) return { ...DEFAULT_SIMULATION_CONFIG };
  return {
    shoeCount:
      typeof value.shoeCount === "number"
        ? clampShoeCount(value.shoeCount)
        : DEFAULT_SIMULATION_CONFIG.shoeCount,
  };
}
