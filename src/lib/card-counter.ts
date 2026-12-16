import { Card } from './types';

export class HiLoCounter {
  private runningCount: number = 0;
  private cardsDealt: number = 0;
  private totalDecks: number;

  constructor(totalDecks: number) {
    this.totalDecks = totalDecks;
  }

  /**
   * Get Hi-Lo value for a card from its blackjack value (no allocation)
   * Low cards (value 2-6): +1
   * Neutral cards (value 7-9): 0
   * High cards (value 10 or 11, i.e. 10, J, Q, K, A): -1
   */
  private getHiLoValue(card: Card): number {
    const value = card.value;
    if (value <= 6) return 1;
    if (value <= 9) return 0;
    return -1;
  }

  /**
   * Process a card and update the running count
   */
  countCard(card: Card): void {
    this.runningCount += this.getHiLoValue(card);
    this.cardsDealt++;
  }

  /**
   * Process multiple cards
   */
  countCards(cards: readonly Card[]): void {
    for (const card of cards) {
      this.countCard(card);
    }
  }

  /**
   * Get the current running count
   */
  getRunningCount(): number {
    return this.runningCount;
  }

  /**
   * Get the estimated number of decks remaining
   */
  getDecksRemaining(): number {
    const cardsRemaining = (this.totalDecks * 52) - this.cardsDealt;
    return Math.max(0.5, cardsRemaining / 52); // Minimum 0.5 decks
  }

  /**
   * Get the true count (running count × 52 / cards remaining, at least 26)
   */
  getTrueCount(): number {
    const cardsRemaining = this.totalDecks * 52 - this.cardsDealt;
    return (this.runningCount * 52) / Math.max(26, cardsRemaining);
  }

  /**
   * Get the true count floored to an integer (e.g. -0.5 → -1, 1.5 → 1)
   */
  getTrueCountInteger(): number {
    return Math.floor(this.getTrueCount());
  }

  /**
   * Reset the counter for a new shoe
   */
  reset(totalDecks: number): void {
    this.runningCount = 0;
    this.cardsDealt = 0;
    this.totalDecks = totalDecks;
  }

  /**
   * Get current counter state for debugging
   */
  getState(): {
    runningCount: number;
    cardsDealt: number;
    decksRemaining: number;
    trueCount: number;
    trueCountInteger: number;
  } {
    return {
      runningCount: this.runningCount,
      cardsDealt: this.cardsDealt,
      decksRemaining: this.getDecksRemaining(),
      trueCount: this.getTrueCount(),
      trueCountInteger: this.getTrueCountInteger()
    };
  }
}