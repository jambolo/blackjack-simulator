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
- **`Hand`**: cards, `total`, `soft`, `isBlackjack`, `doubled`, `surrendered`, `fromSplit` (the hand was produced by a split), `splitAces` (the split pair was aces), and `bet` (in units of the initial bet).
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
6. **Dealer plays** only if at least one player hand is neither busted, surrendered, nor a blackjack. The dealer hits below 17, and hits soft 17 when `dealerHitsSoft17` is set.
7. **Settle** each hand (see below) and update statistics.

### Deck

`Deck` (`blackjack-engine.ts`) builds `deckCount × 52` cards and shuffles them with Fisher–Yates. `deal()` pops from the end. A shoe is never topped up; it's replaced when it drops below the penetration threshold.

### Hand values

`HandCalculator.calculateHand()` counts every ace as 11, then converts aces to 1 while the total exceeds 21. A hand is soft if an ace is still counted as 11. Blackjack is an ace and a ten-value card as a two-card hand that did not come from a split.

### Player decisions

`PlayerLogic.playPlayerHands()` processes a list of hands, starting with the original one, with at most 3 splits (4 hands). For each hand:

1. Skip the hand if it is busted, surrendered, or a blackjack.
2. Work out the options. `canSplit` needs an equal-value pair, fewer than 3 splits, and (unless the hand is a split-ace hand) `resplitAces` for aces. `canSurrender` needs the original, non-split two-card hand and `lateSurrender`. `canDouble` needs two cards and either a hand not from a split or `doubleAfterSplit`.
3. If the hand is a split-ace hand and `hitAfterSplitAces` is off, it gets exactly one card and stands. The exception is A,A when aces may be resplit and the pair chart says split. This applies to every split-ace hand.
4. Pair chart first. If the hand is a pair and its code is `P` or `Rp`, resolve it. On split, the second card moves to a new hand, each hand gets one card, and the same hand is evaluated again, so it can be resplit. On surrender the hand is done. Otherwise fall through.
5. Resolve the hard or soft chart code: surrender, double (doubles the bet, draws one card, ends the hand), hit (repeat), or stand.

Surrender happens only on the original two-card hand, through `Rh` or `Rs` (hard chart) or `Rp` (pair chart). Soft rows contain no `R` code, so soft hands never surrender.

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

1. `strategy-registry.ts` imports the JSON files at build time. Codes are kept verbatim (`H`, `S`, `P`, `Dh`, `Ds`, `Rh`, `Rs`, `Rp`).
2. `validateStrategyFile(file, label)` checks every chart when the module loads. Hard rows 5–21, soft rows 13–21, and pair rows 2–10 and `A` must be present, and every row must have all ten upcards 2–10 and `A`. Hard and soft cells allow only `H`, `S`, `Dh`, `Ds`, `Rh`, `Rs`. Pair cells allow `H`, `S`, `P`, `Dh`, `Ds`, `Rh`, `Rs`, `Rp`. A defect throws an `Error` naming the chart, section, row, and upcard.
3. After validation, always-hit rows are added for hard 4 and soft 12, the hands (2,2 and A,A) that cannot be split.
4. `getStrategyData(rules)` picks a chart by key `<h17|s17>-das-<ls|ns>`, from `dealerHitsSoft17` and `lateSurrender`. An unknown key throws `Unknown strategy key: <key>`.
5. `StrategyManager.getStrategy` caches one strategy per key. Load errors propagate to the caller.

The same 4–8 deck charts are used for 1- and 2-deck games, and the DAS chart is used even when `doubleAfterSplit` is off (the rule still controls whether doubling is allowed).

### Lookups

`strategy-loader.ts` exposes two raw lookups:

- `getPairCode(pairRank, upcard)` returns the pair-chart code. Ten-value ranks (`10`, `J`, `Q`, `K`) are normalised to `10` with `HandCalculator.pairRank`.
- `getTotalCode(total, soft, upcard)` returns the hard- or soft-chart code.

`resolveAction(code, canDouble, canSurrender, canSplit)` turns a code into an action:

| Code | Action |
| --- | --- |
| `H` | Hit |
| `S` | Stand |
| `Dh` | Double, else hit |
| `Ds` | Double, else stand |
| `Rh` | Surrender, else hit |
| `Rs` | Surrender, else stand |
| `P` | Split, else fall through to the hard or soft chart |
| `Rp` | Surrender, else split, else fall through to the hard or soft chart |

A missing row or cell throws; there are no fallbacks.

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
- **Shoe count.** A worker stops as soon as its shoe counter reaches the target, after playing one round of the final shoe. Each worker's last shoe is barely played.
- **No live statistics.** Progress messages carry partial stats, but they're replaced with empty stats before reaching the UI.
- **Fallback re-runs everything** on the main thread if any worker fails, which freezes the UI and can't be cancelled.
