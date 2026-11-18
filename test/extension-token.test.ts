import { describe, expect, it } from "vitest";

import { normalizeToken, selectTokenTab, type TokenTab } from "../src/extension/token";

describe("normalizeToken", () => {
  it("accepts a plain token", () => {
    expect(normalizeToken("abc123DEF_-.")).toBe("abc123DEF_-.");
  });

  it("accepts a JSON-quoted token", () => {
    expect(normalizeToken('"abc123"')).toBe("abc123");
  });

  it("rejects null and non-strings", () => {
    expect(normalizeToken(null)).toBeNull();
    expect(normalizeToken(undefined)).toBeNull();
    expect(normalizeToken(123)).toBeNull();
    expect(normalizeToken({ token: "abc" })).toBeNull();
  });

  it("rejects empty values", () => {
    expect(normalizeToken("")).toBeNull();
    expect(normalizeToken('""')).toBeNull();
  });

  it("rejects whitespace and control characters", () => {
    expect(normalizeToken("abc\n")).toBeNull();
    expect(normalizeToken('"abc\\n"')).toBeNull();
    expect(normalizeToken("abc def")).toBeNull();
    expect(normalizeToken("abc\u0000def")).toBeNull();
    expect(normalizeToken("\tabc")).toBeNull();
  });

  it("rejects non-ASCII values", () => {
    expect(normalizeToken("café")).toBeNull();
  });

  it("rejects invalid quoted JSON", () => {
    expect(normalizeToken('"unterminated')).toBeNull();
    expect(normalizeToken('"abc" trailing')).toBeNull();
    expect(normalizeToken('"abc"')).toBe("abc");
  });

  it("enforces the 4096 character limit", () => {
    expect(normalizeToken("a".repeat(4_096))).toBe("a".repeat(4_096));
    expect(normalizeToken("a".repeat(4_097))).toBeNull();
  });
});

describe("selectTokenTab", () => {
  const tab = (tabId: number, active = false): TokenTab => ({
    tabId,
    title: `tab ${tabId}`,
    active,
  });

  it("prefers the active tab", () => {
    expect(selectTokenTab([tab(1), tab(2, true)])?.tabId).toBe(2);
  });

  it("uses a sole match", () => {
    expect(selectTokenTab([tab(1)])?.tabId).toBe(1);
  });

  it("needs an explicit choice for several inactive matches", () => {
    expect(selectTokenTab([tab(1), tab(2)])).toBeNull();
  });

  it("returns null with no candidates", () => {
    expect(selectTokenTab([])).toBeNull();
  });
});
