import {
  BandaiRequestError,
  DEFAULT_BASE_URL,
  DownloadCancelledError,
  downloadHistory,
  type DownloadProgress,
  type DownloadResult,
} from "../core";
import { renderBuildInfo } from "./buildInfo";
import { BANDAI_SITE_URL } from "./hosts";
import type { Locale, Translate } from "./i18n";
import { initPageI18n } from "./i18n/page";
import { summarizeHistory } from "./summary";
import { summaryLines } from "./summaryView";
import {
  createIndexedDBStore,
  createPersistentStorage,
  SAVED_RUN_RETENTION_MS,
  summarizeSavedRun,
  type SavedRunSummary,
} from "./savedRun";
import {
  etaText,
  eventDate,
  eventDetailLine,
  eventStatusLine,
  listStatus,
  progressTitle,
} from "./progress";
import { findAccountTab, lookupAccount, readTokenFromTab } from "./token";
import { buildHistoryZip, ExportBlockedError, zipFileName } from "./zip";

// Catalogs load asynchronously from the packaged JSON files; until then `t`
// returns the key itself. The gap is a couple of same-origin fetches, long
// before any button click matters.
let locale: Locale = "en";
let t: Translate = (key) => key;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing element: ${id}`);
  return found as T;
}

const startButton = element<HTMLButtonElement>("start");
const stopButton = element<HTMLButtonElement>("stop");
const includeToken = element<HTMLInputElement>("include-token");
const picker = element<HTMLDivElement>("picker");
const progressBar = element<HTMLProgressElement>("progress");
const statusLine = element<HTMLParagraphElement>("status");
const eventDetail = element<HTMLParagraphElement>("event-detail");
const eta = element<HTMLSpanElement>("eta");
const failures = element<HTMLSpanElement>("failures");
const deckCount = element<HTMLParagraphElement>("deck-count");
const banner = element<HTMLParagraphElement>("banner");
const downloadArea = element<HTMLDivElement>("download");
const failureDetails = element<HTMLDetailsElement>("failure-details");
const failureList = element<HTMLUListElement>("failure-list");
const summarySection = element<HTMLElement>("summary");
const summaryList = element<HTMLUListElement>("summary-list");
const savedSection = element<HTMLElement>("saved");
const savedInfo = element<HTMLParagraphElement>("saved-info");
const resumeButton = element<HTMLButtonElement>("resume");
const savedZipButton = element<HTMLButtonElement>("saved-zip");
const deleteSavedButton = element<HTMLButtonElement>("delete-saved");
const versionLine = element<HTMLParagraphElement>("version");

// Version, git sha and build date; written by renderBuildInfo at startup.
void renderBuildInfo(versionLine);

let blobURL: string | null = null;
let running = false;
/** Set while a download is in progress; aborting it stops the run cleanly. */
let downloadController: AbortController | null = null;
let runStartedAt = 0;
/** Index of the first event this run actually requests (earlier ones were
 * already saved when resuming), so the time estimate ignores skipped events. */
let baseIndex: number | null = null;
let database: Awaited<ReturnType<typeof createIndexedDBStore>> | null = null;
let displayedAccount: string | null = null;
let refreshOnIdle = false;

function revokeBlobURL(): void {
  if (!blobURL) return;
  URL.revokeObjectURL(blobURL);
  blobURL = null;
}

/**
 * The bar is always determinate. It never uses the animated indeterminate
 * state, which would suggest progress before any event is being processed.
 */
function setProgress(value: number, max: number): void {
  progressBar.max = max;
  progressBar.value = value;
}

function resetForNewRun(): void {
  revokeBlobURL();
  offeredZip = null;
  downloadArea.replaceChildren();
  picker.replaceChildren();
  picker.hidden = true;
  banner.hidden = true;
  banner.textContent = "";
  deckCount.textContent = "";
  eta.textContent = "";
  failures.textContent = "";
  failureDetails.hidden = true;
  summarySection.hidden = true;
  summaryList.replaceChildren();
  failureList.replaceChildren();
  eventDetail.textContent = "";
  baseIndex = null;
  statusLine.textContent = t("statusStarting");
  setProgress(0, 1);
  document.title = t("appTitle");
}

function showError(error: unknown): void {
  if (error instanceof BandaiRequestError && error.auth) {
    statusLine.textContent = t("sessionExpired");
    return;
  }
  statusLine.textContent = error instanceof Error ? error.message : t("unexpectedError");
}

/** The token and its verified membership number come from the same session. */
async function acquireAccount(showStatus: boolean) {
  const tab = await findAccountTab();
  if (tab === null) {
    if (showStatus) {
      statusLine.textContent = t("noTab");
      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.textContent = t("openSite");
      openButton.addEventListener("click", () => {
        window.open(BANDAI_SITE_URL, "_blank", "noopener");
      });
      picker.replaceChildren(openButton);
      picker.hidden = false;
    }
    return null;
  }

  const token = await readTokenFromTab(tab).catch(() => null);
  if (!token) {
    if (showStatus) statusLine.textContent = t("notSignedIn");
    return null;
  }
  const account = await lookupAccount(token, fetch, DEFAULT_BASE_URL);
  if ("membershipNumber" in account) return { token, ...account };
  if (showStatus) {
    statusLine.textContent = t(
      account.reason === "expired" ? "sessionExpired" : "accountUnavailable",
    );
  }
  return null;
}

function handleProgress(progress: DownloadProgress): void {
  if (progress.phase === "lists") {
    setProgress(0, 1);
    statusLine.textContent = listStatus(progress.page, progress.totalPages, t);
    return;
  }

  if (progress.phase === "events") {
    // Count finished events, plus the finished steps of the current one.
    const stepsDone = { detail: 0, history: 1, deck: 2 }[progress.step];
    setProgress(progress.index - 1 + stepsDone / 3, progress.total);
    statusLine.textContent = eventStatusLine(progress, t);
    eventDetail.textContent = eventDetailLine(progress);
    document.title = progressTitle(progress.index, progress.total);
    if (baseIndex === null) baseIndex = progress.index;
    const remaining = etaText(
      Date.now() - runStartedAt,
      progress.index - baseIndex,
      progress.total - baseIndex,
      t,
      locale,
    );
    eta.textContent = remaining ?? "";
    return;
  }

  eta.textContent = "";
  eventDetail.textContent = "";
  failures.textContent = t("failuresCount", { count: progress.failures });
  document.title = progress.complete ? t("titleDone") : t("titleIncomplete");
}

/** The run's own date names the archive; fall back to now if it is unreadable. */
function runTime(generatedAt: string): number {
  const parsed = Date.parse(generatedAt);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

/**
 * What the current zip was built from. Kept so toggling the token option after
 * a run rebuilds the offered download with the same files instead of leaving a
 * link whose contents no longer match the checkbox.
 */
let offeredZip: {
  files: ReadonlyMap<string, string>;
  token: string | null;
  membershipNumber: string;
  generatedAt: string;
} | null = null;

/**
 * Zip bytes for the given run, or null when the leak guard blocked the export.
 * The token is needed only for the opt-in credential file and the leak check.
 */
function buildZip(
  files: ReadonlyMap<string, string>,
  token: string | null,
  membershipNumber: string,
  generatedAt: string,
): { bytes: Uint8Array; at: number } | null {
  const at = runTime(generatedAt);
  try {
    const bytes = buildHistoryZip(files, token, membershipNumber, at, {
      includeToken: includeToken.checked,
    });
    return { bytes, at };
  } catch (error) {
    if (error instanceof ExportBlockedError) {
      statusLine.textContent = t("exportBlocked");
      return null;
    }
    throw error;
  }
}

/** Returns false when the leak guard blocked the export. */
function offerZip(
  files: ReadonlyMap<string, string>,
  token: string | null,
  membershipNumber: string,
  generatedAt: string,
): boolean {
  const zip = buildZip(files, token, membershipNumber, generatedAt);
  if (!zip) {
    offeredZip = null;
    downloadArea.replaceChildren();
    savedZipButton.hidden = false;
    return false;
  }

  offeredZip = { files, token, membershipNumber, generatedAt };
  revokeBlobURL();
  blobURL = URL.createObjectURL(
    new Blob([zip.bytes.buffer as ArrayBuffer], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = blobURL;
  link.download = zipFileName(membershipNumber, zip.at);
  link.textContent = t("downloadZip");
  link.addEventListener("click", () => {
    const url = blobURL;
    if (!url) return;
    setTimeout(() => {
      URL.revokeObjectURL(url);
      if (blobURL === url) blobURL = null;
    }, 10_000);
  });
  downloadArea.replaceChildren(link);
  // The saved-data button would offer the same zip: keep one download action.
  savedZipButton.hidden = true;
  return true;
}

/** Downloads the zip immediately instead of offering another link to click. */
function downloadZipNow(
  files: ReadonlyMap<string, string>,
  token: string | null,
  membershipNumber: string,
  generatedAt: string,
): boolean {
  const zip = buildZip(files, token, membershipNumber, generatedAt);
  if (!zip) return false;

  const url = URL.createObjectURL(
    new Blob([zip.bytes.buffer as ArrayBuffer], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = zipFileName(membershipNumber, zip.at);
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Rebuilds the current zip when the token option changes. */
function refreshZipOffer(): void {
  if (!offeredZip) return;
  const { files, token, membershipNumber, generatedAt } = offeredZip;
  offerZip(files, token, membershipNumber, generatedAt);
}

/** Brief report of what was downloaded; never blocks the download itself. */
function showSummary(files: ReadonlyMap<string, string>): void {
  try {
    const summary = summarizeHistory(files);
    if (!summary) return;
    summaryList.replaceChildren(
      ...summaryLines(summary, t, locale).map((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      }),
    );
    summarySection.hidden = false;
  } catch {
    summarySection.hidden = true;
  }
}

const MAX_LISTED_FAILURES = 20;

/** Which request failed, without response bodies or anything credential-like. */
function renderFailures(failureEntries: DownloadResult["manifest"]["failures"]): void {
  const labels = {
    lists: t("stepList"),
    detail: t("stepDetail"),
    history: t("stepHistory"),
    deck: t("stepDeck"),
  } as const;
  const rows = failureEntries.slice(0, MAX_LISTED_FAILURES).map((failure) => {
    const item = document.createElement("li");
    const where = failure.eventID ?? failure.gameTitleID ?? "";
    item.textContent = [labels[failure.scope], where, failure.message]
      .filter((part) => part !== "")
      .join(" · ");
    return item;
  });
  failureList.replaceChildren(...rows);
  failureDetails.hidden = rows.length === 0;
}

function finishRun(
  result: DownloadResult,
  files: ReadonlyMap<string, string>,
  token: string,
  membershipNumber: string,
): void {
  const counts = result.manifest.counts;
  eta.textContent = "";
  eventDetail.textContent = "";
  setProgress(counts.events, Math.max(counts.events, 1));
  failures.textContent = t("failuresCount", { count: counts.failures });
  deckCount.textContent = t("decksSaved", { count: counts.decksSaved });

  if (result.fatalError instanceof DownloadCancelledError) {
    statusLine.textContent = t("statusStopped");
  } else if (result.fatalError instanceof BandaiRequestError && result.fatalError.auth) {
    statusLine.textContent = t("sessionExpired");
  } else if (result.fatalError) {
    statusLine.textContent = result.fatalError.message;
  } else if (result.complete) {
    statusLine.textContent = t("doneComplete", { count: counts.events });
  } else {
    statusLine.textContent = t("doneErrors", { count: counts.events });
  }
  document.title = result.complete ? t("titleDone") : t("titleIncomplete");

  renderFailures(result.manifest.failures);
  showSummary(files);
  const offered = offerZip(files, token, membershipNumber, result.manifest.generatedAt);
  if (!result.complete && offered && !(result.fatalError instanceof DownloadCancelledError)) {
    banner.hidden = false;
    banner.textContent = t("bannerIncomplete", { count: counts.failures });
  }
}

function setBusy(busy: boolean): void {
  running = busy;
  startButton.disabled = busy;
  includeToken.disabled = busy;
  resumeButton.disabled = busy;
  savedZipButton.disabled = busy;
  deleteSavedButton.disabled = busy;
  if (!busy && refreshOnIdle) void refreshAccountView();
}

function renderSaved(saved: SavedRunSummary | null): void {
  savedSection.hidden = saved === null;
  savedInfo.textContent = "";
  startButton.textContent = t(saved ? "startOverButton" : "startButton");
  if (!saved) return;
  const date = eventDate(saved.manifest.generatedAt) ?? "";
  savedInfo.textContent = saved.complete
    ? t("savedComplete", { date, events: saved.events })
    : t("savedIncomplete", {
        date,
        done: saved.eventsComplete,
        total: saved.events,
      });
  // A finished download can still be topped up with events added since.
  resumeButton.textContent = t(saved.complete ? "updateButton" : "resumeButton");
  // A finished download keeps its summary visible whenever the page is opened.
  // (Never hidden here: a run that just ended already showed its own.)
  if (saved.complete) showSummary(saved.files);
  // A zip link already on the page is the same download: do not offer both.
  savedZipButton.hidden = offeredZip !== null;
}

/**
 * Token for the displayed account, read only when the user opted to include it.
 * The saved files themselves are local and need no session.
 */
async function savedExportToken(membershipNumber: string): Promise<string | null> {
  const tab = await findAccountTab();
  if (tab === null) {
    statusLine.textContent = t("noTab");
    return null;
  }
  const token = await readTokenFromTab(tab).catch(() => null);
  if (!token) {
    statusLine.textContent = t("notSignedIn");
    return null;
  }
  const account = await lookupAccount(token, fetch, DEFAULT_BASE_URL);
  if (!("membershipNumber" in account)) {
    statusLine.textContent = t(
      account.reason === "expired" ? "sessionExpired" : "accountUnavailable",
    );
    return null;
  }
  if (account.membershipNumber !== membershipNumber) {
    statusLine.textContent = t("accountChanged");
    return null;
  }
  return token;
}

/**
 * Downloads the saved run for the account already shown on the page. The files
 * live in IndexedDB, so this works without a Bandai tab unless the user asked
 * for the session token to be included.
 */
async function exportSaved(): Promise<void> {
  if (running || !database || !displayedAccount) return;
  const membershipNumber = displayedAccount;
  setBusy(true);
  try {
    const files = await database.forAccount(membershipNumber).loadAll();
    const saved = summarizeSavedRun(files);
    if (!saved) {
      resetForNewRun();
      renderSaved(null);
      statusLine.textContent = t("statusReady");
      return;
    }
    const token = includeToken.checked ? await savedExportToken(membershipNumber) : null;
    if (includeToken.checked && !token) return;
    if (downloadZipNow(files, token, membershipNumber, saved.manifest.generatedAt)) {
      statusLine.textContent = t("savedZipReady");
    }
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
}

async function act(action: "new" | "resume" | "delete"): Promise<void> {
  if (running) return;
  setBusy(true);
  const previousAccount = displayedAccount;
  resetForNewRun();
  renderSaved(null);
  displayedAccount = null;

  try {
    const account = await acquireAccount(true);
    if (!account) return;
    const { token, membershipNumber } = account;
    const store = database?.forAccount(membershipNumber);
    const saved = store ? summarizeSavedRun(await store.loadAll()) : null;
    displayedAccount = membershipNumber;
    renderSaved(saved);

    // A button on the previous account's view must never act on another
    // account's files. Show the newly verified account and let the user retry.
    if (previousAccount !== membershipNumber && (previousAccount || action !== "new" || saved)) {
      statusLine.textContent = t("accountChanged");
      return;
    }

    if (action === "delete") {
      await store?.clear();
      resetForNewRun();
      renderSaved(null);
      statusLine.textContent = t("savedDeleted");
      return;
    }

    const resuming = action === "resume" ? saved : null;
    if (action === "resume" && !resuming) {
      statusLine.textContent = t("statusReady");
      return;
    }
    if (!resuming) {
      await store?.clear();
      renderSaved(null);
    }
    resetForNewRun();
    runStartedAt = Date.now();

    const controller = new AbortController();
    downloadController = controller;
    stopButton.hidden = false;
    stopButton.disabled = false;

    const storage = createPersistentStorage(store ?? null, resuming?.files, token);
    const result = await downloadHistory({
      fetch: (request) =>
        fetch(request, {
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
        }),
      storage,
      authToken: token,
      onProgressEvent: handleProgress,
      signal: controller.signal,
      ...(resuming ? { resumeFrom: resuming.manifest } : {}),
    });
    // Close the stop window before rendering: the download is already over.
    downloadController = null;
    stopButton.hidden = true;
    finishRun(result, storage.files, token, membershipNumber);
    renderSaved(store ? summarizeSavedRun(await store.loadAll()) : null);
  } catch (error) {
    showError(error);
  } finally {
    downloadController = null;
    stopButton.hidden = true;
    setBusy(false);
  }
}

async function refreshAccountView(): Promise<void> {
  refreshOnIdle = true;
  if (running) return;

  refreshOnIdle = false;
  setBusy(true);
  try {
    const account = await acquireAccount(false);
    if (!account) return;
    const { membershipNumber } = account;
    if (membershipNumber === displayedAccount) return;

    resetForNewRun();
    renderSaved(null);
    displayedAccount = null;
    statusLine.textContent = t("statusReady");
    if (database) {
      const files = await database.forAccount(membershipNumber).loadAll();
      renderSaved(summarizeSavedRun(files));
    }
    displayedAccount = membershipNumber;
  } catch {
    statusLine.textContent = t("accountUnavailable");
  } finally {
    setBusy(false);
  }
}

window.addEventListener("focus", () => void refreshAccountView());

startButton.addEventListener("click", () => void act("new"));
includeToken.addEventListener("change", refreshZipOffer);
stopButton.addEventListener("click", () => {
  if (!downloadController) return;
  downloadController.abort();
  stopButton.disabled = true;
  statusLine.textContent = t("statusStopping");
});
resumeButton.addEventListener("click", () => void act("resume"));
savedZipButton.addEventListener("click", () => void exportSaved());
deleteSavedButton.addEventListener("click", () => void act("delete"));

setBusy(true);
void (async () => {
  try {
    const page = await initPageI18n();
    locale = page.locale;
    t = page.t;
    let purged = new Set<string>();
    try {
      const store = await createIndexedDBStore();
      purged = await store.purgeExpired(SAVED_RUN_RETENTION_MS);
      database = store;
    } catch {
      banner.hidden = false;
      banner.textContent = t("storageUnavailable");
    }
    if (!database) return;

    const account = await acquireAccount(false);
    if (!account) return;
    const { membershipNumber } = account;
    const files = await database.forAccount(membershipNumber).loadAll();
    displayedAccount = membershipNumber;
    renderSaved(summarizeSavedRun(files));
    if (purged.has(membershipNumber)) {
      banner.hidden = false;
      banner.textContent = t("savedExpired");
    }
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
})();

window.addEventListener("pagehide", revokeBlobURL);
