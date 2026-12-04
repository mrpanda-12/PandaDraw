import { autoDownloadBudgetBytes, getSettings } from "../storage/settings";
import { fetchTemplateDocument } from "./download";
import { getOffline, offlineBytes, putOffline } from "./offline";
import type { CatalogTemplate } from "./types";

export type DownloadState = "downloading" | "offline" | "failed";

type Connection = { type?: string };

function isCellular(): boolean {
  const connection = (navigator as Navigator & { connection?: Connection })
    .connection;
  return connection?.type === "cellular";
}

/**
 * Keep templates available offline without ever asking the user.
 *
 * Newest first, one at a time, stopping at the configured cap. Cellular is
 * skipped unless allowed; an unknown connection type prefetches, because a
 * PDT is typically a few dozen KB. On a network error the queue stops instead of
 * hammering a dead connection.
 */
let running = false;

export async function prefetchTemplates(
  templates: CatalogTemplate[],
  onChange: (id: string, state: DownloadState) => void,
): Promise<void> {
  if (running) return;
  const settings = getSettings();
  if (!settings.autoDownload) return;
  if (!settings.useMobileData && isCellular()) return;
  if (!navigator.onLine) return;

  const budget = autoDownloadBudgetBytes(settings);
  let used = offlineBytes();

  const queue = [...templates].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  running = true;
  try {
    for (const template of queue) {
      if (getOffline(template.id)) continue;
      const estimate = template.sizeBytes ?? 120_000;
      if (used + estimate > budget) break;

      onChange(template.id, "downloading");
      try {
        const documentXml = await fetchTemplateDocument(template);
        if (!putOffline(template, documentXml)) {
          onChange(template.id, "failed");
          break;
        }
        used += documentXml.length;
        onChange(template.id, "offline");
      } catch {
        onChange(template.id, "failed");
        break;
      }
    }
  } finally {
    running = false;
  }
}
