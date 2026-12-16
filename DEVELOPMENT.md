# Development Guide

This guide is for contributors. For what the app does, see [README.md](README.md). For how the simulator works internally, see [docs/DESIGN.md](docs/DESIGN.md).

## Prerequisites

- Node.js (a current LTS release)
- pnpm 10 (pinned in `package.json` via `packageManager`; `corepack enable` will pick it up)

Use pnpm, not npm or yarn. The lockfile is `pnpm-lock.yaml`.

## Building

| Command | What it does |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm run dev` | Start the Vite dev server at <http://localhost:5173> with hot reload |
| `pnpm run build` | Type-check, then production build into `dist/` |
| `pnpm run preview` | Serve `dist/` locally |
| `pnpm run lint` | Run ESLint |
| `pnpm run typecheck` | Type-check with `tsc --noEmit` |
| `pnpm run optimize` | Pre-bundle dependencies (`vite optimize`) |

`pnpm run build` runs `tsc --noEmit` then `vite build`, so a type error fails the build. `pnpm run typecheck` runs the type check alone.

Vendor code is split into `react`, `mui` and `recharts` chunks via `build.rolldownOptions.output.codeSplitting` in `vite.config.ts`, and the build emits no chunk-size warning. A new warning is a regression.

## Testing

Run the tests with `pnpm test`. It runs `vitest run` (Vitest, a single non-watch run). The root `vitest.config.ts` merges `vite.config.ts`, so the `@/` alias works in tests. `pnpm coverage` writes an lcov report to `coverage/`.

Tests are colocated with the code. Files named `src/**/*.test.ts` run in the node environment. Files named `src/**/*.test.tsx` run in jsdom and are component tests (using `@testing-library/react`). Globals are off, so import `describe`, `it`, `expect` and the rest explicitly from `'vitest'`. Call `cleanup()` from `@testing-library/react` in `afterEach` when a file renders more than once.

Before opening a PR:

1. `pnpm run lint` passes.
2. `pnpm test` passes.
3. `pnpm run typecheck` passes.
4. `pnpm run build` succeeds.
5. Run a simulation in the browser (100,000 shoes, default rules) and check that the house edge lands around 0.4–0.7%. Then change the rules you touched and check that the edge moves in the expected direction.

CI (`.github/workflows/ci.yml`) runs on pushes to `main`, `develop`, and `release/**`, and on all pull requests:

- `build-and-test`: `pnpm build` (includes the type check) and `pnpm test` on Ubuntu and Windows.
- `lint`: `pnpm lint`, pull requests only.
- `coverage`: on `develop` only, after `build-and-test` passes. Runs `pnpm coverage` and uploads `coverage/lcov.info` to Codecov. Requires the `CODECOV_TOKEN` repository secret.
- `pages`: on `main` only, after `build-and-test` passes. Builds the site and deploys it to GitHub Pages.

CD (`.github/workflows/cd.yml`) runs on pushes to `main` that change `package.json`. After building and testing, if tag `v<version>` doesn't exist, it creates and pushes the tag and merges `main` into `develop`.

#### Writing deterministic tests

- `createSeededRng(seed)` in `src/lib/rng.ts` returns a seeded `Rng` (`() => number` in [0, 1)).
- `new Deck(deckCount, rng)` shuffles with that RNG. The default is `Math.random`.
- `deck.loadCards(cards)` makes `deal()` return `cards[0]`, `cards[1]`, ... in order.
- `new BlackjackGame(rules, { rng })` or `new BlackjackGame(rules, { deck })` injects either one.
- A shoe is counted and reset after a round that leaves fewer than `Math.floor(penetration * 52)` cards. A loaded script shorter than that is replaced by a fresh shoe before the first deal. A script that runs out mid-round triggers a mid-round reshuffle instead of an error. `playShoes(game, n)` plays exactly n complete shoes.

#### No simulations in component tests

jsdom has no `Worker`. Component tests must never start a simulation: do not click Run and do not call `runSimulationMultiThreaded`.

### Debugging the simulation

- `BlackjackGame.playHand()` plays one round and returns a `GameResult`. It can be driven directly from a script or test.
- `HiLoCounter.getState()` returns the running count, cards dealt, decks remaining, and true count.
- Code inside a worker logs to the worker's console. In Chrome DevTools, pick the worker from the console's context dropdown.
- To debug on the main thread, call `runSimulation(rules, targetShoes, onProgress?, abortSignal?)` from `src/lib/simulator.ts` instead of `runSimulationMultiThreaded()`.

## Deploying

The app is a static site. `pnpm run build` writes everything to `dist/`. The CI `pages` job deploys it to GitHub Pages on every push to `main`. In the repo settings, set Pages → Source to GitHub Actions.

- `vite.config.ts` doesn't set `base`, so a local build expects to be served from the domain root. The `pages` job passes `--base` with the Pages subpath (`/blackjack-simulator/`). For another subpath host, run `pnpm build --base /<path>/`.
- Workers are emitted as separate module chunks. The host must serve `.js` files with a JavaScript MIME type.

Dependabot (`.github/dependabot.yml`) opens daily npm update PRs.

## Architecture

```text
src/
├── main.tsx                 React root, MUI theme, error boundary
├── App.tsx                  Top-level state and simulation control
├── ErrorFallback.tsx        Error-boundary screen; "Try Again" clears stored settings
├── theme.ts                 MUI theme
├── components/              UI components (MUI)
├── hooks/use-local-storage.ts
├── lib/                     Simulation core (no React)
│   ├── types.ts             Rules, stats, and card types; defaults
│   ├── blackjack-engine.ts  Deck and HandCalculator
│   ├── dealer-logic.ts      Dealer play
│   ├── player-logic.ts      Player play (strategy lookups)
│   ├── card-counter.ts      Hi-Lo counter
│   ├── betting.ts           Bet spread and betting-returns summary
│   ├── simulator.ts         BlackjackGame (one round at a time) and single-threaded runner
│   ├── simulation-worker.ts Web Worker entry point
│   ├── worker-task.ts       runWorkerTask, the worker's side-effect-free body
│   ├── multi-threaded-simulator.ts  Worker pool and stats merging
│   ├── rng.ts               Seeded RNG (createSeededRng)
│   ├── settings.ts          sanitizeRules/sanitizeSimulationConfig for stored settings
│   ├── strategy-loader.ts   Strategy lookup tables and cache
│   └── strategy-registry.ts Imports strategy JSON and selects by rules
└── assets/strategies/       Basic strategy charts (JSON)
```

There are three layers:

1. **Simulation core** (`src/lib/`): plain TypeScript that plays blackjack and accumulates statistics. It must not import React or touch the DOM, because it runs inside Web Workers.
2. **Worker orchestration** (`multi-threaded-simulator.ts`, `simulation-worker.ts`, `worker-task.ts`): splits a run across up to 8 workers and merges their results.
3. **UI** (`App.tsx`, `src/components/`): collects rules and the shoe count, starts and stops runs, and displays results.

[docs/DESIGN.md](docs/DESIGN.md) covers the game loop, statistics, and data flow in detail.

## Conventions

### Code

- `tsconfig.json` has `"strict": true`; ESLint uses the typescript-eslint and react-hooks recommended presets with only `react-hooks/set-state-in-effect` and `preserve-caught-error` disabled; do not add `any`, unused code, or `eslint-disable`/`@ts-ignore` comments.
- TypeScript throughout. Import across directories with the `@/` alias (for example `@/lib/types`); modules within `src/lib/` import each other with relative paths.
- React function components with named exports (`export function RuleConfiguration`). `App` is the only default export.
- Style with MUI components and the `sx` prop. There is no Tailwind or CSS-in-JS beyond Emotion (used by MUI). Global CSS is limited to `src/index.css` and `src/main.css`.
- Icons come from `@mui/icons-material` or `@phosphor-icons/react`.
- Charts use Recharts. Load heavy chart components with `React.lazy` (see `SimulationResults`).
- Keep `src/lib/` free of UI dependencies.
- Put types shared between the core and the UI in `src/lib/types.ts`.
- `playHand()` runs hundreds of millions of times in a long run. Avoid allocations and expensive work in the per-hand path.

### Statistics

- `netWinnings` is measured in initial-bet units.
- `totalHands` counts rounds, not split hands. Win/loss/push counts are per hand, including split hands.
- Win rate excludes pushes.
- Standard deviation is computed from `sumSquaredNetWin` (Σ netWin² per round) and `netWinnings`; it is per round, in units.
- Derived values (win rate, house edge, standard deviation, house-edge standard error, per-bin win rate and bet) are computed on read by `finalizeStats()` in `src/lib/simulator.ts`, never per round.

### Git and pull requests

- Branch from `main` and keep PRs small and focused.
- Describe what changed and how you validated it, including simulation results if you changed game logic.
- Don't commit `dist/` or `node_modules/`.

## Common tasks

### Add a rule option

1. Add the field to `BlackjackRules` and `DEFAULT_RULES` in `src/lib/types.ts`. If it constrains penetration, update `VALID_PENETRATIONS`.
2. Add a control in `src/components/RuleConfiguration.tsx`.
3. Implement it in `DealerLogic`, `PlayerLogic`, or `BlackjackGame.calculateResults`.
4. If the rule changes basic strategy, add a `meta` field and charts for every combination (next section), and extend the match in `selectChart()`, `UI_RULE_COMBINATIONS`, and `StrategyManager.getCacheKey()` (via `strategyCacheKey()`).

Stored rules pass through `sanitizeRules` in `src/lib/settings.ts`, which keeps each `DEFAULT_RULES` key whose stored type matches and fills missing keys from `DEFAULT_RULES`. A field with restricted values (enum/union) needs an explicit check there plus a test in `src/lib/settings.test.ts`.

### Add a strategy

1. Add a JSON chart to `src/assets/strategies/` in the format described in [docs/DESIGN.md](docs/DESIGN.md#strategy-files).
2. Define hard totals 5–21, soft totals 13–21, and pairs `2`–`10` and `A`, each for all ten upcards (`2`–`10`, `A`), using only `H`, `S`, `P`, `Dh`, `Ds`, `Rh`, `Rs`, `Rp` (`P` and `Rp` only in pair rows). `validateStrategyFile()` checks every chart when `strategy-registry.ts` loads; a defect throws.
3. Name the file `<1D|2D|6D>_<H17|S17>_<DAS|NDAS>_<LS|NS>.json`. Its `meta` must agree with the name (tested).
4. Import it in `src/lib/strategy-registry.ts` and add it to `STRATEGY_CHARTS`. Selection is by `meta`; module load throws if any UI rule combination matches zero or several charts.
5. Select matching rules in the UI and check that **Active Strategy** shows it.

### Change the betting spread

The spread is defined in one place: `calculateBetSize()` in `src/lib/betting.ts`, used for both the bet size shown in the table and the bet used to compute returns. Also update the legend in `src/components/BettingReturns.tsx`.
