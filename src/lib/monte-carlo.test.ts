import { describe, expect, it } from 'vitest';
import { BlackjackGame } from './simulator';
import { createSeededRng } from './rng';
import type { BlackjackRules } from './types';

function simulate(dealerHitsSoft17: boolean) {
  const rules: BlackjackRules = {
    deckCount: 6,
    penetration: 2,
    dealerHitsSoft17,
    doubleAfterSplit: true,
    resplitAces: false,
    hitAfterSplitAces: false,
    lateSurrender: false,
  };
  const game = new BlackjackGame(rules, { rng: createSeededRng(12345) });
  game.initialize();
  while (game.getStats().totalShoes <= 200000) game.playHand();
  const stats = game.getStats();
  return {
    edge: stats.houseEdge,
    bjPct: (100 * stats.blackjacks) / stats.totalHands,
  };
}

describe('Monte Carlo regression', () => {
  it('H17 house edge and blackjack frequency are in band', () => {
    const { edge, bjPct } = simulate(true);
    expect(edge, `H17 edge ${edge}`).toBeGreaterThanOrEqual(0.52);
    expect(edge, `H17 edge ${edge}`).toBeLessThanOrEqual(0.76);
    expect(bjPct, `H17 blackjack % ${bjPct}`).toBeGreaterThanOrEqual(4.4);
    expect(bjPct, `H17 blackjack % ${bjPct}`).toBeLessThanOrEqual(4.7);
  }, 120_000);

  it('S17 house edge and blackjack frequency are in band', () => {
    const { edge, bjPct } = simulate(false);
    expect(edge, `S17 edge ${edge}`).toBeGreaterThanOrEqual(0.31);
    expect(edge, `S17 edge ${edge}`).toBeLessThanOrEqual(0.55);
    expect(bjPct, `S17 blackjack % ${bjPct}`).toBeGreaterThanOrEqual(4.4);
    expect(bjPct, `S17 blackjack % ${bjPct}`).toBeLessThanOrEqual(4.7);
  }, 120_000);
});
