import { useMemo } from "react";
import { parseDocumentXml } from "../format/parse";
import { renderThumbnail } from "../render/thumbnail";
import { thumbUrl } from "./download";
import type { CatalogTemplate } from "./types";

const starterPreviews = new Map<string, string>();

/** Image source for a template card, or null when there is no preview. */
export function useTemplatePreview(template: CatalogTemplate): string | null {
  return useMemo(() => {
    if (template.documentXml) {
      const cached = starterPreviews.get(template.id);
      if (cached) return cached;
      const parsed = parseDocumentXml(template.documentXml);
      if (!parsed.ok) return null;
      const dataUrl = renderThumbnail(parsed.document, [], 420);
      if (dataUrl) starterPreviews.set(template.id, dataUrl);
      return dataUrl;
    }
    return thumbUrl(template);
  }, [template]);
}
