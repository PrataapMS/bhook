import { useEffect, useState } from "react";
import type { HealthResponse } from "../../shared/types";
import { api } from "../api";
import { storage } from "../storage";

const MODEL_KEY = "bhook:model";

/**
 * Which services are live, and which summary model to use. A model the server no longer
 * allows falls back to the default rather than failing every call.
 */
export function useHealth() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [model, setModel] = useState(() => storage.get(MODEL_KEY) ?? "");

  useEffect(() => {
    const controller = new AbortController();
    api
      .health(controller.signal)
      .then(setHealth)
      .catch(() => setHealth(null));
    return () => controller.abort();
  }, []);

  function chooseModel(slug: string) {
    setModel(slug);
    storage.set(MODEL_KEY, slug);
  }

  const activeModel = health?.models.allowed.includes(model) ? model : health?.models.default;

  return { health, activeModel, chooseModel };
}
