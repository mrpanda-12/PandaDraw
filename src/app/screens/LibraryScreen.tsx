import { useEffect, useState } from "react";
import { navigate } from "../router";
import { useI18n, useT } from "../../i18n";
import {
  deleteEntry,
  refreshLibraryThumbnails,
  type LibraryEntry,
} from "../../storage/library";
import { AppBar } from "../../ui/AppBar";
import { formatDate } from "../../ui/format";
import { TrashIcon } from "../../ui/icons";

export function LibraryScreen() {
  const t = useT();
  const { language } = useI18n();
  const [entries, setEntries] = useState<LibraryEntry[]>(() =>
    refreshLibraryThumbnails(),
  );

  useEffect(() => {
    setEntries(refreshLibraryThumbnails());
  }, []);

  const remove = (entry: LibraryEntry) => {
    if (!window.confirm(t("library.delete.confirm"))) return;
    deleteEntry(entry.id);
    setEntries(refreshLibraryThumbnails());
  };

  return (
    <>
      <AppBar active="library" />
      <main className="screen library-screen">
        <div className="screen-heading">
          <h1>{t("library.title")}</h1>
          <span className="muted">
            {entries.length === 1
              ? t("library.countOne")
              : t("library.count", { count: entries.length })}
          </span>
        </div>

        {entries.length === 0 ? (
          <div className="empty-state">
            <h2>{t("library.empty.title")}</h2>
            <p>{t("library.empty.body")}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate({ name: "browse" })}
            >
              {t("library.empty.cta")}
            </button>
          </div>
        ) : (
          <div className="grid">
            {entries.map((entry) => (
              <div className="card artwork-card" key={entry.id}>
                <button
                  type="button"
                  className="card-open"
                  onClick={() => navigate({ name: "editor", id: entry.id })}
                >
                  <div className="card-media">
                    {entry.thumb ? (
                      <img src={entry.thumb} alt="" loading="lazy" />
                    ) : (
                      <div className="card-placeholder">PDT</div>
                    )}
                  </div>
                  <div className="card-body">
                    <span className="card-title">
                      {entry.title || t("editor.untitled")}
                    </span>
                    <span className="card-meta">
                      {formatDate(entry.updatedAt, language)}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  className="card-more"
                  aria-label={`${t("common.delete")} — ${entry.title || t("editor.untitled")}`}
                  onClick={() => remove(entry)}
                >
                  <TrashIcon />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
