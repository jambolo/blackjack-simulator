import { describe, it, expect } from 'vitest';
import { BlackjackGame } from './simulator';
import { Deck } from './blackjack-engine';
import { createSeededRng } from './rng';
import { DEFAULT_RULES } from './types';
import type { Hand } from './types';

function hand(total: number, opts: Partial<Hand> = {}): Hand {
  return {
    cards: [],
    total,
    soft: false,
    isBlackjack: false,
    doubled: false,
    surrendered: false,
    bet: 1,
    ...opts,
  };
}

const game = new BlackjackGame(DEFAULT_RULES);

describe('calculateResults', () => {
  it('settles a surrender as a half-bet loss', () => {
    const r = game['calculateResults']([hand(12, { surrendered: true })], hand(20));
    expect(r.results).toEqual(['loss']);
    expect(r.netWin).toBe(-0.5);
  });

  it('player bust loses even when dealer busts', () => {
    const r = game['calculateResults']([hand(23)], hand(24));
    expect(r.results).toEqual(['loss']);
    expect(r.netWin).toBe(-1);
  });

  it('wins when dealer busts', () => {
    const r = game['calculateResults']([hand(18)], hand(22));
    expect(r.results).toEqual(['win']);
    expect(r.netWin).toBe(1);
  });

  it('pays blackjack when dealer busts', () => {
    const r = game['calculateResults']([hand(21, { isBlackjack: true })], hand(22));
    expect(r.results).toEqual(['blackjack']);
    expect(r.netWin).toBe(1.5);
  });

  it('pays blackjack against dealer non-blackjack 21', () => {
    const r = game['calculateResults']([hand(21, { isBlackjack: true })], hand(21));
    expect(r.results).toEqual(['blackjack']);
    expect(r.netWin).toBe(1.5);
  });

  it('dealer blackjack beats a multi-card player 21', () => {
    const r = game['calculateResults']([hand(21)], hand(21, { isBlackjack: true }));
    expect(r.results).toEqual(['loss']);
    expect(r.netWin).toBe(-1);
  });

  it('wins with a higher total', () => {
    const r = game['calculateResults']([hand(20)], hand(19));
    expect(r.results).toEqual(['win']);
    expect(r.netWin).toBe(1);
  });

  it('loses with a lower total', () => {
    const r = game['calculateResults']([hand(17)], hand(18));
    expect(r.results).toEqual(['loss']);
    expect(r.netWin).toBe(-1);
  });

  it('pushes on equal totals', () => {
    const r = game['calculateResults']([hand(19)], hand(19));
    expect(r.results).toEqual(['push']);
    expect(r.netWin).toBe(0);
  });

  it('pushes when both have blackjack', () => {
    const r = game['calculateResults'](
      [hand(21, { isBlackjack: true })],
      hand(21, { isBlackjack: true }),
    );
    expect(r.results).toEqual(['push']);
    expect(r.netWin).toBe(0);
  });

  it('settles a doubled win at twice the bet', () => {
    const r = game['calculateResults']([hand(20, { bet: 2, doubled: true })], hand(18));
    expect(r.results).toEqual(['win']);
    expect(r.netWin).toBe(2);
  });

  it('settles a doubled loss at twice the bet', () => {
    const r = game['calculateResults']([hand(15, { bet: 2, doubled: true })], hand(19));
    expect(r.results).toEqual(['loss']);
    expect(r.netWin).toBe(-2);
  });

  it('returns the passed hand objects', () => {
    const player = hand(20);
    const dealer = hand(18);
    const r = game['calculateResults']([player], dealer);
    expect(r.playerHands[0]).toBe(player);
    expect(r.dealerHand).toBe(dealer);
  });
});

describe('BlackjackGame options', () => {
  it('produces identical results from equal seeded rngs', () => {
    const a = new BlackjackGame(DEFAULT_RULES, { rng: createSeededRng(42) });
    const b = new BlackjackGame(DEFAULT_RULES, { rng: createSeededRng(42) });
    expect(a.playHand().results).toEqual(b.playHand().results);
  });

  it('rng option matches an equivalent injected deck', () => {
    const a = new BlackjackGame(DEFAULT_RULES, { rng: createSeededRng(7) });
    const deck = new Deck(DEFAULT_RULES.deckCount, createSeededRng(7));
    const b = new BlackjackGame(DEFAULT_RULES, { deck });
    expect(a.playHand().results).toEqual(b.playHand().results);
  });

  it('still constructs and plays without options', () => {
    const g = new BlackjackGame(DEFAULT_RULES);
    expect(g.playHand().results.length).toBeGreaterThanOrEqual(1);
  });
});
