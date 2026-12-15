# Design

This document explains how the Blackjack Simulator works: how a run is split across workers, how each round is played, how strategy decisions are made, and how statistics are computed. For building and contributing, see [DEVELOPMENT.md](../DEVELOPMENT.md).

## Goals

- Estimate the house edge of a rule set by simulating large numbers of rounds of basic-strategy play.
- Show how the player's expectation varies with the Hi-Lo true count.
- Run entirely in the browser with no backend, fast enough to simulate 100,000+ shoes interactively.

## Overview

```text
┌──────────────────────── Main thread ────────────────────────┐
│ App.tsx                                                      │
│   rules, shoeCount (localStorage)                            │
│        │                                                     │
│        ▼                                                     │
│ runSimulationMultiThreaded()                                 │
│   MultiThreadedSimulator                                     │
│     splits shoes ─────────┬───────────┬───────────┐          │
└───────────────────────────┼───────────┼───────────┼──────────┘
                            ▼           ▼           ▼
                        Worker 0    Worker 1 …  Worker N-1   (N ≤ 8)
                        BlackjackGame (own Deck, counter, stats)
                            │ progress (every 1%)   │ final PartialStats
                            ▼                       ▼
                MultiThreadedSimulator merges PartialStats
                            │
                            ▼
                 SimulationStats → result components
```

The simulation core in `src/lib/` is plain TypeScript with no UI dependencies, so the same code runs in workers and, as a fallback, on the main thread.

## Data model

Defined in `src/lib/types.ts`.

- **`BlackjackRules`**: `deckCount` (1, 2, 6), `penetration` (0.5–2 decks), `dealerHitsSoft17`, `doubleAfterSplit`, `resplitAces`, `hitAfterSplitAces`, `lateSurrender`. `VALID_PENETRATIONS` lists the penetrations allowed for each deck count.
- **`Card`**: `suit`, `rank` (`A`, `2`–`10`, `J`, `Q`, `K`), and `value` (A = 11, face cards = 10).
- **`Hand`**: cards, `total`, `soft`, `isBlackjack`, `doubled`, `surrendered`, and `bet` (in units of the initial bet).
- **`GameResult`**: the final player hands, the dealer hand, a per-hand outcome (`win`, `loss`, `push`, `blackjack`), and `netWin` for the round.
- **`SimulationStats`**: totals for the run, plus `trueCountFrequency` and `trueCountStats` keyed by integer true count.
- **`TrueCountStats`**: per-true-count hands, outcomes, `netWinnings`, `betAmount`, and `totalReturns`.

## Running a simulation

### Starting

`App.tsx` calls `runSimulationMultiThreaded(rules, shoeCount, onProgress, abortSignal)`.

- If `Worker` is unavailable, it runs `runSimulation()` from `simulator.ts` on the main thread.
- Otherwise it creates a `MultiThreadedSimulator`. If that rejects (for example, a worker throws), it **re-runs the whole simulation on the main thread**.

### Splitting the work

`MultiThreadedSimulator` uses `min(navigator.hardwareConcurrency || 4, 8)` workers, reduced further if there are fewer shoes than workers. Shoes are divided evenly; the first `shoeCount % workers` workers get one extra.

Each worker is a module worker created from `simulation-worker.ts`. It receives a `SimulationTask` (`rules`, `targetShoes`, `workerId`) and runs its own `BlackjackGame`. Workers share no state, so there is no locking and results are independent.

Each worker uses `Math.random()` for shuffling. Runs aren't seeded and can't be reproduced exactly.

### Messages

Workers send `WorkerMessage` objects:

| `type` | When | `data` |
| --- | --- | --- |
| `start` | Worker begins | `targetShoes` |
| `progress` | Every 1% of the worker's shoes | `progress`, `partialStats` |
| `complete` | Worker finishes | `partialStats` |
| `error` | An exception is thrown | `error` message |

### Progress

On each `progress` message, the simulator records that worker's percentage and reports the average across workers, capped at 99% until all workers finish. Partial stats from progress messages are discarded and the UI receives empty stats, so only the progress bar updates during a run.

### Merging results

When a worker sends `complete`, its `PartialStats` are added to a running total: counters are summed and the true-count maps are merged key by key. When every worker has finished, `finalizeStats()` derives win rate, house edge, and standard deviation from the totals, and the workers are terminated.

### Cancelling

Clicking **Stop** aborts the `AbortController`. `MultiThreadedSimulator` terminates all workers and ignores any messages still in flight. The promise from `runSimulation()` never settles after an abort; `App.tsx` resets its own state when the user stops the run. The single-threaded fallback can't be cancelled.

## Playing a round

`BlackjackGame.playHand()` in `src/lib/simulator.ts` plays one round with a 1-unit initial bet.

1. **Reshuffle if needed.** If fewer than `floor(penetration × 52)` cards remain, the shoe is rebuilt and shuffled, the counter is reset, and `totalShoes` is incremented.
2. **Record the true count.** The rounded true count before the deal is stored for the round and counted in `trueCountFrequency`.
3. **Deal.** Player, dealer, player, dealer. The dealer's first card is the upcard. All four cards are counted immediately, including the hole card.
4. **Dealer peek.** If the dealer has blackjack, the round ends: a player blackjack pushes and anything else loses.
5. **Player plays** each hand (see below).
6. **Dealer plays** only if at least one player hand is neither busted nor surrendered. The dealer hits below 17, and hits soft 17 when `dealerHitsSoft17` is set.
7. **Settle** each hand (see below) and update statistics.

### Deck

`Deck` (`blackjack-engine.ts`) builds `deckCount × 52` cards and shuffles them with Fisher–Yates. `deal()` pops from the end. A shoe is never topped up; it's replaced when it drops below the penetration threshold.

### Hand values

`HandCalculator.calculateHand()` counts every ace as 11, then converts aces to 1 while the total exceeds 21. A hand is soft if an ace is still counted as 11. Blackjack is any two-card hand with an ace and a ten-value card.

### Player decisions

`PlayerLogic.playPlayerHands()` processes a list of hands, starting with the original one. For each hand that isn't busted, surrendered, or a blackjack:

1. **Surrender**: only on the original hand's first two cards, when `lateSurrender` is on and the chart says surrender for that hard total.
2. **Split**: if the two cards have equal value, the chart says split, fewer than 3 splits have been made (4 hands maximum), and (for aces after the first split) `resplitAces` is on. The second card moves to a new hand and each hand gets one new card. If aces were split and `hitAfterSplitAces` is off, the hand stands.
3. **Hit, stand, or double**: looked up from the soft or hard chart. Doubling is allowed on any two-card hand, and on split hands only with `doubleAfterSplit`. A double doubles the bet, draws one card, and ends the hand.

Hitting repeats until the hand stands or busts, then the next hand is played.

### Settlement

`BlackjackGame.calculateResults()` settles each hand in this order:

| Condition | Outcome | Net (× hand bet) |
| --- | --- | --- |
| Surrendered | loss | −0.5 |
| Player busts | loss | −1 |
| Dealer busts | win (or blackjack) | +1 (+1.5 for blackjack) |
| Player blackjack, dealer doesn't have one | blackjack | +1.5 |
| Dealer blackjack, player doesn't have one | loss | −1 |
| Higher total | win / loss | ±1 |
| Equal totals | push | 0 |

## Strategy

### Strategy files

Basic strategy charts live in `src/assets/strategies/` as JSON:

```json
{
  "meta": {
    "decks": [4, 8],
    "peek_style": "American",
    "dealer_stands_on_soft_17": false,
    "double_after_split_allowed": true,
    "surrender_allowed": true,
    "surrender_type": "late"
  },
  "dealer_upcards": ["2", "3", "4", "5", "6", "7", "8", "9", "10", "A"],
  "actions": {
    "hard": { "16": { "2": "S", "…": "…", "A": "Rh" } },
    "soft": { "18": { "2": "Ds", "…": "…" } },
    "pair": { "8":  { "2": "P",  "…": "…" } }
  },
  "legend": { "Rh": "Surrender if allowed, otherwise hit" }
}
```

- `hard` is keyed by total (5–21), `soft` by soft total (13–21), and `pair` by rank (`2`–`10`, `A`). Each maps a dealer upcard to an action code.
- Action codes: `H` hit, `S` stand, `P` split, `Dh`/`Ds` double (otherwise hit/stand), and `Rh`/`Rs`/`Rp` surrender (otherwise hit/stand/split).
- `meta` and `legend` are informational. `meta.dealer_stands_on_soft_17` and `meta.surrender_allowed` set the chart's display name. `meta.decks` isn't used.

There are four charts, all for 4–8 decks with DAS: H17 and S17, each with late surrender (`LS`) and without (`NS`).

### Loading

1. `strategy-registry.ts` imports the JSON files at build time and converts each with `convertStrategyFile()`:
   - `Dh` and `Ds` become `D`; `Rh`, `Rs`, and `Rp` become `R`.
   - A surrender table is extracted from the `hard` rows that contain `R…` codes.
   - Rows for hard 4 and soft 12 are added as always-hit.
2. `getStrategyData(rules)` picks a chart by key `<h17|s17>-das-<ls|ns>`, from `dealerHitsSoft17` and `lateSurrender`. Unknown keys fall back to `s17-das-ns`.
3. `loadBasicStrategy()` turns the tables into nested `Map`s keyed by total (or rank) and dealer upcard value (A = 11).
4. `StrategyManager` caches one `OptimizedBasicStrategy` per key, so each worker converts each chart once.

The same 4–8 deck charts are used for 1- and 2-deck games, and the DAS chart is used even when `doubleAfterSplit` is off (the rule still controls whether doubling is allowed).

### Lookups

`OptimizedBasicStrategy` answers three questions: `shouldSurrender()`, `shouldSplitPair()`, and `shouldHit()` (returning hit, stand, or double). A `D` that can't be taken becomes a hit. Missing entries fall back to simple rules (for example, hit hard 8 or less, stand on 17 or more). If no chart loads at all, `PlayerLogic` falls back to a hard-coded approximate basic strategy.

## Card counting

`HiLoCounter` (`card-counter.ts`) uses the Hi-Lo system: 2–6 count +1, 7–9 count 0, and 10–A count −1.

- **Running count**: the sum over all cards dealt from the current shoe.
- **Decks remaining**: `(deckCount × 52 − cardsDealt) / 52`, floored at 0.5.
- **True count**: running count ÷ decks remaining, rounded to the nearest integer when used as a bin key.

Every dealt card is counted as soon as it's dealt, including the dealer's hole card. The true count used for a round is the one before the deal.

## Statistics

### Per-round accounting

After each round, `BlackjackGame.updateStats()`:

- increments `totalHands` (one per round, however many split hands it had);
- adds `netWin` to `netWinnings`;
- adds each hand's outcome to wins, losses, pushes, or blackjacks (blackjacks also count as wins);
- updates the same fields in `trueCountStats` for the round's true count;
- adds `netWin × betSize(trueCount)` to that bin's `totalReturns`.

Doubles, splits, and surrenders are counted by `PlayerLogic` as they happen.

### Derived values

| Value | Formula |
| --- | --- |
| Win rate | wins ÷ (wins + losses) × 100 (pushes excluded) |
| House edge | −netWinnings ÷ totalHands × 100 |
| "Standard deviation" | \|netWinnings\| ÷ √totalHands |
| Average win per hand (per true count) | bin netWinnings ÷ bin hands |

### Betting spread

The betting returns table applies this spread after the fact. Every round is played with a 1-unit bet, and its `netWin` is multiplied by the bet for that true count:

| True count | Bet (units) |
| --- | --- |
| ≤ −3 | 0 |
| −2 to 0 | 0.5 |
| 1 to 4 | true count |
| ≥ 5 | 8 (see known issues) |

## UI

`App.tsx` holds the state: rules and shoe count (persisted with `useLocalStorage` under the keys `blackjack-rules` and `simulation-config`), the running flag, progress, final stats, timing, and the notification `Snackbar`.

| Component | Role |
| --- | --- |
| `RuleConfiguration` | Rule controls; limits penetration to `VALID_PENETRATIONS` for the deck count |
| `StrategyStatus` | Shows which chart `getStrategyData()` selects |
| `SimulationConfiguration` | Shoe count (1 to 100,000,000) |
| `SimulationProgress` | Progress bar |
| `PerformanceStats` | Duration, hands per second, cores |
| `SimulationResults` | Overview, outcomes, and actions tabs; JSON export |
| `TrueCountWinRates` | Average win per hand by true count (lazy-loaded Recharts chart; bins with fewer than 10 hands omitted) |
| `BettingReturns` | Bet size and total returns per true count |

`main.tsx` wraps the app in an MUI `ThemeProvider` and a `react-error-boundary` `ErrorBoundary` that renders `ErrorFallback`.

## Known issues

These are current behaviors that differ from what the UI or a casino would do:

- **Bet size mismatch.** `totalReturns` is computed in the worker with `BlackjackGame.calculateBetSize()`, which bets the true count with no cap. The `betAmount` shown in the table comes from `calculateBetSize()` in `multi-threaded-simulator.ts`, which caps at 8. For true counts of 5 and above, the table shows a bet of 8 but returns are computed with a bet equal to the true count.
- **"Standard deviation"** is \|net\| ÷ √n, not the standard deviation of per-round results.
- **Split blackjacks.** An ace and a ten-value card after a split is treated as a blackjack and paid 3:2.
- **`Ds` with three or more cards** hits instead of standing, because `Ds` is collapsed to `D` and an unavailable double becomes a hit.
- **First hand never resplits.** After a split, the original hand plays its next action in the same pass, so a new pair there isn't split again. Hands created by a split can be resplit.
- **Hit after split aces** is only blocked on the original hand. The second ace hand can still hit.
- **Shoe count.** A worker stops as soon as its shoe counter reaches the target, after playing one round of the final shoe. Each worker's last shoe is barely played.
- **No live statistics.** Progress messages carry partial stats, but they're replaced with empty stats before reaching the UI.
- **Fallback re-runs everything** on the main thread if any worker fails, which freezes the UI and can't be cancelled.
