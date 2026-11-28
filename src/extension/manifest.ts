import baseManifest from "./manifest.base.json";

export type ExtensionBrowser = "chrome" | "firefox" | "edge" | "opera" | "safari";

export const GECKO_EXTENSION_ID = "bandai-tcg-history-downloader@side-6.com";
export const GECKO_MIN_VERSION = "142.0";
export const BACKGROUND_SCRIPT = "extension/background.js";

export interface ExtensionBackground {
  service_worker?: string;
  scripts?: string[];
  type: "module";
}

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
    default_icon: Record<string, string>;
  };
  background: ExtensionBackground;
  icons: Record<string, string>;
  browser_specific_settings?: { gecko: GeckoSettings };
}

/**
 * Builds the per-browser manifest from the shared base, adding Gecko settings
 * only for Firefox.
 */
export function buildManifest(
  browser: ExtensionBrowser,
  version: string,
): ExtensionManifest {
  const manifest = structuredClone(baseManifest) as unknown as ExtensionManifest;
  manifest.version = version;
  // Firefox has no MV3 service workers; it runs background scripts as an event
  // page. Chrome, Edge, Opera and Safari use the module service worker.
  manifest.background =
    browser === "firefox"
      ? { scripts: [BACKGROUND_SCRIPT], type: "module" }
      : { service_worker: BACKGROUND_SCRIPT, type: "module" };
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
