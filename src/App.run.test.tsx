import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_RULES } from '@/lib/types';
import App from './App';
import type { SimulationStats } from '@/lib/types';
import { runSimulationMultiThreaded } from '@/lib/multi-threaded-simulator';

vi.mock('@/lib/multi-threaded-simulator', () => ({
  runSimulationMultiThreaded: vi.fn(),
  getEffectiveWorkerCount: vi.fn(() => 3),
  isMultiThreadedSupported: vi.fn(() => true),
}));

const fullStats: SimulationStats = {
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

const runMock = vi.mocked(runSimulationMultiThreaded);

beforeEach(() => {
  localStorage.clear();
  runMock.mockReset();
});

afterEach(() => cleanup());

describe('App run handling', () => {
  it('shows the multi-threaded caption with the worker count', () => {
    render(<App />);
    expect(screen.getByText('Multi-threaded simulation using 3 workers')).toBeTruthy();
  });

  it('shows an error notice when a worker fails', async () => {
    runMock.mockRejectedValue(new Error('Worker 0 error: boom'));
    render(<App />);
    fireEvent.click(screen.getByText('Start Simulation'));
    expect(await screen.findByText('Simulation failed: Worker 0 error: boom')).toBeTruthy();
    expect(await screen.findByText('Start Simulation')).toBeTruthy();
  });

  it('shows no failure notice on abort', async () => {
    runMock.mockRejectedValue(new DOMException('Simulation aborted', 'AbortError'));
    render(<App />);
    fireEvent.click(screen.getByText('Start Simulation'));
    expect(await screen.findByText('Start Simulation')).toBeTruthy();
    expect(screen.queryByText(/^Simulation failed/)).toBeNull();
  });

  it('keeps results and export tied to the settings snapshot taken at run start', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
    runMock.mockResolvedValue(fullStats);
    render(<App />);
    fireEvent.click(screen.getByText('Start Simulation'));
    expect(runMock.mock.calls[0][0]).toEqual(DEFAULT_RULES);
    expect(runMock.mock.calls[0][1]).toBe(100000);
    await screen.findByText('Strategy Used:');
    fireEvent.click(screen.getByLabelText('Late Surrender (LS)'));
    expect(screen.getByText('Strategy Used:').parentElement!.textContent).toContain('Basic Strategy - 4-8 decks, H17, DAS, NS');
    fireEvent.click(screen.getByText('Export JSON'));
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    const exported = JSON.parse(await blob.text());
    expect(exported.rules.lateSurrender).toBe(false);
    expect(exported.simulationConfig).toEqual({ shoeCount: 100000 });
    expect(JSON.stringify(exported)).toContain('Basic Strategy - 4-8 decks, H17, DAS, NS');
  });

  it('locks rule and shoe controls while running', () => {
    runMock.mockReturnValue(new Promise(() => {}));
    render(<App />);
    fireEvent.click(screen.getByText('Start Simulation'));
    expect((screen.getByLabelText('Number of Shoes to Simulate') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Late Surrender (LS)') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Reset to Defaults' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sanitises an empty stored simulation config', () => {
    localStorage.setItem('simulation-config', '{}');
    render(<App />);
    expect(screen.getByText('Run 100,000 complete shoes using basic strategy')).toBeTruthy();
  });

  it('sanitises invalid stored rules', () => {
    localStorage.setItem('blackjack-rules', JSON.stringify({ deckCount: 1, penetration: 2 }));
    expect(() => render(<App />)).not.toThrow();
    expect(JSON.parse(localStorage.getItem('blackjack-rules')!).penetration).toBe(0.5);
  });
});
