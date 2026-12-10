// Small wrapper so a browser in private mode, or with storage disabled, never crashes the app.
// Reading and writing preferences is always best-effort.

export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode or quota: a lost preference is not worth an error */
    }
  },
};
