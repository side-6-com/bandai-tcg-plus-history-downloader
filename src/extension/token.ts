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

export interface TokenTab {
  tabId: number;
  title: string;
  /** Active tab of the current window. */
  active: boolean;
}

/** Open Bandai TCG+ tabs, with titles for the manual picker. */
export async function listTokenTabs(): Promise<TokenTab[]> {
  const api = extensionApi();
  const tabs = await api.tabs.query({ url: BANDAI_SITE_PATTERN });
  const activeTabs = await api.tabs.query({ active: true, currentWindow: true });
  const activeID = activeTabs[0]?.id;
  const candidates: TokenTab[] = [];
  for (const tab of tabs) {
    if (typeof tab.id !== "number") continue;
    candidates.push({
      tabId: tab.id,
      title: tab.title ?? "Bandai TCG+",
      active: tab.id === activeID,
    });
  }
  return candidates;
}

/** The active tab first, then the others in the order the browser lists them. */
export function orderTokenTabs(tabs: readonly TokenTab[]): TokenTab[] {
  return [...tabs.filter((tab) => tab.active), ...tabs.filter((tab) => !tab.active)];
}

export type AccountLookup =
  | { membershipNumber: string }
  | { reason: "expired" | "unavailable" };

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
        return { membershipNumber };
      }
    }
  } catch {
    // Network and parsing failures leave the account unverified.
  }
  return { reason: "unavailable" };
}

export type AccountSearch =
  | { token: string; membershipNumber: string }
  | { reason: "not-signed-in" | "expired" | "unavailable" };

/** Selects the first tab whose account can be verified with its own token. */
export async function findWorkingAccount(
  tabs: readonly TokenTab[],
  readToken: (tabId: number) => Promise<string | null>,
  lookup: (token: string) => Promise<AccountLookup>,
): Promise<AccountSearch> {
  let reason: "not-signed-in" | "expired" | "unavailable" = "not-signed-in";
  for (const tab of orderTokenTabs(tabs)) {
    let token: string | null;
    try {
      token = await readToken(tab.tabId);
    } catch {
      continue;
    }
    if (!token) continue;
    const account = await lookup(token);
    if ("membershipNumber" in account) return { token, ...account };
    if (reason !== "unavailable") reason = account.reason;
  }
  return { reason };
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
