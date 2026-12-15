import { describe, it, expect } from 'vitest';
import { calculateBetSize, summarizeBettingReturns } from './betting';
import type { TrueCountStats } from './types';

function bin(hands: number, totalReturns: number): TrueCountStats {
  return {
    hands,
    wins: 0,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    netWinnings: 0,
    winRate: 0,
    betAmount: 0,
    totalReturns,
  };
}

describe('calculateBetSize', () => {
  it('maps true counts to bet sizes', () => {
    const inputs = [-10, -3, -2, -1, 0, 1, 2, 3, 4, 5, 8, 9, 20];
    const expected = [0, 0, 0.5, 0.5, 0.5, 1, 2, 3, 4, 8, 8, 8, 8];
    expect(inputs.map((tc) => calculateBetSize(tc))).toEqual(expected);
  });
});

describe('summarizeBettingReturns', () => {
  it('groups tails and totals all bins', () => {
    const stats: Record<number, TrueCountStats> = {
      [-5]: bin(10, -4),
      [-3]: bin(20, 3),
      0: bin(30, 7),
      2: bin(40, 11),
      9: bin(50, 13),
      12: bin(60, 17),
    };
    const s = summarizeBettingReturns(stats);
    expect(s.columns.map((c) => c.label)).toEqual(['≤ -3', '0', '2', '≥ 9']);
    expect(s.columns.map((c) => c.betAmount)).toEqual([0, 0.5, 2, 8]);
    expect(s.columns[0].hands).toBe(30);
    expect(s.columns[0].totalReturns).toBe(-1);
    expect(s.columns[3].hands).toBe(110);
    expect(s.columns[3].totalReturns).toBe(30);
    expect(s.totalReturns).toBe(47);
    expect(s.totalRounds).toBe(210);
    expect(s.avgReturnPerRound).toBeCloseTo(47 / 210);
  });

  it('handles empty and undefined', () => {
    for (const input of [{}, undefined]) {
      const s = summarizeBettingReturns(input);
      expect(s.columns).toEqual([]);
      expect(s.totalReturns).toBe(0);
      expect(s.totalRounds).toBe(0);
      expect(s.avgReturnPerRound).toBe(0);
    }
  });
});
