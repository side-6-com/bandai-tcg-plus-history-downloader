import { UPLOAD_ORIGIN } from "./uploadConfig";

/** Origins the extension reads the session from and downloads from. */
export const BANDAI_SITE_ORIGIN = "https://www.bandai-tcg-plus.com";
export const BANDAI_API_ORIGIN = "https://api.bandai-tcg-plus.com";

export const BANDAI_SITE_PATTERN = `${BANDAI_SITE_ORIGIN}/*`;

export const BANDAI_HOST_PERMISSIONS = [BANDAI_SITE_PATTERN, `${BANDAI_API_ORIGIN}/*`] as const;

/**
 * The upload service's origin pattern. Deliberately not part of
 * `BANDAI_HOST_PERMISSIONS`: the toolbar click asks for Bandai only, and the
 * upload button asks for this one from its own click.
 */
export const UPLOAD_HOST_PERMISSION = `${UPLOAD_ORIGIN}/*`;

export const BANDAI_SITE_URL = `${BANDAI_SITE_ORIGIN}/`;
