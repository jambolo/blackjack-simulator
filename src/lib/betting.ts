import type { TrueCountStats } from './types';

export function calculateBetSize(trueCount: number): number {
  if (trueCount <= -3) return 0;
  if (trueCount <= 0) return 0.5;
  if (trueCount <= 4) return trueCount;
  return 8;
}

export interface BettingColumn {
  label: string;
  betAmount: number;
  hands: number;
  totalReturns: number;
}

export interface BettingSummary {
  columns: BettingColumn[];
  totalReturns: number;
  totalRounds: number;
  avgReturnPerRound: number;
}

export function summarizeBettingReturns(
  trueCountStats: Record<number, TrueCountStats> | undefined
): BettingSummary {
  const stats = trueCountStats ?? {};
  const entries = Object.keys(stats)
    .map((key) => ({ tc: Number(key), bin: stats[Number(key)] }))
    .sort((a, b) => a.tc - b.tc);

  let totalReturns = 0;
  let totalRounds = 0;
  const low: BettingColumn = { label: '≤ -3', betAmount: calculateBetSize(-3), hands: 0, totalReturns: 0 };
  const high: BettingColumn = { label: '≥ 9', betAmount: calculateBetSize(9), hands: 0, totalReturns: 0 };
  let hasLow = false;
  let hasHigh = false;
  const middle: BettingColumn[] = [];

  for (const { tc, bin } of entries) {
    totalReturns += bin.totalReturns;
    totalRounds += bin.hands;
    if (tc <= -3) {
      hasLow = true;
      low.hands += bin.hands;
      low.totalReturns += bin.totalReturns;
    } else if (tc >= 9) {
      hasHigh = true;
      high.hands += bin.hands;
      high.totalReturns += bin.totalReturns;
    } else {
      middle.push({
        label: String(tc),
        betAmount: calculateBetSize(tc),
        hands: bin.hands,
        totalReturns: bin.totalReturns,
      });
    }
  }

  const columns = [...(hasLow ? [low] : []), ...middle, ...(hasHigh ? [high] : [])];
  return {
    columns,
    totalReturns,
    totalRounds,
    avgReturnPerRound: totalRounds > 0 ? totalReturns / totalRounds : 0,
  };
}
