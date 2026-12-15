import { describe, it, expect, vi } from 'vitest';
import { BlackjackGame, playShoes, runSimulation, finalizeStats } from './simulator';
import { calculateBetSize } from './betting';
import { Deck } from './blackjack-engine';
import { createSeededRng } from './rng';
import { DEFAULT_RULES } from './types';
import type { Hand, Card, BlackjackRules, PartialStats } from './types';
import type { HiLoCounter } from './card-counter';

function hand(total: number, opts: Partial<Hand> = {}): Hand {
  return {
    cards: [],
    total,
    soft: false,
    isBlackjack: false,
    doubled: false,
    surrendered: false,
    fromSplit: false,
    splitAces: false,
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

describe('dealer play (SIM-12)', () => {
  it('SIM-12: dealer does not play when every player hand is a natural', () => {
    const c = (rank: string, value: number) => ({ suit: 'spades' as const, rank, value });
    const script = [
      { ...c('A', 11) },
      { suit: 'clubs' as const, rank: '9', value: 9 },
      c('K', 10),
      { suit: 'diamonds' as const, rank: '7', value: 7 },
      ...Array.from({ length: 100 }, () => c('2', 2)),
    ];
    const deck = new Deck(6);
    deck.loadCards(script as never);
    const g = new BlackjackGame(DEFAULT_RULES, { deck });
    const r = g.playHand();
    expect(r.dealerHand.cards.length).toBe(2);
    expect(r.results).toEqual(['blackjack']);
    expect(r.netWin).toBe(1.5);
  });
});

describe('split blackjacks (SIM-01)', () => {
  const c = (rank: string, value: number) => ({ suit: 'spades' as const, rank, value });
  const play = (script: ReturnType<typeof c>[]) => {
    const deck = new Deck(6);
    deck.loadCards([...script, ...Array.from({ length: 110 }, () => c('2', 2))] as never);
    return new BlackjackGame(DEFAULT_RULES, { deck }).playHand();
  };

  it('SIM-01: split A+10 is not a blackjack and pushes dealer 21', () => {
    const r = play([c('A', 11), c('6', 6), c('A', 11), c('5', 5), c('K', 10), c('Q', 10), c('K', 10)]);
    expect(r.playerHands.length).toBe(2);
    expect(r.playerHands.every((h) => !h.isBlackjack)).toBe(true);
    expect(r.dealerHand.cards.length).toBe(3);
    expect(r.dealerHand.total).toBe(21);
    expect(r.results).toEqual(['push', 'push']);
    expect(r.netWin).toBe(0);
  });

  it('SIM-01: split A+10 pays 1:1 as a win, not blackjack', () => {
    const r = play([c('A', 11), c('6', 6), c('A', 11), c('4', 4), c('K', 10), c('Q', 10), c('K', 10)]);
    expect(r.results).toEqual(['win', 'win']);
    expect(r.netWin).toBe(2);
    expect(r.playerHands.every((h) => !h.isBlackjack)).toBe(true);
  });
});

describe('European peek style (no hole card)', () => {
  const c = (rank: string, value: number) => ({ suit: 'spades' as const, rank, value });
  const play = (script: ReturnType<typeof c>[]) => {
    const deck = new Deck(6);
    deck.loadCards([...script, ...Array.from({ length: 110 }, () => c('2', 2))] as never);
    return new BlackjackGame({ ...DEFAULT_RULES, peekStyle: 'european' }, { deck }).playHand();
  };

  it('deals the dealer second card after the player stands', () => {
    const r = play([c('10', 10), c('10', 10), c('7', 7), c('A', 11)]);
    expect(r.playerHands[0].cards.map((x) => x.rank)).toEqual(['10', '7']);
    expect(r.dealerHand.cards.map((x) => x.rank)).toEqual(['10', 'A']);
    expect(r.dealerHand.isBlackjack).toBe(true);
    expect(r.results).toEqual(['loss']);
    expect(r.netWin).toBe(-1);
  });

  it('player acts before a dealer blackjack is known', () => {
    const r = play([c('6', 6), c('A', 11), c('5', 5), c('9', 9), c('K', 10)]);
    expect(r.playerHands[0].total).toBe(20);
    expect(r.dealerHand.isBlackjack).toBe(true);
    expect(r.results).toEqual(['loss']);
  });

  it('player blackjack pushes a dealer blackjack', () => {
    const r = play([c('A', 11), c('10', 10), c('K', 10), c('A', 11)]);
    expect(r.results).toEqual(['push']);
    expect(r.netWin).toBe(0);
  });

  it('player blackjack pays 3:2 and the dealer draws only one more card', () => {
    const r = play([c('A', 11), c('10', 10), c('K', 10), c('6', 6)]);
    expect(r.dealerHand.cards.length).toBe(2);
    expect(r.results).toEqual(['blackjack']);
    expect(r.netWin).toBe(1.5);
  });

  describe('surrender', () => {
    const playLS = (script: ReturnType<typeof c>[]) => {
      const deck = new Deck(6);
      deck.loadCards([...script, ...Array.from({ length: 110 }, () => c('2', 2))] as never);
      return new BlackjackGame({ ...DEFAULT_RULES, peekStyle: 'european', lateSurrender: true }, { deck }).playHand();
    };

    it('dealer blackjack voids the surrender and takes the full bet', () => {
      const r = playLS([c('10', 10), c('10', 10), c('6', 6), c('A', 11)]);
      expect(r.playerHands[0].surrendered).toBe(true);
      expect(r.dealerHand.cards.map((x) => x.rank)).toEqual(['10', 'A']);
      expect(r.results).toEqual(['loss']);
      expect(r.netWin).toBe(-1);
    });

    it('surrender loses half when the dealer has no blackjack, and the dealer draws only one more card', () => {
      const r = playLS([c('10', 10), c('10', 10), c('6', 6), c('5', 5)]);
      expect(r.playerHands[0].surrendered).toBe(true);
      expect(r.dealerHand.cards.length).toBe(2);
      expect(r.results).toEqual(['loss']);
      expect(r.netWin).toBe(-0.5);
    });
  });

  it('dealer draws no second card when the player busts', () => {
    const r = play([c('10', 10), c('10', 10), c('6', 6), c('K', 10)]);
    expect(r.playerHands[0].total).toBe(26);
    expect(r.dealerHand.cards.length).toBe(1);
    expect(r.results).toEqual(['loss']);
  });
});

describe('shoe counting and runSimulation', () => {
  it('playShoes(1) plays exactly one complete shoe', () => {
    const deck = new Deck(6, createSeededRng(7));
    const game = new BlackjackGame(DEFAULT_RULES, { deck });
    playShoes(game, 1);
    expect(game.getCompletedShoes()).toBe(1);
    expect(game.getStats().totalShoes).toBe(1);
    const hands = game.getStats().totalHands;
    expect(hands).toBeGreaterThanOrEqual(30);
    expect(hands).toBeLessThanOrEqual(60);
    expect(deck.getRemainingCards()).toBe(312);
  });

  it('playShoes calls the callback once per completed shoe', () => {
    const deck = new Deck(6, createSeededRng(7));
    const game = new BlackjackGame(DEFAULT_RULES, { deck });
    const cb = vi.fn();
    playShoes(game, 3, cb);
    expect(cb.mock.calls).toEqual([[1], [2], [3]]);
    expect(game.getStats().totalShoes).toBe(3);
  });

  it('keeps the counter consistent across a mid-round reshuffle', () => {
    const rules = { ...DEFAULT_RULES, deckCount: 1, penetration: 0 } as unknown as BlackjackRules;
    const c = (rank: string, value: number): Card => ({ suit: 'hearts', rank, value }) as Card;
    const deck = new Deck(1, createSeededRng(9));
    deck.loadCards([c('10', 10), c('2', 2), c('2', 2), c('5', 5)]);
    const game = new BlackjackGame(rules, { deck });
    const result = game.playHand();
    const cards = [...result.playerHands.flatMap((h) => h.cards), ...result.dealerHand.cards];
    const state = (game as unknown as { cardCounter: HiLoCounter }).cardCounter.getState();
    const hiLo = (card: Card) =>
      card.value >= 10 || card.rank === 'A' ? -1 : card.value <= 6 && card.value >= 2 ? 1 : 0;
    expect(state.cardsDealt).toBe(cards.length);
    expect(state.runningCount).toBe(cards.reduce((a, k) => a + hiLo(k), 0));
  });

  it('runSimulation rejects when already aborted', async () => {
    const c = new AbortController();
    c.abort();
    await expect(runSimulation(DEFAULT_RULES, 5, undefined, c.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('runSimulation resolves with final progress 100', async () => {
    const onProgress = vi.fn();
    const stats = await runSimulation(DEFAULT_RULES, 2, onProgress);
    expect(stats.totalShoes).toBe(2);
    expect(onProgress.mock.calls[onProgress.mock.calls.length - 1][0]).toBe(100);
  });

  it('runSimulation aborts from a progress callback', async () => {
    const controller = new AbortController();
    const cb = vi.fn(() => controller.abort());
    await expect(runSimulation(DEFAULT_RULES, 1000, cb, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

function rawStats(extra: Partial<PartialStats> = {}): PartialStats {
  return {
    totalHands: 0,
    totalShoes: 0,
    wins: 0,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    surrenders: 0,
    doubles: 0,
    splits: 0,
    netWinnings: 0,
    sumSquaredNetWin: 0,
    trueCountFrequency: {},
    trueCountStats: {},
    ...extra,
  };
}

describe('finalizeStats', () => {
  const build = (): PartialStats =>
    rawStats({
      totalHands: 4,
      totalShoes: 1,
      wins: 2,
      losses: 1,
      pushes: 1,
      netWinnings: 1.5,
      sumSquaredNetWin: 4.25,
      trueCountFrequency: { 2: 4 },
      trueCountStats: {
        2: {
          hands: 4,
          wins: 3,
          losses: 1,
          pushes: 0,
          blackjacks: 0,
          netWinnings: 1.5,
          winRate: 0,
          betAmount: 0,
          totalReturns: 3,
        },
      },
    });

  it('computes derived statistics', () => {
    const r = finalizeStats(build());
    expect(r.standardDeviation).toBeCloseTo(0.96014, 4);
    expect(r.houseEdgeStandardError).toBeCloseTo((r.standardDeviation / 2) * 100, 6);
    expect(r.houseEdge).toBeCloseTo(-37.5);
    expect(r.winRate).toBeCloseTo(66.667, 2);
    expect(r.trueCountStats[2].winRate).toBe(75);
    expect(r.trueCountStats[2].betAmount).toBe(2);
  });

  it('does not mutate its input', () => {
    const input = build();
    const clone = structuredClone(input);
    const r = finalizeStats(input);
    expect(input).toEqual(clone);
    expect(r.trueCountStats).not.toBe(input.trueCountStats);
  });

  it('returns zeros, not NaN, for zero hands', () => {
    const r = finalizeStats(rawStats());
    expect(r.winRate).toBe(0);
    expect(r.houseEdge).toBe(0);
    expect(r.standardDeviation).toBe(0);
    expect(r.houseEdgeStandardError).toBe(0);
  });

  it('reports seeded per-bin betting returns and standard deviation', () => {
    const g = new BlackjackGame(DEFAULT_RULES, { rng: createSeededRng(2024) });
    playShoes(g, 2000);
    const s = g.getStats();
    expect(s.standardDeviation).toBeGreaterThanOrEqual(1.0);
    expect(s.standardDeviation).toBeLessThanOrEqual(1.3);
    for (const [key, bin] of Object.entries(s.trueCountStats)) {
      const bet = calculateBetSize(Number(key));
      expect(bin.betAmount).toBe(bet);
      expect(bin.totalReturns).toBeCloseTo(bin.netWinnings * bet, 6);
    }
  });
});
