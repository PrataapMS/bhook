// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { Cancelled } from "./api";
import { makeAnalysis, makePlace, makeSearchResponse, renderWithUser } from "./test/render";

vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  api: { health: vi.fn(), search: vi.fn(), analyze: vi.fn(), menu: vi.fn() },
}));

const { api } = await import("./api");
const mocked = api as unknown as Record<keyof typeof api, ReturnType<typeof vi.fn>>;

const HEALTH = { google: "live", openrouter: "live", models: { default: "test/model", allowed: ["test/model"] } };

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  // jsdom keeps one history stack for the whole file; blank the current entry so each
  // test's pushState/back pair starts from a known state.
  history.replaceState(null, "");
  mocked.health.mockResolvedValue(HEALTH);
  mocked.search.mockResolvedValue(makeSearchResponse());
  mocked.analyze.mockResolvedValue(makeAnalysis());
  mocked.menu.mockResolvedValue({
    status: "not_found",
    items: [],
    sources: [],
    asOf: "2026-01-01",
    method: "website",
    model: "m",
    cached: false,
    mock: false,
  });
});

/** Fills in an area and runs a search, which is the path that needs no geolocation. */
async function searchFor(area = "Indiranagar") {
  const view = renderWithUser(<App />);
  await view.user.type(screen.getByLabelText(/type an area/i), area);
  await view.user.click(screen.getByRole("button", { name: /find places/i }));
  return view;
}

describe("searching", () => {
  it("can't search until there's a location to search from", async () => {
    renderWithUser(<App />);
    expect(screen.getByRole("button", { name: /add a location to search/i })).toBeDisabled();
  });

  it("shows the ranked places for the area typed in", async () => {
    await searchFor();
    expect(await screen.findByRole("heading", { name: /1 place for biryani/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Meghana Foods" })).toBeInTheDocument();
    expect(screen.getByText(/near residency road/i)).toBeInTheDocument();
  });

  it("explains an empty result instead of showing a blank screen", async () => {
    mocked.search.mockResolvedValue(makeSearchResponse({ results: [] }));
    await searchFor();
    expect(await screen.findByRole("heading", { name: /nothing matched within 3 km/i })).toBeInTheDocument();
    expect(screen.getByText(/try a wider distance/i)).toBeInTheDocument();
  });

  it("surfaces a failed search as an alert and stays on the form", async () => {
    mocked.search.mockRejectedValue(new Error("You're offline, or the server can't be reached."));
    await searchFor();
    expect(await screen.findByRole("alert")).toHaveTextContent(/offline/i);
    expect(screen.getByRole("heading", { name: /where are you/i })).toBeInTheDocument();
  });

  it("says when the results are demo data", async () => {
    mocked.search.mockResolvedValue(makeSearchResponse({ mock: true }));
    await searchFor();
    expect(await screen.findByText(/demo data/i)).toBeInTheDocument();
  });
});

describe("while a search runs", () => {
  /** A search that never answers, so the waiting screen stays put. */
  function stall() {
    let release: (value: unknown) => void = () => {};
    mocked.search.mockImplementation(
      (_req: unknown, signal?: AbortSignal) =>
        new Promise((resolve, reject) => {
          release = resolve;
          signal?.addEventListener("abort", () => reject(new Cancelled()));
        }),
    );
    return () => release(makeSearchResponse());
  }

  it("puts structure on screen straight away instead of a dead wait", async () => {
    stall();
    await searchFor();
    expect(await screen.findByRole("heading", { name: /finding places/i })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/reading the reviews/i);
  });

  it("swaps the placeholders for the real places when they land", async () => {
    const release = stall();
    await searchFor();
    await screen.findByRole("heading", { name: /finding places/i });

    release();

    expect(await screen.findByRole("heading", { name: "Meghana Foods" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /finding places/i })).not.toBeInTheDocument();
  });

  it("lets Back out of the wait, and gives up on the search", async () => {
    stall();
    await searchFor();
    await screen.findByRole("heading", { name: /finding places/i });

    history.back();

    expect(await screen.findByRole("heading", { name: /where are you/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /find places/i })).toBeEnabled();
  });

  it("returns to the form with the reason when the search fails", async () => {
    mocked.search.mockRejectedValue(new Error("google request failed (502)"));
    await searchFor();
    expect(await screen.findByRole("alert")).toHaveTextContent(/google request failed/i);
    expect(screen.getByRole("button", { name: /find places/i })).toBeEnabled();
  });
});

describe("going back", () => {
  it("pushes one history entry for the results screen", async () => {
    await searchFor();
    await screen.findByRole("heading", { name: /1 place for biryani/i });
    expect(history.state).toMatchObject({ bhook: "results" });
  });

  it("returns to the form when the browser goes back, instead of leaving the app", async () => {
    await searchFor();
    await screen.findByRole("heading", { name: /1 place for biryani/i });

    history.back();

    expect(await screen.findByRole("heading", { name: /where are you/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /1 place for biryani/i })).not.toBeInTheDocument();
  });

  it("goes through history when Change search is tapped, so Back isn't stranded", async () => {
    const { user } = await searchFor("Koramangala");
    await screen.findByRole("heading", { name: /1 place for biryani/i });

    await user.click(screen.getByRole("button", { name: /change search/i }));

    expect(await screen.findByRole("heading", { name: /where are you/i })).toBeInTheDocument();
    expect(history.state).not.toMatchObject({ bhook: "results" });
    // What was typed survives, so the search can be adjusted rather than retyped.
    expect(screen.getByLabelText(/type an area/i)).toHaveValue("Koramangala");
  });

  it("still takes one Back after searching a second time", async () => {
    const { user } = await searchFor();
    await screen.findByRole("heading", { name: /1 place for biryani/i });

    await user.click(screen.getByRole("button", { name: /change search/i }));
    await screen.findByRole("heading", { name: /where are you/i });
    await user.click(screen.getByRole("button", { name: /find places/i }));
    await screen.findByRole("heading", { name: /1 place for biryani/i });

    history.back();
    expect(await screen.findByRole("heading", { name: /where are you/i })).toBeInTheDocument();
  });
});

describe("review summaries", () => {
  it("summarises the top places without being asked", async () => {
    await searchFor();
    expect(await screen.findByText(/reliable biryani/i)).toBeInTheDocument();
    expect(screen.getByText(/boneless chicken biryani/i)).toBeInTheDocument();
  });

  it("offers a retry when a summary fails, without losing the place", async () => {
    mocked.analyze.mockRejectedValue(new Error("openrouter request failed (502)"));
    await searchFor();
    expect(await screen.findByText(/openrouter request failed/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try summary again/i })).toBeInTheDocument();
  });

  it("offers a re-rank only once sentiment has changed the order", async () => {
    const top = makePlace({ id: "a", name: "Hyped Place", score: { ...makePlace().score, total: 0.8 } });
    const second = makePlace({ id: "b", name: "Quiet Gem", score: { ...makePlace().score, total: 0.78 } });
    mocked.search.mockResolvedValue(makeSearchResponse({ results: [top, second] }));
    mocked.analyze.mockImplementation(async (req: { placeId: string }) =>
      makeAnalysis({ sentiment: req.placeId === "a" ? 0 : 1 }),
    );

    const { user } = await searchFor();
    const rerank = await screen.findByRole("button", { name: /re-rank with review insights/i });

    await user.click(rerank);
    const names = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(["Quiet Gem", "Hyped Place"]);
    expect(screen.queryByRole("button", { name: /re-rank/i })).not.toBeInTheDocument();
  });

  it("leaves the order alone when sentiment agrees with the ranking", async () => {
    const top = makePlace({ id: "a", name: "Hyped Place", score: { ...makePlace().score, total: 0.8 } });
    const second = makePlace({ id: "b", name: "Quiet Gem", score: { ...makePlace().score, total: 0.78 } });
    mocked.search.mockResolvedValue(makeSearchResponse({ results: [top, second] }));
    mocked.analyze.mockImplementation(async (req: { placeId: string }) =>
      makeAnalysis({ sentiment: req.placeId === "a" ? 1 : 0 }),
    );

    await searchFor();
    await screen.findAllByText(/reliable biryani/i);
    expect(screen.queryByRole("button", { name: /re-rank/i })).not.toBeInTheDocument();
  });
});

describe("menus", () => {
  it("falls back to a web search only when the website has nothing", async () => {
    mocked.menu
      .mockResolvedValueOnce({
        status: "not_found",
        items: [],
        sources: [],
        asOf: "2026-01-01",
        method: "website",
        model: "m",
        cached: false,
        mock: false,
      })
      .mockResolvedValueOnce({
        status: "found",
        items: [{ name: "Chicken biryani", price: 320 }],
        sources: [{ url: "https://example.com/menu" }],
        asOf: "2026-01-01",
        method: "web_search",
        model: "m",
        cached: false,
        mock: false,
      });

    const { user } = await searchFor();
    await user.click(await screen.findByRole("button", { name: /menu and prices/i }));

    expect(await screen.findByText("Chicken biryani")).toBeInTheDocument();
    expect(mocked.menu.mock.calls.map((c) => c[0])).toEqual(["website", "web_search"]);
  });

  it("doesn't pay for a web search when the website already answered", async () => {
    mocked.menu.mockResolvedValue({
      status: "found",
      items: [{ name: "Ghee roast dosa", price: 180 }],
      sources: [{ url: "https://example.com/menu" }],
      asOf: "2026-01-01",
      method: "website",
      model: "m",
      cached: false,
      mock: false,
    });

    const { user } = await searchFor();
    await user.click(await screen.findByRole("button", { name: /menu and prices/i }));

    await screen.findByText("Ghee roast dosa");
    expect(mocked.menu.mock.calls.map((c) => c[0])).toEqual(["website"]);
  });

  it("says plainly when no menu could be found", async () => {
    const { user } = await searchFor();
    await user.click(await screen.findByRole("button", { name: /menu and prices/i }));
    expect(await screen.findByText(/menu not found online/i)).toBeInTheDocument();
  });
});

describe("location", () => {
  function stubGeolocation(impl: Partial<Geolocation>) {
    Object.defineProperty(navigator, "geolocation", { value: impl, configurable: true });
  }

  it("uses coordinates from the browser when they're granted", async () => {
    stubGeolocation({
      getCurrentPosition: (ok) => ok({ coords: { latitude: 12.9, longitude: 77.6 } } as GeolocationPosition),
    });
    const { user } = renderWithUser(<App />);

    await user.click(screen.getByRole("button", { name: /use my location/i }));
    expect(await screen.findByRole("button", { name: /using your location/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /find places/i }));
    await waitFor(() => expect(mocked.search).toHaveBeenCalled());
    expect(mocked.search.mock.calls[0]![0]).toMatchObject({ location: { lat: 12.9, lng: 77.6 } });
  });

  it("tells you how to unblock it, and keeps the typed area as a way through", async () => {
    stubGeolocation({
      getCurrentPosition: (_ok, fail) => fail?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
    });
    const { user } = renderWithUser(<App />);

    await user.click(screen.getByRole("button", { name: /use my location/i }));

    expect(await screen.findByText(/location is blocked for this site/i)).toBeInTheDocument();
    const panel = screen.getByRole("region", { name: /where are you/i });
    expect(within(panel).getByLabelText(/type an area/i)).toBeInTheDocument();
  });
});

describe("remembering visits", () => {
  const ASK_AFTER_MS = 45 * 60 * 1000;

  /** Puts a visit in the store that's old enough to be asked about. */
  function loggedVisit(over: Record<string, unknown> = {}) {
    const at = new Date(Date.now() - ASK_AFTER_MS - 1000).toISOString();
    localStorage.setItem(
      "bhook:visits",
      JSON.stringify([
        { id: `p1:${at}`, placeId: "p1", name: "Meghana Foods", cuisine: "Biryani", priceBand: "mid", at, ...over },
      ]),
    );
  }

  const stored = () => JSON.parse(localStorage.getItem("bhook:visits") ?? "[]");

  it("logs the place when Directions is tapped, with nothing of Google's in it", async () => {
    const { user } = await searchFor();
    await user.click(await screen.findByRole("link", { name: /directions/i }));

    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ placeId: "p1", name: "Meghana Foods", cuisine: "Biryani" });
    expect(stored()[0]).not.toHaveProperty("rating");
  });

  it("says nothing on launch when there's no visit to ask about", () => {
    renderWithUser(<App />);
    expect(screen.queryByText(/how was/i)).not.toBeInTheDocument();
  });

  it("asks how it went, once the meal has had time to happen", async () => {
    loggedVisit();
    renderWithUser(<App />);
    expect(await screen.findByRole("heading", { name: /how was meghana foods/i })).toBeInTheDocument();
  });

  it("doesn't ask about a visit you've only just made", async () => {
    const at = new Date().toISOString();
    localStorage.setItem(
      "bhook:visits",
      JSON.stringify([{ id: `p1:${at}`, placeId: "p1", name: "Meghana Foods", cuisine: "Biryani", priceBand: "mid", at }]),
    );
    renderWithUser(<App />);
    expect(screen.queryByText(/how was/i)).not.toBeInTheDocument();
  });

  it("records the verdict and the dish, and stops asking", async () => {
    loggedVisit();
    const { user } = renderWithUser(<App />);
    await screen.findByRole("heading", { name: /how was meghana foods/i });

    await user.type(screen.getByLabelText(/what did you have/i), "Boneless biryani");
    await user.click(screen.getByRole("button", { name: /good/i }));

    expect(stored()[0]).toMatchObject({ verdict: "up", dish: "Boneless biryani" });
    expect(screen.queryByText(/how was/i)).not.toBeInTheDocument();
  });

  it("never asks twice about a visit that was waved away", async () => {
    loggedVisit();
    const { user, unmount } = renderWithUser(<App />);
    await screen.findByRole("heading", { name: /how was meghana foods/i });
    await user.click(screen.getByRole("button", { name: /i didn't go/i }));
    expect(stored()[0]).toMatchObject({ dismissed: true });

    unmount();
    renderWithUser(<App />);
    expect(screen.queryByText(/how was/i)).not.toBeInTheDocument();
  });
});

describe("ranking by your own visits", () => {
  /** Writes a history of rated visits straight to the store the app reads on launch. */
  function history(entries: { placeId: string; verdict?: "up" | "down"; cuisine?: string }[]) {
    localStorage.setItem(
      "bhook:visits",
      JSON.stringify(
        entries.map((e, i) => {
          const at = new Date(Date.now() - (entries.length - i) * 86_400_000).toISOString();
          return {
            id: `${e.placeId}:${at}`,
            placeId: e.placeId,
            name: e.placeId,
            cuisine: e.cuisine ?? "Biryani",
            priceBand: "mid",
            at,
            verdict: e.verdict,
          };
        }),
      ),
    );
  }

  const four = [
    makePlace({ id: "a", name: "Alpha", score: { ...makePlace().score, total: 0.9 } }),
    makePlace({ id: "b", name: "Bravo", score: { ...makePlace().score, total: 0.85 } }),
    makePlace({ id: "c", name: "Charlie", score: { ...makePlace().score, total: 0.8 } }),
    makePlace({ id: "d", name: "Delta", score: { ...makePlace().score, total: 0.75 } }),
  ];

  const shown = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

  beforeEach(() => {
    mocked.search.mockResolvedValue(makeSearchResponse({ results: four }));
  });

  it("keeps the server's order when there's no history to go on", async () => {
    await searchFor();
    await screen.findByRole("heading", { name: "Alpha" });
    expect(shown()).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
  });

  it("drops a place you didn't enjoy out of the top 3, and says why", async () => {
    history([{ placeId: "a", verdict: "down" }]);
    await searchFor();
    await screen.findByRole("heading", { name: "Alpha" });

    expect(shown().slice(0, 3)).not.toContain("Alpha");
    expect(screen.getByText("You didn't enjoy this last time")).toBeInTheDocument();
  });

  it("keeps a place in the top 3 that you haven't been to", async () => {
    history([
      { placeId: "a", verdict: "up" },
      { placeId: "b", verdict: "up" },
      { placeId: "c", verdict: "up" },
    ]);
    await searchFor();
    await screen.findByRole("heading", { name: "Delta" });

    expect(shown().slice(0, 3)).toContain("Delta");
    expect(screen.getByText("Somewhere new")).toBeInTheDocument();
  });

  it("marks a place you liked, so the order isn't a mystery", async () => {
    history([{ placeId: "b", verdict: "up", cuisine: "Thai" }]);
    await searchFor();
    await screen.findByRole("heading", { name: "Bravo" });
    expect(screen.getByText("You liked this")).toBeInTheDocument();
  });
});

describe("clearing what's remembered", () => {
  function history(count: number) {
    localStorage.setItem(
      "bhook:visits",
      JSON.stringify(
        Array.from({ length: count }, (_, i) => {
          const at = new Date(Date.now() - (i + 1) * 86_400_000).toISOString();
          return {
            id: `p${i}:${at}`,
            placeId: `p${i}`,
            name: `Place ${i}`,
            cuisine: "Biryani",
            priceBand: "mid",
            at,
            verdict: "up",
          };
        }),
      ),
    );
  }

  it("says nothing when there's nothing to remember", () => {
    renderWithUser(<App />);
    expect(screen.queryByRole("heading", { name: /what bhook remembers/i })).not.toBeInTheDocument();
  });

  it("says how much is kept, and that it stays on the device", async () => {
    history(3);
    renderWithUser(<App />);
    expect(await screen.findByRole("heading", { name: /what bhook remembers/i })).toBeInTheDocument();
    expect(screen.getByText(/3 visits, 3 rated/i)).toBeInTheDocument();
    expect(screen.getByText(/this device only/i)).toBeInTheDocument();
  });

  it("asks before clearing, and keeps everything if you say no", async () => {
    history(2);
    const { user } = renderWithUser(<App />);
    await user.click(await screen.findByRole("button", { name: /clear history/i }));
    await user.click(screen.getByRole("button", { name: /keep it/i }));

    expect(JSON.parse(localStorage.getItem("bhook:visits") ?? "[]")).toHaveLength(2);
    expect(screen.getByText(/2 visits/i)).toBeInTheDocument();
  });

  it("leaves nothing on the device once confirmed", async () => {
    history(2);
    const { user } = renderWithUser(<App />);
    await user.click(await screen.findByRole("button", { name: /clear history/i }));
    await user.click(screen.getByRole("button", { name: /^clear history$/i }));

    expect(JSON.parse(localStorage.getItem("bhook:visits") ?? "[]")).toEqual([]);
    expect(screen.queryByRole("heading", { name: /what bhook remembers/i })).not.toBeInTheDocument();
  });
});
