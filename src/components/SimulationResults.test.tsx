import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import { DEFAULT_RULES } from '@/lib/types';
import type { BlackjackRules, SimulationConfig, SimulationStats } from '@/lib/types';
import { SimulationResults } from './SimulationResults';

afterEach(() => cleanup());

const stats: SimulationStats = {
  totalHands: 95,
  totalShoes: 2,
  wins: 40,
  losses: 50,
  pushes: 10,
  blackjacks: 5,
  surrenders: 1,
  doubles: 9,
  splits: 2,
  netWinnings: -150.5,
  sumSquaredNetWin: 120,
  winRate: 44.44,
  houseEdge: 1.2,
  standardDeviation: 1.15,
  houseEdgeStandardError: 0.118,
  trueCountFrequency: {},
  trueCountStats: {},
};

function renderResults(
  rules?: BlackjackRules,
  simulationConfig?: SimulationConfig,
  onNotify?: (message: string, severity: 'success' | 'info' | 'error') => void,
) {
  return render(
    <ThemeProvider theme={appTheme}>
      <SimulationResults
        stats={stats}
        rules={rules}
        simulationConfig={simulationConfig}
        onNotify={onNotify}
      />
    </ThemeProvider>,
  );
}

describe('SimulationResults', () => {
  it('renders no dollar sign on the overview', () => {
    const { container } = renderResults();
    expect(container.textContent).not.toContain('$');
  });

  it('shows net winnings in units', () => {
    renderResults();
    expect(screen.getByText('-150.50 units')).toBeTruthy();
  });

  it('shows standard deviation and standard error rows', () => {
    renderResults();
    expect(screen.getByText('Standard Deviation per Round:')).toBeTruthy();
    expect(screen.getByText('House Edge Standard Error:')).toBeTruthy();
  });

  it('does not colour the win rate green or red', () => {
    renderResults();
    const color = window.getComputedStyle(screen.getByText('44.44%')).color;
    expect(color).not.toBe('rgb(46, 125, 50)');
    expect(color).not.toBe('rgb(211, 47, 47)');
  });

  it('uses resolved hands as the denominator on Hand Outcomes', () => {
    renderResults();
    fireEvent.click(screen.getByRole('tab', { name: 'Hand Outcomes' }));
    expect(screen.getByText('40.00%')).toBeTruthy();
    expect(screen.getByText('50.00%')).toBeTruthy();
    expect(screen.getByText('10.00%')).toBeTruthy();
    expect(screen.getByText(/^Percentages are of 100 resolved hands/)).toBeTruthy();
  });

  it('has no Hit/Stand card on Player Actions', () => {
    renderResults();
    fireEvent.click(screen.getByRole('tab', { name: 'Player Actions' }));
    expect(screen.queryByText('Hit/Stand')).toBeNull();
  });

  it('shows the strategy name derived from the rules prop', () => {
    renderResults({ ...DEFAULT_RULES, lateSurrender: true });
    expect(screen.getByText('Strategy Used:').parentElement!.textContent).toContain(
      'Basic Strategy - 4-8 decks, H17, DAS, LS',
    );
  });

  it('exports the props passed in as JSON', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
    const rules = { ...DEFAULT_RULES, lateSurrender: true };
    const onNotify = vi.fn();
    renderResults(rules, { shoeCount: 500 } as unknown as SimulationConfig, onNotify);
    fireEvent.click(screen.getByText('Export JSON'));
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    const data = JSON.parse(await blob.text());
    expect(data.strategy).toBe('Basic Strategy - 4-8 decks, H17, DAS, LS');
    expect(data.rules).toEqual(rules);
    expect(data.simulationConfig).toEqual({ shoeCount: 500 });
    expect(data.results.totalHands).toBe(stats.totalHands);
    expect(onNotify).toHaveBeenCalledWith('Results exported successfully', 'success');
  });

  it('shows Unknown Strategy when no rules are passed', () => {
    renderResults();
    expect(screen.getByText('Strategy Used:').parentElement!.textContent).toContain(
      'Unknown Strategy',
    );
  });
});
