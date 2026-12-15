# ISSUES

Machine-oriented issue list. Input for an AI that plans fixes. Not user documentation.

## Meta

- Baseline: commit `e91c7a0` (2026-12-14). All `path:line` refs are against this commit.
- Delta reviewed: `4adde02..e91c7a0`. No logic changed in `src/lib/` or `src/components/`. Fixed by that commit: dev-mode rethrow in `ErrorFallback`, stale `kill` script, Spark leftovers. Introduced or exposed by it: UI-01..UI-04 (dependency bumps to MUI 9.6.0, react-error-boundary 6.1.7).
- Evidence tags:
  - `[run]` reproduced by executing `src/lib` in Node (scripted decks or Monte Carlo).
  - `[render]` reproduced by server-rendering the MUI component against installed `node_modules`.
  - `[tool]` reported by `pnpm exec tsc --noEmit` / `pnpm exec vite build`.
  - `[read]` from code reading only; not executed.
- Not executed: the app in a browser. All UI findings are `[render]`, `[tool]` or `[read]`.
- Tool status at baseline: `pnpm run lint` clean; `pnpm exec vite build` succeeds (one chunk-size warning); `pnpm exec tsc --noEmit` fails with 34 errors.
- Severity: `S1` materially wrong simulation results; `S2` wrong output, broken UI behaviour or broken tooling; `S3` minor or edge case; `S4` cleanup, latent, performance.
- Fields per issue: `sev`, `ev` (evidence), `where`, `problem`, `fix`, optional `deps`, `test`, `docs`.

## Measured baselines

Use as regression targets. 6 decks, penetration 2, DAS on, no RSA, no HSA, no surrender, 300k shoes (about 11.4M rounds), 2-sigma about ±0.07 pp.

| Rules | Baseline house edge | With SIM-01 + SIM-02 patched |
| --- | --- | --- |
| H17 | 0.410% | 0.653% |
| S17 | 0.178% | 0.447% |

- Patched values match commonly published basic-strategy figures for these rules (roughly 0.64% and 0.43%); treat published figures as approximate and confirm against an independent calculator before using them as hard thresholds.
- Late-surrender baseline (H17, 150k shoes): 0.356%. Not re-measured with patches; SIM-04 and SIM-06 affect it.
- Baseline blackjack outcomes per round: 4.87%. Expected about 4.53% (4.75% naturals minus pushes against dealer naturals). The excess is SIM-01.
- Cards consumed in one round: max observed 22 over about 18M rounds (RSA and HSA on). Minimum cards at round start is 26.
- Share of rounds by true-count bin at penetration 0.5: TC > 8 is 1.6% (6 decks), 2.7% (2 decks), 2.0% (1 deck). At 6 decks penetration 2 it is 0.05%.

## Fix groups and ordering

- `G-HAND` = SIM-01, SIM-02, SIM-03, SIM-04. One change: add per-hand state to `Hand` (`fromSplit: boolean`, `splitAces: boolean`) and restructure the `playPlayerHands` loop. Fixing SIM-03 alone makes SIM-04 worse (surrender check would then run on post-split hands at index 0), so do them together.
- `G-ACTION` = SIM-05, SIM-06, SIM-15. One change: stop collapsing chart codes; resolve `Dh/Ds/Rh/Rs/Rp` at decision time with `{canDouble, canSurrender, canSplit}`.
- `G-ACTION` and `G-HAND` touch the same decision path; plan them as one unit of work.
- `G-BET` = SIM-09, UI-09, UI-10.
- `G-MUI` = UI-01, UI-02, UI-03, UI-04, then BLD-01.
- `G-RUN` = SIM-07, SIM-17, WRK-01, WRK-02, WRK-03, WRK-05, PERF-01. All touch the run loop and worker protocol.
- BLD-02 (tests, injectable RNG) should land before or with `G-HAND`/`G-ACTION` so those fixes get regression tests.
- Every fix that changes behaviour listed in docs must apply DOC-02.

---

## SIM: simulation core (`src/lib`)

### SIM-01 Split A+10 treated as natural blackjack
- sev: S1
- ev: [run] split A,A drawing K gives `isBlackjack: true`
- where: `src/lib/player-logic.ts:216-217`, `:363-368`; payout at `src/lib/simulator.ts:103-112`
- problem: `recalculateHand` recomputes `isBlackjack` from any two cards. Split hands with A+10 pay 3:2, beat a non-natural dealer 21, and are skipped as "blackjack" in the play loop. Inflates `blackjacks` count and player EV (largest single contributor to the 0.25 pp house-edge understatement).
- fix: `isBlackjack` true only for the original two-card hand. Set `fromSplit` on both hands in `performSplit`; `recalculateHand` must set `isBlackjack = false` when `fromSplit`.
- test: A,A split, draw K: both hands `isBlackjack === false`; a split 21 vs dealer 3-card 21 pushes; vs dealer 20 pays +1.

### SIM-02 Second split-ace hand is played normally
- sev: S1
- ev: [run] A,A split; second hand A,5 doubled and drew
- where: `src/lib/player-logic.ts:96-99`
- problem: the one-card-only rule (`hitAfterSplitAces === false`) is applied only to the hand being split in the current loop iteration. The hand pushed to the end of the list has no marker and later hits or doubles.
- fix: mark both hands `splitAces = true` in `performSplit`. At loop top, when `splitAces && !rules.hitAfterSplitAces`, the hand is final unless it is A,A and resplit is allowed (`resplitAces`, split limit not reached).
- test: with HSA off, every split-ace hand has exactly 2 cards and `doubled === false`.

### SIM-03 A hand that was just split is never resplit
- sev: S2
- ev: [run] 8,8 vs 6 drawing 8 stands on 8,8; 2,2 vs 5 drawing 2 hits 2,2
- where: `src/lib/player-logic.ts:89-104`
- problem: after `performSplit` the code falls through to hit/stand/double for the current hand in the same iteration. The pair check is not re-run. Only hands appended by a split can be split again. With `resplitAces` on and HSA off, the first hand keeps A,A as soft 12.
- fix: after a successful split, `continue` without advancing `currentHandIndex` so the hand is re-evaluated from the top (split-ace freeze, pair check, then action).
- deps: SIM-04 (surrender guard must use `fromSplit`, not `handIndex`), SIM-02.
- test: 8,8 vs 6 with draws 8,8,8 produces 4 hands; split count capped at 3.

### SIM-04 Pairs are surrendered by hard total before the pair chart is consulted
- sev: S1 (when late surrender is on)
- ev: [run] 8,8 vs 10 with S17 + LS returns `surrendered: true`, 0 splits
- where: `src/lib/player-logic.ts:81`, `:129-141`
- problem: surrender is checked first using the hard-total row. 8,8 is hard 16, so 8,8 vs 9/10 (both charts) and vs A (S17 chart) surrenders although the pair chart says `P`. Only `Rp` (8,8 vs A, H17 LS) should surrender.
- fix: for a two-card pair, read the pair chart first: `P` → split; `Rp` → surrender if allowed, else split; anything else → fall through to the hard/soft chart. Surrender is allowed only when `!hand.fromSplit && cards.length === 2 && rules.lateSurrender`.
- test: LS on: 8,8 vs 9 and vs 10 split (both charts); 8,8 vs A surrenders under H17 and splits under S17; 10,6 vs 10 surrenders.

### SIM-05 `Ds` becomes hit when doubling is unavailable
- sev: S1
- ev: [run] A,2 vs 2 (H17) drawing 5 (soft 18) hits again
- where: `src/lib/strategy-registry.ts:50`; `src/lib/strategy-loader.ts:137-139`, `:207`
- problem: `Ds` and `Dh` are both converted to `D`; an unavailable `D` always becomes hit. Affected cells: soft 18 vs 2-6 (H17) or 3-6 (S17), soft 19 vs 6 (H17), on hands with 3+ cards or post-split hands when DAS is off.
- fix: `G-ACTION`. Keep `Dh`/`Ds` distinct; `Ds` without double → stand.
- test: soft 18 with 3 cards vs 5 stands; soft 19 with 3 cards vs 6 (H17) stands; soft 17 with 3 cards vs 4 hits.

### SIM-06 `Rs` and `Rp` become hit / no-split when surrender is unavailable
- sev: S1 (H17 + late surrender)
- ev: [run] 5,4 vs A (H17 LS) drawing 8 (hard 17) hits again and busts
- where: `src/lib/strategy-registry.ts:51-53`; `src/lib/strategy-loader.ts:126-129`, `:204-209`, `:212-215`
- problem: `Rh`, `Rs`, `Rp` are all converted to `R`. `shouldHit` maps `R` to hit (default branch), so hard 17 vs A with 3+ cards hits. `shouldSplitPair` sees `R` (not `P`) for 8,8 vs A, so a post-split 8,8 vs A is not resplit. Additionally `getAction` uses `canDouble` as a proxy for "initial hand" and consults the surrender table by total for soft hands too (harmless today only because all affected soft cells are hit anyway).
- fix: `G-ACTION`. Keep `Rh`/`Rs`/`Rp` distinct; without surrender: `Rh` → hit, `Rs` → stand, `Rp` → split. Remove the derived `surrender` table (`extractSurrenderActions`) and the `canDouble` proxy; pass explicit `canSurrender`.
- test: H17 LS: hard 17 (3 cards) vs A stands; hard 16 (3 cards) vs 10 hits; soft hands never surrender.

### SIM-07 Shoe loop is off by one; last shoe of every worker gets one round
- sev: S2
- ev: [run] `targetShoes=1` → 0 hands; `=2` → 40 hands, 1 hand in last shoe
- where: `src/lib/simulator.ts:30`, `:141-145`, `:285`; `src/lib/simulation-worker.ts:55`
- problem: `totalShoes` starts at 1 and is incremented when a new shoe starts; loops exit when it equals the target, i.e. after one round of the final shoe. Runs with shoes ≤ worker count return zero hands while reporting the requested shoe count. Reported `totalShoes` always overstates completed shoes by one per worker.
- fix: count completed shoes. Start at 0; increment when `needsNewShoe` fires (the previous shoe is complete); stop when completed shoes equals the target and do not start another. Put the loop in one shared function used by both `runSimulation` and the worker.
- deps: SIM-17
- test: `targetShoes=1` (6 decks, penetration 2) plays about 40 rounds and reports `totalShoes === 1`; total rounds scale linearly with shoes for any worker count.

### SIM-08 "Standard deviation" is not a standard deviation
- sev: S2
- ev: [run] reported values 6 to 22 across runs of the same game
- where: `src/lib/multi-threaded-simulator.ts:229-231`; `src/lib/simulation-worker.ts:83-84`; `src/lib/simulator.ts:299-300`; shown at `src/components/SimulationResults.tsx:190-191`
- problem: value is `|netWinnings| / sqrt(totalHands)`. No second moment is tracked. With zero hands the single-threaded path yields `NaN`.
- fix: add `sumSquaredNetWin` (sum of per-round `netWin²`) to `SimulationStats` and `PartialStats`; sum across workers; `sd = sqrt(sumSq/n − (net/n)²)`. Expect about 1.1 to 1.2 units per round. Optionally show the standard error of house edge (`sd/sqrt(n) × 100`). Delete the dead per-worker computation.
- test: sd within 1.0 to 1.3 for default rules; stable across runs.

### SIM-09 Bet spread implemented three times with different logic
- sev: S2
- ev: [run] worker stats show `betAmount` 5,6,7,9 for TC 5,6,7,9
- where: `src/lib/simulator.ts:201-209` (computes `totalReturns`, no cap); `src/lib/multi-threaded-simulator.ts:4-14`, `:203` (sets displayed `betAmount`, caps at 8); `src/lib/utils.ts:1-9` (unused)
- problem: returns for TC 5-7 are computed with bets 5-7 while the table shows 8; returns for TC > 8 use the TC itself. Single-threaded fallback displays uncapped bets.
- fix: one exported `calculateBetSize(tc)` (≤ −3 → 0; −2..0 → 0.5; 1..4 → tc; ≥ 5 → 8) used by `BlackjackGame`; the combiner copies `betAmount` from worker stats or calls the same function. Delete the other copies.
- deps: `G-BET`
- test: `totalReturns[tc] === netWinnings[tc] × calculateBetSize(tc)` for every bin.

### SIM-10 Strategy selection ignores `doubleAfterSplit` and `deckCount`
- sev: S2
- ev: [read]
- where: `src/lib/strategy-registry.ts:175-190`; `src/lib/strategy-loader.ts:254-258`; `src/components/StrategyStatus.tsx:10-20`; chart `meta.decks` is `[4, 8]`, `meta.double_after_split_allowed` is `true` in all four files
- problem: key is `<h17|s17>-das-<ls|ns>` only. With DAS off or 1/2 decks the 4-8 deck DAS chart is used silently; `StrategyStatus` always shows "Loaded" and "DAS". An unknown key silently falls back to `s17-das-ns`. Results for those rule sets are not basic-strategy results.
- fix (full): add NDAS charts and 1-deck / 2-deck charts; extend the key and `StrategyManager.getCacheKey`. NDAS differences for 4-8 decks: 2,2 and 3,3 vs 2-3 → H; 4,4 vs 5-6 → H; 6,6 vs 2 → H.
- fix (minimum): compare `rules` with chart `meta` and show a warning chip in `StrategyStatus` and in results/export when they do not match; throw instead of silent fallback when the key is unknown.
- docs: `README.md:10`, `docs/DESIGN.md:173`, `CLAUDE.md` Gotchas

### SIM-11 Shoe exhaustion mid-round throws
- sev: S3
- ev: [read]; [run] no occurrence in about 18M rounds (max 22 cards per round vs 26 minimum available)
- where: `src/lib/blackjack-engine.ts:38-41`; `src/lib/player-logic.ts:203-205`, `:322-324`, `:335-337`; `src/lib/dealer-logic.ts:22-24`
- problem: the reshuffle check runs only at round start. A long multi-split round near the cut card at penetration 0.5 can run out of cards and throw, which triggers WRK-01. Probability is very low but non-zero on 100M-shoe runs.
- fix: when the shoe is empty mid-round, reshuffle the cards not in play (track in-play cards) and reset the counter to match, or draw from a fresh shuffled discard set. Do not throw.

### SIM-12 Dealer draws when the only live player hand is a natural
- sev: S3
- ev: [read]
- where: `src/lib/simulator.ts:175-178`
- problem: `hasNonBustedHands` counts a player natural, so the dealer draws cards that would not be drawn. Outcome is unaffected; card consumption and count are slightly off.
- fix: dealer plays only if at least one hand is not busted, not surrendered and not a natural.
- deps: SIM-01

### SIM-13 True-count rounding is asymmetric
- sev: S3
- ev: [run] `Math.round(-0.5) = -0`, `Math.round(-1.5) = -1`, `Math.round(1.5) = 2`
- where: `src/lib/card-counter.ts:74-76`
- problem: `Math.round` rounds halves toward +∞, so negative bins are shifted relative to positive bins.
- fix: pick one convention (floor, or round half away from zero), apply it, and document it in `docs/DESIGN.md` "Card counting".

### SIM-14 `resetStats()` detaches `PlayerLogic` and resets `totalShoes` inconsistently
- sev: S4
- ev: [read]
- where: `src/lib/simulator.ts:20-31`, `:268-270`
- problem: `PlayerLogic` holds a reference to the original stats object; `resetStats()` replaces it, so doubles/splits/surrenders would be written to the stale object. It also sets `totalShoes` to 0 while the constructor sets 1. Currently unused.
- fix: delete it, or reset fields in place.

### SIM-15 Silent strategy fallbacks hide chart errors
- sev: S3
- ev: [read]
- where: `src/lib/strategy-registry.ts:54`, `:185-187`; `src/lib/strategy-loader.ts:149-157`, `:165-171`, `:179-183`; `src/lib/player-logic.ts:31-37`, `:141-147`, `:176-191`, `:250-314`
- problem: unknown action codes become `H`; missing cells become `H`; a failed load falls back to a hard-coded strategy that is itself wrong in places (for example soft 13 can never double: `:287` returns before `:308`). Any chart defect produces silently wrong play.
- fix: validate each chart at load (hard 4-21, soft 12-21, pairs 2-10 and A, all 10 upcards, known codes only) and throw on failure; delete the hard-coded fallback strategy and the `|| 'H'` defaults.
- deps: `G-ACTION`

### SIM-16 Pair lookup uses rank while pair detection uses value
- sev: S4 (latent)
- ev: [read]
- where: `src/lib/blackjack-engine.ts:105-107`; `src/lib/player-logic.ts:175`
- problem: J,Q counts as a pair by value, but the chart lookup uses `cards[0].rank` (`J`), which has no row and defaults to no split. Harmless while tens are never split.
- fix: normalise ten-value ranks to `"10"` for the lookup.

### SIM-17 Iteration guard silently truncates a run
- sev: S4
- ev: [read]
- where: `src/lib/simulation-worker.ts:52-60`
- problem: `maxIterations = targetShoes × 100` breaks out of the loop with no error. Not reachable at current penetrations (max about 71 rounds per shoe), but it would report truncated results as complete.
- fix: remove after SIM-07, or post an `error` message.

---

## WRK: worker orchestration

### WRK-01 Any worker failure re-runs the whole simulation on the main thread
- sev: S2
- ev: [read]
- where: `src/lib/multi-threaded-simulator.ts:276-282`; `src/lib/simulator.ts:273-307`; `src/App.tsx:94-97`
- problem: the `catch` discards the error and calls `runSimulation`, which is `async` with no `await`: it blocks the UI thread for the entire run, ignores the abort signal and reports only at the end. The original error is never surfaced. `App.tsx` also swallows errors with a bare `catch`.
- fix: reject with the worker error and show its message in the notice. Keep the single-threaded path only for `typeof Worker === 'undefined'`, and make it yield (chunked batches via `setTimeout`/`await`) and honour `abortSignal`.

### WRK-02 Abort leaves the promise pending
- sev: S3
- ev: [read]
- where: `src/lib/multi-threaded-simulator.ts:39-44`, `:256-259`; `src/App.tsx:44-53`, `:98-101`
- problem: `abort()` terminates workers but neither resolves nor rejects, so `App`'s `finally` never runs and the closure leaks. The abort listener is never removed. A signal that is already aborted before the call is ignored.
- fix: reject with an `AbortError` on abort; register the listener with `{ once: true }`; check `abortSignal.aborted` on entry. `App` treats `AbortError` as a normal stop and relies on `finally` for cleanup.

### WRK-03 Live statistics are discarded
- sev: S3
- ev: [read]
- where: `src/lib/multi-threaded-simulator.ts:117-146`; `src/App.tsx:73-80`; `src/components/SimulationProgress.tsx:40-79`
- problem: `handleProgress` always passes empty stats; `App` ignores stats with `totalHands === 0`. The stats grid in `SimulationProgress` never renders. Workers still structured-clone full stats on every progress message.
- fix: keep the latest `partialStats` per worker (replace, do not add), sum the latest snapshots, and pass that to the callback. Alternatively remove `partialStats` from progress messages and delete the dead grid.

### WRK-04 Reported core count is not the worker count
- sev: S3
- ev: [read]
- where: `src/App.tsx:142`, `:182`; `src/components/PerformanceStats.tsx:16`; `src/components/SimulationProgress.tsx:85`; actual count at `src/lib/multi-threaded-simulator.ts:25`, `:51`
- problem: UI shows `navigator.hardwareConcurrency || 4`. Actual workers are `min(hardwareConcurrency || 4, 8, targetShoes)`. `isMultiThreaded` is hard-coded `true` even when the fallback ran.
- fix: export the effective worker count (or return it with the result) and display that.
- docs: `README.md:61`

### WRK-05 `targetShoes` is not validated
- sev: S3
- ev: [read]
- where: `src/lib/multi-threaded-simulator.ts:51-60`
- problem: `targetShoes = 0` creates zero workers and the promise never settles. `NaN` throws `RangeError` in `new Array(NaN)`, which triggers WRK-01. Reachable through corrupted localStorage (UI-07).
- fix: require a finite integer ≥ 1 at the entry point; reject otherwise.

### WRK-06 Worker protocol is untyped; worker entry module imported for types without `import type`
- sev: S4
- ev: [tool] built main chunk contains no worker `onmessage` handler (import is elided today)
- where: `src/lib/simulation-worker.ts:6-10`; `src/lib/multi-threaded-simulator.ts:2`
- problem: `data?: any`. The main thread imports types from a module whose top level assigns `self.onmessage`; safety depends on the bundler eliding the import.
- fix: move `WorkerMessage`, `SimulationTask`, `PartialStats` to `types.ts` as a discriminated union; use `import type`.

---

## UI

### UI-01 MUI system props on `Typography` and `Stack` are no longer applied
- sev: S2
- ev: [render] props are emitted as DOM attributes (`font-weight="700"`, `display="block"`, `justifyContent=…`), no CSS generated; React logs unknown-prop warnings. [tool] 32 of the 34 `tsc` errors.
- where (`fontWeight`, `display` on `Typography`; `justifyContent`, `alignItems` on `Stack`):
  - `src/App.tsx:135`
  - `src/components/BettingReturns.tsx:47,48,49,50,67,73`
  - `src/components/PerformanceStats.tsx:38,48,58`
  - `src/components/RuleConfiguration.tsx:47,48`
  - `src/components/SimulationProgress.tsx:29,52,59,66,73`
  - `src/components/SimulationResults.tsx:28,51,179,183,187,191`
  - `src/components/StrategyStatus.tsx:36,47`
  - `src/components/TrueCountWinRates.tsx:51,88,89,104,110,116,124`
- problem: bold weights are lost; `display="block"` captions run together inline; header rows lose `space-between` / centre alignment.
- fix: move each prop into `sx` (`sx={{ fontWeight: 700 }}`, `sx={{ display: "block" }}`, `sx={{ justifyContent: …, alignItems: … }}`), merging with any existing `sx`.

### UI-02 Dotted palette paths in `Typography` `color` are not applied
- sev: S2
- ev: [render] `color="text.secondary"`, `"success.main"`, `"primary.main"` generate no colour rule in MUI 9.6.0; `color="primary"` does. No `tsc` error (prop type accepts any string).
- where (46 usages, all on `Typography`):
  - `src/App.tsx:114,138,141`
  - `src/ErrorFallback.tsx:20`
  - `src/components/BettingReturns.tsx:42,66,67,72,73`
  - `src/components/PerformanceStats.tsx:36,46,56`
  - `src/components/RuleConfiguration.tsx:163,164,165,166`
  - `src/components/SimulationConfiguration.tsx:29`
  - `src/components/SimulationProgress.tsx:33,55,62,66,69,73,76,83,84`
  - `src/components/SimulationResults.tsx:27,28,148,178,182,186,190`
  - `src/components/StrategyStatus.tsx:50,54`
  - `src/components/TrueCountWinRates.tsx:52,53,54,87,88,89,103,104,109,110,115`
- problem: secondary text renders in the primary text colour; green/red win-loss colouring is lost.
- fix: use `sx={{ color: "text.secondary" }}` (works for any palette path), or the supported values `color="textSecondary"`, `"success"`, `"error"`, `"primary"`, `"secondary"`. Find all with `grep -nE 'color=.*"[a-z]+\.[a-zA-Z]+"' src`.

### UI-03 `TextField` `inputProps` is ignored
- sev: S2
- ev: [render] `inputProps` lands on the root `div` as an attribute; `<input>` has no `min`/`max`/`step`. [tool] `src/components/SimulationConfiguration.tsx(20,11) TS2322`.
- where: `src/components/SimulationConfiguration.tsx:20`
- fix: `slotProps={{ htmlInput: { min: 1, max: 100000000, step: 1 } }}`.

### UI-04 `ErrorFallback` props do not match `FallbackProps`
- sev: S3
- ev: [tool] `src/main.tsx(15,20) TS2322` (`error` is `unknown` in react-error-boundary 6)
- where: `src/ErrorFallback.tsx:5-10`, `:36`; `src/main.tsx:15`
- fix: type the component with `FallbackProps`; render `error instanceof Error ? error.message : String(error)`.

### UI-05 Results and export use current rules, not the rules of the run
- sev: S2
- ev: [read]
- where: `src/App.tsx:186-187`; `src/components/SimulationResults.tsx:90-99`
- problem: `SimulationResults` receives live `rules` and `simulationConfig`. Changing a rule after (or during) a run changes "Strategy Used" and the exported `rules`/`simulationConfig` for existing results.
- fix: snapshot `{ rules, simulationConfig }` at start and store it with the results; pass the snapshot to `SimulationResults`. Consider disabling `RuleConfiguration` and `SimulationConfiguration` while `isSimulating`.
- docs: `README.md:82`

### UI-06 Shoe-count field cannot be cleared or retyped
- sev: S3
- ev: [read]
- where: `src/components/SimulationConfiguration.tsx:22-26`
- problem: `parseInt(value) || 100000` runs on every keystroke. Clearing the field or typing `0` snaps to 100000; subsequent digits append to it.
- fix: hold the raw string in local state; parse, clamp and commit on blur or Enter; show a validation error for out-of-range input.

### UI-07 localStorage values are not validated
- sev: S3
- ev: [read]
- where: `src/hooks/use-local-storage.ts:4-11`; consumers `src/App.tsx:25-26`, `:139`
- problem: any stored JSON is trusted. Missing fields, wrong types, `null`, or a penetration not valid for the deck count flow into the simulation and UI. Example: stored `{}` for `simulation-config` makes `shoeCount.toLocaleString()` throw at `src/App.tsx:139`; the error boundary's "Try Again" re-renders the same state, so the app stays broken until storage is cleared.
- fix: per-key sanitiser: merge with defaults, validate enums and types, enforce `VALID_PENETRATIONS[deckCount]`, clamp `shoeCount` to an integer in 1..100000000; fall back to defaults on failure. Have the error fallback's reset clear both keys.
- docs: `DEVELOPMENT.md:123`

### UI-08 Outcome percentages use mixed denominators
- sev: S3
- ev: [run] `wins + losses + pushes` exceeds `totalHands` (5.86M vs 5.71M)
- where: `src/components/SimulationResults.tsx:117-127`, `:204-207`, `:219-227`
- problem: wins/losses/pushes are per hand (split hands counted individually) while `totalHands` counts rounds. Win and loss rates exclude pushes, push rate is pushes ÷ rounds, so the four cards do not sum to 100%. `hitStandHands = totalHands − doubles − splits − surrenders` subtracts per-hand action counts from a round count and is not a real quantity.
- fix: add a resolved-hands counter (or use `wins + losses + pushes`) as the denominator for outcome rates and state the denominator in the UI; replace "Hit/Stand" with a tracked count or remove it.

### UI-09 Betting totals drop true counts above 8
- sev: S2
- ev: [run] TC > 8 share of rounds 1.6% to 2.7% at penetration 0.5 (see baselines)
- where: `src/components/BettingReturns.tsx:31`, `:34-36`
- problem: the display filter `−2 ≤ tc ≤ 8` is also applied to "Total Returns" and "Avg Return per Hand". Rounds at TC > 8 carry the maximum bet and are excluded from both.
- fix: compute totals over all bins. For display, aggregate tails into `≤ −3` and `≥ 9` columns. Define and label the average's denominator (all rounds, or rounds with a non-zero bet).
- deps: SIM-09

### UI-10 Bet-spread legend is contradictory; empty state renders an empty table
- sev: S4
- ev: [read]
- where: `src/components/BettingReturns.tsx:47-50`, `:79-114`, `:116-121`
- problem: legend says "True Count ≥ 1: Bet = True Count units" and "True Count ≥ 5: Bet = 8 units". With no data an empty table is rendered above "No Data Available".
- fix: "True Count 1 to 4"; render the table only when `allData.length > 0`. Generate the legend from the shared `calculateBetSize` if practical.

### UI-11 `TrueCountWinRates` summary defects
- sev: S4
- ev: [read]
- where: `src/components/TrueCountWinRates.tsx:34`, `:46`, `:71-72`, `:92`, `:117`
- problem: "Count Range" always prints the constant "-8 to 8". The out-of-range list is inside the `totalHands > 0` block, so it is hidden when every bin is out of range. `AvgWinTooltip` is a component defined during render (remounts each render; the lint rule `react-hooks/static-components` is disabled). `yAxisMin`, `yAxisMax` unused.
- fix: show the actual min/max plotted count; move the out-of-range block outside the guard; hoist the tooltip to module scope.

### UI-12 Inconsistent units and arbitrary colour thresholds
- sev: S4
- ev: [read]
- where: `src/components/SimulationResults.tsx:81-88`, `:171`; `src/components/SimulationProgress.tsx:23`, `:66`
- problem: net winnings are shown as `$` in results and as "units" elsewhere. Win rate is coloured positive at ≥ 45% in one place and ≥ 50% in another.
- fix: use one unit label; drop the threshold colouring or define it once.

### UI-13 Font mismatch and duplicate stylesheet
- sev: S4
- ev: [read]
- where: `index.html:8-11`; `src/theme.ts:21`; `src/main.tsx:9`
- problem: `index.html` loads Inter from Google Fonts; the theme asks for "Public Sans", which is never loaded, so neither font is used. `main.css` is linked in `index.html` and imported in `main.tsx`.
- fix: load the font the theme names (or name the font that is loaded), preferably self-hosted to match the "runs locally" claim; remove one of the two `main.css` references.

### UI-14 "Deck Penetration" label describes the opposite quantity
- sev: S4
- ev: [read]
- where: `src/components/RuleConfiguration.tsx:85-97`; `src/lib/blackjack-engine.ts:51-57`; `src/lib/types.ts:3`
- problem: the value is decks left undealt at reshuffle. "Penetration" conventionally means the portion dealt, so "2 Decks" reads as two decks dealt.
- fix: relabel (for example "Cut card: decks undealt") or convert to true penetration. If the field is renamed, migrate stored rules (UI-07).

---

## BLD: build, tooling, tests

### BLD-01 Type check fails and is disabled in the build
- sev: S2
- ev: [tool] `pnpm exec tsc --noEmit` → 34 errors (UI-01: 32, UI-03: 1, UI-04: 1)
- where: `package.json:9`
- problem: `build` runs `tsc -b --noCheck`, so type errors never fail a build. That is how UI-01 and UI-03 shipped.
- fix: after `G-MUI`, change to `tsc --noEmit && vite build` and add a `typecheck` script.
- deps: UI-01, UI-03, UI-04
- docs: `DEVELOPMENT.md:23-27`, `:36`; `CLAUDE.md` Gotchas

### BLD-02 No tests; simulation is not reproducible
- sev: S2
- ev: [read]
- where: no test runner in `package.json`; `src/lib/blackjack-engine.ts:33` uses `Math.random`
- problem: every SIM issue above was undetectable. Deterministic tests need a controllable card order.
- fix: add Vitest and a `test` script. Give `Deck` an injectable RNG and a way to load a fixed card sequence. Add unit tests for `HandCalculator`, `DealerLogic.shouldDealerHit`, `calculateResults`, `HiLoCounter`, chart validation, and scripted-deck tests for each SIM `test` line. Add a seeded Monte Carlo regression test against the baselines table with a tolerance.

### BLD-03 No CI
- sev: S3
- ev: [read]
- where: `.github/` contains only `dependabot.yml` (daily updates)
- problem: daily dependency PRs merge with no automated lint, type check, test or build. UI-01..UI-04 arrived through a dependency bump.
- fix: add a GitHub Actions workflow running `pnpm install --frozen-lockfile`, lint, typecheck, test, build on push and PR.
- deps: BLD-01, BLD-02

### BLD-04 Lint rules that would catch dead code are disabled
- sev: S4
- ev: [read]
- where: `eslint.config.js:27-32`
- problem: `no-unused-vars`, `no-explicit-any`, `react-hooks/static-components`, `no-useless-assignment` are off.
- fix: re-enable after BLD-06 and UI-11.

### BLD-05 TypeScript `strict` is off
- sev: S4
- ev: [read]
- where: `tsconfig.json:13` (only `strictNullChecks`)
- fix: enable `strict`; fix resulting errors (mostly implicit `any` in `simulation-worker.ts` and `TrueCountWinRates.tsx`).

### BLD-06 Dead code
- sev: S4
- ev: [read]
- where:
  - `src/lib/utils.ts` (whole file)
  - `src/lib/simulator.ts`: fields `completedShoes`, `currentShoeHands`, `initialized`; methods `initialize`, `dealerShouldHit`; unused import `StrategyManager`; unused `canSplit`/`splitCount` parameters of `playPlayerHand`
  - `src/lib/blackjack-engine.ts`: `discardPile`, `isBusted`, `totalDecks` parameter of `needsNewShoe`, unused imports `Hand`, `BlackjackRules`
  - `src/lib/dealer-logic.ts`: `isBusted`, `getFinalResult`
  - `src/lib/strategy-loader.ts`: `canSplit`/`pairRank` branch of `getAction`, `preloadCommonStrategies`, `clearCache`
  - `src/lib/strategy-registry.ts`: `getAvailableStrategies`
  - `src/lib/multi-threaded-simulator.ts`: `activeWorkers`, handling of `start` messages, unused `TrueCountStats` import
  - `SimulationStats.trueCountFrequency` duplicates `trueCountStats[tc].hands`
- fix: delete. Keep `trueCountFrequency` only if the export format must stay stable.

### BLD-07 Main chunk exceeds 500 kB
- sev: S4
- ev: [tool] `index-*.js` 570 kB (171 kB gzip); vendor chunk splitting present before commit `4adde02` is gone
- where: `vite.config.ts`
- fix: add `build.rolldownOptions.output` code splitting for `react`/`react-dom`, `@mui/*` + `@emotion/*`, and `recharts`, or accept and raise `chunkSizeWarningLimit`. Check current Vite 8 / Rolldown option names before writing the config.
- docs: `DEVELOPMENT.md:29`

---

## PERF: hot path (per round)

All `[read]`; `sev: S4`. Measure before and after; do not change behaviour.

### PERF-01 `getStats()` copies the stats object twice per round
- where: `src/lib/simulator.ts:264-266`; callers `src/lib/simulation-worker.ts:55`, `:64`; `src/lib/simulator.ts:285`, `:287`
- fix: add a cheap shoe-count accessor for the loop condition; call `getStats()` only when emitting progress.
- deps: SIM-07

### PERF-02 Shoe is rebuilt from scratch on every shuffle
- where: `src/lib/blackjack-engine.ts:12-28`, `:42-44`, `:63-67`
- fix: build the card array once; reshuffle in place and deal with an index; drop `discardPile`.
- deps: SIM-11 (if discards are reshuffled mid-round, keep enough bookkeeping for that)

### PERF-03 Derived rates recomputed every round
- where: `src/lib/simulator.ts:254-261`
- fix: compute `winRate`, `houseEdge` and per-bin `winRate` when stats are read or finalised.

### PERF-04 Per-card array allocation in the counter
- where: `src/lib/card-counter.ts:18-29`
- fix: derive the Hi-Lo tag from `card.value` (2-6 → +1, 7-9 → 0, 10-11 → −1) or precompute it on the card.

### PERF-05 Progress messages clone full stats that are then discarded
- where: `src/lib/simulation-worker.ts:68-76`
- fix: resolved by either branch of WRK-03.

---

## DOC

### DOC-01 Claims that do not match behaviour
- sev: S3
- ev: [read]
- where and problem:
  - `README.md:3` "anywhere from one … shoes": one shoe plays zero rounds (SIM-07).
  - `README.md:10` "Plays every hand with the basic strategy chart that matches the selected rules": false for DAS off and 1/2 decks (SIM-10).
  - `README.md:61` "CPU cores used": shows hardware concurrency (WRK-04).
  - `README.md:82` export contains "the rules": current rules, not the run's (UI-05).
  - `DEVELOPMENT.md:36` describes the `tsc` errors as leftover type errors: they are runtime regressions (UI-01, UI-03).
  - `docs/DESIGN.md:234` lists three result tabs: there are four.
- fix: correct each line, or fix the referenced issue and re-verify the sentence.

### DOC-02 Known-issue lists must track fixes
- sev: S3
- ev: [read]
- where: `docs/DESIGN.md:240-252` (Known issues), `docs/DESIGN.md:107-115`, `:163-177`, `:203-221`; `README.md:76`; `CLAUDE.md` "Gotchas"; `DEVELOPMENT.md:132-134`
- problem: these sections document current buggy behaviour as fact (SIM-01, SIM-02, SIM-03, SIM-05, SIM-07, SIM-08, SIM-09, WRK-01, WRK-03). `docs/DESIGN.md` Known issues omits SIM-04, SIM-06, SIM-10 (mentioned only in "Loading"), UI-01, UI-02, UI-03, UI-05, UI-09.
- fix: with each fix, remove the matching known-issue entry and update the description of the mechanism in the same change. Add entries for anything deferred. Delete this file's entry when the issue is closed.
