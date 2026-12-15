// Import strategy files as modules for build-time inclusion  
import { BlackjackRules } from './types';
import type { BasicStrategyData, StrategyAction } from './strategy-loader';

// Import the new strategy files
import H17_DAS_LS from '@/assets/strategies/H17_DAS_LS.json';
import H17_DAS_NS from '@/assets/strategies/H17_DAS_NS.json';
import S17_DAS_LS from '@/assets/strategies/S17_DAS_LS.json';
import S17_DAS_NS from '@/assets/strategies/S17_DAS_NS.json';

// Strategy file format from the JSON files
export interface StrategyFile {
  meta: {
    decks: number[];
    peek_style: string;
    dealer_stands_on_soft_17: boolean;
    double_after_split_allowed: boolean;
    surrender_allowed: boolean;
    surrender_type?: string;
  };
  dealer_upcards: string[];
  actions: {
    hard: Record<string, Record<string, string>>;
    soft: Record<string, Record<string, string>>;
    pair: Record<string, Record<string, string>>;
  };
  legend: Record<string, string>;
}

// Simplified strategy data structure (type-safe)
interface StrategyLookup {
  [key: string]: BasicStrategyData;
}

const UPCARDS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];
const HARD_CODES = ['H', 'S', 'Dh', 'Ds', 'Rh', 'Rs'];
const PAIR_CODES = ['H', 'S', 'P', 'Dh', 'Ds', 'Rh', 'Rs', 'Rp'];

function rangeKeys(from: number, to: number): string[] {
  const keys: string[] = [];
  for (let i = from; i <= to; i++) keys.push(String(i));
  return keys;
}

/**
 * Validates a chart: required rows present, every row has all upcards, codes legal for the section.
 */
export function validateStrategyFile(file: StrategyFile, label: string): void {
  const sections: Array<['hard' | 'soft' | 'pair', string[], string[]]> = [
    ['hard', rangeKeys(5, 21), HARD_CODES],
    ['soft', rangeKeys(13, 21), HARD_CODES],
    ['pair', [...rangeKeys(2, 10), 'A'], PAIR_CODES],
  ];
  for (const [section, required, allowed] of sections) {
    const rows = file.actions[section];
    for (const key of required) {
      if (!rows || !rows[key]) {
        throw new Error(`${label}: ${section} row '${key}' is missing`);
      }
    }
    for (const [key, row] of Object.entries(rows)) {
      for (const upcard of UPCARDS) {
        const code = row[upcard];
        if (code === undefined) {
          throw new Error(`${label}: ${section} row '${key}' lacks upcard '${upcard}'`);
        }
        if (!allowed.includes(code)) {
          throw new Error(`${label}: invalid code '${code}' in ${section} row '${key}' upcard '${upcard}'`);
        }
      }
    }
  }
}

function copyRows(rows: Record<string, Record<string, string>>): Record<string, Record<string, StrategyAction>> {
  const out: Record<string, Record<string, StrategyAction>> = {};
  for (const [key, row] of Object.entries(rows)) {
    out[key] = {};
    for (const [dealer, code] of Object.entries(row)) {
      out[key][dealer] = code as StrategyAction;
    }
  }
  return out;
}

function hitRow(): Record<string, StrategyAction> {
  const row: Record<string, StrategyAction> = {};
  for (const upcard of UPCARDS) row[upcard] = 'H';
  return row;
}

/**
 * Converts a strategy file to our internal format (codes kept verbatim)
 */
function convertStrategyFile(strategyFile: StrategyFile, label: string): BasicStrategyData {
  validateStrategyFile(strategyFile, label);
  const { meta, actions } = strategyFile;
  const dealerRule = meta.dealer_stands_on_soft_17 ? 'S17' : 'H17';
  const surrenderRule = meta.surrender_allowed ? 'LS' : 'NS';

  const name = `Basic Strategy - ${dealerRule}, DAS, ${surrenderRule}`;

  return {
    name,
    hardTotals: { '4': hitRow(), ...copyRows(actions.hard) },
    softTotals: { '12': hitRow(), ...copyRows(actions.soft) },
    pairs: copyRows(actions.pair),
  };
}

/**
 * Strategy registry for fast lookup without network requests
 * Built from the imported strategy files
 */
const STRATEGY_REGISTRY: StrategyLookup = {
  'h17-das-ls': convertStrategyFile(H17_DAS_LS as StrategyFile, 'H17_DAS_LS'),
  'h17-das-ns': convertStrategyFile(H17_DAS_NS as StrategyFile, 'H17_DAS_NS'),
  's17-das-ls': convertStrategyFile(S17_DAS_LS as StrategyFile, 'S17_DAS_LS'),
  's17-das-ns': convertStrategyFile(S17_DAS_NS as StrategyFile, 'S17_DAS_NS'),
};

/**
 * Gets strategy data from the registry based on rules
 */
export function getStrategyData(rules: BlackjackRules): BasicStrategyData {
  // Create strategy key based on rules
  const dealerRule = rules.dealerHitsSoft17 ? 'h17' : 's17';
  const surrenderRule = rules.lateSurrender ? 'ls' : 'ns';
  
  // All strategies assume DAS (Double After Split) since that's what we have
  const key = `${dealerRule}-das-${surrenderRule}`;
  
  const strategy = STRATEGY_REGISTRY[key];
  
  if (!strategy) {
    throw new Error(`Unknown strategy key: ${key}`);
  }

  return strategy;
}

export function getAvailableStrategies(): string[] {
  return Object.keys(STRATEGY_REGISTRY);
}