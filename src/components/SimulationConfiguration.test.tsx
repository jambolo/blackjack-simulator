import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import { DEFAULT_SIMULATION_CONFIG } from '@/lib/types';
import { SimulationConfiguration } from './SimulationConfiguration';

afterEach(() => cleanup());

function renderConfig() {
  render(
    <ThemeProvider theme={appTheme}>
      <SimulationConfiguration
        simulationConfig={DEFAULT_SIMULATION_CONFIG}
        onSimulationConfigChange={vi.fn()}
      />
    </ThemeProvider>,
  );
}

describe('SimulationConfiguration', () => {
  it('forwards min/max/step to the native input', () => {
    renderConfig();
    const input = screen.getByLabelText('Number of Shoes to Simulate');
    expect(input.getAttribute('min')).toBe('1');
    expect(input.getAttribute('max')).toBe('100000000');
    expect(input.getAttribute('step')).toBe('1');
  });

  it('colours the range caption as secondary text', () => {
    renderConfig();
    const caption = screen.getByText(/^Range: 1 to 100,000,000 shoes/);
    expect(window.getComputedStyle(caption).color).toBe('rgba(0, 0, 0, 0.6)');
  });
});
