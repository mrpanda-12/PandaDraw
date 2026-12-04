import { useRoute } from "./app/router";
import { BrowseScreen } from "./app/screens/BrowseScreen";
import { EditorScreen } from "./app/screens/EditorScreen";
import { LibraryScreen } from "./app/screens/LibraryScreen";
import { SettingsScreen } from "./app/screens/SettingsScreen";
import { useT } from "./i18n";
import { useSettings } from "./storage/settings";

function RotateHint() {
  const t = useT();
  return (
    <div className="rotate-hint" aria-hidden>
      <div className="rotate-icon">⟳</div>
      <h2>{t("rotate.title")}</h2>
      <p>{t("rotate.body")}</p>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const settings = useSettings();

  return (
    <div className={`app ${settings.childMode ? "child-mode" : ""}`}>
      {route.name === "library" && <LibraryScreen />}
      {route.name === "browse" && <BrowseScreen />}
      {route.name === "settings" && <SettingsScreen />}
      {route.name === "editor" && (
        <EditorScreen key={route.id} id={route.id} />
      )}
      <RotateHint />
    </div>
  );
}
