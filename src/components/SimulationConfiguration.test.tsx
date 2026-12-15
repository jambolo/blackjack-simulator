import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import { DEFAULT_SIMULATION_CONFIG, SimulationConfig } from '@/lib/types';
import { SimulationConfiguration } from './SimulationConfiguration';

afterEach(() => cleanup());

const HELPER = 'Enter a whole number from 1 to 100,000,000';

function renderConfig(
  config: SimulationConfig = DEFAULT_SIMULATION_CONFIG,
  onChange: (c: SimulationConfig) => void = vi.fn(),
  disabled = false,
) {
  const ui = (cfg: SimulationConfig) => (
    <ThemeProvider theme={appTheme}>
      <SimulationConfiguration
        simulationConfig={cfg}
        onSimulationConfigChange={onChange}
        disabled={disabled}
      />
    </ThemeProvider>
  );
  const result = render(ui(config));
  return { ...result, rerenderWith: (cfg: SimulationConfig) => result.rerender(ui(cfg)) };
}

function getInput() {
  return screen.getByLabelText('Number of Shoes to Simulate') as HTMLInputElement;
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

  it('shows no helper text for the initial value', () => {
    renderConfig();
    expect(screen.queryByText(HELPER)).toBeNull();
  });

  it('clearing shows helper text and does not call back', () => {
    const cb = vi.fn();
    renderConfig(DEFAULT_SIMULATION_CONFIG, cb);
    const input = getInput();
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(screen.queryByText(HELPER)).not.toBeNull();
    expect(cb).not.toHaveBeenCalled();
  });

  it('typing does not call back until blur', () => {
    const cb = vi.fn();
    renderConfig(DEFAULT_SIMULATION_CONFIG, cb);
    const input = getInput();
    fireEvent.change(input, { target: { value: '5000' } });
    expect(input.value).toBe('5000');
    expect(cb).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(cb).toHaveBeenCalledWith({ ...DEFAULT_SIMULATION_CONFIG, shoeCount: 5000 });
    expect(input.value).toBe('5000');
  });

  it('0 + Enter commits 1', () => {
    const cb = vi.fn();
    renderConfig(DEFAULT_SIMULATION_CONFIG, cb);
    const input = getInput();
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(cb).toHaveBeenCalledWith({ ...DEFAULT_SIMULATION_CONFIG, shoeCount: 1 });
    expect(input.value).toBe('1');
  });

  it('clamps large values on blur', () => {
    const cb = vi.fn();
    renderConfig(DEFAULT_SIMULATION_CONFIG, cb);
    const input = getInput();
    fireEvent.change(input, { target: { value: '200000000' } });
    fireEvent.blur(input);
    expect(cb).toHaveBeenCalledWith({ ...DEFAULT_SIMULATION_CONFIG, shoeCount: 100000000 });
  });

  it('empty + blur reverts without calling back', () => {
    const cb = vi.fn();
    renderConfig(DEFAULT_SIMULATION_CONFIG, cb);
    const input = getInput();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('100000');
    expect(cb).not.toHaveBeenCalled();
  });

  it('resyncs when the shoeCount prop changes', () => {
    const { rerenderWith } = renderConfig();
    rerenderWith({ ...DEFAULT_SIMULATION_CONFIG, shoeCount: 250 });
    expect(getInput().value).toBe('250');
  });

  it('can be disabled', () => {
    renderConfig(DEFAULT_SIMULATION_CONFIG, vi.fn(), true);
    expect(getInput().disabled).toBe(true);
  });
});
