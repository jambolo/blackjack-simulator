import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { runSimulationMultiThreaded } from '@/lib/multi-threaded-simulator';

vi.mock('@/lib/multi-threaded-simulator', () => ({
  runSimulationMultiThreaded: vi.fn(),
  getEffectiveWorkerCount: vi.fn(() => 3),
  isMultiThreadedSupported: vi.fn(() => true),
}));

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
});
