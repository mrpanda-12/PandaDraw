import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { readJson, writeJson } from "../storage/local";
import { de } from "./de";
import { en } from "./en";
import type { MessageKey, Messages, Translate, TranslateVars } from "./types";

export const dictionaries = { en, de } satisfies Record<string, Messages>;
export type Language = keyof typeof dictionaries;

export const LANGUAGES: Language[] = ["en", "de"];

const LANGUAGE_KEY = "language";

function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && value in dictionaries;
}

/** Saved choice first, then the device locale, then English. */
export function detectLanguage(): Language {
  const saved = readJson<unknown>(LANGUAGE_KEY, null);
  if (isLanguage(saved)) return saved;

  const preferred = navigator.languages?.length
    ? navigator.languages
    : [navigator.language];
  for (const tag of preferred) {
    if (!tag) continue;
    const base = tag.toLowerCase().split("-")[0];
    if (isLanguage(base)) return base;
  }
  return "en";
}

/** Replace `{name}` placeholders; unknown placeholders are left visible. */
export function formatMessage(
  template: string,
  vars?: TranslateVars,
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    name in vars ? String(vars[name]) : `{${name}}`,
  );
}

type I18nValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  messages: Messages;
  t: Translate;
};

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(detectLanguage);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    writeJson(LANGUAGE_KEY, next);
    document.documentElement.lang = next;
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<I18nValue>(() => {
    const messages = dictionaries[language];
    const t: Translate = (key: MessageKey, vars?: TranslateVars) =>
      formatMessage(messages[key], vars);
    return { language, setLanguage, messages, t };
  }, [language, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>");
  return value;
}

export function useT(): Translate {
  return useI18n().t;
}

/** Translate a catalog tag (`animals` → "Tiere"); unknown tags pass through. */
export function translateTag(t: Translate, tag: string): string {
  const key = `tag.${tag}` as MessageKey;
  return key in dictionaries.en ? t(key) : tag;
}
