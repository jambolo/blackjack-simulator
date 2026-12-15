import { Hand, Card, BlackjackRules } from './types';
import { HandCalculator, Deck } from './blackjack-engine';
import { OptimizedBasicStrategy, StrategyManager, resolveAction } from './strategy-loader';
import { HiLoCounter } from './card-counter';

export class PlayerLogic {
  private rules: BlackjackRules;
  private stats: {
    surrenders: number;
    doubles: number;
    splits: number;
  };
  private strategy: OptimizedBasicStrategy;

  constructor(rules: BlackjackRules, stats: { surrenders: number; doubles: number; splits: number }) {
    this.rules = rules;
    this.stats = stats;
    this.strategy = StrategyManager.getStrategy(this.rules);
  }

  /**
   * Initialize the strategy for this ruleset (public method)
   */
  initialize(): void {
    this.strategy = StrategyManager.getStrategy(this.rules);
  }

  /**
   * Plays all player hands according to basic strategy
   * @param playerHand The initial player hand
   * @param dealerUpCard The dealer's up card value (ace = 11)
   * @param deck The deck to deal cards from
   * @param cardCounter The card counter to track dealt cards
   * @param canSplit Whether splitting is allowed (default: true)
   * @param splitCount Current number of splits (default: 0)
   * @returns Array of final player hands after all decisions
   */
  playPlayerHands(
    playerHand: Hand,
    dealerUpCard: number,
    deck: Deck,
    cardCounter: HiLoCounter,
    canSplit: boolean = true,
    splitCount: number = 0
  ): Hand[] {
    const strategy = this.strategy;
    const rules = this.rules;
    const up = dealerUpCard;
    const hands: Hand[] = [playerHand];
    let currentHandIndex = 0;

    while (currentHandIndex < hands.length) {
      const h = hands[currentHandIndex];

      if (h.total > 21 || h.surrendered || h.isBlackjack) {
        currentHandIndex++;
        continue;
      }

      const isPair = HandCalculator.canSplit(h.cards);
      const canSplitHand =
        canSplit && isPair && splitCount < 3 &&
        (h.cards[0].rank !== 'A' || !h.splitAces || rules.resplitAces);
      const canSurrender = !h.fromSplit && h.cards.length === 2 && rules.lateSurrender;
      const canDouble = h.cards.length === 2 && (!h.fromSplit || rules.doubleAfterSplit);

      // Split-ace freeze: only a further split is allowed
      if (h.splitAces && !rules.hitAfterSplitAces) {
        if (
          isPair && canSplitHand &&
          resolveAction(
            strategy.getPairCode(HandCalculator.pairRank(h.cards[0]), up),
            canDouble, canSurrender, canSplitHand
          ) === 'split'
        ) {
          this.performSplit(h, deck, cardCounter, hands);
          splitCount++;
          this.stats.splits++;
          continue;
        }
        currentHandIndex++;
        continue;
      }

      // Pair chart first
      if (isPair) {
        const pairCode = strategy.getPairCode(HandCalculator.pairRank(h.cards[0]), up);
        if (pairCode === 'P' || pairCode === 'Rp') {
          const pa = resolveAction(pairCode, canDouble, canSurrender, canSplitHand);
          if (pa === 'split') {
            this.performSplit(h, deck, cardCounter, hands);
            splitCount++;
            this.stats.splits++;
            continue;
          }
          if (pa === 'surrender') {
            h.surrendered = true;
            this.stats.surrenders++;
            currentHandIndex++;
            continue;
          }
        }
      }

      const action = resolveAction(
        strategy.getTotalCode(h.total, h.soft, up),
        canDouble, canSurrender, false
      );

      if (action === 'surrender') {
        h.surrendered = true;
        this.stats.surrenders++;
        currentHandIndex++;
      } else if (action === 'double') {
        this.performDouble(h, deck, cardCounter);
        this.stats.doubles++;
        currentHandIndex++;
      } else if (action === 'hit') {
        this.performHit(h, deck, cardCounter);
        if (h.total > 21) {
          currentHandIndex++;
        }
      } else {
        currentHandIndex++;
      }
    }

    return hands;
  }

  /**
   * Performs a split operation on the given hand
   */
  private performSplit(hand: Hand, deck: Deck, cardCounter: HiLoCounter, hands: Hand[]): void {
    if (!deck.hasEnoughCards(2)) {
      throw new Error('Not enough cards to complete split operation');
    }
    const wasAces = hand.cards[0].rank === 'A';
    const secondCard = hand.cards.pop() as Card;
    const newHand = this.createHand([secondCard], hand.bet);
    hand.fromSplit = true;
    newHand.fromSplit = true;
    hand.splitAces = wasAces;
    newHand.splitAces = wasAces;

    const card1 = deck.deal();
    const card2 = deck.deal();
    cardCounter.countCard(card1);
    cardCounter.countCard(card2);
    hand.cards.push(card1);
    newHand.cards.push(card2);

    this.recalculateHand(hand);
    this.recalculateHand(newHand);
    hands.push(newHand);
  }

  /**
   * Performs a double down action
   */
  private performDouble(hand: Hand, deck: Deck, cardCounter: HiLoCounter): void {
    hand.doubled = true;
    hand.bet *= 2;
    if (!deck.hasEnoughCards(1)) {
      throw new Error('Not enough cards to complete double operation');
    }
    const card = deck.deal();
    cardCounter.countCard(card);
    hand.cards.push(card);
    this.recalculateHand(hand);
  }

  /**
   * Performs a hit action
   */
  private performHit(hand: Hand, deck: Deck, cardCounter: HiLoCounter): void {
    if (!deck.hasEnoughCards(1)) {
      throw new Error('Not enough cards to complete hit operation');
    }
    const card = deck.deal();
    cardCounter.countCard(card);
    hand.cards.push(card);
    this.recalculateHand(hand);
  }

  /**
   * Creates a new hand with the given cards and bet
   */
  private createHand(cards: Card[] = [], bet: number = 1): Hand {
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
      bet,
    };
  }

  /**
   * Recalculates hand totals and properties after adding cards
   */
  private recalculateHand(hand: Hand): void {
    const { total, soft } = HandCalculator.calculateHand(hand.cards);
    hand.total = total;
    hand.soft = soft;
    hand.isBlackjack = !hand.fromSplit && HandCalculator.isBlackjack(hand.cards);
  }
}