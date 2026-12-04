import { NEW_WINDOW_MS } from "../config";
import type { Language } from "../i18n";
import type { CatalogTemplate } from "./types";

export type SortMode = "newest" | "title";

export function isNew(
  template: CatalogTemplate,
  now = Date.now(),
): boolean {
  const created = Date.parse(template.createdAt);
  if (Number.isNaN(created)) return false;
  return now - created <= NEW_WINDOW_MS && now >= created;
}

export function localizedTitle(
  template: CatalogTemplate,
  language: Language,
): string {
  return language === "de" && template.titleDe
    ? template.titleDe
    : template.title;
}

/**
 * Search ranks title prefix > title substring > tag/id substring. Every token
 * must match somewhere, and every selected tag must be present (AND).
 */
function score(template: CatalogTemplate, tokens: string[]): number {
  const title = template.title.toLowerCase();
  const titleDe = template.titleDe?.toLowerCase() ?? "";
  const tags = template.tags.map((tag) => tag.toLowerCase());

  let total = 0;
  for (const token of tokens) {
    if (title.startsWith(token) || titleDe.startsWith(token)) {
      total += 3;
    } else if (title.includes(token) || titleDe.includes(token)) {
      total += 2;
    } else if (tags.some((tag) => tag.includes(token))) {
      total += 1;
    } else if (template.id.toLowerCase().includes(token)) {
      total += 1;
    } else {
      return -1;
    }
  }
  return total;
}

export function filterTemplates(
  templates: CatalogTemplate[],
  options: { query: string; tags: string[]; newOnly: boolean; sort: SortMode },
): CatalogTemplate[] {
  const tokens = options.query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const now = Date.now();
  const scored = templates
    .filter((template) => {
      if (options.newOnly && !isNew(template, now)) return false;
      return options.tags.every((tag) => template.tags.includes(tag));
    })
    .map((template) => ({ template, score: score(template, tokens) }))
    .filter((item) => item.score >= 0);

  scored.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (options.sort === "title") {
      return a.template.title.localeCompare(b.template.title);
    }
    return Date.parse(b.template.createdAt) - Date.parse(a.template.createdAt);
  });

  return scored.map((item) => item.template);
}

/** Tags present in the catalog, most common first. */
export function tagCounts(
  templates: CatalogTemplate[],
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const template of templates) {
    for (const tag of template.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts, ([tag, count]) => ({ tag, count })).sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag),
  );
}
