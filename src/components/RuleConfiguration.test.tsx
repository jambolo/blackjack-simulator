import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { appTheme } from '@/theme';
import { DEFAULT_RULES } from '@/lib/types';
import { RuleConfiguration } from './RuleConfiguration';

afterEach(() => cleanup());

function renderIt() {
  render(
    <ThemeProvider theme={appTheme}>
      <RuleConfiguration rules={DEFAULT_RULES} onRulesChange={vi.fn()} />
    </ThemeProvider>,
  );
}

describe('RuleConfiguration', () => {
  it('aligns the header via sx', () => {
    renderIt();
    const header = screen.getByText('Game Rules Configuration').parentElement?.parentElement;
    if (!header) throw new Error('header missing');
    const style = window.getComputedStyle(header);
    expect(style.justifyContent).toBe('space-between');
    expect(style.alignItems).toBe('center');
  });

  it('colours the rule summary text', () => {
    renderIt();
    expect(window.getComputedStyle(screen.getByText('Split up to 4 hands')).color).toBe('rgba(0, 0, 0, 0.6)');
  });
});
