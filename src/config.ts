/** Where the template catalog lives and how "new" is defined. */
export const CATALOG = {
  owner: "mrpanda-12",
  repo: "PandaDraw",
  branch: "master",
  manifestPath: "templates/catalog.json",
  templatesRoot: "templates",
} as const;

/** Red NEW badge window, in milliseconds (48h). */
export const NEW_WINDOW_MS = 48 * 60 * 60 * 1000;

export function rawUrl(path: string): string {
  return `https://raw.githubusercontent.com/${CATALOG.owner}/${CATALOG.repo}/${CATALOG.branch}/${path}`;
}
