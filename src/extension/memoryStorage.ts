import type { HistoryStorage } from "../core/types";

export interface MemoryStorage extends HistoryStorage {
  /** Every artifact the downloader wrote, by forward-slash relative path. */
  readonly files: Map<string, string>;
}

/** In-memory HistoryStorage; the extension zips the map after a run. */
export function createMemoryStorage(): MemoryStorage {
  const files = new Map<string, string>();
  return {
    files,
    async writeText(path: string, contents: string): Promise<void> {
      files.set(path, contents);
    },
  };
}
