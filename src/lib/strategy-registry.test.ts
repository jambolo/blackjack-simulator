import { describe, it, expect } from 'vitest';
import H17_DAS_LS from '@/assets/strategies/H17_DAS_LS.json';
import H17_DAS_NS from '@/assets/strategies/H17_DAS_NS.json';
import S17_DAS_LS from '@/assets/strategies/S17_DAS_LS.json';
import S17_DAS_NS from '@/assets/strategies/S17_DAS_NS.json';
import { getStrategyData, validateStrategyFile, StrategyFile } from './strategy-registry';
import { resolveAction, StrategyManager, StrategyAction } from './strategy-loader';
import { DEFAULT_RULES } from './types';

const copy = (): StrategyFile => JSON.parse(JSON.stringify(H17_DAS_LS)) as StrategyFile;

describe('validateStrategyFile', () => {
  it('accepts all four charts', () => {
    for (const chart of [H17_DAS_LS, H17_DAS_NS, S17_DAS_LS, S17_DAS_NS]) {
      expect(() => validateStrategyFile(chart as StrategyFile, 'chart')).not.toThrow();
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
});
