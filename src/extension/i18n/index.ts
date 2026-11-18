import en from "./locales/en.json";
import es from "./locales/es.json";
import ja from "./locales/ja.json";
import ms from "./locales/ms.json";
import zhCN from "./locales/zh-CN.json";
import zhTW from "./locales/zh-TW.json";

export type MessageKey = keyof typeof en;
export type MessageValues = Record<string, string | number>;
export type Translate = (key: MessageKey, values?: MessageValues) => string;

export const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ms", "es"] as const;
export type Locale = (typeof LOCALES)[number];

export const CATALOGS: Record<Locale, Record<string, string>> = {
  en,
  "zh-TW": zhTW,
  "zh-CN": zhCN,
  ja,
  ms,
  es,
};

/**
 * Picks the best supported locale for a browser's language preference list
 * (e.g. `navigator.languages`). Traditional-script Chinese regions map to
 * zh-TW, every other Chinese tag to zh-CN. Unsupported languages use English.
 */
export function resolveLocale(languages: readonly string[]): Locale {
  for (const raw of languages) {
    const tag = raw.toLowerCase().replace(/_/g, "-");
    const [language, ...rest] = tag.split("-");
    if (language === "zh") {
      const traditional =
        rest.includes("hant") ||
        rest.includes("tw") ||
        rest.includes("hk") ||
        rest.includes("mo");
      return traditional ? "zh-TW" : "zh-CN";
    }
    if (language === "ja") return "ja";
    if (language === "ms") return "ms";
    if (language === "es") return "es";
    if (language === "en") return "en";
  }
  return "en";
}

/** Fills `{name}` placeholders; unknown placeholders are left visible. */
export function fillPlaceholders(
  template: string,
  values: MessageValues = {},
): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name)
      ? String(values[name])
      : match,
  );
}

/** Translator for one locale; a key missing there falls back to English. */
export function createTranslator(locale: Locale): Translate {
  const catalog = CATALOGS[locale];
  return (key, values) =>
    fillPlaceholders(catalog[key] ?? CATALOGS.en[key] ?? key, values);
}

/**
 * Translates static markup: `data-i18n="key"` sets textContent, and
 * `data-i18n-label="key"` sets aria-label. Text only, never markup.
 */
export function applyTranslations(root: ParentNode, t: Translate): void {
  for (const node of Array.from(root.querySelectorAll<HTMLElement>("[data-i18n]"))) {
    node.textContent = t(node.dataset.i18n as MessageKey);
  }
  for (const node of Array.from(
    root.querySelectorAll<HTMLElement>("[data-i18n-label]"),
  )) {
    node.setAttribute("aria-label", t(node.dataset.i18nLabel as MessageKey));
  }
}

export interface PageI18n {
  locale: Locale;
  t: Translate;
}

/** Resolves the browser locale, translates the page and sets `<html lang>`. */
export function initPageI18n(): PageI18n {
  const languages =
    typeof navigator === "undefined"
      ? []
      : navigator.languages?.length
        ? navigator.languages
        : [navigator.language];
  const locale = resolveLocale(languages);
  const t = createTranslator(locale);
  document.documentElement.lang = locale;
  applyTranslations(document, t);
  return { locale, t };
}
