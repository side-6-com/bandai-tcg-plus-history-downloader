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

export type TokenProbe = "ok" | "rejected" | "unknown";

/**
 * One cheap authenticated request to learn whether a token is still accepted.
 * Only the HTTP status is looked at; nothing is read from the body or logged.
 * A network error or a server error says nothing about the token, so it is
 * "unknown" and the token is used anyway.
 */
export async function probeToken(
  token: string,
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>,
  baseUrl: string,
): Promise<TokenProbe> {
  try {
    const response = await fetchImpl(
      `${baseUrl}/api/user/my/event?game_title_id=15&limit=1&offset=0&past_event_display_flg=1&selected_tab=3`,
      {
        headers: { "X-Authentication": token, Accept: "application/json" },
        redirect: "error",
        credentials: "omit",
      },
    );
    if (response.status === 401 || response.status === 403) return "rejected";
    return response.ok ? "ok" : "unknown";
  } catch {
    return "unknown";
  }
}

export type TokenSearch =
  | { token: string }
  | { token: null; reason: "not-signed-in" | "expired" };

/**
 * Tries each tab in order and returns the first token Bandai accepts. A tab
 * with no token, or whose token is rejected, is skipped. When none works, the
 * reason says whether a rejected token was seen (expired) or none was found.
 */
export async function findWorkingToken(
  tabs: readonly TokenTab[],
  readToken: (tabId: number) => Promise<string | null>,
  probe: (token: string) => Promise<TokenProbe>,
): Promise<TokenSearch> {
  let sawRejected = false;
  for (const tab of orderTokenTabs(tabs)) {
    let token: string | null;
    try {
      token = await readToken(tab.tabId);
    } catch {
      continue; // tab closed, navigated away, or not scriptable
    }
    if (!token) continue;
    if ((await probe(token)) === "rejected") {
      sawRejected = true;
      continue;
    }
    return { token };
  }
  return { token: null, reason: sawRejected ? "expired" : "not-signed-in" };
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
