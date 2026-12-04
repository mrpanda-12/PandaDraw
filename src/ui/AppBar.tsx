import type { ReactNode } from "react";
import { navigate, type Route } from "../app/router";
import { useT } from "../i18n";
import { BrandMark, SettingsIcon } from "./icons";

type Props = {
  active: Exclude<Route["name"], "editor">;
  right?: ReactNode;
};

export function AppBar({ active, right }: Props) {
  const t = useT();

  return (
    <header className="appbar">
      <button
        type="button"
        className="brand"
        onClick={() => navigate({ name: "library" })}
      >
        <span className="brand-mark">
          <BrandMark />
        </span>
        <span className="brand-name">{t("app.name")}</span>
      </button>

      <nav className="tabs" aria-label={t("app.name")}>
        <button
          type="button"
          className={`tab ${active === "library" ? "tab-active" : ""}`}
          onClick={() => navigate({ name: "library" })}
        >
          {t("nav.library")}
        </button>
        <button
          type="button"
          className={`tab ${active === "browse" ? "tab-active" : ""}`}
          onClick={() => navigate({ name: "browse" })}
        >
          {t("nav.browse")}
        </button>
      </nav>

      <div className="appbar-right">
        {right}
        <button
          type="button"
          className={`icon-button ${active === "settings" ? "icon-button-active" : ""}`}
          aria-label={t("settings.title")}
          onClick={() => navigate({ name: "settings" })}
        >
          <SettingsIcon />
        </button>
      </div>
    </header>
  );
}
