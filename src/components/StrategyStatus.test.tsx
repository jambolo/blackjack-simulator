import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import { afterEach, describe, expect, it } from "vitest";
import { appTheme } from "@/theme";
import { DEFAULT_RULES } from "@/lib/types";
import { StrategyStatus } from "./StrategyStatus";

afterEach(() => cleanup());

function renderWith(rules?: typeof DEFAULT_RULES) {
  return render(
    <ThemeProvider theme={appTheme}>
      <StrategyStatus {...(rules ? { rules } : {})} />
    </ThemeProvider>
  );
}

describe("StrategyStatus", () => {
  it("shows the summary derived from the selected chart", () => {
    renderWith({ ...DEFAULT_RULES, deckCount: 2, dealerHitsSoft17: false, doubleAfterSplit: false, lateSurrender: true });
    expect(screen.getByText('Basic Strategy - 2 decks, S17, NDAS, LS')).toBeTruthy();
    expect(screen.getByText('Rules: 2 decks, S17, NDAS, LS')).toBeTruthy();
  });

  it("uses default rules when no prop is given", () => {
    renderWith();
    expect(screen.getByText('Basic Strategy - 4-8 decks, H17, DAS, NS')).toBeTruthy();
    expect(screen.getByText('Rules: 4-8 decks, H17, DAS, NS')).toBeTruthy();
    cleanup();
    renderWith(DEFAULT_RULES);
    expect(screen.getByText('Basic Strategy - 4-8 decks, H17, DAS, NS')).toBeTruthy();
    expect(screen.getByText('Rules: 4-8 decks, H17, DAS, NS')).toBeTruthy();
  });
});
