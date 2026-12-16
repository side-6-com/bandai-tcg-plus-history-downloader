import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const extensionRoot = join(import.meta.dirname, "../src/extension");

const FORBIDDEN: Array<{ label: string; pattern: RegExp }> = [
  { label: 'world: "MAIN"', pattern: /world\s*:\s*["']MAIN["']/ },
  { label: "innerHTML", pattern: /innerHTML/ },
  { label: "console.", pattern: /console\./ },
];

async function textFiles(root: string, prefix = ""): Promise<string[]> {
  const paths: string[] = [];
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      paths.push(...(await textFiles(root, path)));
    } else if (!/\.(png|woff2)$/.test(entry.name)) {
      paths.push(path);
    }
  }
  return paths;
}

describe("extension source rules", () => {
  it("contains no MAIN-world injection, innerHTML or console calls", async () => {
    const files = await textFiles(extensionRoot);
    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const path of files) {
      const contents = await readFile(join(extensionRoot, path), "utf8");
      for (const { label, pattern } of FORBIDDEN) {
        if (pattern.test(contents)) offenders.push(`${path}: ${label}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the app page ids unique and the flow anchors present", async () => {
    const html = await readFile(join(extensionRoot, "app.html"), "utf8");
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);

    for (const id of [
      "account",
      "pick",
      "run",
      "done",
      "setup",
      "saved",
      "saved-choices",
      "dlg-token",
      "dlg-history",
      "dlg-delete",
      "ack",
      "halt",
      "progress",
      "download",
      "summary",
      "failure-details",
    ]) {
      expect(ids, id).toContain(id);
    }
  });

  it("loads nothing from the network: fonts and styles ship with the extension", async () => {
    const css = await readFile(join(extensionRoot, "style.css"), "utf8");
    expect(css).not.toMatch(/https?:|@import/);
    const html = await readFile(join(extensionRoot, "app.html"), "utf8");
    // Resources the page loads (src, stylesheet links) are all packaged files.
    // The side-6.com link is navigation the player clicks, not a load.
    expect([...html.matchAll(/\bsrc="([^"]+)"/g)].map((m) => m[1])).not.toContainEqual(
      expect.stringMatching(/^(https?:)?\/\//),
    );
    expect(html).not.toMatch(/<link[^>]+href="(https?:)?\/\//);
  });
});
