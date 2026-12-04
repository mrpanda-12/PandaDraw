import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  PublicImageDir,
  createNewPublicImageFile,
  isAndroid,
  removeFile,
  scanPublicFile,
  setPublicFilePending,
  writeFile as writeUriFile,
  type FsUri,
} from "tauri-plugin-android-fs-api";
import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderScene } from "./renderer";

/** Exported artwork is always PNG or JPEG, never the template format. */
export type ExportFormat = "png" | "jpeg";

/** Folder name the gallery shows as an album on Android. */
const GALLERY_ALBUM = "PandaDraw";

/** Longest edge of an export; keeps data URLs small enough for a phone. */
const MAX_EXPORT_EDGE = 2400;
const JPEG_QUALITY = 0.92;

export type ImageSize = { width: number; height: number };

/** Where a saved image ended up; `failed` means it was not written at all. */
export type SaveResult =
  | {
      status: "saved";
      destination: "gallery" | "pictures" | "downloads";
      /** Absolute path when the native save reports one. */
      path?: string;
    }
  | { status: "failed" };

export function exportImageSize(document: DrawingDocument): ImageSize {
  const scale = Math.min(
    1,
    MAX_EXPORT_EDGE / Math.max(document.width, document.height),
  );
  return {
    width: Math.max(1, Math.round(document.width * scale)),
    height: Math.max(1, Math.round(document.height * scale)),
  };
}

/** Flattened artwork (background + paint + outlines) as a data URL. */
export function renderExportImage(
  document: DrawingDocument,
  commands: PaintCommand[],
  format: ExportFormat,
): string {
  const size = exportImageSize(document);
  const canvas = window.document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const scale = size.width / document.width;
  ctx.scale(scale, scale);
  renderScene(ctx, document, commands);

  return format === "png"
    ? canvas.toDataURL("image/png")
    : canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

export function exportFileName(title: string, format: ExportFormat): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 60)
    .trim();
  return `${cleaned || "pandadraw"}.${format === "png" ? "png" : "jpg"}`;
}

/** MIME type carried by a `data:` URL, e.g. `image/png`. */
function dataUrlMimeType(dataUrl: string): string {
  return dataUrl.slice(5, dataUrl.indexOf(";")) || "image/png";
}

/** Base64 payload of a `data:` URL. */
function dataUrlBase64(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

/** Decode the base64 payload of a `data:` URL into the bytes for the file. */
function dataUrlBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrlBase64(dataUrl));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** `isAndroid()` throws when the plugin is not loaded, e.g. on desktop. */
function onAndroid(): boolean {
  try {
    return isAndroid();
  } catch {
    return false;
  }
}

/**
 * Writes into `Pictures/PandaDraw` through Android's MediaStore and lets the
 * media scanner index it, which is what makes the image show up in the
 * system gallery. A plain file write would stay invisible there.
 */
async function saveToGallery(
  dataUrl: string,
  fileName: string,
  mimeType: string,
): Promise<boolean> {
  let uri: FsUri | null = null;
  try {
    uri = await createNewPublicImageFile(
      PublicImageDir.Pictures,
      `${GALLERY_ALBUM}/${fileName}`,
      mimeType,
      // Hidden from other apps until the bytes are fully written.
      { isPending: true },
    );
    await writeUriFile(uri, dataUrlBytes(dataUrl));
    await setPublicFilePending(uri, false);
    await scanPublicFile(uri);
    return true;
  } catch (error) {
    console.error("saveToGallery failed", error);
    if (uri) {
      try {
        await removeFile(uri);
      } catch {
        // Best effort: never fail the save because cleanup failed.
      }
    }
    return false;
  }
}

/** Desktop app: the Rust command picks the folder and writes the file. */
async function saveWithRust(
  dataUrl: string,
  fileName: string,
): Promise<SaveResult> {
  try {
    const path = await invoke<string>("save_export", {
      fileName,
      base64: dataUrlBase64(dataUrl),
    });
    return { status: "saved", destination: "pictures", path };
  } catch (error) {
    console.error("save_export failed", error);
    return { status: "failed" };
  }
}

/**
 * Hand the image to the platform. On Android the image goes to the gallery so
 * it is visible in Photos; inside the desktop app a Rust command writes it to
 * the pictures folder, because the webview ignores the `download` attribute.
 * Plain browsers fall back to an `<a download>` link.
 */
export async function saveImage(
  dataUrl: string,
  fileName: string,
): Promise<SaveResult> {
  if (!dataUrl) return { status: "failed" };

  if (isTauri()) {
    if (onAndroid()) {
      // A plain file write lands in an app-private folder that no gallery or
      // file manager shows, so MediaStore is the only honest target here.
      const gallery = await saveToGallery(
        dataUrl,
        fileName,
        dataUrlMimeType(dataUrl),
      );
      return gallery
        ? { status: "saved", destination: "gallery" }
        : { status: "failed" };
    }

    return saveWithRust(dataUrl, fileName);
  }

  return downloadImage(dataUrl, fileName)
    ? { status: "saved", destination: "downloads" }
    : { status: "failed" };
}

/** Browser-only fallback: a link with a `download` attribute. */
export function downloadImage(dataUrl: string, fileName: string): boolean {
  if (!dataUrl) return false;
  try {
    const link = window.document.createElement("a");
    link.href = dataUrl;
    link.download = fileName;
    link.rel = "noopener";
    window.document.body.append(link);
    link.click();
    link.remove();
    return true;
  } catch {
    return false;
  }
}
