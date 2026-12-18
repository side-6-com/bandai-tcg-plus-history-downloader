import { describe, expect, it } from "vitest";

import { BANDAI_HOST_PERMISSIONS, UPLOAD_HOST_PERMISSIONS } from "../src/extension/hosts";
import { BACKGROUND_SCRIPT, buildManifest, GECKO_EXTENSION_ID } from "../src/extension/manifest";
import { UPLOAD_ORIGINS } from "../src/extension/uploadConfig";

const EXPECTED_HOSTS = [
  "https://www.bandai-tcg-plus.com/*",
  "https://api.bandai-tcg-plus.com/*",
  ...UPLOAD_HOST_PERMISSIONS,
];

describe("buildManifest", () => {
  it.each(["chrome", "edge", "opera", "safari"] as const)(
    "builds a %s MV3 manifest with exactly the required permissions",
    (browser) => {
      const manifest = buildManifest(browser, "1.2.3");

      expect(manifest.manifest_version).toBe(3);
      expect(manifest.version).toBe("1.2.3");
      expect(manifest.permissions).toEqual(["scripting"]);
      expect(manifest.optional_host_permissions).toEqual(EXPECTED_HOSTS);
      expect(manifest.incognito).toBe("not_allowed");
      expect(manifest.action).not.toHaveProperty("default_popup");
      expect(manifest.background).toEqual({
        service_worker: BACKGROUND_SCRIPT,
        type: "module",
      });
      expect(manifest).not.toHaveProperty("web_accessible_resources");
      expect(manifest).not.toHaveProperty("content_security_policy");
      expect(manifest).not.toHaveProperty("browser_specific_settings");
    },
  );

  it("adds the gecko settings only for Firefox", () => {
    const manifest = buildManifest("firefox", "1.2.3");

    expect(manifest.optional_host_permissions).toEqual(EXPECTED_HOSTS);
    expect(manifest.background).toEqual({
      scripts: [BACKGROUND_SCRIPT],
      type: "module",
    });
    expect(manifest.browser_specific_settings).toEqual({
      gecko: {
        id: GECKO_EXTENSION_ID,
        strict_min_version: "142.0",
        data_collection_permissions: {
          required: ["none"],
          optional: ["personallyIdentifyingInfo", "authenticationInfo"],
        },
      },
    });
    expect(manifest.browser_specific_settings?.gecko.id).toBe(
      "bandai-tcg-history-downloader@side-6.com",
    );
  });

  it("shares the host lists with the runtime permission requests", () => {
    const manifest = buildManifest("chrome", "1.2.3");
    // The toolbar click asks for the Bandai origins; the upload button asks
    // for the primary upload origin separately.
    expect(manifest.optional_host_permissions).toEqual([
      ...BANDAI_HOST_PERMISSIONS,
      ...UPLOAD_HOST_PERMISSIONS,
    ]);
    expect(UPLOAD_HOST_PERMISSIONS).toEqual(UPLOAD_ORIGINS.map((origin) => `${origin}/*`));
  });

  it("does not share mutable nested objects between builds", () => {
    const first = buildManifest("chrome", "1.0.0");
    first.permissions.push("tabs");
    const second = buildManifest("chrome", "1.0.0");
    expect(second.permissions).toEqual(["scripting"]);
  });
});
