import { describe, it, expect } from 'vitest';
import { Card, Hand, DEFAULT_RULES, BlackjackRules } from './types';
import { Deck, HandCalculator } from './blackjack-engine';
import { HiLoCounter } from './card-counter';
import { createSeededRng } from './rng';
import { PlayerLogic } from './player-logic';
import { StrategyManager } from './strategy-loader';

type Rank = Card['rank'];

function c(rank: Rank): Card {
  let value: number;
  if (rank === 'A') value = 11;
  else if (rank === 'J' || rank === 'Q' || rank === 'K') value = 10;
  else value = parseInt(rank, 10);
  return { suit: 'spades', rank, value };
}

function hand(...ranks: Rank[]): Hand {
  const cards = ranks.map(c);
  const { total, soft } = HandCalculator.calculateHand(cards);
  return {
    cards,
    total,
    soft,
    isBlackjack: false,
    doubled: false,
    surrendered: false,
    fromSplit: false,
    splitAces: false,
    bet: 1,
  };
}

function scripted(...ranks: Rank[]): Deck {
  const deck = new Deck(6);
  deck.loadCards(ranks.map(c));
  return deck;
}

function setup(rules: BlackjackRules) {
  const stats = { surrenders: 0, doubles: 0, splits: 0 };
  const logic = new PlayerLogic(rules, stats);
  const counter = new HiLoCounter(6);
  return { stats, logic, counter };
}

const H17 = DEFAULT_RULES;
const H17LS: BlackjackRules = { ...DEFAULT_RULES, lateSurrender: true };
const S17LS: BlackjackRules = { ...DEFAULT_RULES, dealerHitsSoft17: false, lateSurrender: true };

describe('PlayerLogic regressions', () => {
  it('SIM-01: split aces with ten-value draws are 21 not blackjack', () => {
    const { stats, logic, counter } = setup(H17);
    const deck = scripted('K', 'Q');
    const hands = logic.playPlayerHands(hand('A', 'A'), 6, deck, counter);
    expect(hands).toHaveLength(2);
    for (const h of hands) {
      expect(h.cards).toHaveLength(2);
      expect(h.total).toBe(21);
      expect(h.isBlackjack).toBe(false);
      expect(h.fromSplit).toBe(true);
      expect(h.splitAces).toBe(true);
    }
    expect(stats.splits).toBe(1);
  });

  it('SIM-02: split aces receive exactly one card each', () => {
    {
      const { logic, counter } = setup(H17);
      const hands = logic.playPlayerHands(hand('A', 'A'), 6, scripted('5', '6'), counter);
      expect(hands).toHaveLength(2);
      expect(hands[0].cards.map((x) => x.rank)).toEqual(['A', '5']);
      expect(hands[1].cards.map((x) => x.rank)).toEqual(['A', '6']);
      for (const h of hands) {
        expect(h.cards).toHaveLength(2);
        expect(h.doubled).toBe(false);
      }
    }
    {
      const { stats, logic, counter } = setup(H17);
      const hands = logic.playPlayerHands(hand('A', 'A'), 6, scripted('A', '9'), counter);
      expect(hands).toHaveLength(2);
      expect(hands[0].cards.map((x) => x.rank)).toEqual(['A', 'A']);
      expect(hands[1].cards.map((x) => x.rank)).toEqual(['A', '9']);
      expect(stats.splits).toBe(1);
    }
    {
      const { stats, logic, counter } = setup({ ...DEFAULT_RULES, resplitAces: true });
      const hands = logic.playPlayerHands(hand('A', 'A'), 6, scripted('A', '9', '8', '7'), counter);
      expect(hands).toHaveLength(3);
      expect(hands.map((h) => h.cards.map((x) => x.rank))).toEqual([
        ['A', '8'],
        ['A', '9'],
        ['A', '7'],
      ]);
      for (const h of hands) expect(h.cards).toHaveLength(2);
      expect(stats.splits).toBe(2);
    }
  });

  it('SIM-03: resplit is allowed up to three splits', () => {
    {
      const { stats, logic, counter } = setup(H17);
      const deck = scripted('8', '8', '8', '8', '8', '8');
      const hands = logic.playPlayerHands(hand('8', '8'), 6, deck, counter);
      expect(hands).toHaveLength(4);
      for (const h of hands) expect(h.cards.map((x) => x.rank)).toEqual(['8', '8']);
      expect(stats.splits).toBe(3);
      expect(deck.getRemainingCards()).toBe(0);
    }
    {
      const { stats, logic, counter } = setup(H17);
      const deck = scripted('8', '10', '10', '10');
      const hands = logic.playPlayerHands(hand('8', '8'), 6, deck, counter);
      expect(hands).toHaveLength(3);
      expect(hands[0].cards.map((x) => x.rank)).toEqual(['8', '10']);
      expect(stats.splits).toBe(2);
      expect(deck.getRemainingCards()).toBe(0);
    }
  });

  it('SIM-04: pair of 8s splits instead of surrendering except vs ace under H17', () => {
    for (const rules of [H17LS, S17LS]) {
      for (const up of [9, 10]) {
        const { stats, logic, counter } = setup(rules);
        const hands = logic.playPlayerHands(hand('8', '8'), up, scripted('10', '10'), counter);
        expect(hands).toHaveLength(2);
        for (const h of hands) expect(h.surrendered).toBe(false);
        expect(stats.splits).toBe(1);
      }
    }
    {
      const { stats, logic, counter } = setup(H17LS);
      const hands = logic.playPlayerHands(hand('8', '8'), 11, scripted(), counter);
      expect(hands).toHaveLength(1);
      expect(hands[0].surrendered).toBe(true);
      expect(stats.surrenders).toBe(1);
      expect(stats.splits).toBe(0);
    }
    {
      const { logic, counter } = setup(S17LS);
      const hands = logic.playPlayerHands(hand('8', '8'), 11, scripted('10', '10'), counter);
      expect(hands).toHaveLength(2);
      for (const h of hands) expect(h.surrendered).toBe(false);
    }
    {
      const { logic, counter } = setup(H17LS);
      const hands = logic.playPlayerHands(hand('10', '6'), 10, scripted(), counter);
      expect(hands[0].surrendered).toBe(true);
    }
  });

  it('SIM-05: soft hands with three or more cards never double', () => {
    {
      const { logic, counter } = setup(H17);
      const hands = logic.playPlayerHands(hand('A', '2', '5'), 5, scripted(), counter);
      expect(hands).toHaveLength(1);
      expect(hands[0].cards).toHaveLength(3);
      expect(hands[0].doubled).toBe(false);
    }
    {
      const { logic, counter } = setup(H17);
      const hands = logic.playPlayerHands(hand('A', '3', '5'), 6, scripted(), counter);
      expect(hands[0].cards).toHaveLength(3);
      expect(hands[0].doubled).toBe(false);
    }
    {
      const { logic, counter } = setup(H17);
      const hands = logic.playPlayerHands(hand('A', '2', '4'), 4, scripted('10'), counter);
      expect(hands[0].cards).toHaveLength(4);
      expect(hands[0].doubled).toBe(false);
    }
  });

  it('SIM-06: surrender only on two-card non-split hard hands', () => {
    {
      const { logic, counter } = setup(H17LS);
      const hands = logic.playPlayerHands(hand('10', '5', '2'), 11, scripted(), counter);
      expect(hands[0].cards).toHaveLength(3);
      expect(hands[0].surrendered).toBe(false);
    }
    {
      const { logic, counter } = setup(H17LS);
      const hands = logic.playPlayerHands(hand('10', '4', '2'), 10, scripted('5'), counter);
      expect(hands[0].cards).toHaveLength(4);
      expect(hands[0].total).toBe(21);
      expect(hands[0].surrendered).toBe(false);
    }
    {
      const { stats, logic, counter } = setup(H17LS);
      const deck = new Deck(6, createSeededRng(1));
      const softRanks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9'];
      for (const x of softRanks) {
        for (let up = 2; up <= 11; up++) {
          const hands = logic.playPlayerHands(hand('A', x), up, deck, counter);
          for (const h of hands) expect(h.surrendered).toBe(false);
        }
      }
      expect(stats.surrenders).toBe(0);
    }
    {
      const { stats, logic, counter } = setup(H17LS);
      const hands = logic.playPlayerHands(
        { ...hand('8', '8'), fromSplit: true },
        11,
        scripted('10', '10'),
        counter
      );
      expect(hands).toHaveLength(2);
      for (const h of hands) expect(h.surrendered).toBe(false);
      expect(stats.splits).toBe(1);
    }
  });

  it('SIM-16: ten-value cards share pair rank and pair of tens stands', () => {
    for (const r of ['10', 'J', 'Q', 'K'] as Rank[]) {
      expect(HandCalculator.pairRank(c(r))).toBe('10');
    }
    expect(HandCalculator.pairRank(c('A'))).toBe('A');
    expect(HandCalculator.pairRank(c('8'))).toBe('8');
    expect(
      StrategyManager.getStrategy(DEFAULT_RULES).getPairCode(HandCalculator.pairRank(c('J')), 6)
    ).toBe('S');
    const { stats, logic, counter } = setup(H17);
    const hands = logic.playPlayerHands(hand('J', 'Q'), 6, scripted(), counter);
    expect(hands).toHaveLength(1);
    expect(hands[0].cards).toHaveLength(2);
    expect(hands[0].total).toBe(20);
    expect(stats.splits).toBe(0);
  });
});
