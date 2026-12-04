import type { en } from "./en";

/** Every translatable string in the app. `en` is the source of truth. */
export type MessageKey = keyof typeof en;

/** A complete dictionary: missing translations fail the type check. */
export type Messages = Record<MessageKey, string>;

export type TranslateVars = Record<string, string | number>;

export type Translate = (key: MessageKey, vars?: TranslateVars) => string;
