import { describe, expect, it } from "vitest";

import { lookupAccount, normalizeToken, selectAccountTab } from "../src/extension/token";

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

describe("selectAccountTab", () => {
  const tabs = [
    { id: 1, lastAccessed: 500 },
    { id: 2, lastAccessed: 800 },
    { id: 3, lastAccessed: 600 },
  ];

  it("prefers the active Bandai tab and otherwise the most recently accessed one", () => {
    expect(selectAccountTab(tabs, 3)).toBe(3);
    expect(selectAccountTab(tabs, 999)).toBe(2);
    expect(selectAccountTab(tabs)).toBe(2);
    expect(selectAccountTab([])).toBeNull();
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
    expect(result).toEqual({ membershipNumber: "0000000001", playerName: "Fixture" });
  });

  it("keeps the membership number when the display name is absent or unusable", async () => {
    for (const playerName of [undefined, null, 42, "", "   ", "bad\u0000name"]) {
      expect(
        await lookupAccount(
          "tok",
          async () =>
            Response.json({
              success: { membership_number: "0000000001", player_name: playerName },
            }),
          base,
        ),
      ).toEqual({ membershipNumber: "0000000001", playerName: null });
    }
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
