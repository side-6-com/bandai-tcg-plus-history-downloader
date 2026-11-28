import { extensionApi } from "./api";
import { BANDAI_SITE_ORIGIN, BANDAI_SITE_PATTERN } from "./hosts";

const MAX_TOKEN_LENGTH = 4_096;
const PRINTABLE_ASCII = /^[\x21-\x7E]+$/;

/**
 * The Bandai app stores `userToken` as a plain string, but a quoted JSON string
 * is accepted too. Null, non-strings, empty values, whitespace/control
 * characters and oversized values are rejected.
 */
export function normalizeToken(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  let value: unknown = raw;
  if (raw.startsWith('"')) {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > MAX_TOKEN_LENGTH) return null;
  if (!PRINTABLE_ASCII.test(value)) return null;
  return value;
}

/** Selects the Bandai tab the user visited most recently. */
export async function findAccountTab(): Promise<number | null> {
  const api = extensionApi();
  const [tabs, activeTabs] = await Promise.all([
    api.tabs.query({ url: BANDAI_SITE_PATTERN }),
    api.tabs.query({ active: true, currentWindow: true }),
  ]);
  return selectAccountTab(tabs, activeTabs[0]?.id);
}

export function selectAccountTab(
  tabs: readonly Pick<chrome.tabs.Tab, "id" | "lastAccessed">[],
  activeID?: number,
): number | null {
  let latest: number | null = null;
  let latestAccess = -Infinity;
  for (const tab of tabs) {
    if (typeof tab.id !== "number") continue;
    if (tab.id === activeID) return tab.id;
    const access = tab.lastAccessed ?? 0;
    if (access > latestAccess) {
      latest = tab.id;
      latestAccess = access;
    }
  }
  return latest;
}

export type AccountLookup =
  | { membershipNumber: string; playerName: string | null }
  | { reason: "expired" | "unavailable" };

/**
 * The display name Bandai returns with the profile. Kept short and free of
 * control characters because it is shown next to the membership number.
 */
export function normalizePlayerName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  if (name.length === 0 || name.length > 100) return null;
  for (const character of name) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return null;
  }
  return name;
}

export async function lookupAccount(
  token: string,
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>,
  baseUrl: string,
): Promise<AccountLookup> {
  try {
    const response = await fetchImpl(`${baseUrl}/api/user/profile`, {
      headers: { "X-Authentication": token, Accept: "application/json" },
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) return { reason: "expired" };
    if (response.ok) {
      const profile = await response.json();
      const membershipNumber: unknown = profile?.success?.membership_number;
      if (typeof membershipNumber === "string" && /^\d{1,32}$/.test(membershipNumber)) {
        return {
          membershipNumber,
          playerName: normalizePlayerName(profile?.success?.player_name),
        };
      }
    }
  } catch {
    // Network and parsing failures leave the account unverified.
  }
  return { reason: "unavailable" };
}

/**
 * Reads localStorage in the tab's ISOLATED world. Never uses world "MAIN", and
 * the extracted value is only ever normalized in memory.
 */
export async function readTokenFromTab(tabId: number): Promise<string | null> {
  const results = await extensionApi().scripting.executeScript({
    target: { tabId },
    args: [BANDAI_SITE_ORIGIN],
    func: (origin) => location.origin === origin ? localStorage.getItem("userToken") : null,
  });
  return normalizeToken(results[0]?.result);
}
