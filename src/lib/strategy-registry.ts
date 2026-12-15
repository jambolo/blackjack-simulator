// Import strategy files as modules for build-time inclusion  
import { BlackjackRules, DEFAULT_RULES, PEEK_STYLES, PeekStyle } from './types';
import type { BasicStrategyData, StrategyAction } from './strategy-loader';

import A1_H17_DAS_LS from '@/assets/strategies/1D_H17_DAS_LS-american.json';
import A1_H17_DAS_NS from '@/assets/strategies/1D_H17_DAS_NS-american.json';
import A1_H17_NDAS_LS from '@/assets/strategies/1D_H17_NDAS_LS-american.json';
import A1_H17_NDAS_NS from '@/assets/strategies/1D_H17_NDAS_NS-american.json';
import A1_S17_DAS_LS from '@/assets/strategies/1D_S17_DAS_LS-american.json';
import A1_S17_DAS_NS from '@/assets/strategies/1D_S17_DAS_NS-american.json';
import A1_S17_NDAS_LS from '@/assets/strategies/1D_S17_NDAS_LS-american.json';
import A1_S17_NDAS_NS from '@/assets/strategies/1D_S17_NDAS_NS-american.json';
import A2_H17_DAS_LS from '@/assets/strategies/2D_H17_DAS_LS-american.json';
import A2_H17_DAS_NS from '@/assets/strategies/2D_H17_DAS_NS-american.json';
import A2_H17_NDAS_LS from '@/assets/strategies/2D_H17_NDAS_LS-american.json';
import A2_H17_NDAS_NS from '@/assets/strategies/2D_H17_NDAS_NS-american.json';
import A2_S17_DAS_LS from '@/assets/strategies/2D_S17_DAS_LS-american.json';
import A2_S17_DAS_NS from '@/assets/strategies/2D_S17_DAS_NS-american.json';
import A2_S17_NDAS_LS from '@/assets/strategies/2D_S17_NDAS_LS-american.json';
import A2_S17_NDAS_NS from '@/assets/strategies/2D_S17_NDAS_NS-american.json';
import A6_H17_DAS_LS from '@/assets/strategies/6D_H17_DAS_LS-american.json';
import A6_H17_DAS_NS from '@/assets/strategies/6D_H17_DAS_NS-american.json';
import A6_H17_NDAS_LS from '@/assets/strategies/6D_H17_NDAS_LS-american.json';
import A6_H17_NDAS_NS from '@/assets/strategies/6D_H17_NDAS_NS-american.json';
import A6_S17_DAS_LS from '@/assets/strategies/6D_S17_DAS_LS-american.json';
import A6_S17_DAS_NS from '@/assets/strategies/6D_S17_DAS_NS-american.json';
import A6_S17_NDAS_LS from '@/assets/strategies/6D_S17_NDAS_LS-american.json';
import A6_S17_NDAS_NS from '@/assets/strategies/6D_S17_NDAS_NS-american.json';
import E1_H17_DAS_LS from '@/assets/strategies/1D_H17_DAS_LS_ENHC.json';
import E1_H17_DAS_NS from '@/assets/strategies/1D_H17_DAS_NS_ENHC.json';
import E1_H17_NDAS_LS from '@/assets/strategies/1D_H17_NDAS_LS_ENHC.json';
import E1_H17_NDAS_NS from '@/assets/strategies/1D_H17_NDAS_NS_ENHC.json';
import E1_S17_DAS_LS from '@/assets/strategies/1D_S17_DAS_LS_ENHC.json';
import E1_S17_DAS_NS from '@/assets/strategies/1D_S17_DAS_NS_ENHC.json';
import E1_S17_NDAS_LS from '@/assets/strategies/1D_S17_NDAS_LS_ENHC.json';
import E1_S17_NDAS_NS from '@/assets/strategies/1D_S17_NDAS_NS_ENHC.json';
import E2_H17_DAS_LS from '@/assets/strategies/2D_H17_DAS_LS_ENHC.json';
import E2_H17_DAS_NS from '@/assets/strategies/2D_H17_DAS_NS_ENHC.json';
import E2_H17_NDAS_LS from '@/assets/strategies/2D_H17_NDAS_LS_ENHC.json';
import E2_H17_NDAS_NS from '@/assets/strategies/2D_H17_NDAS_NS_ENHC.json';
import E2_S17_DAS_LS from '@/assets/strategies/2D_S17_DAS_LS_ENHC.json';
import E2_S17_DAS_NS from '@/assets/strategies/2D_S17_DAS_NS_ENHC.json';
import E2_S17_NDAS_LS from '@/assets/strategies/2D_S17_NDAS_LS_ENHC.json';
import E2_S17_NDAS_NS from '@/assets/strategies/2D_S17_NDAS_NS_ENHC.json';
import E6_H17_DAS_LS from '@/assets/strategies/6D_H17_DAS_LS_ENHC.json';
import E6_H17_DAS_NS from '@/assets/strategies/6D_H17_DAS_NS_ENHC.json';
import E6_H17_NDAS_LS from '@/assets/strategies/6D_H17_NDAS_LS_ENHC.json';
import E6_H17_NDAS_NS from '@/assets/strategies/6D_H17_NDAS_NS_ENHC.json';
import E6_S17_DAS_LS from '@/assets/strategies/6D_S17_DAS_LS_ENHC.json';
import E6_S17_DAS_NS from '@/assets/strategies/6D_S17_DAS_NS_ENHC.json';
import E6_S17_NDAS_LS from '@/assets/strategies/6D_S17_NDAS_LS_ENHC.json';
import E6_S17_NDAS_NS from '@/assets/strategies/6D_S17_NDAS_NS_ENHC.json';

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

export interface StrategyChart {
  file: string;
  meta: StrategyFile['meta'];
  data: BasicStrategyData;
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

function describe(
  decks: string,
  dealerStands17: boolean,
  das: boolean,
  surrender: boolean,
  european: boolean,
): string {
  return `${decks}, ${dealerStands17 ? 'S17' : 'H17'}, ${das ? 'DAS' : 'NDAS'}, ${surrender ? 'LS' : 'NS'}${european ? ', ENHC' : ''}`;
}

const PEEK_STYLE_META: Record<PeekStyle, string> = { american: 'American', european: 'European' };

function metaSummary(meta: StrategyFile['meta']): string {
  const [lo, hi] = meta.decks;
  let decks: string;
  if (lo === 1 && hi === 1) decks = '1 deck';
  else if (lo === hi) decks = `${lo} decks`;
  else decks = `${lo}-${hi} decks`;
  return describe(
    decks,
    meta.dealer_stands_on_soft_17,
    meta.double_after_split_allowed,
    meta.surrender_allowed,
    meta.peek_style === PEEK_STYLE_META.european,
  );
}

function rulesSummary(rules: BlackjackRules): string {
  return describe(
    `${rules.deckCount} ${rules.deckCount === 1 ? 'deck' : 'decks'}`,
    !rules.dealerHitsSoft17,
    rules.doubleAfterSplit,
    rules.lateSurrender,
    rules.peekStyle === 'european',
  );
}

/**
 * Converts a strategy file to our internal format (codes kept verbatim)
 */
function convertStrategyFile(strategyFile: StrategyFile, label: string): BasicStrategyData {
  validateStrategyFile(strategyFile, label);
  const { meta, actions } = strategyFile;
  const summary = metaSummary(meta);

  return {
    name: `Basic Strategy - ${summary}`,
    summary,
    hardTotals: { '4': hitRow(), ...copyRows(actions.hard) },
    softTotals: { '12': hitRow(), ...copyRows(actions.soft) },
    pairs: copyRows(actions.pair),
  };
}

function chart(file: string, json: unknown): StrategyChart {
  const sf = json as StrategyFile;
  return { file, meta: sf.meta, data: convertStrategyFile(sf, file) };
}

export const STRATEGY_CHARTS: readonly StrategyChart[] = [
  chart('1D_H17_DAS_LS-american', A1_H17_DAS_LS),
  chart('1D_H17_DAS_NS-american', A1_H17_DAS_NS),
  chart('1D_H17_NDAS_LS-american', A1_H17_NDAS_LS),
  chart('1D_H17_NDAS_NS-american', A1_H17_NDAS_NS),
  chart('1D_S17_DAS_LS-american', A1_S17_DAS_LS),
  chart('1D_S17_DAS_NS-american', A1_S17_DAS_NS),
  chart('1D_S17_NDAS_LS-american', A1_S17_NDAS_LS),
  chart('1D_S17_NDAS_NS-american', A1_S17_NDAS_NS),
  chart('2D_H17_DAS_LS-american', A2_H17_DAS_LS),
  chart('2D_H17_DAS_NS-american', A2_H17_DAS_NS),
  chart('2D_H17_NDAS_LS-american', A2_H17_NDAS_LS),
  chart('2D_H17_NDAS_NS-american', A2_H17_NDAS_NS),
  chart('2D_S17_DAS_LS-american', A2_S17_DAS_LS),
  chart('2D_S17_DAS_NS-american', A2_S17_DAS_NS),
  chart('2D_S17_NDAS_LS-american', A2_S17_NDAS_LS),
  chart('2D_S17_NDAS_NS-american', A2_S17_NDAS_NS),
  chart('6D_H17_DAS_LS-american', A6_H17_DAS_LS),
  chart('6D_H17_DAS_NS-american', A6_H17_DAS_NS),
  chart('6D_H17_NDAS_LS-american', A6_H17_NDAS_LS),
  chart('6D_H17_NDAS_NS-american', A6_H17_NDAS_NS),
  chart('6D_S17_DAS_LS-american', A6_S17_DAS_LS),
  chart('6D_S17_DAS_NS-american', A6_S17_DAS_NS),
  chart('6D_S17_NDAS_LS-american', A6_S17_NDAS_LS),
  chart('6D_S17_NDAS_NS-american', A6_S17_NDAS_NS),
  chart('1D_H17_DAS_LS_ENHC', E1_H17_DAS_LS),
  chart('1D_H17_DAS_NS_ENHC', E1_H17_DAS_NS),
  chart('1D_H17_NDAS_LS_ENHC', E1_H17_NDAS_LS),
  chart('1D_H17_NDAS_NS_ENHC', E1_H17_NDAS_NS),
  chart('1D_S17_DAS_LS_ENHC', E1_S17_DAS_LS),
  chart('1D_S17_DAS_NS_ENHC', E1_S17_DAS_NS),
  chart('1D_S17_NDAS_LS_ENHC', E1_S17_NDAS_LS),
  chart('1D_S17_NDAS_NS_ENHC', E1_S17_NDAS_NS),
  chart('2D_H17_DAS_LS_ENHC', E2_H17_DAS_LS),
  chart('2D_H17_DAS_NS_ENHC', E2_H17_DAS_NS),
  chart('2D_H17_NDAS_LS_ENHC', E2_H17_NDAS_LS),
  chart('2D_H17_NDAS_NS_ENHC', E2_H17_NDAS_NS),
  chart('2D_S17_DAS_LS_ENHC', E2_S17_DAS_LS),
  chart('2D_S17_DAS_NS_ENHC', E2_S17_DAS_NS),
  chart('2D_S17_NDAS_LS_ENHC', E2_S17_NDAS_LS),
  chart('2D_S17_NDAS_NS_ENHC', E2_S17_NDAS_NS),
  chart('6D_H17_DAS_LS_ENHC', E6_H17_DAS_LS),
  chart('6D_H17_DAS_NS_ENHC', E6_H17_DAS_NS),
  chart('6D_H17_NDAS_LS_ENHC', E6_H17_NDAS_LS),
  chart('6D_H17_NDAS_NS_ENHC', E6_H17_NDAS_NS),
  chart('6D_S17_DAS_LS_ENHC', E6_S17_DAS_LS),
  chart('6D_S17_DAS_NS_ENHC', E6_S17_DAS_NS),
  chart('6D_S17_NDAS_LS_ENHC', E6_S17_NDAS_LS),
  chart('6D_S17_NDAS_NS_ENHC', E6_S17_NDAS_NS),
];

/**
 * Selects the single chart matching the rules. Throws on zero or multiple matches.
 */
export function selectChart(rules: BlackjackRules): StrategyChart {
  const matches = STRATEGY_CHARTS.filter(
    (c) =>
      c.meta.peek_style === PEEK_STYLE_META[rules.peekStyle] &&
      c.meta.decks[0] <= rules.deckCount &&
      rules.deckCount <= c.meta.decks[1] &&
      c.meta.dealer_stands_on_soft_17 === !rules.dealerHitsSoft17 &&
      c.meta.double_after_split_allowed === rules.doubleAfterSplit &&
      c.meta.surrender_allowed === rules.lateSurrender,
  );
  if (matches.length === 0) {
    throw new Error(`No strategy chart for ${rulesSummary(rules)}`);
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple strategy charts for ${rulesSummary(rules)}: ${matches.map((m) => m.file).join(', ')}`,
    );
  }
  return matches[0];
}

export function strategyCacheKey(rules: BlackjackRules): string {
  return `${rules.deckCount}d-${rules.dealerHitsSoft17 ? 'h17' : 's17'}-${rules.doubleAfterSplit ? 'das' : 'ndas'}-${rules.lateSurrender ? 'ls' : 'ns'}-${rules.peekStyle}`;
}

export const UI_RULE_COMBINATIONS: readonly BlackjackRules[] = PEEK_STYLES.flatMap((peekStyle) =>
  ([1, 2, 6] as const).flatMap((deckCount) =>
    [true, false].flatMap((dealerHitsSoft17) =>
      [true, false].flatMap((doubleAfterSplit) =>
        [true, false].map((lateSurrender) => ({
          ...DEFAULT_RULES,
          peekStyle,
          deckCount,
          dealerHitsSoft17,
          doubleAfterSplit,
          lateSurrender,
        })),
      ),
    ),
  ),
);

// Fail at import time if any UI rule combination has no chart or an ambiguous one.
for (const rules of UI_RULE_COMBINATIONS) selectChart(rules);

/**
 * Gets strategy data from the registry based on rules
 */
export function getStrategyData(rules: BlackjackRules): BasicStrategyData {
  return selectChart(rules).data;
}
