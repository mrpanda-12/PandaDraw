import { useSyncExternalStore } from "react";
import { readJson, writeJson } from "./local";

export type Settings = {
  /** Prefetch templates in the background without asking. */
  autoDownload: boolean;
  /** Hard ceiling for the automatic prefetch, in MB. 0 means unlimited. */
  maxAutoDownloadMb: number;
  /** Allow the automatic prefetch on a cellular connection. */
  useMobileData: boolean;
  /** Bigger controls and fewer options in the editor. */
  childMode: boolean;
  /** Show errors as a Java-style backtrace with file and line. */
  technicalErrors: boolean;
};

export const DOWNLOAD_CAP_OPTIONS = [50, 100, 200, 500, 0] as const;

export const DEFAULT_SETTINGS: Settings = {
  autoDownload: true,
  maxAutoDownloadMb: 200,
  useMobileData: false,
  childMode: false,
  technicalErrors: false,
};

const SETTINGS_KEY = "settings";

function isCap(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    DOWNLOAD_CAP_OPTIONS.includes(value as (typeof DOWNLOAD_CAP_OPTIONS)[number])
  );
}

function normalize(raw: Partial<Settings>): Settings {
  return {
    autoDownload:
      typeof raw.autoDownload === "boolean"
        ? raw.autoDownload
        : DEFAULT_SETTINGS.autoDownload,
    maxAutoDownloadMb: isCap(raw.maxAutoDownloadMb)
      ? raw.maxAutoDownloadMb
      : DEFAULT_SETTINGS.maxAutoDownloadMb,
    useMobileData:
      typeof raw.useMobileData === "boolean"
        ? raw.useMobileData
        : DEFAULT_SETTINGS.useMobileData,
    childMode:
      typeof raw.childMode === "boolean"
        ? raw.childMode
        : DEFAULT_SETTINGS.childMode,
    technicalErrors:
      typeof raw.technicalErrors === "boolean"
        ? raw.technicalErrors
        : DEFAULT_SETTINGS.technicalErrors,
  };
}

const stored = readJson<unknown>(SETTINGS_KEY, {});
const storedSettings =
  typeof stored === "object" && stored !== null && !Array.isArray(stored)
    ? (stored as Partial<Settings>)
    : {};

let current = normalize(storedSettings);
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = normalize({ ...current, ...patch });
  writeJson(SETTINGS_KEY, current);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}

/** Bytes available to the automatic prefetch (Infinity when unlimited). */
export function autoDownloadBudgetBytes(settings: Settings = current): number {
  return settings.maxAutoDownloadMb === 0
    ? Number.POSITIVE_INFINITY
    : settings.maxAutoDownloadMb * 1024 * 1024;
}
