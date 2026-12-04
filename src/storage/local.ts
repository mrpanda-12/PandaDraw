/**
 * Thin, failure-tolerant wrapper around localStorage.
 *
 * The app runs in a Tauri webview, where localStorage lives inside the app's
 * private data directory and survives restarts. Everything here is written
 * defensively so a full/corrupt store degrades to defaults instead of a crash.
 */
const PREFIX = "pandadraw:";

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    // ignore: nothing useful to do if storage is unavailable
  }
}
