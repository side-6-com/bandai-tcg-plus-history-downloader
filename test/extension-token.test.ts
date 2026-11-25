import { describe, expect, it } from "vitest";

import {
  findWorkingAccount,
  normalizeToken,
  orderTokenTabs,
  lookupAccount,
  type TokenTab,
} from "../src/extension/token";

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

describe("trying tabs in order", () => {
  const tab = (tabId: number, active = false): TokenTab => ({ tabId, title: `t${tabId}`, active });

  it("puts the active tab first and keeps the rest in order", () => {
    expect(orderTokenTabs([tab(1), tab(2, true), tab(3)]).map((x) => x.tabId)).toEqual([2, 1, 3]);
    expect(orderTokenTabs([]).map((x) => x.tabId)).toEqual([]);
  });

  it("skips tabs without a verified account and keeps the ID paired with its token", async () => {
    const tokens: Record<number, string | null> = { 1: null, 2: "rejected", 3: "verified" };
    const asked: number[] = [];
    const found = await findWorkingAccount(
      [tab(1), tab(2), tab(3)],
      async (id) => {
        asked.push(id);
        return tokens[id];
      },
      async (token) => token === "verified"
        ? { membershipNumber: "0000000001" }
        : { reason: "expired" },
    );
    expect(found).toEqual({ token: "verified", membershipNumber: "0000000001" });
    expect(asked).toEqual([1, 2, 3]);
  });

  it("fails closed when an account cannot be verified", async () => {
    expect(await findWorkingAccount([tab(1)], async () => "t", async () => ({
      reason: "unavailable",
    }))).toEqual({ reason: "unavailable" });
    expect(await findWorkingAccount([tab(1)], async () => "t", async () => ({
      reason: "expired",
    }))).toEqual({ reason: "expired" });
    expect(await findWorkingAccount([tab(1)], async () => null, async () => ({
      membershipNumber: "0000000001",
    }))).toEqual({ reason: "not-signed-in" });
  });
});

describe("lookupAccount", () => {
  const base = "https://api.example.test";

  it("uses the authenticated profile and preserves leading zeroes in the ID", async () => {
    const result = await lookupAccount("tok", async (url, init) => {
      expect(url).toBe(`${base}/api/user/profile`);
      expect(init).toMatchObject({
        headers: { "X-Authentication": "tok", Accept: "application/json" },
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
      return Response.json({ success: { membership_number: "0000000001", player_name: "Fixture" } });
    }, base);
    expect(result).toEqual({ membershipNumber: "0000000001" });
  });

  it("rejects absent or malformed IDs and handles HTTP and network failures", async () => {
    for (const value of [null, 123, "", " 0001", "0001/a"]) {
      expect(await lookupAccount("tok", async () =>
        Response.json({ success: { membership_number: value } }), base))
        .toEqual({ reason: "unavailable" });
    }
    expect(await lookupAccount("tok", async () => new Response("{}", { status: 403 }), base))
      .toEqual({ reason: "expired" });
    expect(await lookupAccount("tok", async () => new Response("not JSON"), base))
      .toEqual({ reason: "unavailable" });
    expect(await lookupAccount("tok", async () => { throw new Error("offline"); }, base))
      .toEqual({ reason: "unavailable" });
  });
});
