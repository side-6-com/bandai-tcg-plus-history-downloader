/** Origins the extension reads the session from and downloads from. */
export const BANDAI_SITE_ORIGIN = "https://www.bandai-tcg-plus.com";
export const BANDAI_API_ORIGIN = "https://api.bandai-tcg-plus.com";

export const BANDAI_SITE_PATTERN = `${BANDAI_SITE_ORIGIN}/*`;

export const BANDAI_HOST_PERMISSIONS = [
  BANDAI_SITE_PATTERN,
  `${BANDAI_API_ORIGIN}/*`,
] as const;

export const BANDAI_SITE_URL = `${BANDAI_SITE_ORIGIN}/`;
