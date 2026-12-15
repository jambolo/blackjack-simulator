import { describe, expect, it } from 'vitest';
import { createSeededRng } from './rng';

function take(seed: number, n: number): number[] {
  const rng = createSeededRng(seed);
  return Array.from({ length: n }, () => rng());
}

describe('createSeededRng', () => {
  it('produces identical sequences for the same seed', () => {
    expect(take(123, 100)).toEqual(take(123, 100));
  });

  it('produces values in [0, 1)', () => {
    for (const v of take(7, 1000)) {
      expect(v >= 0 && v < 1).toBe(true);
    }
  });

  it('produces different sequences for different seeds', () => {
    expect(take(1, 10)).not.toEqual(take(2, 10));
  });
});
