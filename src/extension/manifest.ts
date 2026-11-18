import baseManifest from "./manifest.base.json";

export type ExtensionBrowser = "chrome" | "firefox";

export const GECKO_EXTENSION_ID = "bandai-tcg-history-downloader@side-6.com";
export const GECKO_MIN_VERSION = "128.0";

export interface GeckoSettings {
  id: string;
  strict_min_version: string;
  data_collection_permissions: { required: string[] };
}

export interface ExtensionManifest {
  manifest_version: 3;
  name: string;
  description: string;
  version: string;
  default_locale: string;
  permissions: string[];
  optional_host_permissions: string[];
  incognito: "not_allowed";
  action: {
    default_title: string;
    default_popup: string;
    default_icon: Record<string, string>;
  };
  icons: Record<string, string>;
  browser_specific_settings?: { gecko: GeckoSettings };
}

/**
 * Builds the per-browser manifest from the shared base. Chrome must not see a
 * `browser_specific_settings` key at all, so it is only added for Firefox.
 */
export function buildManifest(
  browser: ExtensionBrowser,
  version: string,
): ExtensionManifest {
  const manifest = structuredClone(baseManifest) as ExtensionManifest;
  manifest.version = version;
  if (browser === "firefox") {
    manifest.browser_specific_settings = {
      gecko: {
        id: GECKO_EXTENSION_ID,
        strict_min_version: GECKO_MIN_VERSION,
        data_collection_permissions: { required: ["none"] },
      },
    };
  }
  return manifest;
}
