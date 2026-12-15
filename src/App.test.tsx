import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import App from './App';

afterEach(() => cleanup());

it('renders the app heading', () => {
  render(<App />);
  expect(screen.getByText('Blackjack Simulation Tool')).toBeTruthy();
});

it('shows the single-threaded caption when Web Workers are unavailable', () => {
  render(<App />);
  expect(screen.getByText('Single-threaded simulation (Web Workers unavailable)')).toBeTruthy();
});
