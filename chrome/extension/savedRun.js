import { assertNoTokenInFile } from "./zip.js";
const DB_NAME = "bandai-tcg-history";
const LEGACY_FILES = "files";
const ACCOUNT_FILES = "account-files";
const ACCOUNT_STAMPS = "account-stamps";
/** Reserved key holding the time of the last write; never part of a run's files. */
const STAMP_KEY = "\u0000saved-at";
/** Saved downloads are deleted once they have gone this long without a write. */
export const SAVED_RUN_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
function request(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
    });
}
function transactionDone(tx) {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
}
function openDatabase(factory) {
    return new Promise((resolve, reject) => {
        let blocked = false;
        const open = factory.open(DB_NAME, 2);
        open.onupgradeneeded = (event) => {
            if (event.oldVersion === 0)
                open.result.createObjectStore(LEGACY_FILES);
            open.result.createObjectStore(ACCOUNT_FILES);
            open.result.createObjectStore(ACCOUNT_STAMPS);
        };
        open.onsuccess = () => {
            const db = open.result;
            if (blocked)
                db.close();
            db.onversionchange = () => db.close();
            resolve(db);
        };
        open.onerror = () => reject(open.error ?? new Error("IndexedDB unavailable"));
        open.onblocked = () => {
            blocked = true;
            reject(new Error("Saved data upgrade blocked by an open extension page"));
        };
    });
}
function accountRange(membershipNumber) {
    return IDBKeyRange.bound([membershipNumber], [membershipNumber, []]);
}
export async function createIndexedDBStore(factory = indexedDB) {
    const db = await openDatabase(factory);
    return {
        forAccount(membershipNumber) {
            const range = accountRange(membershipNumber);
            return {
                async loadAll() {
                    const tx = db.transaction(ACCOUNT_FILES, "readonly");
                    const store = tx.objectStore(ACCOUNT_FILES);
                    const [keys, values] = await Promise.all([
                        request(store.getAllKeys(range)),
                        request(store.getAll(range)),
                    ]);
                    return new Map(keys.map((key, index) => [key[1], values[index]]));
                },
                async put(path, contents) {
                    const tx = db.transaction([ACCOUNT_FILES, ACCOUNT_STAMPS], "readwrite");
                    tx.objectStore(ACCOUNT_FILES).put(contents, [membershipNumber, path]);
                    tx.objectStore(ACCOUNT_STAMPS).put(Date.now(), membershipNumber);
                    await transactionDone(tx);
                },
                async clear() {
                    const tx = db.transaction([ACCOUNT_FILES, ACCOUNT_STAMPS], "readwrite");
                    tx.objectStore(ACCOUNT_FILES).delete(range);
                    tx.objectStore(ACCOUNT_STAMPS).delete(membershipNumber);
                    await transactionDone(tx);
                },
            };
        },
        async purgeExpired(maxAgeMs, now = Date.now()) {
            const tx = db.transaction([ACCOUNT_FILES, ACCOUNT_STAMPS, LEGACY_FILES], "readwrite");
            const files = tx.objectStore(ACCOUNT_FILES);
            const stamps = tx.objectStore(ACCOUNT_STAMPS);
            const legacy = tx.objectStore(LEGACY_FILES);
            const [accounts, dates, legacyStamp, legacyCount] = await Promise.all([
                request(stamps.getAllKeys()),
                request(stamps.getAll()),
                request(legacy.get(STAMP_KEY)),
                request(legacy.count()),
            ]);
            const purged = new Set();
            accounts.forEach((key, index) => {
                if (typeof key !== "string" || now - dates[index] <= maxAgeMs)
                    return;
                files.delete(accountRange(key));
                stamps.delete(key);
                purged.add(key);
            });
            if (typeof legacyStamp === "number") {
                if (now - legacyStamp > maxAgeMs)
                    legacy.clear();
            }
            else if (legacyCount > 0) {
                // Former versions had no owner. Keep their existing retention window
                // without assigning the files to whichever account signs in first.
                legacy.put(now, STAMP_KEY);
            }
            await transactionDone(tx);
            return purged;
        },
    };
}
/**
 * HistoryStorage that writes through to the store and mirrors into memory.
 * `token`, when given, is checked on every write: a response that echoes the
 * session token is refused instead of being kept on disk.
 */
export function createPersistentStorage(store, initial = new Map(), token = null) {
    const files = new Map(initial);
    return {
        files,
        async writeText(path, contents) {
            if (token)
                assertNoTokenInFile(path, contents, token);
            if (store)
                await store.put(path, contents);
            files.set(path, contents);
        },
    };
}
/**
 * Reads a saved run back. Returns null when nothing usable is stored: no
 * manifest, not JSON, or a schema this version cannot continue.
 */
export function summarizeSavedRun(files) {
    const text = files.get("manifest.json");
    if (!text)
        return null;
    let manifest;
    try {
        manifest = JSON.parse(text);
    }
    catch {
        return null;
    }
    if (!manifest ||
        manifest.schemaVersion !== 2 ||
        typeof manifest.generation !== "string" ||
        !Array.isArray(manifest.events)) {
        return null;
    }
    // Manifests from before standings were fetched have no standings field;
    // those stay complete. A new run is complete only when every view it
    // attempted saved or found nothing.
    const standingsOk = (event) => event.standings === undefined ||
        (event.standings.swiss !== undefined &&
            event.standings.swiss.status !== "failed" &&
            event.standings.bracket !== undefined &&
            event.standings.bracket.status !== "failed");
    const eventsComplete = manifest.events.filter((event) => event.detailComplete &&
        event.historyComplete &&
        standingsOk(event) &&
        event.deck !== undefined).length;
    return {
        manifest,
        files,
        complete: manifest.complete === true,
        events: manifest.events.length,
        eventsComplete,
    };
}
