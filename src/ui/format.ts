import type { Language } from "../i18n";

export function formatDate(timestamp: number, language: Language): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
    new Date(timestamp),
  );
}

export function formatRelative(timestamp: number, language: Language): string {
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const minutes = Math.round((timestamp - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return formatter.format(days, "day");
  return new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
    new Date(timestamp),
  );
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
