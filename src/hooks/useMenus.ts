import { useState } from "react";
import type { RankedPlace } from "../../shared/types";
import { api, Cancelled } from "../api";
import type { MenuState } from "../components/PlaceCard";
import type { Run } from "./useRun";

/**
 * Menu lookups, never automatic: the web-search step is the most expensive call in the
 * app (spec 04), so it only ever runs because someone tapped for it.
 */
export function useMenus({ run, model }: { run: Run; model?: string }) {
  const [menus, setMenus] = useState<Record<string, MenuState>>({});

  async function lookupMenu(place: RankedPlace) {
    const put = (state: MenuState) => setMenus((all) => ({ ...all, [place.id]: state }));
    const request = {
      placeId: place.id,
      name: place.name,
      address: place.address,
      websiteUri: place.websiteUri,
      model,
    };
    const signal = run.signal();

    put({ status: "loading", stage: "website" });
    try {
      let data = await api.menu("website", request, signal);
      // A cached web-search answer comes back with method "web_search"; don't pay for it twice.
      if (data.status === "not_found" && data.method === "website") {
        put({ status: "loading", stage: "web_search" });
        data = await api.menu("web_search", request, signal);
      }
      put({ status: "done", data });
    } catch (e) {
      if (e instanceof Cancelled) return;
      put({ status: "error", message: (e as Error).message });
    }
  }

  return {
    menus,
    lookupMenu,
    reset: () => setMenus({}),
    stateFor: (placeId: string): MenuState => menus[placeId] ?? { status: "idle" },
  };
}
