import { createHash, randomBytes } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import type { HistoryStorage } from "../core/types";

function safeTarget(root: string, relativePath: string): string {
  if (isAbsolute(relativePath) || relativePath.includes("..")) {
    throw new Error(`unsafe output path: ${relativePath}`);
  }
  const target = resolve(root, relativePath);
  const rel = relative(root, target);
  if (rel === "" || rel.startsWith(`..${sep}`) || rel === "..") {
    throw new Error(`output path escapes the output root: ${relativePath}`);
  }
  return target;
}

/**
 * Filesystem storage adapter used by the Node-side tests. Every file is written to a unique temp
 * file in the same directory and renamed into place, so an interrupted run
 * never leaves a truncated raw response or manifest.
 */
export function createNodeStorage(root: string): HistoryStorage {
  const absoluteRoot = resolve(root);
  return {
    async writeText(path: string, contents: string): Promise<void> {
      const target = safeTarget(absoluteRoot, path);
      await mkdir(dirname(target), { recursive: true });
      const suffix = randomBytes(6).toString("hex");
      const temp = `${target}.${suffix}.tmp`;
      try {
        await writeFile(temp, contents, "utf8");
        await rename(temp, target);
      } catch (error) {
        await rm(temp, { force: true });
        throw error;
      }
    },
  };
}

export function outputFingerprint(contents: string): string {
  return createHash("sha256").update(contents).digest("hex");
}
