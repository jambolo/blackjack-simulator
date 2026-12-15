import { describe, expect, it, vi } from 'vitest';
import { Deck, HandCalculator } from './blackjack-engine';
import { createSeededRng } from './rng';
import type { Card } from './types';

function card(rank: Card['rank']): Card {
  const value = rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(rank) ? 10 : parseInt(rank, 10);
  return { suit: 'hearts', rank, value };
}

function cards(...ranks: Card['rank'][]): Card[] {
  return ranks.map(card);
}

function dealAll(deck: Deck): string[] {
  const out: string[] = [];
  while (deck.getRemainingCards() > 0) {
    const c = deck.deal();
    out.push(`${c.rank}-${c.suit}`);
  }
  return out;
}

describe('HandCalculator.calculateHand', () => {
  it('computes a hard total', () => {
    expect(HandCalculator.calculateHand(cards('10', '7'))).toEqual({ total: 17, soft: false });
  });

  it('computes a soft total', () => {
    expect(HandCalculator.calculateHand(cards('A', '6'))).toEqual({ total: 17, soft: true });
  });

  it('treats A+A as soft 12', () => {
    expect(HandCalculator.calculateHand(cards('A', 'A'))).toEqual({ total: 12, soft: true });
  });

  it('treats A+A+9 as soft 21', () => {
    expect(HandCalculator.calculateHand(cards('A', 'A', '9'))).toEqual({ total: 21, soft: true });
  });

  it('demotes an ace to give hard 17', () => {
    expect(HandCalculator.calculateHand(cards('A', '6', '10'))).toEqual({ total: 17, soft: false });
  });

  it('reports a bust total', () => {
    expect(HandCalculator.calculateHand(cards('10', '9', '5'))).toEqual({ total: 24, soft: false });
  });

  it('returns 0 for an empty hand', () => {
    expect(HandCalculator.calculateHand([]).total).toBe(0);
  });
});

describe('HandCalculator.isBusted', () => {
  it('is false at 21', () => {
    expect(HandCalculator.isBusted(21)).toBe(false);
  });

  it('is true at 22', () => {
    expect(HandCalculator.isBusted(22)).toBe(true);
  });
});

describe('HandCalculator.isBlackjack', () => {
  it('accepts A+K', () => {
    expect(HandCalculator.isBlackjack(cards('A', 'K'))).toBe(true);
  });

  it('accepts K+A', () => {
    expect(HandCalculator.isBlackjack(cards('K', 'A'))).toBe(true);
  });

  it('rejects three-card 21', () => {
    expect(HandCalculator.isBlackjack(cards('A', '5', '5'))).toBe(false);
  });

  it('rejects 10+J', () => {
    expect(HandCalculator.isBlackjack(cards('10', 'J'))).toBe(false);
  });
});

describe('HandCalculator.canSplit', () => {
  it('allows 8+8', () => {
    expect(HandCalculator.canSplit(cards('8', '8'))).toBe(true);
  });

  it('allows K+Q', () => {
    expect(HandCalculator.canSplit(cards('K', 'Q'))).toBe(true);
  });

  it('allows 10+J', () => {
    expect(HandCalculator.canSplit(cards('10', 'J'))).toBe(true);
  });

  it('rejects 8+9', () => {
    expect(HandCalculator.canSplit(cards('8', '9'))).toBe(false);
  });

  it('rejects three cards', () => {
    expect(HandCalculator.canSplit(cards('8', '8', '8'))).toBe(false);
  });
});

describe('Deck', () => {
  it('reports remaining cards for one and six decks', () => {
    expect(new Deck(1).getRemainingCards()).toBe(52);
    expect(new Deck(6).getRemainingCards()).toBe(312);
  });

  it('deals each rank four times from a single deck', () => {
    const deck = new Deck(1);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 52; i++) {
      const c = deck.deal();
      counts[c.rank] = (counts[c.rank] ?? 0) + 1;
    }
    expect(Object.keys(counts)).toHaveLength(13);
    for (const n of Object.values(counts)) {
      expect(n).toBe(4);
    }
  });

  it('deals identical sequences for the same seeded rng', () => {
    const a = dealAll(new Deck(6, createSeededRng(42)));
    const b = dealAll(new Deck(6, createSeededRng(42)));
    expect(a).toHaveLength(312);
    expect(a).toEqual(b);
  });

  it('never throws when the shoe runs out', () => {
    const deck = new Deck(1, createSeededRng(1));
    deck.startRound();
    for (let i = 0; i < 52; i++) deck.deal();
    expect(() => deck.deal()).not.toThrow();
    expect(deck.deal()).toBeDefined();
  });

  it('reshuffles discards mid-round and reports in-play cards', () => {
    const deck = new Deck(1, createSeededRng(2));
    deck.startRound();
    const discards = [deck.deal(), deck.deal()];
    deck.startRound();
    const inPlay: Card[] = [];
    for (let i = 0; i < 50; i++) inPlay.push(deck.deal());
    const listener = vi.fn();
    deck.onMidRoundReshuffle = listener;
    const dealt = deck.deal();
    expect(listener).toHaveBeenCalledTimes(1);
    const arg = listener.mock.calls[0][0] as Card[];
    expect(arg).toHaveLength(50);
    expect(arg).toEqual(inPlay);
    expect(discards.some((c) => c === dealt)).toBe(true);
    expect(deck.getRemainingCards()).toBe(1);
  });

  it('reshuffles the full shoe when a loaded script runs out without discards', () => {
    const deck = new Deck(1, createSeededRng(3));
    deck.loadCards(cards('2', '3', '4'));
    deck.startRound();
    const dealt = [deck.deal(), deck.deal(), deck.deal()];
    const listener = vi.fn();
    deck.onMidRoundReshuffle = listener;
    expect(() => deck.deal()).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toEqual(dealt);
  });

  it('deals by index without rebuilding on reset', () => {
    const deck = new Deck(1, createSeededRng(4));
    const first: Card[] = [];
    for (let i = 0; i < 52; i++) first.push(deck.deal());
    deck.reset(1);
    expect(deck.getRemainingCards()).toBe(52);
    const set = new Set(first);
    for (let i = 0; i < 52; i++) expect(set.has(deck.deal())).toBe(true);
  });
});

describe('Deck.loadCards', () => {
  it('deals loaded cards in order and tracks remaining', () => {
    const deck = new Deck(1);
    deck.loadCards(cards('A', 'K', '5'));
    expect(deck.getRemainingCards()).toBe(3);
    expect(deck.deal().rank).toBe('A');
    expect(deck.deal().rank).toBe('K');
    expect(deck.deal().rank).toBe('5');
    expect(deck.getRemainingCards()).toBe(0);
  });

  it('does not mutate the input array', () => {
    const deck = new Deck(1);
    const input = cards('A', 'K', '5');
    deck.loadCards(input);
    dealAll(deck);
    expect(input.map((c) => c.rank)).toEqual(['A', 'K', '5']);
  });

  it('restores a full shoe on reset', () => {
    const deck = new Deck(1);
    deck.loadCards(cards('A'));
    deck.reset(1);
    expect(deck.getRemainingCards()).toBe(52);
  });
});
