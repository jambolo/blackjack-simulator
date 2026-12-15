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
- BLD-02 (tests, injectable RNG) should land before or with `G-HAND`/`G-ACTION` so those fixes get regression tests.
- Every fix that changes behaviour listed in docs must apply DOC-02.

---

## SIM: simulation core (`src/lib`)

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

### SIM-13 True-count rounding is asymmetric
- sev: S3
- ev: [run] `Math.round(-0.5) = -0`, `Math.round(-1.5) = -1`, `Math.round(1.5) = 2`
- where: `src/lib/card-counter.ts:74-76`
- problem: `Math.round` rounds halves toward +∞, so negative bins are shifted relative to positive bins.
- fix: pick one convention (floor, or round half away from zero), apply it, and document it in `docs/DESIGN.md` "Card counting".

---

## WRK: worker orchestration

---

## UI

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

### PERF-03 Derived rates recomputed every round
- where: `src/lib/simulator.ts:254-261`
- fix: compute `winRate`, `houseEdge` and per-bin `winRate` when stats are read or finalised.

### PERF-04 Per-card array allocation in the counter
- where: `src/lib/card-counter.ts:18-29`
- fix: derive the Hi-Lo tag from `card.value` (2-6 → +1, 7-9 → 0, 10-11 → −1) or precompute it on the card.

---

## DOC

### DOC-01 Claims that do not match behaviour
- sev: S3
- ev: [read]
- where and problem:
  - `README.md:10` "Plays every hand with the basic strategy chart that matches the selected rules": false for DAS off and 1/2 decks (SIM-10).
  - `README.md:82` export contains "the rules": current rules, not the run's (UI-05).
  - `docs/DESIGN.md:234` lists three result tabs: there are four.
- fix: correct each line, or fix the referenced issue and re-verify the sentence.

### DOC-02 Known-issue lists must track fixes
- sev: S3
- ev: [read]
- where: `docs/DESIGN.md:240-252` (Known issues), `docs/DESIGN.md:107-115`, `:163-177`, `:203-221`; `README.md:76`; `CLAUDE.md` "Gotchas"; `DEVELOPMENT.md:132-134`
- problem: these sections document current buggy behaviour as fact (SIM-01, SIM-02, SIM-03, SIM-05, SIM-07, SIM-08, SIM-09, WRK-01, WRK-03). `docs/DESIGN.md` Known issues omits SIM-04, SIM-06, SIM-10 (mentioned only in "Loading"), UI-05, UI-09.
- fix: with each fix, remove the matching known-issue entry and update the description of the mechanism in the same change. Add entries for anything deferred. Delete this file's entry when the issue is closed.
