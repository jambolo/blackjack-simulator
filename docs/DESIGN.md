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

The simulation core in `src/lib/` is plain TypeScript with no UI dependencies, so the same code runs in workers, and on the main thread only when Web Workers are unavailable.

## Data model

Defined in `src/lib/types.ts`.

- **`BlackjackRules`**: `deckCount` (1, 2, 6), `penetration` (0.5–2 decks), `dealerHitsSoft17`, `doubleAfterSplit`, `resplitAces`, `hitAfterSplitAces`, `lateSurrender`. `VALID_PENETRATIONS` lists the penetrations allowed for each deck count.
- **`Card`**: `suit`, `rank` (`A`, `2`–`10`, `J`, `Q`, `K`), and `value` (A = 11, face cards = 10).
- **`Hand`**: cards, `total`, `soft`, `isBlackjack`, `doubled`, `surrendered`, `fromSplit` (the hand was produced by a split), `splitAces` (the split pair was aces), and `bet` (in units of the initial bet).
- **`GameResult`**: the final player hands, the dealer hand, a per-hand outcome (`win`, `loss`, `push`, `blackjack`), and `netWin` for the round.
- **`SimulationStats`**: totals for the run; `sumSquaredNetWin` (Σ netWin² over rounds, in units²); the derived `winRate`, `houseEdge`, `standardDeviation` (per round, in units) and `houseEdgeStandardError` (percent); plus `trueCountFrequency` and `trueCountStats` keyed by integer (floored) true count. `PartialStats` holds the same raw fields without the derived ones; workers send it and `finalizeStats()` derives the rest.
- **`TrueCountStats`**: per-true-count hands, outcomes, `netWinnings`, `betAmount`, and `totalReturns`.

## Running a simulation

### Starting

`App.tsx` calls `runSimulationMultiThreaded(rules, shoeCount, onProgress, abortSignal)`.

- The shoe count must be an integer of at least 1; otherwise the promise rejects with a `RangeError`.
- If the signal is already aborted, it rejects with an `AbortError`.
- If `Worker` is unavailable, it uses `runSimulation()` from `simulator.ts` on the main thread, in batches of 200 shoes. It yields between batches with `setTimeout`, honours the abort signal, and reports progress.
- Otherwise it creates a `MultiThreadedSimulator`. A worker failure rejects with `Worker <id> error: <message>`; nothing is re-run on the main thread.

### Splitting the work

`getEffectiveWorkerCount(shoeCount)` returns `min(navigator.hardwareConcurrency || 4, 8, shoeCount)` (at least 1), or 1 when `Worker` is unavailable (`isMultiThreadedSupported()`). It equals the number of workers created. Shoes are divided evenly; the first `shoeCount % workers` workers get one extra.

Each worker is a module worker created from `simulation-worker.ts`, which only assigns `self.onmessage` and calls `runWorkerTask(task, post)` from `worker-task.ts` (side-effect free, so testable). The task is a `SimulationTask` (`rules`, `targetShoes`, `workerId`) and runs its own `BlackjackGame` through `playShoes()`. Workers share no state, so there is no locking and results are independent.

Each worker uses `Math.random()` for shuffling. Runs aren't seeded and can't be reproduced exactly.

### Messages

`SimulationTask`, `PartialStats`, and `WorkerMessage` (a discriminated union on `type`) are defined in `types.ts`; main-thread code imports them with `import type`. `runWorkerTask` posts `WorkerMessage` objects:

| `type` | When | `data` |
| --- | --- | --- |
| `start` | Worker begins | `targetShoes` |
| `progress` | Every 1% of the worker's shoes, capped at 99 | `progress`, `partialStats` |
| `complete` | Worker finishes | `partialStats` |
| `error` | An exception is thrown | `error` message |

### Progress

The simulator keeps each worker's latest `partialStats` snapshot (replaced, not added). On each `progress` message it sums the latest snapshots and passes the live stats to the UI with the average progress across workers, capped at 99% until all workers finish.

### Merging results

When every worker has sent `complete`, the final snapshots are summed: counters are added and the true-count maps are merged key by key. `finalizeStats()` derives win rate, house edge, and standard deviation from the totals, `onProgress(100, final)` is called, the promise resolves, and the workers are terminated.

### Cancelling

Clicking **Stop** aborts the `AbortController`. The listener is registered with `{ once: true }` and removed when the run settles. `MultiThreadedSimulator` terminates all workers, ignores any messages still in flight, and rejects with a `DOMException` named `AbortError`. The main-thread path also rejects with `AbortError` between batches. `App.tsx` treats `AbortError` as a normal stop, shows other errors as `Simulation failed: <message>`, and resets its state in `finally` only for the current run.

## Playing a round

`BlackjackGame.playHand()` in `src/lib/simulator.ts` plays one round with a 1-unit initial bet.

1. **Mark the round start.** `Deck.startRound()` records where the round begins. After the round, if fewer than `floor(penetration × 52)` cards remain, the shoe is complete: `totalShoes` is incremented, the shoe is reset and reshuffled in place, and the counter is reset. A run of N shoes plays exactly N complete shoes and no round of shoe N+1. `playShoes(game, targetShoes, onShoeComplete?)` is the single loop used by the worker task, `runSimulation()`, and the Monte Carlo test; `getCompletedShoes()` is its cheap accessor, and `getStats()` (which copies) is called only for progress and final results. A round-start reshuffle happens only after `loadCards` with a script shorter than the threshold, and no shoe is counted.
2. **Record the true count.** The floored true count before the deal is stored for the round and counted in `trueCountFrequency`.
3. **Deal and play**, by `peekStyle`. Every card is counted as soon as it's dealt.
   - **American** (`playAmericanRound`):
     1. Deal player, dealer, player, dealer. The dealer's first card is the upcard.
     2. **Dealer peek.** If the dealer has blackjack, the round ends: a player blackjack pushes and anything else loses.
     3. **Player plays** each hand (see below).
     4. **Dealer plays** only if at least one player hand is neither busted, surrendered, nor a blackjack.
   - **European / ENHC** (`playEuropeanRound`):
     1. Deal player, dealer, player. The dealer has only the upcard; there is no peek.
     2. **Player plays** each hand (see below).
     3. If any player hand is not busted, the dealer draws a second card. A dealer blackjack beats every hand except a player blackjack (push); doubled and split hands lose their full bet, and a surrender is voided and loses the full bet.
     4. **Dealer plays** on only if the dealer has no blackjack and at least one player hand is neither busted, surrendered, nor a blackjack.

   The dealer hits below 17, and hits soft 17 when `dealerHitsSoft17` is set.
7. **Settle** each hand (see below) and update statistics.

### Deck

`Deck` (`blackjack-engine.ts`) builds `deckCount × 52` cards once, shuffles them in place (Fisher–Yates), and deals by index. `startRound()` marks the round start. If the shoe runs out mid-round, `deal()` reshuffles the discards (the cards dealt before the round) and keeps dealing; it never throws. Cards in play stay out of the reshuffle, and `onMidRoundReshuffle(inPlay)` lets `BlackjackGame` reset the Hi-Lo counter and recount the in-play cards. With no discards (a short `loadCards` script) the full shoe is reshuffled.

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
| Surrendered | loss | −0.5 (−1 against a dealer blackjack, European only) |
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
- `meta` selects the chart (decks range and the three booleans) and sets the display name; `legend` is informational.

There are 48 charts, named `<1D|2D|6D>_<H17|S17>_<DAS|NDAS>_<LS|NS><-american|_ENHC>.json`. The prefix sets `meta.decks`:

| Prefix | `meta.decks` |
| --- | --- |
| `1D` | `[1, 1]` |
| `2D` | `[2, 2]` |
| `6D` | `[4, 8]` (4-8 decks) |

`meta.dealer_stands_on_soft_17` is true iff `S17`, `meta.double_after_split_allowed` iff `DAS`, `meta.surrender_allowed` iff `LS`, `meta.peek_style` is `American` for `-american` and `European` for `_ENHC`. A test checks every file name agrees with its `meta` and that every file in the folder is registered.

### Loading

1. `strategy-registry.ts` imports all 48 charts at build time. Codes are kept verbatim (`H`, `S`, `P`, `Dh`, `Ds`, `Rh`, `Rs`, `Rp`).
2. `validateStrategyFile(file, label)` checks every chart when the module loads. Hard rows 5–21, soft rows 13–21, and pair rows 2–10 and `A` must be present, and every row must have all ten upcards 2–10 and `A`. Hard and soft cells allow only `H`, `S`, `Dh`, `Ds`, `Rh`, `Rs`. Pair cells allow `H`, `S`, `P`, `Dh`, `Ds`, `Rh`, `Rs`, `Rp`. A defect throws an `Error` naming the chart, section, row, and upcard.
3. After validation, always-hit rows are added for hard 4 and soft 12, the hands (2,2 and A,A) that cannot be split.
4. `selectChart(rules)` picks a chart by `meta`, never by file name: `meta.peek_style` matches `peekStyle` (`American`/`European`), `meta.decks[0] <= deckCount <= meta.decks[1]`, `meta.dealer_stands_on_soft_17 === !dealerHitsSoft17`, `meta.double_after_split_allowed === doubleAfterSplit`, `meta.surrender_allowed === lateSurrender`. Zero matches throws `No strategy chart for ...`; more than one throws `Multiple strategy charts for ...`. There is no fallback. `getStrategyData(rules)` returns the selected chart's data. The display name is `Basic Strategy - <summary>` and the summary (`<decks>, <H17|S17>, <DAS|NDAS>, <LS|NS>`, plus `, ENHC` for European charts) comes from `meta`.
5. At module load, every UI rule combination (`UI_RULE_COMBINATIONS`: American/European x 1, 2 and 6 decks x H17/S17 x DAS on/off x late surrender on/off = 48) is passed to `selectChart`. A gap or overlap throws at import.
6. `StrategyManager.getStrategy` caches one strategy per key `<deckCount>d-<h17|s17>-<das|ndas>-<ls|ns>` (for example `6d-h17-das-ns`). Load errors propagate to the caller.

`doubleAfterSplit` also controls whether doubling after a split is allowed in play.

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

`HiLoCounter` (`card-counter.ts`) uses the Hi-Lo system: 2–6 count +1, 7–9 count 0, and 10–A count −1. The tag is derived from `card.value` (≤ 6 → +1, ≤ 9 → 0, otherwise −1) with no allocation per card.

- **Running count**: the sum over all cards dealt from the current shoe.
- **Decks remaining**: `(deckCount × 52 − cardsDealt) / 52`, floored at 0.5.
- **True count**: running count ÷ decks remaining, computed as running count × 52 ÷ cards remaining (at least 26) so there is a single rounding and whole-number true counts are exact; floored to an integer (`Math.floor`) when used as a bin key: −0.5 → −1, −1.5 → −2, 0.5 → 0, 1.5 → 1. The true count is used only for statistics binning and the betting spread; play decisions never read it.

Every dealt card is counted as soon as it's dealt, including the dealer's hole card. The true count used for a round is the one before the deal.

## Statistics

### Per-round accounting

After each round, `BlackjackGame.updateStats()`:

- increments `totalHands` (one per round, however many split hands it had);
- adds `netWin` to `netWinnings`;
- adds `netWin²` to `sumSquaredNetWin`;
- adds each hand's outcome to wins, losses, pushes, or blackjacks (blackjacks also count as wins);
- updates the same fields in `trueCountStats` for the round's true count;
- adds `netWin × calculateBetSize(trueCount)` to that bin's `totalReturns` (`calculateBetSize()` in `src/lib/betting.ts`).

It computes no derived rates.

Doubles, splits, and surrenders are counted by `PlayerLogic` as they happen.

### Derived values

`finalizeStats()` in `src/lib/simulator.ts` computes these on read, for every progress update and for the final result, from the raw `PartialStats` (one game, or the sum merged across workers); nothing is derived per round. With n = totalHands:

| Value | Formula |
| --- | --- |
| Win rate | wins ÷ (wins + losses) × 100 (pushes excluded) |
| House edge | −netWinnings ÷ n × 100 |
| Standard deviation | √(sumSquaredNetWin ÷ n − (netWinnings ÷ n)²), in units per round |
| Standard error of house edge | standard deviation ÷ √n × 100 (percent) |
| Bin win rate and bet | bin wins ÷ (bin wins + bin losses) × 100; `betAmount` = `calculateBetSize(trueCount)` |
| Average win per hand (per true count) | bin netWinnings ÷ bin hands |

Every value is 0 when its denominator is 0.

### Betting spread

The betting returns table applies this spread after the fact. Its single source is `calculateBetSize()` in `src/lib/betting.ts`, used for both the bet shown and the returns. Every round is played with a 1-unit bet, and its `netWin` is multiplied by the bet for that true count:

| True count | Bet (units) |
| --- | --- |
| ≤ −3 | 0 |
| −2 to 0 | 0.5 |
| 1 to 4 | true count |
| ≥ 5 | 8 |

`summarizeBettingReturns()` in `src/lib/betting.ts` builds the table. Total returns and the average cover all true counts; the average is per round over all rounds (total returns ÷ total rounds). The table aggregates true counts ≤ −3 and ≥ 9 into one column each.

## UI

`App.tsx` holds the state: rules and shoe count (persisted with `useLocalStorage` under the keys `blackjack-rules` and `simulation-config`), the running flag, progress, final stats, timing, and the notification `Snackbar`. Stored values pass through `sanitizeRules` and `sanitizeSimulationConfig` (`src/lib/settings.ts`). At run start `App` captures a `RunSettings` snapshot, stores it with the final stats, and passes it to `SimulationResults` for "Strategy Used" and the JSON export. Rule and shoe-count controls are disabled while running.

| Component | Role |
| --- | --- |
| `RuleConfiguration` | Rule controls; limits penetration (labelled "Decks Left at Reshuffle") to `VALID_PENETRATIONS` for the deck count |
| `StrategyStatus` | Shows which chart `getStrategyData()` selects |
| `SimulationConfiguration` | Shoe count as free text, committed on blur or Enter, clamped to 1 to 100,000,000, with the message "Enter a whole number from 1 to 100,000,000" when invalid; caption `Multi-threaded simulation using N workers` or `Single-threaded simulation (Web Workers unavailable)` |
| `SimulationProgress` | Progress bar plus live stats (hands, shoes, win rate, net) and `Multi-threaded processing on N workers` or `Single-threaded processing` |
| `PerformanceStats` | Duration, hands per second, and number of workers (`Workers` tile) |
| `SimulationResults` | `Overview`, `Hand Outcomes`, `Player Actions`, and `Card Counting` tabs; JSON export |
| `TrueCountWinRates` | Average win per hand by true count (lazy-loaded Recharts chart; bins with fewer than 10 hands omitted; `Count Range` shows the smallest to largest plotted true count; bins outside the display range are listed even when nothing is plotted) |
| `BettingReturns` | Bet size and total returns per true count, with aggregated `≤ -3` and `≥ 9` tail columns; totals and the per-round average over all true counts |

`main.tsx` wraps the app in an MUI `ThemeProvider` and a `react-error-boundary` `ErrorBoundary` that renders `ErrorFallback`, whose "Try Again" clears both storage keys before resetting.

Typography uses the system font stack (no web fonts).
