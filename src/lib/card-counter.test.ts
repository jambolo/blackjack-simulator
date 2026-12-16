import { describe, expect, it, vi } from 'vitest';
import { HiLoCounter } from './card-counter';
import type { Card } from './types';

function makeCard(rank: Card['rank']): Card {
  const value = rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(rank) ? 10 : Number(rank);
  return { suit: 'spades', rank, value };
}

function countAfter(rank: Card['rank']): number {
  const counter = new HiLoCounter(6);
  counter.countCard(makeCard(rank));
  return counter.getRunningCount();
}

describe('HiLoCounter', () => {
  it('tags 2 through 6 as +1', () => {
    for (const rank of ['2', '3', '4', '5', '6'] as const) {
      expect(countAfter(rank)).toBe(1);
    }
  });

  it('tags 7 through 9 as 0', () => {
    for (const rank of ['7', '8', '9'] as const) {
      expect(countAfter(rank)).toBe(0);
    }
  });

  it('tags tens and aces as -1', () => {
    for (const rank of ['10', 'J', 'Q', 'K', 'A'] as const) {
      expect(countAfter(rank)).toBe(-1);
    }
  });

  it('sums the running count over a mixed sequence', () => {
    const counter = new HiLoCounter(6);
    counter.countCards(['2', '5', '8', 'K', '6', '3'].map((r) => makeCard(r as Card['rank'])));
    expect(counter.getRunningCount()).toBe(3);
  });

  it('computes decks remaining after 26 cards of a 6-deck shoe', () => {
    const counter = new HiLoCounter(6);
    counter.countCards(Array.from({ length: 26 }, () => makeCard('8')));
    expect(counter.getDecksRemaining()).toBeCloseTo(5.5);
  });

  it('floors decks remaining at 0.5', () => {
    const counter = new HiLoCounter(1);
    counter.countCards(Array.from({ length: 52 }, () => makeCard('8')));
    expect(counter.getDecksRemaining()).toBe(0.5);
  });

  it('computes the unrounded true count', () => {
    const counter = new HiLoCounter(6);
    counter.countCards(Array.from({ length: 26 }, () => makeCard('5')));
    expect(counter.getTrueCount()).toBeCloseTo(26 / 5.5);
  });

  it('resets the count and cards dealt', () => {
    const counter = new HiLoCounter(6);
    counter.countCards(Array.from({ length: 10 }, () => makeCard('5')));
    counter.reset(6);
    expect(counter.getRunningCount()).toBe(0);
    expect(counter.getDecksRemaining()).toBe(6);
  });

  it('floors the true count to an integer', () => {
    const cases: Array<[number, number]> = [[-0.5, -1], [-1.5, -2], [1.5, 1], [2, 2], [-2, -2]];
    for (const [input, expected] of cases) {
      const counter = new HiLoCounter(6);
      vi.spyOn(counter, 'getTrueCount').mockReturnValue(input);
      expect(counter.getTrueCountInteger()).toBe(expected);
    }
    const counter = new HiLoCounter(6);
    vi.spyOn(counter, 'getTrueCount').mockReturnValue(0.5);
    expect(counter.getTrueCountInteger()).toBe(0);
  });

  it('floors a real true count', () => {
    const counter = new HiLoCounter(1);
    counter.countCards(Array.from({ length: 26 }, () => makeCard('2')));
    expect(counter.getRunningCount()).toBe(26);
    expect(counter.getDecksRemaining()).toBe(0.5);
    expect(counter.getTrueCountInteger()).toBe(52);
  });

  it('tags cards by value', () => {
    const tag = (rank: Card['rank'], value: number): number => {
      const counter = new HiLoCounter(6);
      counter.countCard({ suit: 'spades', rank, value });
      return counter.getRunningCount();
    };
    expect(tag('A', 11)).toBe(-1);
    expect(tag('K', 10)).toBe(-1);
    expect(tag('9', 9)).toBe(0);
    expect(tag('7', 7)).toBe(0);
    expect(tag('6', 6)).toBe(1);
    expect(tag('2', 2)).toBe(1);
  });
  it('gives an exact whole-number true count of 13', () => {
    const counter = new HiLoCounter(6);
    counter.countCards(Array.from({ length: 35 }, () => makeCard('5')));
    counter.countCards(Array.from({ length: 137 }, () => makeCard('8')));
    expect(counter.getTrueCountInteger()).toBe(13);
  });

  it('gives an exact whole-number true count of -13', () => {
    const counter = new HiLoCounter(6);
    counter.countCards(Array.from({ length: 15 }, () => makeCard('K')));
    counter.countCards(Array.from({ length: 237 }, () => makeCard('8')));
    expect(counter.getTrueCountInteger()).toBe(-13);
  });

  it('matches the integer floor of the true count for every reachable state', () => {
    // Integer floor of n / d (d > 0) via remainder; n - r is an exact multiple of d
    const floorDiv = (n: number, d: number): number => {
      const r = ((n % d) + d) % d;
      return (n - r) / d;
    };
    let mismatches = 0;
    for (const decks of [1, 2, 6]) {
      const counter = new HiLoCounter(decks);
      const state = counter as unknown as { runningCount: number; cardsDealt: number };
      for (let remaining = 26; remaining <= decks * 52; remaining++) {
        state.cardsDealt = decks * 52 - remaining;
        for (let rc = -remaining; rc <= remaining; rc++) {
          state.runningCount = rc;
          if (counter.getTrueCountInteger() !== floorDiv(rc * 52, remaining)) mismatches++;
        }
      }
    }
    expect(mismatches).toBe(0);
  });
});
