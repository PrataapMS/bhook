// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { Visit } from "../shared/types";
import { makePlace } from "./test/render";
import {
  ASK_AFTER_MS,
  answerVisit,
  clearVisits,
  dismissVisit,
  MAX_VISITS,
  pendingVisit,
  readVisits,
  recordVisit,
  writeVisits,
} from "./visits";

const NOW = Date.parse("2026-12-01T13:00:00.000Z");

beforeEach(() => localStorage.clear());

describe("recordVisit", () => {
  it("logs a visit with your own notes and no Google content", () => {
    const [visit] = recordVisit([], makePlace(), "Biryani", "mid", NOW);
    expect(visit).toMatchObject({ placeId: "p1", name: "Meghana Foods", cuisine: "Biryani", priceBand: "mid" });
    expect(visit).not.toHaveProperty("rating");
    expect(visit).not.toHaveProperty("address");
    expect(visit).not.toHaveProperty("reviews");
  });

  it("survives a reload", () => {
    recordVisit([], makePlace(), "Biryani", "mid", NOW);
    expect(readVisits()).toHaveLength(1);
  });

  it("counts a second look at the same map as the same visit", () => {
    const first = recordVisit([], makePlace(), "Biryani", "mid", NOW);
    expect(recordVisit(first, makePlace(), "Biryani", "mid", NOW + 60_000)).toHaveLength(1);
  });

  it("counts a genuinely later visit separately", () => {
    const first = recordVisit([], makePlace(), "Biryani", "mid", NOW);
    expect(recordVisit(first, makePlace(), "Biryani", "mid", NOW + ASK_AFTER_MS + 1)).toHaveLength(2);
  });

  it("keeps the log bounded", () => {
    const many: Visit[] = Array.from({ length: MAX_VISITS + 20 }, (_, i) => ({
      id: `p${i}:x`,
      placeId: `p${i}`,
      name: "x",
      cuisine: "Biryani",
      priceBand: "mid",
      at: new Date(NOW - i * 1000).toISOString(),
    }));
    expect(writeVisits(many)).toHaveLength(MAX_VISITS);
  });
});

describe("pendingVisit", () => {
  const visit = (over: Partial<Visit> = {}): Visit => ({
    id: "p1:a",
    placeId: "p1",
    name: "Meghana Foods",
    cuisine: "Biryani",
    priceBand: "mid",
    at: new Date(NOW).toISOString(),
    ...over,
  });

  it("waits until the meal is plausibly over", () => {
    expect(pendingVisit([visit()], NOW + ASK_AFTER_MS - 1)).toBeNull();
    expect(pendingVisit([visit()], NOW + ASK_AFTER_MS)).not.toBeNull();
  });

  it("never asks twice about the same visit", () => {
    const answered = answerVisit([visit()], "p1:a", "up");
    expect(pendingVisit(answered, NOW + ASK_AFTER_MS)).toBeNull();

    const waved = dismissVisit([visit()], "p1:a");
    expect(pendingVisit(waved, NOW + ASK_AFTER_MS)).toBeNull();
  });

  it("asks about the oldest one first", () => {
    const older = visit({ id: "p0:a", placeId: "p0", at: new Date(NOW - 86_400_000).toISOString() });
    expect(pendingVisit([older, visit()], NOW + ASK_AFTER_MS)?.id).toBe("p0:a");
  });
});

describe("answerVisit", () => {
  it("keeps the dish you name, and drops an empty one", () => {
    const base = recordVisit([], makePlace(), "Biryani", "mid", NOW);
    expect(answerVisit(base, base[0]!.id, "up", "  Boneless biryani ")[0]).toMatchObject({
      verdict: "up",
      dish: "Boneless biryani",
    });
    expect(answerVisit(base, base[0]!.id, "down", "   ")[0]!.dish).toBeUndefined();
  });
});

describe("clearVisits", () => {
  it("leaves nothing behind on the device", () => {
    recordVisit([], makePlace(), "Biryani", "mid", NOW);
    expect(clearVisits()).toEqual([]);
    expect(readVisits()).toEqual([]);
  });
});

describe("readVisits", () => {
  it("ignores a corrupted store rather than crashing the app", () => {
    localStorage.setItem("bhook:visits", "{not json");
    expect(readVisits()).toEqual([]);
    localStorage.setItem("bhook:visits", '[{"junk":true}]');
    expect(readVisits()).toEqual([]);
  });
});
