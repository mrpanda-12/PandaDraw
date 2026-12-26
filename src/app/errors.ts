/**
 * Technical error messages.
 *
 * With the "Technical error messages" setting on, errors are shown as a
 * Java-style backtrace: a headline that names what failed and where, the call
 * stack with function, file and line, and the underlying cause.
 */

/** Error with a short name for the operation that failed ("save", "download", ...). */
export type PandaDrawError = Error & {
  what: string;
  reason?: unknown;
};

/** Create an error for a failed operation; its stack starts at the caller. */
export function failure(what: string, reason?: unknown): PandaDrawError {
  const error = new Error(`${what} failed`) as PandaDrawError;
  error.name = "PandaDrawError";
  error.what = what;
  error.reason = reason;
  return error;
}

type Frame = {
  fn: string;
  file: string;
  line: number;
};

const MAX_FRAMES = 12;
const ERROR_FILE = "src/app/errors.ts";

/** Strip origin, query and hash; keep source paths readable. */
function shortFile(raw: string): string {
  let file = raw.trim().replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\/[^/]*/i, "");
  file = file.replace(/[?#].*$/, "");
  const source = file.indexOf("/src/");
  if (source !== -1) file = file.slice(source + 1);
  return file.replace(/^\/+/, "");
}

function parseFrame(line: string): Frame | null {
  const text = line.trim();
  // Chromium: "at fn (file:line:col)" or "at file:line:col"
  // WebKit:   "fn@file:line:col" or "@file:line:col"
  let match = /^at\s+(?:(.*?)\s+\()?(.+?):(\d+):\d+\)?$/.exec(text);
  if (!match) match = /^(.*?)@(.+?):(\d+):\d+$/.exec(text);
  if (!match) return null;
  const fn = (match[1] ?? "").replace(/^async\s+/, "").trim();
  const file = shortFile(match[2]);
  const lineNumber = Number(match[3]);
  if (!file || !Number.isFinite(lineNumber)) return null;
  return { fn, file, line: lineNumber };
}

function parseFrames(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split("\n")) {
    const frame = parseFrame(line);
    // Skip the helper frames in this file; the first kept frame is where it failed.
    if (frame && !frame.file.endsWith(ERROR_FILE)) frames.push(frame);
  }
  return frames;
}

function describeCause(error: unknown, isAppError: boolean): string | null {
  if (isAppError) {
    const reason = (error as PandaDrawError).reason;
    if (reason === undefined || reason === null) return null;
    if (reason instanceof Error) {
      return reason.message ? `${reason.name}: ${reason.message}` : reason.name;
    }
    return String(reason);
  }
  if (error instanceof Error) {
    return error.message ? `${error.name}: ${error.message}` : error.name;
  }
  if (typeof error === "string" && error) return error;
  return null;
}

/**
 * Format an error like a Java exception:
 *
 *   PandaDrawError: save failed at line 205 in file src/storage/library.ts
 *       at writeWithRoom (src/storage/library.ts:205)
 *       at saveEntry (src/storage/library.ts:227)
 *   Caused by: Error: device storage is full
 */
export function formatTechnicalError(
  error: unknown,
  fallbackWhat: string,
): string {
  const isAppError =
    error instanceof Error && "what" in error && typeof error.what === "string";
  const what = isAppError
    ? (error as PandaDrawError).what
    : fallbackWhat;
  let frames = error instanceof Error ? parseFrames(error.stack) : [];
  if (frames.length === 0) {
    // No usable stack (for example a thrown string): report the site that reports it.
    frames = parseFrames(new Error(what).stack);
  }
  const top = frames[0];
  const lines = [
    top
      ? `PandaDrawError: ${what} failed at line ${top.line} in file ${top.file}`
      : `PandaDrawError: ${what} failed`,
  ];
  for (const frame of frames.slice(0, MAX_FRAMES)) {
    lines.push(`\tat ${frame.fn || "<anonymous>"} (${frame.file}:${frame.line})`);
  }
  if (frames.length > MAX_FRAMES) {
    lines.push(`\t... ${frames.length - MAX_FRAMES} more`);
  }
  const cause = describeCause(error, isAppError);
  if (cause) lines.push(`Caused by: ${cause}`);
  return lines.join("\n");
}
