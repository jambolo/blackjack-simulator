import { BlackjackRules } from './types';
import { getStrategyData } from './strategy-registry';

// Chart action codes, kept verbatim from the strategy files
export type StrategyAction = 'H' | 'S' | 'P' | 'Dh' | 'Ds' | 'Rh' | 'Rs' | 'Rp';
export type PlayerAction = 'hit' | 'stand' | 'double' | 'split' | 'surrender';

export interface BasicStrategyData {
  name: string;
  hardTotals: Record<string, Record<string, StrategyAction>>;
  softTotals: Record<string, Record<string, StrategyAction>>;
  pairs: Record<string, Record<string, StrategyAction>>;
}

export interface OptimizedStrategy {
  name: string;
  hardTotals: Map<number, Map<number, StrategyAction>>;
  softTotals: Map<number, Map<number, StrategyAction>>;
  pairs: Map<string, Map<number, StrategyAction>>;
}

function toDealerMap(dealerActions: Record<string, StrategyAction>): Map<number, StrategyAction> {
  const dealerMap = new Map<number, StrategyAction>();
  for (const [dealer, action] of Object.entries(dealerActions)) {
    dealerMap.set(dealer === 'A' ? 11 : parseInt(dealer, 10), action);
  }
  return dealerMap;
}

/**
 * Loads a basic strategy into Map-based structures for fast lookup
 */
export function loadBasicStrategy(rules: BlackjackRules): OptimizedStrategy {
  const strategyData = getStrategyData(rules);
  const optimized: OptimizedStrategy = {
    name: strategyData.name,
    hardTotals: new Map(),
    softTotals: new Map(),
    pairs: new Map(),
  };
  for (const [total, dealerActions] of Object.entries(strategyData.hardTotals)) {
    optimized.hardTotals.set(parseInt(total, 10), toDealerMap(dealerActions));
  }
  for (const [total, dealerActions] of Object.entries(strategyData.softTotals)) {
    optimized.softTotals.set(parseInt(total, 10), toDealerMap(dealerActions));
  }
  for (const [rank, dealerActions] of Object.entries(strategyData.pairs)) {
    optimized.pairs.set(rank, toDealerMap(dealerActions));
  }
  return optimized;
}

/**
 * Resolves a chart code to a concrete player action given what is currently allowed.
 * Returns null when the code cannot be carried out (split not allowed).
 */
export function resolveAction(
  code: StrategyAction,
  canDouble: boolean,
  canSurrender: boolean,
  canSplit: boolean
): PlayerAction | null {
  switch (code) {
    case 'H': return 'hit';
    case 'S': return 'stand';
    case 'Dh': return canDouble ? 'double' : 'hit';
    case 'Ds': return canDouble ? 'double' : 'stand';
    case 'Rh': return canSurrender ? 'surrender' : 'hit';
    case 'Rs': return canSurrender ? 'surrender' : 'stand';
    case 'P': return canSplit ? 'split' : null;
    case 'Rp': return canSurrender ? 'surrender' : canSplit ? 'split' : null;
  }
}

/**
 * Basic strategy lookup class; throws on any missing row or cell
 */
export class OptimizedBasicStrategy {
  private strategy: OptimizedStrategy;

  constructor(strategy: OptimizedStrategy) {
    this.strategy = strategy;
  }

  getPairCode(pairRank: string, dealerUpCard: number): StrategyAction {
    const row = this.strategy.pairs.get(pairRank);
    if (!row) {
      throw new Error(`Strategy has no pair row '${pairRank}' (dealer upcard ${dealerUpCard})`);
    }
    const code = row.get(dealerUpCard);
    if (code === undefined) {
      throw new Error(`Strategy has no pair cell '${pairRank}' for dealer upcard ${dealerUpCard}`);
    }
    return code;
  }

  getTotalCode(total: number, soft: boolean, dealerUpCard: number): StrategyAction {
    const section = soft ? 'soft' : 'hard';
    const row = (soft ? this.strategy.softTotals : this.strategy.hardTotals).get(total);
    if (!row) {
      throw new Error(`Strategy has no ${section} row '${total}' (dealer upcard ${dealerUpCard})`);
    }
    const code = row.get(dealerUpCard);
    if (code === undefined) {
      throw new Error(`Strategy has no ${section} cell '${total}' for dealer upcard ${dealerUpCard}`);
    }
    return code;
  }
}

/**
 * Strategy manager that handles loading and caching of strategies
 */
export class StrategyManager {
  private static cache = new Map<string, OptimizedBasicStrategy>();
  
  /**
   * Gets the appropriate strategy for the given rules, loading if necessary
   */
  static getStrategy(rules: BlackjackRules): OptimizedBasicStrategy {
    const cacheKey = this.getCacheKey(rules);
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }
    
    const optimizedStrategy = loadBasicStrategy(rules);
    const strategy = new OptimizedBasicStrategy(optimizedStrategy);
    this.cache.set(cacheKey, strategy);
    return strategy;
  }
  
  /**
   * Generate a cache key based on rules
   */
  private static getCacheKey(rules: BlackjackRules): string {
    const dealerRule = rules.dealerHitsSoft17 ? 'h17' : 's17';
    const surrenderRule = rules.lateSurrender ? 'ls' : 'ns';
    return `${dealerRule}-das-${surrenderRule}`;
  }
  
  /**
   * Clears the strategy cache (useful for testing or rule changes)
   */
  static clearCache(): void {
    this.cache.clear();
  }
  
  /**
   * Pre-loads strategies for common rule sets to improve performance
   */
  static preloadCommonStrategies(): void {
    const commonRuleSets: BlackjackRules[] = [
      { deckCount: 6, dealerHitsSoft17: true, doubleAfterSplit: true, resplitAces: false, hitAfterSplitAces: false, lateSurrender: false, penetration: 1.5 },
      { deckCount: 6, dealerHitsSoft17: false, doubleAfterSplit: true, resplitAces: false, hitAfterSplitAces: false, lateSurrender: false, penetration: 1.5 },
      { deckCount: 1, dealerHitsSoft17: false, doubleAfterSplit: true, resplitAces: false, hitAfterSplitAces: false, lateSurrender: false, penetration: 0.5 },
    ];
    
    commonRuleSets.forEach(rules => this.getStrategy(rules));
  }
}