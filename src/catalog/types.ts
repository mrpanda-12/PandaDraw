export type TemplateSource = "remote" | "starter";

export type CatalogTemplate = {
  id: string;
  title: string;
  /** Optional German title from the manifest; falls back to `title`. */
  titleDe?: string;
  /** Path inside `templates/`, always ending in `.pdt` (case-insensitive). */
  file: string;
  /** Relative path inside `templates/` or an absolute URL. */
  thumb?: string;
  tags: string[];
  createdAt: string;
  updatedAt?: string;
  sizeBytes?: number;
  source: TemplateSource;
  /** Bundled starter documents ship inline instead of as a .pdt download. */
  documentXml?: string;
};

export type CatalogSnapshot = {
  templates: CatalogTemplate[];
  source: "network" | "cache" | "starter";
  fetchedAt: number | null;
  online: boolean;
  error?: string;
};
