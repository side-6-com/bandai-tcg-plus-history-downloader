export type ExtensionApi = typeof chrome;

/**
 * Chrome MV3 exposes promise-returning methods on `chrome`; Firefox exposes the
 * same promise API as `browser`. Firefox also defines `chrome`, but that
 * namespace is callback-based there, so prefer `browser` when it exists.
 */
export function extensionApi(): ExtensionApi {
  const candidate = (globalThis as { browser?: unknown }).browser;
  if (candidate && typeof candidate === "object") {
    return candidate as ExtensionApi;
  }
  return chrome;
}
