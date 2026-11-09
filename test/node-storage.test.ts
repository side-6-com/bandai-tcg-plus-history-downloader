import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createNodeStorage } from "../src/node/storage";

describe("createNodeStorage", () => {
  it("writes nested files and leaves no temp files behind", async () => {
    const root = await mkdtemp(join(tmpdir(), "bandai-importer-"));
    try {
      const storage = createNodeStorage(root);
      await storage.writeText("raw/events/1001.json", '{"ok":true}');
      await storage.writeText("manifest.json", "{}");

      expect(await readFile(join(root, "raw/events/1001.json"), "utf8")).toBe('{"ok":true}');
      expect(await readFile(join(root, "manifest.json"), "utf8")).toBe("{}");
      const entries = await readdir(join(root, "raw/events"));
      expect(entries).toEqual(["1001.json"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects paths that escape the output root", async () => {
    const root = await mkdtemp(join(tmpdir(), "bandai-importer-"));
    try {
      const storage = createNodeStorage(root);
      await expect(storage.writeText("../escaped.json", "{}")).rejects.toThrow(
        /unsafe output path/,
      );
      await expect(storage.writeText("/tmp/escaped.json", "{}")).rejects.toThrow(
        /unsafe output path/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
