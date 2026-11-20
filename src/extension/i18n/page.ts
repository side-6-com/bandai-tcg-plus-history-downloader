// Browser page entry for i18n. Loads the packaged locale catalogs at runtime
// (fetch, relative to this module) instead of importing them into the JS, so
// the shipped code contains no translated strings.

import {
  applyTranslations,
  createTranslator,
  resolveLocale,
  type Catalog,
  type Locale,
  type PageI18n,
} from "./index";

const EMPTY: Catalog = {};

/** Reads one packaged catalog. Extension resources are same-origin. */
async function loadCatalog(locale: Locale): Promise<Catalog> {
  const url = new URL(`./locales/${locale}.json`, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`missing catalog for ${locale}: HTTP ${response.status}`);
  }
  return (await response.json()) as Catalog;
}

/**
 * Resolves the browser locale, loads its catalog plus the English fallback
 * from the packaged JSON files, translates the page and sets `<html lang>`.
 * Never rejects: if a catalog cannot be read, missing strings degrade to
 * their key names instead of breaking the page.
 */
export async function initPageI18n(): Promise<PageI18n> {
  const languages =
    typeof navigator === "undefined"
      ? []
      : navigator.languages?.length
        ? navigator.languages
        : [navigator.language];
  const locale = resolveLocale(languages);

  const primary = await loadCatalog(locale).catch(() => EMPTY);
  const fallback = locale === "en" ? primary : await loadCatalog("en").catch(() => EMPTY);
  const t = createTranslator(primary, fallback);

  document.documentElement.lang = locale;
  applyTranslations(document, t);
  return { locale, t };
}
