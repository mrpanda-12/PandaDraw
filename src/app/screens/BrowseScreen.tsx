import { useMemo, useState } from "react";
import { failure, formatTechnicalError } from "../../app/errors";
import { useI18n, useT, translateTag } from "../../i18n";
import { loadTemplateDocument } from "../../catalog/download";
import { filterTemplates, isNew, localizedTitle, tagCounts } from "../../catalog/filter";
import { offlineBytes } from "../../catalog/offline";
import { useTemplatePreview } from "../../catalog/preview";
import {
  downloadTemplate,
  refreshCatalog,
  useCatalog,
} from "../../catalog/store";
import type { CatalogTemplate } from "../../catalog/types";
import { createEntry, lastLibraryFailure } from "../../storage/library";
import { useSettings } from "../../storage/settings";
import { AppBar } from "../../ui/AppBar";
import { formatBytes, formatRelative } from "../../ui/format";
import { TechError } from "../../ui/TechError";
import { Toast } from "../../ui/Toast";
import { SearchIcon } from "../../ui/icons";
import { navigate } from "../router";
import { PreviewSheet } from "./PreviewSheet";

function TemplateCard({
  template,
  isDownloaded,
  onOpen,
}: {
  template: CatalogTemplate;
  isDownloaded: boolean;
  onOpen: () => void;
}) {
  const t = useT();
  const { language } = useI18n();
  const preview = useTemplatePreview(template);
  const fresh = isNew(template);

  return (
    <button type="button" className="card template-card" onClick={onOpen}>
      <div className="card-media">
        {preview ? (
          <img src={preview} alt="" loading="lazy" />
        ) : (
          <div className="card-placeholder">PDT</div>
        )}
        {fresh && <span className="badge-new">{t("new.badge")}</span>}
        {isDownloaded && (
          <span className="badge-offline" title={t("browse.availableOffline")}>
            ✓
          </span>
        )}
      </div>
      <div className="card-body">
        <span className="card-title">{localizedTitle(template, language)}</span>
        <span className="card-tags">
          {template.tags.slice(0, 3).map((tag) => (
            <span className="tag" key={tag}>
              {translateTag(t, tag)}
            </span>
          ))}
        </span>
      </div>
    </button>
  );
}

export function BrowseScreen() {
  const t = useT();
  const { language } = useI18n();
  const catalog = useCatalog();
  const settings = useSettings();
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [newOnly, setNewOnly] = useState(false);
  const [preview, setPreview] = useState<CatalogTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [techError, setTechError] = useState<string | null>(null);

  const tagsAvailable = useMemo(
    () => tagCounts(catalog.templates),
    [catalog.templates],
  );

  const visible = useMemo(
    () =>
      filterTemplates(catalog.templates, {
        query,
        tags,
        newOnly,
        sort: "newest",
      }),
    [catalog.templates, newOnly, query, tags],
  );

  const downloaded = catalog.templates.filter(
    (template) => catalog.downloads[template.id] === "offline",
  ).length;

  const toggleTag = (tag: string) =>
    setTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag],
    );

  /** Friendly toast normally; a Java-style backtrace when technical errors are on. */
  const reportError = (friendly: string, what: string, error?: unknown) => {
    if (!settings.technicalErrors) {
      setToast(friendly);
      return;
    }
    setTechError(formatTechnicalError(error ?? failure(what), what));
  };

  const startDrawing = async (template: CatalogTemplate) => {
    setBusy(true);
    try {
      const document = await loadTemplateDocument(template);
      const entry = createEntry(document, {
        title: localizedTitle(template, language),
        templateId: template.id,
      });
      if (!entry) {
        reportError(
          t("browse.storageFull"),
          "create drawing",
          lastLibraryFailure() ??
            failure("create drawing", new Error("device storage is full")),
        );
        return;
      }
      navigate({ name: "editor", id: entry.id });
    } catch (error) {
      reportError(t("browse.downloadFailed"), "load template", error);
    } finally {
      setBusy(false);
    }
  };

  const download = async (template: CatalogTemplate) => {
    try {
      await downloadTemplate(template);
    } catch (error) {
      reportError(t("browse.downloadFailed"), "download", error);
    }
  };

  return (
    <>
      <AppBar active="browse" />
      <main className="screen browse-screen">
        <div className="browse-toolbar">
          <div className="search-field">
            <SearchIcon />
            <input
              type="search"
              value={query}
              placeholder={t("browse.searchPlaceholder")}
              aria-label={t("common.search")}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            {query && (
              <button
                type="button"
                className="clear-search"
                aria-label={t("common.close")}
                onClick={() => setQuery("")}
              >
                ✕
              </button>
            )}
          </div>

          <div className="status-pill">
            <span className={`dot ${catalog.online ? "dot-online" : "dot-offline"}`} />
            {t("browse.offline", {
              done: downloaded,
              total: catalog.templates.length,
            })}
          </div>

          <span className="synced muted">
            {catalog.fetchedAt
              ? t("browse.synced", {
                  when: formatRelative(catalog.fetchedAt, language),
                })
              : t("browse.neverSynced")}
            {" · "}
            {formatBytes(offlineBytes())}
          </span>
        </div>

        <div className="filter-row" role="toolbar" aria-label={t("browse.title")}>
          <button
            type="button"
            className={`chip ${newOnly ? "chip-active" : ""}`}
            onClick={() => setNewOnly((value) => !value)}
          >
            <span className="badge-new badge-inline">{t("new.badge")}</span>
            {t("browse.new")}
          </button>
          {tagsAvailable.map(({ tag, count }) => (
            <button
              type="button"
              key={tag}
              className={`chip ${tags.includes(tag) ? "chip-active" : ""}`}
              onClick={() => toggleTag(tag)}
            >
              {translateTag(t, tag)}
              <span className="chip-count">{count}</span>
            </button>
          ))}
          {(newOnly || tags.length > 0 || query) && (
            <button
              type="button"
              className="chip chip-ghost"
              onClick={() => {
                setNewOnly(false);
                setTags([]);
                setQuery("");
              }}
            >
              {t("browse.clearFilters")}
            </button>
          )}
        </div>

        {catalog.source === "starter" && (
          <div className="notice">
            <span>{t("browse.starterFallback")}</span>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => void refreshCatalog()}
            >
              {t("common.retry")}
            </button>
          </div>
        )}

        {catalog.status !== "ready" ? (
          <div className="grid" aria-busy="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div className="card skeleton-card" key={index}>
                <div className="card-media skeleton" />
                <div className="card-body">
                  <div className="skeleton skeleton-line" />
                </div>
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <h2>{t("browse.noResults.title")}</h2>
            <p>{t("browse.noResults.body")}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setQuery("");
                setTags([]);
                setNewOnly(false);
              }}
            >
              {t("browse.clearFilters")}
            </button>
          </div>
        ) : (
          <div className="grid">
            {visible.map((template) => (
              <TemplateCard
                key={template.id}
                template={template}
                isDownloaded={catalog.downloads[template.id] === "offline"}
                onOpen={() => setPreview(template)}
              />
            ))}
          </div>
        )}
      </main>

      {preview && (
        <PreviewSheet
          template={preview}
          busy={busy}
          offline={catalog.downloads[preview.id] === "offline"}
          onClose={() => setPreview(null)}
          onStart={() => void startDrawing(preview)}
          onDownload={() => void download(preview)}
        />
      )}

      {techError && (
        <TechError message={techError} onClose={() => setTechError(null)} />
      )}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
