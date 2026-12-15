import { BlackjackRules, Hand, Card, GameResult, SimulationStats, PartialStats, TrueCountStats } from './types';
import { calculateBetSize } from './betting';
import { Deck, HandCalculator } from './blackjack-engine';
import { PlayerLogic } from './player-logic';
import { DealerLogic } from './dealer-logic';
import { HiLoCounter } from './card-counter';
import type { Rng } from './rng';

export interface BlackjackGameOptions {
  rng?: Rng;
  deck?: Deck;
}

export function finalizeStats(raw: PartialStats): SimulationStats {
  const n = raw.totalHands;
  const decisions = raw.wins + raw.losses;
  const winRate = decisions > 0 ? (raw.wins / decisions) * 100 : 0;
  const houseEdge = n > 0 ? -(raw.netWinnings / n) * 100 : 0;
  const standardDeviation =
    n > 0 ? Math.sqrt(Math.max(0, raw.sumSquaredNetWin / n - (raw.netWinnings / n) ** 2)) : 0;
  const houseEdgeStandardError = n > 0 ? (standardDeviation / Math.sqrt(n)) * 100 : 0;

  const trueCountStats: Record<number, TrueCountStats> = {};
  for (const key of Object.keys(raw.trueCountStats)) {
    const bin = raw.trueCountStats[Number(key)];
    const binDecisions = bin.wins + bin.losses;
    trueCountStats[Number(key)] = {
      ...bin,
      winRate: binDecisions > 0 ? (bin.wins / binDecisions) * 100 : 0,
      betAmount: calculateBetSize(Number(key)),
    };
  }

  return {
    ...raw,
    winRate,
    houseEdge,
    standardDeviation,
    houseEdgeStandardError,
    trueCountFrequency: { ...raw.trueCountFrequency },
    trueCountStats,
  };
}

export class BlackjackGame {
  private deck: Deck;
  private rules: BlackjackRules;
  private stats: PartialStats;
  private playerLogic: PlayerLogic;
  private dealerLogic: DealerLogic;
  private cardCounter: HiLoCounter;
  private currentHandTrueCount: number = 0;

  constructor(rules: BlackjackRules, options: BlackjackGameOptions = {}) {
    this.rules = rules;
    this.deck = options.deck ?? new Deck(rules.deckCount, options.rng);
    this.stats = this.initializeStats();
    this.playerLogic = new PlayerLogic(rules, this.stats);
    this.dealerLogic = new DealerLogic(rules);
    this.cardCounter = new HiLoCounter(rules.deckCount);
    this.deck.onMidRoundReshuffle = (inPlay) => {
      this.cardCounter.reset(rules.deckCount);
      this.cardCounter.countCards(inPlay);
    };
  }

  private initializeStats(): PartialStats {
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
    };
  }

  private createHand(cards: Card[] = [], bet: number = 1): Hand {
    const { total, soft } = HandCalculator.calculateHand(cards);
    return {
      cards,
      total,
      soft,
      isBlackjack: HandCalculator.isBlackjack(cards),
      doubled: false,
      surrendered: false,
      fromSplit: false,
      splitAces: false,
      bet,
    };
  }

  private playDealerHand(dealerHand: Hand): Hand {
    return this.dealerLogic.playDealerHand(dealerHand, this.deck, this.cardCounter);
  }

  private playPlayerHand(playerHand: Hand, dealerUpCard: number): Hand[] {
    return this.playerLogic.playPlayerHands(playerHand, dealerUpCard, this.deck, this.cardCounter);
  }

  private calculateResults(playerHands: Hand[], dealerHand: Hand): GameResult {
    const results: ('win' | 'loss' | 'push' | 'blackjack')[] = [];
    let netWin = 0;

    for (const playerHand of playerHands) {
      let result: 'win' | 'loss' | 'push' | 'blackjack';
      let winAmount: number;

      if (playerHand.surrendered) {
        // A dealer blackjack (possible only with no hole card) voids the surrender
        result = 'loss';
        winAmount = dealerHand.isBlackjack ? -playerHand.bet : -playerHand.bet * 0.5;
      } else if (playerHand.total > 21) {
        result = 'loss';
        winAmount = -playerHand.bet;
      } else if (dealerHand.total > 21) {
        if (playerHand.isBlackjack) {
          result = 'blackjack';
          winAmount = playerHand.bet * 1.5; // 3:2 payout
        } else {
          result = 'win';
          winAmount = playerHand.bet;
        }
      } else if (playerHand.isBlackjack && !dealerHand.isBlackjack) {
        result = 'blackjack';
        winAmount = playerHand.bet * 1.5; // 3:2 payout
      } else if (dealerHand.isBlackjack && !playerHand.isBlackjack) {
        result = 'loss';
        winAmount = -playerHand.bet;
      } else if (playerHand.total > dealerHand.total) {
        result = 'win';
        winAmount = playerHand.bet;
      } else if (playerHand.total < dealerHand.total) {
        result = 'loss';
        winAmount = -playerHand.bet;
      } else {
        result = 'push';
        winAmount = 0;
      }

      results.push(result);
      netWin += winAmount;
    }

    return {
      playerHands,
      dealerHand,
      results,
      netWin,
    };
  }

  playHand(): GameResult {

    if (this.deck.needsNewShoe(this.rules.penetration)) {
      this.deck.reset(this.rules.deckCount);
      this.cardCounter.reset(this.rules.deckCount);
    }
    this.deck.startRound();

    const trueCountAtStart = this.cardCounter.getTrueCountInteger();
    this.currentHandTrueCount = trueCountAtStart;
    
    if (this.stats.trueCountFrequency[trueCountAtStart]) {
      this.stats.trueCountFrequency[trueCountAtStart]++;
    } else {
      this.stats.trueCountFrequency[trueCountAtStart] = 1;
    }

    const result = this.rules.peekStyle === 'european' ? this.playEuropeanRound() : this.playAmericanRound();
    this.updateStats(result);
    this.finishShoeIfNeeded();
    return result;
  }

  private dealCard(): Card {
    const card = this.deck.deal();
    this.cardCounter.countCard(card);
    return card;
  }

  // Dealer takes a hole card and peeks for blackjack before the player acts.
  private playAmericanRound(): GameResult {
    const playerCard1 = this.dealCard();
    const dealerCard1 = this.dealCard();
    const playerCard2 = this.dealCard();
    const dealerCard2 = this.dealCard();

    const playerHand = this.createHand([playerCard1, playerCard2]);
    const dealerHand = this.dealerLogic.createHand([dealerCard1, dealerCard2]);

    if (this.dealerLogic.hasBlackjack(dealerHand)) {
      return this.calculateResults([playerHand], dealerHand);
    }

    const dealerUpCard = this.dealerLogic.getUpCardValue(dealerHand);
    const finalPlayerHands = this.playPlayerHand(playerHand, dealerUpCard);

    if (finalPlayerHands.some((h) => h.total <= 21 && !h.surrendered && !h.isBlackjack)) {
      this.playDealerHand(dealerHand);
    }

    return this.calculateResults(finalPlayerHands, dealerHand);
  }

  // No hole card: dealer draws a second card only after the player acts, and a dealer
  // blackjack then takes every bet still in play, including doubles, splits and surrenders.
  private playEuropeanRound(): GameResult {
    const playerCard1 = this.dealCard();
    const dealerCard1 = this.dealCard();
    const playerCard2 = this.dealCard();

    const playerHand = this.createHand([playerCard1, playerCard2]);
    const dealerHand = this.dealerLogic.createHand([dealerCard1]);

    const dealerUpCard = this.dealerLogic.getUpCardValue(dealerHand);
    const finalPlayerHands = this.playPlayerHand(playerHand, dealerUpCard);

    const unbusted = finalPlayerHands.filter((h) => h.total <= 21);
    if (unbusted.length > 0) {
      dealerHand.cards.push(this.dealCard());
      const { total, soft } = HandCalculator.calculateHand(dealerHand.cards);
      dealerHand.total = total;
      dealerHand.soft = soft;
      dealerHand.isBlackjack = HandCalculator.isBlackjack(dealerHand.cards);
      if (!dealerHand.isBlackjack && unbusted.some((h) => !h.surrendered && !h.isBlackjack)) {
        this.playDealerHand(dealerHand);
      }
    }

    return this.calculateResults(finalPlayerHands, dealerHand);
  }

  private finishShoeIfNeeded(): void {
    if (this.deck.needsNewShoe(this.rules.penetration)) {
      this.stats.totalShoes++;
      this.deck.reset(this.rules.deckCount);
      this.cardCounter.reset(this.rules.deckCount);
    }
  }

  private initializeTrueCountStats(trueCount: number): void {
    if (!this.stats.trueCountStats[trueCount]) {
      this.stats.trueCountStats[trueCount] = {
        hands: 0,
        wins: 0,
        losses: 0,
        pushes: 0,
        blackjacks: 0,
        netWinnings: 0,
        winRate: 0,
        betAmount: calculateBetSize(trueCount),
        totalReturns: 0,
      };
    }
  }

  private updateStats(result: GameResult): void {
    this.stats.totalHands++;
    this.stats.netWinnings += result.netWin;
    this.stats.sumSquaredNetWin += result.netWin * result.netWin;

    // Initialize true count stats if needed
    this.initializeTrueCountStats(this.currentHandTrueCount);
    const tcStats = this.stats.trueCountStats[this.currentHandTrueCount];
    
    // Update true count stats
    tcStats.hands++;
    tcStats.netWinnings += result.netWin;
    
    // Calculate returns based on bet size
    tcStats.totalReturns += result.netWin * tcStats.betAmount;

    for (let i = 0; i < result.results.length; i++) {
      const outcome = result.results[i];
      switch (outcome) {
        case 'win':
          this.stats.wins++;
          tcStats.wins++;
          break;
        case 'loss':
          this.stats.losses++;
          tcStats.losses++;
          break;
        case 'push':
          this.stats.pushes++;
          tcStats.pushes++;
          break;
        case 'blackjack':
          this.stats.blackjacks++;
          this.stats.wins++; // Blackjack counts as a win
          tcStats.blackjacks++;
          tcStats.wins++; // Blackjack counts as a win
          break;
      }
    }
  }

  getStats(): SimulationStats {
    return finalizeStats(this.stats);
  }

  getCompletedShoes(): number {
    return this.stats.totalShoes;
  }
}

export function playShoes(
  game: BlackjackGame,
  targetShoes: number,
  onShoeComplete?: (completedShoes: number) => void
): void {
  while (game.getCompletedShoes() < targetShoes) {
    const before = game.getCompletedShoes();
    game.playHand();
    if (game.getCompletedShoes() !== before) {
      onShoeComplete?.(game.getCompletedShoes());
    }
  }
}

export async function runSimulation(
  rules: BlackjackRules,
  targetShoes: number = 1000,
  onProgress?: (progress: number, stats: SimulationStats) => void,
  abortSignal?: AbortSignal
): Promise<SimulationStats> {
  const abortError = () => new DOMException('Simulation aborted', 'AbortError');
  if (abortSignal?.aborted) throw abortError();

  const game = new BlackjackGame(rules);

  const BATCH = 200;
  let done = 0;
  while (done < targetShoes) {
    if (abortSignal?.aborted) throw abortError();
    playShoes(game, Math.min(done + BATCH, targetShoes));
    done = game.getCompletedShoes();
    onProgress?.(Math.min((done / targetShoes) * 100, 99), game.getStats());
    await new Promise((r) => setTimeout(r, 0));
  }

  const finalStats = game.getStats();
  onProgress?.(100, finalStats);
  return finalStats;
}
