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
- BLD-02 (tests, injectable RNG) should land before or with `G-HAND`/`G-ACTION` so those fixes get regression tests.
- Every fix that changes behaviour listed in docs must apply DOC-02.

---

## SIM: simulation core (`src/lib`)

### SIM-10 Strategy selection ignores `doubleAfterSplit` and `deckCount`
- sev: S2
- ev: [read]
- where: `src/lib/strategy-registry.ts:175-190`; `src/lib/strategy-loader.ts:254-258`; `src/components/StrategyStatus.tsx:10-20`; chart `meta.decks` is `[4, 8]`, `meta.double_after_split_allowed` is `true` in all four files
- problem: key is `<h17|s17>-das-<ls|ns>` only. With DAS off or 1/2 decks the 4-8 deck DAS chart is used silently; `StrategyStatus` always shows "Loaded" and "DAS". An unknown key silently falls back to `s17-das-ns`. Results for those rule sets are not basic-strategy results.
- fix (full): add NDAS charts and 1-deck / 2-deck charts; extend the key and `StrategyManager.getCacheKey`. NDAS differences for 4-8 decks: 2,2 and 3,3 vs 2-3 → H; 4,4 vs 5-6 → H; 6,6 vs 2 → H.
- fix (minimum): compare `rules` with chart `meta` and show a warning chip in `StrategyStatus` and in results/export when they do not match; throw instead of silent fallback when the key is unknown.
- docs: `README.md:10`, `docs/DESIGN.md:173`, `CLAUDE.md` Gotchas

---

## WRK: worker orchestration

---

## UI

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

---

## DOC

### DOC-01 Claims that do not match behaviour
- sev: S3
- ev: [read]
- where and problem:
  - `README.md:10` "Plays every hand with the basic strategy chart that matches the selected rules": false for DAS off and 1/2 decks (SIM-10).
  - `docs/DESIGN.md:234` lists three result tabs: there are four.
- fix: correct each line, or fix the referenced issue and re-verify the sentence.

### DOC-02 Known-issue lists must track fixes
- sev: S3
- ev: [read]
- where: `docs/DESIGN.md:240-252` (Known issues), `docs/DESIGN.md:107-115`, `:163-177`, `:203-221`; `README.md:76`; `CLAUDE.md` "Gotchas"; `DEVELOPMENT.md:132-134`
- problem: these sections document current buggy behaviour as fact (SIM-01, SIM-02, SIM-03, SIM-05, SIM-07, SIM-08, SIM-09, WRK-01, WRK-03). `docs/DESIGN.md` Known issues omits SIM-04, SIM-06, SIM-10 (mentioned only in "Loading"), UI-05, UI-09.
- fix: with each fix, remove the matching known-issue entry and update the description of the mechanism in the same change. Add entries for anything deferred. Delete this file's entry when the issue is closed.
