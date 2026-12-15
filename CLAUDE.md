# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## General Instructions for Claude

### Token Discipline

- Be concise by default.
- No explanations unless explicitly requested.
- No restating the question.
- No summaries at the end.
- Use bullet points only when clarity improves.
- Prefer short sentences.
- Assume reader is expert.

### Output Rules

- Answer the question directly.
- Do not add context, background, or alternatives unless asked.
- If uncertain, say "unknown" or ask one clarifying question.

### Code

- Output code only, no commentary.
- Prefer minimal, idiomatic solutions.
- Limit comments to very brief descriptions of what the code does. Do not describe why changes were made.

### Interaction

- Ask at most one clarifying question.
- Never suggest next steps unless requested.

## Project

- Package manager: pnpm (not npm).
- Contributor guide (build, test, deploy, architecture, conventions): [DEVELOPMENT.md](DEVELOPMENT.md). How the simulator works, strategy JSON format, known issues: [docs/DESIGN.md](docs/DESIGN.md). User-facing overview: [README.md](README.md).

## Gotchas

- `calculateBetSize` exists in three places with different logic: `multi-threaded-simulator.ts` (sets displayed `betAmount`; caps at 8), `BlackjackGame` in `simulator.ts` (computes `totalReturns`; no cap), and `src/lib/utils.ts` (unused).
- `pnpm run build` uses `tsc --noCheck`; type-check with `pnpm exec tsc --noEmit`.
- `getStrategyData()` ignores `deckCount` and `doubleAfterSplit`, and silently falls back to `s17-das-ns` when no strategy matches.
- `penetration` is decks remaining at reshuffle, not a fraction of the shoe.
- Worker count is capped at `min(hardwareConcurrency, 8)`.
