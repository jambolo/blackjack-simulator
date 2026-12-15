import { describe, expect, it } from 'vitest';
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
});
