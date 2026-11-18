import { extensionApi } from "./api";
import { BANDAI_SITE_PATTERN } from "./hosts";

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

/** Prefer the active tab, then a sole match; several matches need a choice. */
export function selectTokenTab(tabs: readonly TokenTab[]): TokenTab | null {
  const active = tabs.find((tab) => tab.active);
  if (active) return active;
  return tabs.length === 1 ? tabs[0] : null;
}

/**
 * Reads localStorage in the tab's ISOLATED world. Never uses world "MAIN", and
 * the extracted value is only ever normalized in memory.
 */
export async function readTokenFromTab(tabId: number): Promise<string | null> {
  const results = await extensionApi().scripting.executeScript({
    target: { tabId },
    func: () => localStorage.getItem("userToken"),
  });
  return normalizeToken(results[0]?.result);
}
