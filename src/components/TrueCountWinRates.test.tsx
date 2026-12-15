import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import type { TrueCountStats } from '@/lib/types';
import { TrueCountWinRates } from './TrueCountWinRates';

afterEach(() => cleanup());

function makeStats(hands: number, netWinnings: number): TrueCountStats {
  return {
    hands,
    wins: 0,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    netWinnings,
    winRate: 0,
    betAmount: 0,
    totalReturns: 0,
  };
}

function renderIt(stats: Record<number, TrueCountStats>) {
  return render(
    <ThemeProvider theme={appTheme}>
      <TrueCountWinRates trueCountStats={stats} />
    </ThemeProvider>,
  );
}

const OUTSIDE = 'Values Outside Display Range (not shown on graph)';

describe('TrueCountWinRates', () => {
  it('shows the real count range and no out-of-range list', () => {
    renderIt({ [-2]: makeStats(20, -1), 0: makeStats(50, 0), 3: makeStats(30, 1) });
    expect(screen.getByText('-2 to 3')).toBeTruthy();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });

  it('shows the out-of-range list even when nothing is plotted', () => {
    renderIt({ 9: makeStats(20, 0), [-1]: makeStats(20, 10) });
    expect(screen.getByText(OUTSIDE)).toBeTruthy();
    expect(screen.getByText(/^TC 9:/)).toBeTruthy();
    expect(screen.queryByText('Best Count')).toBeNull();
  });
});
