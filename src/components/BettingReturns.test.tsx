import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import type { TrueCountStats } from '@/lib/types';
import { BettingReturns } from './BettingReturns';

afterEach(() => cleanup());

function renderWith(totalReturns: number) {
  const stats: TrueCountStats = {
    hands: 10,
    wins: 6,
    losses: 4,
    pushes: 0,
    blackjacks: 0,
    netWinnings: 2,
    winRate: 60,
    betAmount: 1,
    totalReturns,
  };
  return render(
    <ThemeProvider theme={appTheme}>
      <BettingReturns trueCountStats={{ 1: stats }} />
    </ThemeProvider>,
  );
}

describe('BettingReturns styling', () => {
  it('renders legend captions as block', () => {
    renderWith(12.5);
    const el = screen.getByText('True Count ≤ -3: Bet = 0 (no play)');
    expect(window.getComputedStyle(el).display).toBe('block');
  });

  it('colors the description text.secondary', () => {
    renderWith(12.5);
    const el = screen.getByText('Simulated betting returns using card counting strategy.');
    expect(window.getComputedStyle(el).color).toBe('rgba(0, 0, 0, 0.6)');
  });

  it('colors positive total returns green', () => {
    renderWith(12.5);
    const el = screen.getByText('+12.50 units');
    expect(window.getComputedStyle(el).color).toBe('rgb(46, 125, 50)');
  });

  it('colors negative total returns red', () => {
    renderWith(-3);
    const el = screen.getByText('-3.00 units');
    expect(window.getComputedStyle(el).color).toBe('rgb(211, 47, 47)');
  });
});

function makeStats(totalReturns: number): TrueCountStats {
  return {
    hands: 1,
    wins: 0,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    netWinnings: 0,
    winRate: 0,
    betAmount: 1,
    totalReturns,
  };
}

describe('BettingReturns content', () => {
  it('shows the corrected legend caption', () => {
    renderWith(1);
    expect(screen.getByText('True Count 1 to 4: Bet = True Count units')).toBeTruthy();
    expect(screen.queryByText('True Count ≥ 1: Bet = True Count units')).toBeNull();
  });

  it('aggregates tail bins and totals all counts', () => {
    const stats = {
      [-5]: makeStats(-1),
      [-3]: makeStats(-2),
      3: makeStats(3),
      9: makeStats(8),
      10: makeStats(16),
    };
    render(
      <ThemeProvider theme={appTheme}>
        <BettingReturns trueCountStats={stats} />
      </ThemeProvider>,
    );
    expect(screen.getByText('≤ -3')).toBeTruthy();
    expect(screen.getByText('≥ 9')).toBeTruthy();
    expect(screen.getByText('+24.00 units')).toBeTruthy();
    expect(screen.getByText('Avg Return per Round (all rounds)')).toBeTruthy();
    expect(screen.getByText('+4.800 units')).toBeTruthy();
  });

  it('renders empty state without table', () => {
    const { container } = render(
      <ThemeProvider theme={appTheme}>
        <BettingReturns trueCountStats={{}} />
      </ThemeProvider>,
    );
    expect(container.querySelector('table')).toBeNull();
    expect(screen.getByText('No Data Available')).toBeTruthy();
  });
});
