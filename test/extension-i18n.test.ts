import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  LOCALES,
  createTranslator,
  fillPlaceholders,
  parseStoredLocale,
  resolveLocale,
} from "../src/extension/i18n";

const root = join(import.meta.dirname, "..", "src", "extension");

/** Catalogs are plain JSON next to the code; the JS loads them at runtime. */
function loadCatalog(locale: string): Record<string, string> {
  return JSON.parse(readFileSync(join(root, "i18n", "locales", `${locale}.json`), "utf8"));
}

const EN = loadCatalog("en");

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe("locale catalogs", () => {
  it("covers every supported locale", () => {
    expect([...LOCALES].sort()).toEqual(["en", "es", "ja", "ms", "pt-BR", "zh-CN", "zh-TW"]);
  });

  for (const locale of LOCALES) {
    it(`${locale} has exactly the English keys and placeholders`, () => {
      const catalog = loadCatalog(locale);
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(EN).sort());
      for (const [key, text] of Object.entries(catalog)) {
        expect(text.trim(), `${locale}.${key}`).not.toBe("");
        expect(placeholders(text), `${locale}.${key}`).toEqual(placeholders(EN[key]));
      }
    });
  }

  it("every data-i18n key used in the pages exists", () => {
    for (const page of ["app.html"]) {
      const html = readFileSync(join(root, page), "utf8");
      for (const match of html.matchAll(/data-i18n(?:-label)?="(\w+)"/g)) {
        expect(EN, `${page}: ${match[1]}`).toHaveProperty(match[1]);
      }
    }
  });

  it("every key used via t() in the code exists", () => {
    for (const file of ["app.ts", "background.ts", "progress.ts", "summaryView.ts"]) {
      const code = readFileSync(join(root, file), "utf8");
      for (const match of code.matchAll(/\bt\("(\w+)"/g)) {
        expect(EN, `${file}: ${match[1]}`).toHaveProperty(match[1]);
      }
    }
  });

  it("lists every kind of data the zip holds", () => {
    const keys = Object.keys(EN).filter((k) => k.startsWith("privacy"));
    expect(keys.sort()).toEqual(
      [
        "privacyAccount",
        "privacyCare",
        "privacyDecks",
        "privacyEvents",
        "privacyIntro",
        "privacyMatches",
        "privacyNot",
        "privacyOpponents",
        "privacySaved",
        "privacyStandings",
        "privacyTeam",
        "privacyTitle",
        "privacyToken",
      ].sort(),
    );
  });
});

describe("_locales for the manifest", () => {
  it("has a complete messages.json for every locale, with en as default", () => {
    const dirs = readdirSync(join(root, "_locales")).sort();
    expect(dirs).toEqual(["en", "es", "ja", "ms", "pt_BR", "zh_CN", "zh_TW"]);
    for (const dir of dirs) {
      const messages = JSON.parse(
        readFileSync(join(root, "_locales", dir, "messages.json"), "utf8"),
      );
      expect(Object.keys(messages).sort()).toEqual(["actionTitle", "extDescription", "extName"]);
      for (const entry of Object.values(messages) as { message: string }[]) {
        expect(entry.message.trim()).not.toBe("");
      }
      // The Chrome Web Store limits the short description to 132 characters.
      expect(messages.extDescription.message.length).toBeLessThanOrEqual(132);
    }
  });
});

describe("parseStoredLocale", () => {
  it("accepts only an exact supported code", () => {
    expect(parseStoredLocale("zh-TW")).toBe("zh-TW");
    expect(parseStoredLocale("ja")).toBe("ja");
    for (const bad of [null, undefined, "", "zh-tw", "fr", "../en", "en.json", "ja?x=1"]) {
      expect(parseStoredLocale(bad), String(bad)).toBeNull();
    }
  });
});

describe("resolveLocale", () => {
  it("maps browser languages to supported locales", () => {
    expect(resolveLocale(["zh-TW"])).toBe("zh-TW");
    expect(resolveLocale(["zh-HK"])).toBe("zh-TW");
    expect(resolveLocale(["zh-Hant-TW"])).toBe("zh-TW");
    expect(resolveLocale(["zh-CN"])).toBe("zh-CN");
    expect(resolveLocale(["zh"])).toBe("zh-CN");
    expect(resolveLocale(["zh-Hans"])).toBe("zh-CN");
    expect(resolveLocale(["ja-JP"])).toBe("ja");
    expect(resolveLocale(["ms-MY"])).toBe("ms");
    expect(resolveLocale(["pt-BR"])).toBe("pt-BR");
    expect(resolveLocale(["pt-PT"])).toBe("pt-BR");
    expect(resolveLocale(["es-MX", "en"])).toBe("es");
    expect(resolveLocale(["fr-FR", "es"])).toBe("es");
    expect(resolveLocale(["fr-FR"])).toBe("en");
    expect(resolveLocale([])).toBe("en");
  });
});

describe("translator", () => {
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(fillPlaceholders("a {x} {y}", { x: 1 })).toBe("a 1 {y}");
    expect(createTranslator(EN)("eventLine", { index: 3, total: 9, step: "s" })).toBe(
      "Event 3 of 9 · s",
    );
    expect(createTranslator(loadCatalog("ja"), EN)("failuresCount", { count: 2 })).toBe(
      "失敗したリクエスト：2",
    );
  });

  it("falls back to English for a key missing from the locale", () => {
    const partial = { ...loadCatalog("es") };
    delete partial.titleDone;
    expect(createTranslator(partial, EN)("titleDone")).toBe(EN.titleDone);
  });

  it("renders the key itself when no catalog has it", () => {
    const t = createTranslator({}, EN) as (key: string) => string;
    expect(t("totallyUnknownKey")).toBe("totallyUnknownKey");
  });
});
