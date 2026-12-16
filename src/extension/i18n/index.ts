// Localization logic. The strings themselves live in locales/<locale>.json and
// are loaded at runtime (see page.ts) — nothing is inlined into the JS.

// Type-only: erased at runtime, so the English catalog still types the keys
// without its contents ever being bundled into the JS.
import type en from "./locales/en.json";

/** One locale's string catalog: flat `key: text` with `{name}` placeholders. */
export type Catalog = Record<string, string>;

export type MessageKey = keyof typeof en;
export type MessageValues = Record<string, string | number>;
export type Translate = (key: MessageKey, values?: MessageValues) => string;

export const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ms", "es", "pt-BR"] as const;
export type Locale = (typeof LOCALES)[number];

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
    if (language === "pt") return "pt-BR";
    if (language === "en") return "en";
  }
  return "en";
}

/**
 * A locale the player picked earlier, read back from storage. Only an exact
 * supported code is accepted; anything else means "no choice stored".
 */
export function parseStoredLocale(value: string | null | undefined): Locale | null {
  return (LOCALES as readonly string[]).includes(value ?? "") ? (value as Locale) : null;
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

/**
 * Translator for one catalog. Keys missing from the primary catalog (the
 * browser's language) fall back to the fallback catalog (English); keys
 * missing from both render as the key itself. Calls with the key are typed,
 * so a typo fails typecheck against the English catalog.
 */
export function createTranslator(primary: Catalog, fallback: Catalog = {}): Translate {
  return (key, values) => fillPlaceholders(primary[key] ?? fallback[key] ?? key, values);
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
