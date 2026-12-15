import { Card, Hand, BlackjackRules } from './types';
import type { Rng } from './rng';

export class Deck {
  private readonly built: Card[] = [];
  private builtCount = 0;
  private cards: Card[] = [];
  private next = 0;
  private roundStart = 0;
  // In-play cards carried across a mid-round reshuffle (not part of `cards`).
  private carried: Card[] = [];
  // Former in-play cards that became discards after a mid-round reshuffle.
  private extraDiscards: Card[] = [];
  private readonly rng: Rng;
  onMidRoundReshuffle: ((inPlay: readonly Card[]) => void) | null = null;

  constructor(deckCount: number, rng: Rng = Math.random) {
    this.rng = rng;
    this.build(deckCount);
    this.restoreAll();
    this.shuffle();
  }

  private build(deckCount: number): void {
    this.built.length = 0;
    this.builtCount = deckCount;
    const suits: Card['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks: Card['rank'][] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

    for (let deck = 0; deck < deckCount; deck++) {
      for (const suit of suits) {
        for (const rank of ranks) {
          this.built.push({
            suit,
            rank,
            value: rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(rank) ? 10 : parseInt(rank)
          });
        }
      }
    }
  }

  // Puts every built card back in the shoe (undealt) and clears bookkeeping.
  private restoreAll(): void {
    this.cards.length = 0;
    for (const c of this.built) this.cards.push(c);
    this.next = 0;
    this.roundStart = 0;
    this.carried = [];
    this.extraDiscards = [];
  }

  // Fisher-Yates over cards[from..end)
  private shuffleFrom(from: number): void {
    for (let i = this.cards.length - 1; i > from; i--) {
      const j = from + Math.floor(this.rng() * (i - from + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
  }

  // Reshuffles the undealt cards in place
  shuffle(): void {
    this.shuffleFrom(this.next);
  }

  // Cards dealt before this call are discards; cards dealt after it are in play.
  startRound(): void {
    if (this.carried.length > 0) {
      for (const c of this.carried) this.extraDiscards.push(c);
      this.carried = [];
    }
    this.roundStart = this.next;
  }

  deal(): Card {
    if (this.next >= this.cards.length) {
      this.reshuffleMidRound();
    }
    return this.cards[this.next++];
  }

  private reshuffleMidRound(): void {
    const inPlay = this.carried.concat(this.cards.slice(this.roundStart, this.next));
    const hasDiscards = this.roundStart > 0 || this.extraDiscards.length > 0;
    if (hasDiscards) {
      const discards = this.cards.slice(0, this.roundStart).concat(this.extraDiscards);
      this.cards = discards;
      this.extraDiscards = [];
      this.carried = inPlay;
    } else {
      this.cards = this.built.slice();
      this.carried = inPlay;
    }
    this.next = 0;
    this.roundStart = 0;
    this.shuffleFrom(0);
    this.onMidRoundReshuffle?.(inPlay);
  }

  // Replaces undealt cards so deal() returns cards[0], cards[1], ... in order
  loadCards(cards: Card[]): void {
    this.cards = cards.slice();
    this.next = 0;
    this.roundStart = 0;
    this.carried = [];
    this.extraDiscards = [];
  }

  hasEnoughCards(count: number): boolean {
    return this.cards.length - this.next >= count;
  }

  // Returns true if there are not enough cards remaining in the shoe to play a hand.
  // `penetration` is the minimum number of decks required, so the minimum number of cards required is
  // Math.floor(penetration * 52). This number is assumed to be less than the total number of decks in a shoe.
  // `totalDecks` is unused and can be removed.
  needsNewShoe(penetration: number, totalDecks: number): boolean {
    return this.cards.length - this.next < Math.floor(penetration * 52);
  }

  getRemainingCards(): number {
    return this.cards.length - this.next;
  }

  reset(deckCount: number): void {
    if (deckCount !== this.builtCount) this.build(deckCount);
    this.restoreAll();
    this.shuffle();
  }
}

export class HandCalculator {
  static calculateHand(cards: Card[]): { total: number; soft: boolean } {
    let total = 0;
    let aces = 0;

    for (const card of cards) {
      if (card.rank === 'A') {
        aces++;
        total += 11;
      } else {
        total += card.value;
      }
    }

    // Convert aces from 11 to 1 if total > 21
    while (total > 21 && aces > 0) {
      total -= 10;
      aces--;
    }

    const soft = aces > 0; // true if at least one ace is counted as 11
    return { total, soft };
  }

  static isBlackjack(cards: Card[]): boolean {
    if (cards.length !== 2) return false;
    const hasAce = cards.some(card => card.rank === 'A');
    const hasTen = cards.some(card => card.value === 10);
    return hasAce && hasTen;
  }

  static isBusted(total: number): boolean {
    return total > 21;
  }

  static pairRank(card: Card): string {
    return card.value === 10 ? '10' : card.rank;
  }

  static canSplit(cards: Card[]): boolean {
    return cards.length === 2 && cards[0].value === cards[1].value;
  }
}