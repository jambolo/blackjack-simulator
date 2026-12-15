import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import { SimulationProgress } from './SimulationProgress';

afterEach(() => cleanup());

function renderProgress(isMultiThreaded: boolean, workerCount: number) {
  render(
    <ThemeProvider theme={appTheme}>
      <SimulationProgress progress={10} isRunning={true} workerCount={workerCount} isMultiThreaded={isMultiThreaded} />
    </ThemeProvider>,
  );
}

describe('SimulationProgress', () => {
  it('shows plural workers', () => {
    renderProgress(true, 3);
    expect(screen.getByText('Multi-threaded processing on 3 workers')).toBeTruthy();
  });

  it('shows singular worker', () => {
    renderProgress(true, 1);
    expect(screen.getByText('Multi-threaded processing on 1 worker')).toBeTruthy();
  });

  it('shows single-threaded processing', () => {
    renderProgress(false, 1);
    expect(screen.getByText('Single-threaded processing')).toBeTruthy();
  });
});
