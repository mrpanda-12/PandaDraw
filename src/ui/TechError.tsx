import { useT } from "../i18n";

type Props = {
  message: string;
  onClose: () => void;
};

/** Shows a Java-style backtrace; used when technical error messages are on. */
export function TechError({ message, onClose }: Props) {
  const t = useT();
  return (
    <div className="tech-error" role="alert">
      <pre className="tech-error-text">{message}</pre>
      <button type="button" className="btn-ghost tech-error-close" onClick={onClose}>
        {t("common.close")}
      </button>
    </div>
  );
}
