// Localization logic. The strings themselves live in locales/<locale>.json and
// are loaded at runtime (see page.ts) — nothing is inlined into the JS.
export const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ms", "es", "pt-BR"];
/**
 * Picks the best supported locale for a browser's language preference list
 * (e.g. `navigator.languages`). Traditional-script Chinese regions map to
 * zh-TW, every other Chinese tag to zh-CN. Unsupported languages use English.
 */
export function resolveLocale(languages) {
    for (const raw of languages) {
        const tag = raw.toLowerCase().replace(/_/g, "-");
        const [language, ...rest] = tag.split("-");
        if (language === "zh") {
            const traditional = rest.includes("hant") ||
                rest.includes("tw") ||
                rest.includes("hk") ||
                rest.includes("mo");
            return traditional ? "zh-TW" : "zh-CN";
        }
        if (language === "ja")
            return "ja";
        if (language === "ms")
            return "ms";
        if (language === "es")
            return "es";
        if (language === "pt")
            return "pt-BR";
        if (language === "en")
            return "en";
    }
    return "en";
}
/**
 * A locale the player picked earlier, read back from storage. Only an exact
 * supported code is accepted; anything else means "no choice stored".
 */
export function parseStoredLocale(value) {
    return LOCALES.includes(value ?? "") ? value : null;
}
/** Fills `{name}` placeholders; unknown placeholders are left visible. */
export function fillPlaceholders(template, values = {}) {
    return template.replace(/\{(\w+)\}/g, (match, name) => Object.prototype.hasOwnProperty.call(values, name)
        ? String(values[name])
        : match);
}
/**
 * Translator for one catalog. Keys missing from the primary catalog (the
 * browser's language) fall back to the fallback catalog (English); keys
 * missing from both render as the key itself. Calls with the key are typed,
 * so a typo fails typecheck against the English catalog.
 */
export function createTranslator(primary, fallback = {}) {
    return (key, values) => fillPlaceholders(primary[key] ?? fallback[key] ?? key, values);
}
/**
 * Translates static markup: `data-i18n="key"` sets textContent, and
 * `data-i18n-label="key"` sets aria-label. Text only, never markup.
 */
export function applyTranslations(root, t) {
    for (const node of Array.from(root.querySelectorAll("[data-i18n]"))) {
        node.textContent = t(node.dataset.i18n);
    }
    for (const node of Array.from(root.querySelectorAll("[data-i18n-label]"))) {
        node.setAttribute("aria-label", t(node.dataset.i18nLabel));
    }
}
