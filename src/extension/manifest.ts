import { UPLOAD_ENVIRONMENTS, UPLOAD_ORIGINS } from "./uploadConfig";
import baseManifest from "./manifest.base.json";

export { UPLOAD_ENVIRONMENTS };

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
  data_collection_permissions: { required: string[]; optional?: string[] };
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
 * only for Firefox. `uploadOrigins` are where the upload service lives, primary
 * first; the build passes the origins of the environment it is building for.
 */
export function buildManifest(
  browser: ExtensionBrowser,
  version: string,
  uploadOrigins: readonly string[] = UPLOAD_ORIGINS,
): ExtensionManifest {
  const manifest = structuredClone(baseManifest) as unknown as ExtensionManifest;
  manifest.version = version;
  // The upload origins are appended from their config, so the placeholder
  // lives in one place. They are optional and the primary one is requested
  // from the upload button's click.
  manifest.optional_host_permissions = [
    ...manifest.optional_host_permissions,
    ...uploadOrigins.map((origin) => `${origin}/*`),
  ];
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
        // The optional upload transmits the user's own history (names and
        // membership numbers count as personally identifying information) and,
        // only when the user chooses "History + token", the Bandai session token
        // (authentication information).
        data_collection_permissions: {
          required: ["none"],
          optional: ["personallyIdentifyingInfo", "authenticationInfo"],
        },
      },
    };
  }
  return manifest;
}
