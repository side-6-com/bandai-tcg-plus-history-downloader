/**
 * Chrome MV3 exposes promise-returning methods on `chrome`; Firefox exposes the
 * same promise API as `browser`. Firefox also defines `chrome`, but that
 * namespace is callback-based there, so prefer `browser` when it exists.
 */
export function extensionApi() {
    const candidate = globalThis.browser;
    if (candidate && typeof candidate === "object") {
        return candidate;
    }
    return chrome;
}
