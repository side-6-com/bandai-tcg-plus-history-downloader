// Browser page entry for i18n. Loads the packaged locale catalogs at runtime
// (fetch, relative to this module) instead of importing them into the JS, so
// the shipped code contains no translated strings.

import {
  applyTranslations,
  createTranslator,
  parseStoredLocale,
  resolveLocale,
  type Catalog,
  type Locale,
  type PageI18n,
} from "./index";

const EMPTY: Catalog = {};

/** localStorage key for the language the player picked in the top bar. */
export const LOCALE_STORAGE_KEY = "locale";

/** Reads one packaged catalog. Extension resources are same-origin. */
async function loadCatalog(locale: Locale): Promise<Catalog> {
  const url = new URL(`./locales/${locale}.json`, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`missing catalog for ${locale}: HTTP ${response.status}`);
  }
  return (await response.json()) as Catalog;
}

/** The stored choice, if it is a supported code; storage errors mean none. */
function storedLocale(): Locale | null {
  try {
    return parseStoredLocale(globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Remembers the player's pick. Only the locale code is ever written. */
export function rememberLocale(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage blocked: the choice simply lasts for this page.
  }
}

/** Loads `locale` plus the English fallback, translates the page and sets `<html lang>`. */
export async function switchLocale(locale: Locale): Promise<PageI18n> {
  const primary = await loadCatalog(locale).catch(() => EMPTY);
  const fallback = locale === "en" ? primary : await loadCatalog("en").catch(() => EMPTY);
  const t = createTranslator(primary, fallback);

  document.documentElement.lang = locale;
  applyTranslations(document, t);
  return { locale, t };
}

/**
 * Picks the stored choice, else the browser's language, and translates the
 * page. Never rejects: if a catalog cannot be read, missing strings degrade to
 * their key names instead of breaking the page.
 */
export async function initPageI18n(): Promise<PageI18n> {
  const languages =
    typeof navigator === "undefined"
      ? []
      : navigator.languages?.length
        ? navigator.languages
        : [navigator.language];
  return switchLocale(storedLocale() ?? resolveLocale(languages));
}
