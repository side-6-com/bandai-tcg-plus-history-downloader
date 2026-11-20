import type { HistoryManifest, HistoryStorage } from "../core/types";
import { ExportBlockedError } from "./zip";

const DB_NAME = "bandai-tcg-history";
const STORE = "files";
/** Reserved key holding the time of the last write; never part of a run's files. */
const STAMP_KEY = "\u0000saved-at";

/** Saved downloads are deleted once they have gone this long without a write. */
export const SAVED_RUN_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Where the download keeps its files while it runs, so a stopped download can
 * be resumed. Holds Bandai's responses as received (personal data) and never
 * the session token. Lives in the extension's own IndexedDB: no extra
 * permission, invisible to web pages, removed with the extension, by clear(), or by the retention purge.
 */
export interface SavedRunStore {
  loadAll(): Promise<Map<string, string>>;
  put(path: string, contents: string): Promise<void>;
  clear(): Promise<void>;
  /**
   * Retention: deletes everything when the last write is older than `maxAgeMs`.
   * Data with no timestamp (saved by an older version) is stamped now and kept
   * for one more period. Returns true when data was deleted.
   */
  purgeExpired(maxAgeMs: number, now?: number): Promise<boolean>;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore(STORE);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error("IndexedDB unavailable"));
  });
}

export async function createIndexedDBStore(
  factory: IDBFactory = indexedDB,
): Promise<SavedRunStore> {
  const db = await openDatabase(factory);
  return {
    async loadAll() {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      const [keys, values] = await Promise.all([
        request(store.getAllKeys()),
        request(store.getAll()),
      ]);
      const files = new Map<string, string>();
      keys.forEach((key, index) => {
        const value = values[index];
        if (key === STAMP_KEY) return;
        if (typeof key === "string" && typeof value === "string") {
          files.set(key, value);
        }
      });
      return files;
    },
    async put(path, contents) {
      const tx = db.transaction(STORE, "readwrite");
      const objects = tx.objectStore(STORE);
      objects.put(contents, path);
      objects.put(Date.now(), STAMP_KEY);
      await transactionDone(tx);
    },
    async clear() {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      await transactionDone(tx);
    },
    async purgeExpired(maxAgeMs, now = Date.now()) {
      const tx = db.transaction(STORE, "readwrite");
      const objects = tx.objectStore(STORE);
      const [stamp, count] = await Promise.all([
        request(objects.get(STAMP_KEY)),
        request(objects.count()),
      ]);
      let purged = false;
      if (typeof stamp === "number") {
        if (now - stamp > maxAgeMs) {
          objects.clear();
          purged = true;
        }
      } else if (count > 0) {
        objects.put(now, STAMP_KEY);
      }
      await transactionDone(tx);
      return purged;
    },
  };
}

export interface PersistentStorage extends HistoryStorage {
  /** In-memory mirror of everything written (and loaded), for zipping. */
  readonly files: Map<string, string>;
}

/**
 * HistoryStorage that writes through to the store and mirrors into memory.
 * `token`, when given, is checked on every write: a response that echoes the
 * session token is refused instead of being kept on disk.
 */
export function createPersistentStorage(
  store: SavedRunStore | null,
  initial: ReadonlyMap<string, string> = new Map(),
  token: string | null = null,
): PersistentStorage {
  const files = new Map(initial);
  return {
    files,
    async writeText(path, contents) {
      if (token && contents.includes(token)) throw new ExportBlockedError();
      if (store) await store.put(path, contents);
      files.set(path, contents);
    },
  };
}

export interface SavedRunSummary {
  manifest: HistoryManifest;
  files: Map<string, string>;
  /** True when the run finished with every step complete. */
  complete: boolean;
  events: number;
  eventsComplete: number;
}

/**
 * Reads a saved run back. Returns null when nothing usable is stored: no
 * manifest, not JSON, or a schema this version cannot continue.
 */
export function summarizeSavedRun(files: Map<string, string>): SavedRunSummary | null {
  const text = files.get("manifest.json");
  if (!text) return null;
  let manifest: HistoryManifest;
  try {
    manifest = JSON.parse(text) as HistoryManifest;
  } catch {
    return null;
  }
  if (
    !manifest ||
    manifest.schemaVersion !== 2 ||
    typeof manifest.generation !== "string" ||
    !Array.isArray(manifest.events)
  ) {
    return null;
  }
  const eventsComplete = manifest.events.filter(
    (event) => event.detailComplete && event.historyComplete && event.deck !== undefined,
  ).length;
  return {
    manifest,
    files,
    complete: manifest.complete === true,
    events: manifest.events.length,
    eventsComplete,
  };
}
