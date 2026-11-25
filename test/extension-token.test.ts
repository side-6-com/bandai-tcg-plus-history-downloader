import { describe, expect, it } from "vitest";

import {
  findWorkingToken,
  normalizeToken,
  orderTokenTabs,
  probeToken,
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

  it("skips tabs with no token or a rejected token and uses the first that works", async () => {
    const tokens: Record<number, string | null> = { 1: null, 2: "rejected-token", 3: "good-token" };
    const asked: number[] = [];
    const found = await findWorkingToken(
      [tab(1), tab(2), tab(3)],
      async (id) => {
        asked.push(id);
        return tokens[id];
      },
      async (token) => (token === "good-token" ? "ok" : "rejected"),
    );
    expect(found).toEqual({ token: "good-token" });
    expect(asked).toEqual([1, 2, 3]);
  });

  it("stops at the first accepted token", async () => {
    const asked: number[] = [];
    const found = await findWorkingToken(
      [tab(1), tab(2)],
      async (id) => {
        asked.push(id);
        return `token-${id}`;
      },
      async () => "ok",
    );
    expect(found).toEqual({ token: "token-1" });
    expect(asked).toEqual([1]);
  });

  it("uses a token whose check was inconclusive", async () => {
    const found = await findWorkingToken([tab(1)], async () => "t", async () => "unknown");
    expect(found).toEqual({ token: "t" });
  });

  it("reports why nothing worked", async () => {
    expect(await findWorkingToken([tab(1)], async () => null, async () => "ok")).toEqual({
      token: null,
      reason: "not-signed-in",
    });
    expect(await findWorkingToken([tab(1)], async () => "t", async () => "rejected")).toEqual({
      token: null,
      reason: "expired",
    });
    // A tab that cannot be scripted counts as having no token.
    expect(
      await findWorkingToken(
        [tab(1)],
        async () => {
          throw new Error("no such tab");
        },
        async () => "ok",
      ),
    ).toEqual({ token: null, reason: "not-signed-in" });
  });
});

describe("probeToken", () => {
  const base = "https://api.example.test";
  it("maps statuses and blocks credential forwarding through redirects", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const make = (status: number) => async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response("{}", { status });
    };
    expect(await probeToken("tok", make(200), base)).toBe("ok");
    expect(await probeToken("tok", make(401), base)).toBe("rejected");
    expect(await probeToken("tok", make(403), base)).toBe("rejected");
    expect(await probeToken("tok", make(500), base)).toBe("unknown");
    expect(
      await probeToken(
        "tok",
        async () => {
          throw new Error("offline");
        },
        base,
      ),
    ).toBe("unknown");
    expect(seen[0].url).toContain("/api/user/my/event?");
    expect(seen[0].init).toMatchObject({
      headers: { "X-Authentication": "tok", Accept: "application/json" },
      redirect: "error",
      credentials: "omit",
    });
  });
});
