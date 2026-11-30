import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Festive from "../src/components/festive/Festive";
import { festiveHidden, festiveMode, FESTIVE_STORE, isFestiveSeason, seasonKey } from "../src/components/festive/season";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("runs from 30 November to 6 January only", () => {
  expect(isFestiveSeason(new Date(2026, 10, 29, 23))).toBe(false);
  expect(isFestiveSeason(new Date(2026, 10, 30, 0, 5))).toBe(true);
  expect(isFestiveSeason(new Date(2026, 11, 1, 0, 5))).toBe(true);
  expect(seasonKey(new Date(2026, 10, 30))).toBe("2026");
  expect(isFestiveSeason(new Date(2026, 11, 25))).toBe(true);
  expect(isFestiveSeason(new Date(2027, 0, 6, 22))).toBe(true);
  expect(isFestiveSeason(new Date(2027, 0, 7))).toBe(false);
  expect(isFestiveSeason(new Date(2027, 6, 1))).toBe(false);
  // January belongs to the season that started the December before.
  expect(seasonKey(new Date(2027, 0, 3))).toBe("2026");
  expect(seasonKey(new Date(2026, 11, 3))).toBe("2026");
});

it("keeps exams, the gate scanner, tickets and sign-in free of decorations", () => {
  for (const p of ["/portal/exam/12", "/admin/funfair/checkin", "/funfair/ticket/NWE-FF-ABCDE/key", "/sign-in", "/sign-in/factor-one", "/sign-up", "/portal/activate"]) {
    expect(festiveMode(p), p).toBeNull();
  }
  for (const p of ["/", "/funfair", "/funfair/", "/commerce"]) expect(festiveMode(p), p).toBe("full");
  for (const p of ["/about", "/portal", "/portal/manage", "/admissions"]) expect(festiveMode(p), p).toBe("lite");
});

it("shows Santa, the tree and the sticker in season, and the × hides them for the rest of the season", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 15, 10));
  render(<Festive mode="full" />);
  expect(screen.getByTestId("festive-layer")).toBeTruthy();
  expect(screen.getByTestId("festive-sticker")).toBeTruthy();
  fireEvent.click(screen.getByTestId("button-festive-hide"));
  expect(screen.queryByTestId("festive-layer")).toBeNull();
  expect(localStorage.getItem(FESTIVE_STORE)).toBe("2026");
  expect(festiveHidden(new Date(2027, 0, 2))).toBe(true);
  // Next Christmas they come back.
  expect(festiveHidden(new Date(2027, 11, 2))).toBe(false);
});

it("the portal gets the light version: snow and the tree, no sticker", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 15, 10));
  render(<Festive mode="lite" />);
  expect(screen.getByTestId("festive-layer")).toBeTruthy();
  expect(screen.queryByTestId("festive-sticker")).toBeNull();
  expect(screen.getByTestId("button-festive-hide")).toBeTruthy();
});

it("shows nothing outside the season", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 10));
  render(<Festive mode="full" />);
  expect(screen.queryByTestId("festive-layer")).toBeNull();
});
