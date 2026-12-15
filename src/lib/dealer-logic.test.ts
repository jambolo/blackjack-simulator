import { describe, expect, it } from 'vitest';
import { DealerLogic } from './dealer-logic';
import { DEFAULT_RULES, type Hand } from './types';

function makeHand(total: number, soft: boolean): Hand {
  return {
    cards: [],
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

describe('DealerLogic S17', () => {
  const logic = new DealerLogic({ ...DEFAULT_RULES, dealerHitsSoft17: false });

  it('hits hard 16', () => {
    expect(logic.shouldDealerHit(makeHand(16, false))).toBe(true);
  });

  it('stands on hard 17', () => {
    expect(logic.shouldDealerHit(makeHand(17, false))).toBe(false);
  });

  it('stands on soft 17', () => {
    expect(logic.shouldDealerHit(makeHand(17, true))).toBe(false);
  });

  it('stands on hard 18', () => {
    expect(logic.shouldDealerHit(makeHand(18, false))).toBe(false);
  });

  it('stands on soft 18', () => {
    expect(logic.shouldDealerHit(makeHand(18, true))).toBe(false);
  });
});

describe('DealerLogic H17', () => {
  const logic = new DealerLogic({ ...DEFAULT_RULES, dealerHitsSoft17: true });

  it('hits hard 16', () => {
    expect(logic.shouldDealerHit(makeHand(16, false))).toBe(true);
  });

  it('stands on hard 17', () => {
    expect(logic.shouldDealerHit(makeHand(17, false))).toBe(false);
  });

  it('hits soft 17', () => {
    expect(logic.shouldDealerHit(makeHand(17, true))).toBe(true);
  });

  it('stands on hard 18', () => {
    expect(logic.shouldDealerHit(makeHand(18, false))).toBe(false);
  });

  it('stands on soft 18', () => {
    expect(logic.shouldDealerHit(makeHand(18, true))).toBe(false);
  });
});
