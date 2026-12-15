import { describe, it, expect } from 'vitest';
import D6_H17_DAS_LS from '@/assets/strategies/6D_H17_DAS_LS-american.json';
import {
  getStrategyData,
  validateStrategyFile,
  StrategyFile,
  STRATEGY_CHARTS,
  UI_RULE_COMBINATIONS,
  selectChart,
} from './strategy-registry';
import { resolveAction, StrategyManager, StrategyAction } from './strategy-loader';
import { DEFAULT_RULES, BlackjackRules } from './types';

const copy = (): StrategyFile => JSON.parse(JSON.stringify(D6_H17_DAS_LS)) as StrategyFile;

describe('validateStrategyFile', () => {
  it('accepts all 48 charts', () => {
    const charts = import.meta.glob('/src/assets/strategies/*.json', { eager: true, import: 'default' });
    const entries = Object.entries(charts);
    expect(entries).toHaveLength(48);
    for (const [path, json] of entries) {
      const base = path.split('/').pop()!.replace(/\.json$/, '');
      expect(() => validateStrategyFile(json as StrategyFile, base)).not.toThrow();
    }
  });

  it('rejects defective charts', () => {
    const missingRow = copy();
    delete missingRow.actions.hard['16'];
    expect(() => validateStrategyFile(missingRow, 'bad-chart')).toThrow(/bad-chart/);

    const missingCell = copy();
    delete missingCell.actions.hard['16']['A'];
    expect(() => validateStrategyFile(missingCell, 'bad-chart')).toThrow(/bad-chart/);

    const badCode = copy();
    badCode.actions.hard['16']['10'] = 'X';
    expect(() => validateStrategyFile(badCode, 'bad-chart')).toThrow(/bad-chart/);

    const pairCode = copy();
    pairCode.actions.hard['16']['10'] = 'P';
    expect(() => validateStrategyFile(pairCode, 'bad-chart')).toThrow(/bad-chart/);
  });
});

describe('getStrategyData', () => {
  it('keeps codes verbatim and has no surrender table', () => {
    const data = getStrategyData({ ...DEFAULT_RULES, lateSurrender: true });
    expect(data.hardTotals['17']['A']).toBe('Rs');
    expect(data.pairs['8']['A']).toBe('Rp');
    expect(data.softTotals['18']['2']).toBe('Ds');
    expect('surrender' in data).toBe(false);
  });
});

describe('strategy registry', () => {
  it('registers every chart on disk', () => {
    const files = Object.keys(import.meta.glob('/src/assets/strategies/*.json'))
      .map((p) => p.split('/').pop()!.replace(/\.json$/, ''))
      .sort();
    expect(files).toHaveLength(48);
    expect(files).toEqual(STRATEGY_CHARTS.map((c) => c.file).sort());
  });

  it('file name agrees with meta for every chart', () => {
    const decks: Record<string, [number, number]> = { '1D': [1, 1], '2D': [2, 2], '6D': [4, 8] };
    for (const c of STRATEGY_CHARTS) {
      const m = /^(1D|2D|6D)_(H17|S17)_(DAS|NDAS)_(LS|NS)(-american|_ENHC)$/.exec(c.file);
      expect(m, c.file).not.toBeNull();
      expect(c.meta.decks).toEqual(decks[m![1]]);
      expect(c.meta.dealer_stands_on_soft_17).toBe(m![2] === 'S17');
      expect(c.meta.double_after_split_allowed).toBe(m![3] === 'DAS');
      expect(c.meta.surrender_allowed).toBe(m![4] === 'LS');
      expect(c.meta.peek_style).toBe(m![5] === '_ENHC' ? 'European' : 'American');
    }
  });

  it('selects exactly one chart for all 48 UI rule combinations', () => {
    expect(UI_RULE_COMBINATIONS).toHaveLength(48);
    const files = new Set<string>();
    for (const rules of UI_RULE_COMBINATIONS) {
      const matches = STRATEGY_CHARTS.filter(
        (c) =>
          c.meta.peek_style === (rules.peekStyle === 'european' ? 'European' : 'American') &&
          c.meta.decks[0] <= rules.deckCount &&
          rules.deckCount <= c.meta.decks[1] &&
          c.meta.dealer_stands_on_soft_17 === !rules.dealerHitsSoft17 &&
          c.meta.double_after_split_allowed === rules.doubleAfterSplit &&
          c.meta.surrender_allowed === rules.lateSurrender,
      );
      expect(matches).toHaveLength(1);
      const chart = selectChart(rules);
      expect(chart).toBe(matches[0]);
      expect(getStrategyData(rules)).toBe(chart.data);
      expect(chart.meta.dealer_stands_on_soft_17).toBe(!rules.dealerHitsSoft17);
      expect(chart.meta.double_after_split_allowed).toBe(rules.doubleAfterSplit);
      expect(chart.meta.surrender_allowed).toBe(rules.lateSurrender);
      expect(chart.meta.decks[0]).toBeLessThanOrEqual(rules.deckCount);
      expect(chart.meta.decks[1]).toBeGreaterThanOrEqual(rules.deckCount);
      files.add(chart.file);
    }
    expect(files.size).toBe(48);
  });

  it('throws on uncovered rules', () => {
    expect(() =>
      selectChart({ ...DEFAULT_RULES, deckCount: 3 } as unknown as BlackjackRules),
    ).toThrow(/No strategy chart for/);
  });

  it('derives exact names from meta', () => {
    expect(getStrategyData({ ...DEFAULT_RULES, deckCount: 1 }).name).toBe(
      'Basic Strategy - 1 deck, H17, DAS, NS',
    );
    const d = getStrategyData({
      ...DEFAULT_RULES,
      deckCount: 2,
      dealerHitsSoft17: false,
      doubleAfterSplit: false,
      lateSurrender: true,
    });
    expect(d.name).toBe('Basic Strategy - 2 decks, S17, NDAS, LS');
    expect(d.summary).toBe('2 decks, S17, NDAS, LS');
    expect(getStrategyData(DEFAULT_RULES).name).toBe('Basic Strategy - 4-8 decks, H17, DAS, NS');
    expect(getStrategyData({ ...DEFAULT_RULES, lateSurrender: true }).name).toBe(
      'Basic Strategy - 4-8 decks, H17, DAS, LS',
    );
  });
});

describe('resolveAction', () => {
  it('resolves every code', () => {
    expect(resolveAction('H', true, true, true)).toBe('hit');
    expect(resolveAction('S', true, true, true)).toBe('stand');
    expect(resolveAction('Dh', true, false, false)).toBe('double');
    expect(resolveAction('Dh', false, false, false)).toBe('hit');
    expect(resolveAction('Ds', true, false, false)).toBe('double');
    expect(resolveAction('Ds', false, false, false)).toBe('stand');
    expect(resolveAction('Rh', false, true, false)).toBe('surrender');
    expect(resolveAction('Rh', false, false, false)).toBe('hit');
    expect(resolveAction('Rs', false, true, false)).toBe('surrender');
    expect(resolveAction('Rs', false, false, false)).toBe('stand');
    expect(resolveAction('P', false, false, true)).toBe('split');
    expect(resolveAction('P', false, false, false)).toBeNull();
    expect(resolveAction('Rp', false, true, true)).toBe('surrender');
    expect(resolveAction('Rp', false, true, false)).toBe('surrender');
    expect(resolveAction('Rp', false, false, true)).toBe('split');
    expect(resolveAction('Rp', false, false, false)).toBeNull();
    const code: StrategyAction = 'H';
    expect(resolveAction(code, false, false, false)).toBe('hit');
  });
});

describe('StrategyManager', () => {
  it('looks up codes and throws on missing cells', () => {
    const s = StrategyManager.getStrategy({ ...DEFAULT_RULES, lateSurrender: true });
    expect(s.getTotalCode(17, false, 11)).toBe('Rs');
    expect(s.getPairCode('8', 11)).toBe('Rp');
    expect(() => s.getTotalCode(25, false, 10)).toThrow();
    expect(() => s.getPairCode('J', 6)).toThrow();
  });

  it('keys the cache on the rules', () => {
    const base = StrategyManager.getStrategy(DEFAULT_RULES);
    expect(StrategyManager.getStrategy({ ...DEFAULT_RULES, deckCount: 1 })).not.toBe(base);
    expect(StrategyManager.getStrategy({ ...DEFAULT_RULES, doubleAfterSplit: false })).not.toBe(base);
    expect(StrategyManager.getStrategy(DEFAULT_RULES)).toBe(base);
  });
});
