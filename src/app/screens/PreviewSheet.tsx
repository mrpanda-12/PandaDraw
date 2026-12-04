import { useI18n, useT, translateTag } from "../../i18n";
import { isNew, localizedTitle } from "../../catalog/filter";
import { useTemplatePreview } from "../../catalog/preview";
import type { CatalogTemplate } from "../../catalog/types";

type Props = {
  template: CatalogTemplate;
  busy: boolean;
  offline: boolean;
  onStart: () => void;
  onDownload: () => void;
  onClose: () => void;
};

export function PreviewSheet({
  template,
  busy,
  offline,
  onStart,
  onDownload,
  onClose,
}: Props) {
  const t = useT();
  const { language } = useI18n();
  const preview = useTemplatePreview(template);

  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <button
        type="button"
        className="overlay-backdrop"
        aria-label={t("common.close")}
        onClick={onClose}
      />
      <div className="sheet preview-sheet">
        <div className="preview-media">
          {preview ? (
            <img src={preview} alt={localizedTitle(template, language)} />
          ) : (
            <div className="card-placeholder">PDT</div>
          )}
          {isNew(template) && (
            <span className="badge-new badge-large">{t("new.badge")}</span>
          )}
        </div>

        <div className="preview-body">
          <div className="preview-heading">
            <h2>{localizedTitle(template, language)}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={t("common.close")}
              onClick={onClose}
            >
              ✕
            </button>
          </div>

          <div className="card-tags">
            {template.tags.map((tag) => (
              <span className="tag" key={tag}>
                {translateTag(t, tag)}
              </span>
            ))}
          </div>

          <p className="muted">
            {offline
              ? t("browse.availableOffline")
              : t("browse.downloadNow")}
          </p>

          <div className="sheet-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={onStart}
            >
              {busy ? t("common.loading") : t("browse.useTemplate")}
            </button>
            {!offline && (
              <button type="button" className="btn-ghost" onClick={onDownload}>
                {t("common.download")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
