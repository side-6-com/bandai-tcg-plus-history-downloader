import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

// Fixtures and the committed API spec must be synthetic. Real exports hold
// other people's names and membership numbers, and the source spec's examples
// are captured production responses.
const files = [
  ...walk(join(root, "test", "fixtures")),
  ...walk(join(root, "src", "core", "generated")),
].filter((path) => /\.(json|ts)$/.test(path));

describe("committed data is synthetic", () => {
  it("scans fixtures and generated spec files", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const name = file.slice(root.length + 1);

    it(`${name}: membership numbers are placeholders`, () => {
      for (const match of text.matchAll(/"membership_number":\s*"([^"]*)"/g)) {
        expect(match[1], match[0]).toMatch(/^0000000\d{3}$/);
      }
    });

    it(`${name}: no contact details, social links or real example data`, () => {
      expect(text).not.toMatch(/"phone_number":\s*"[^"]/);
      expect(text).not.toMatch(/facebook\.com|twitter\.com|instagram\.com|line\.me/i);
      expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
      expect(text).not.toMatch(/"?@example\b|"example":/);
    });
  }
});
