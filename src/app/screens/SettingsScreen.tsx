import { useState } from "react";
import { LANGUAGES, useI18n, useT } from "../../i18n";
import { clearDownloadStates, prefetchNow } from "../../catalog/store";
import { clearOffline, offlineBytes } from "../../catalog/offline";
import {
  DOWNLOAD_CAP_OPTIONS,
  updateSettings,
  useSettings,
} from "../../storage/settings";
import { AppBar } from "../../ui/AppBar";
import { formatBytes } from "../../ui/format";
import { Toast } from "../../ui/Toast";

export function SettingsScreen() {
  const t = useT();
  const { language, setLanguage } = useI18n();
  const settings = useSettings();
  const [toast, setToast] = useState<string | null>(null);
  const [cacheBytes, setCacheBytes] = useState(() => offlineBytes());

  const clearCache = () => {
    if (!window.confirm(t("settings.clearConfirm"))) return;
    clearOffline();
    clearDownloadStates();
    setCacheBytes(0);
    setToast(t("settings.clearCache"));
  };

  return (
    <>
      <AppBar active="settings" />
      <main className="screen settings-screen">
        <div className="screen-heading">
          <h1>{t("settings.title")}</h1>
        </div>

        <section className="settings-card">
          <h2>{t("settings.language")}</h2>
          <div
            className="segmented"
            role="radiogroup"
            aria-label={t("settings.language")}
          >
            {LANGUAGES.map((code) => (
              <button
                type="button"
                key={code}
                role="radio"
                aria-checked={language === code}
                className={`segment ${language === code ? "segment-active" : ""}`}
                onClick={() => setLanguage(code)}
              >
                {code === "en" ? t("lang.en") : t("lang.de")}
              </button>
            ))}
          </div>
        </section>

        <section className="settings-card">
          <h2>{t("settings.kids")}</h2>
          <label className="setting-row">
            <span className="setting-copy">
              <span className="setting-title">{t("settings.childMode")}</span>
              <span className="setting-hint">
                {t("settings.childModeHint")}
              </span>
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={settings.childMode}
              onChange={(event) =>
                updateSettings({ childMode: event.currentTarget.checked })
              }
            />
          </label>
        </section>

        <section className="settings-card">
          <h2>{t("settings.downloads")}</h2>

          <label className="setting-row">
            <span className="setting-copy">
              <span className="setting-title">
                {t("settings.autoDownload")}
              </span>
              <span className="setting-hint">
                {t("settings.autoDownloadHint")}
              </span>
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={settings.autoDownload}
              onChange={(event) => {
                updateSettings({ autoDownload: event.currentTarget.checked });
                prefetchNow();
              }}
            />
          </label>

          <div className="setting-row setting-row-stack">
            <div className="setting-copy">
              <span className="setting-title">{t("settings.maxSize")}</span>
              <span className="setting-hint">{t("settings.maxSizeHint")}</span>
            </div>
            <div
              className="segmented segmented-wrap"
              role="radiogroup"
              aria-label={t("settings.maxSize")}
            >
              {DOWNLOAD_CAP_OPTIONS.map((mb) => (
                <button
                  type="button"
                  key={mb}
                  role="radio"
                  aria-checked={settings.maxAutoDownloadMb === mb}
                  className={`segment ${
                    settings.maxAutoDownloadMb === mb ? "segment-active" : ""
                  }`}
                  disabled={!settings.autoDownload}
                  onClick={() => {
                    updateSettings({ maxAutoDownloadMb: mb });
                    prefetchNow();
                  }}
                >
                  {mb === 0 ? t("settings.unlimited") : t("settings.mb", { mb })}
                </button>
              ))}
            </div>
          </div>

          <label className="setting-row">
            <span className="setting-copy">
              <span className="setting-title">
                {t("settings.mobileData")}
              </span>
              <span className="setting-hint">
                {t("settings.mobileDataHint")}
              </span>
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={settings.useMobileData}
              disabled={!settings.autoDownload}
              onChange={(event) => {
                updateSettings({ useMobileData: event.currentTarget.checked });
                prefetchNow();
              }}
            />
          </label>
        </section>

        <section className="settings-card">
          <h2>{t("settings.cache")}</h2>
          <div className="setting-row">
            <span className="muted">
              {t("settings.cacheUsed", { size: formatBytes(cacheBytes) })}
            </span>
            <button type="button" className="btn-ghost" onClick={clearCache}>
              {t("settings.clearCache")}
            </button>
          </div>
        </section>

        <section className="settings-card">
          <h2>{t("settings.advanced")}</h2>
          <label className="setting-row">
            <span className="setting-copy">
              <span className="setting-title">
                {t("settings.technicalErrors")}
              </span>
              <span className="setting-hint">
                {t("settings.technicalErrorsHint")}
              </span>
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={settings.technicalErrors}
              onChange={(event) =>
                updateSettings({
                  technicalErrors: event.currentTarget.checked,
                })
              }
            />
          </label>
        </section>
      </main>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
