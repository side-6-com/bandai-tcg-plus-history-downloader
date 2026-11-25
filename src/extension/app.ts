import {
  BandaiRequestError,
  DEFAULT_BASE_URL,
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
  type SavedRunStore,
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
import { findWorkingToken, listTokenTabs, probeToken, readTokenFromTab } from "./token";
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
let runStartedAt = 0;
/** Index of the first event this run actually requests (earlier ones were
 * already saved when resuming), so the time estimate ignores skipped events. */
let baseIndex: number | null = null;
let store: SavedRunStore | null = null;
let saved: SavedRunSummary | null = null;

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

/**
 * Resolves the token for this run. The token lives only in this call chain: it
 * is never stored, logged, or written into an error message.
 */
async function acquireToken(): Promise<string | null> {
  const tabs = await listTokenTabs();
  if (tabs.length === 0) {
    statusLine.textContent = t("noTab");
    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.textContent = t("openSite");
    openButton.addEventListener("click", () => {
      window.open(BANDAI_SITE_URL, "_blank", "noopener");
    });
    picker.replaceChildren(openButton);
    picker.hidden = false;
    return null;
  }

  // Several Bandai tabs (accounts, containers): try each one and use the first
  // whose session Bandai accepts, rather than asking which is the right one.
  const found = await findWorkingToken(tabs, readTokenFromTab, (token) =>
    probeToken(token, (url, init) => fetch(url, init), DEFAULT_BASE_URL),
  );
  if (found.token !== null) return found.token;
  statusLine.textContent = t(
    found.reason === "expired" ? "sessionExpired" : "notSignedIn",
  );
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

/** Returns false when the leak guard blocked the export. */
function offerZip(files: ReadonlyMap<string, string>, token: string | null): boolean {
  let bytes: Uint8Array;
  try {
    bytes = buildHistoryZip(files, token);
  } catch (error) {
    if (error instanceof ExportBlockedError) {
      statusLine.textContent = t("exportBlocked");
      return false;
    }
    throw error;
  }

  blobURL = URL.createObjectURL(
    new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = blobURL;
  link.download = zipFileName(Date.now());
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
  return true;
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
): void {
  const counts = result.manifest.counts;
  eta.textContent = "";
  eventDetail.textContent = "";
  setProgress(counts.events, Math.max(counts.events, 1));
  failures.textContent = t("failuresCount", { count: counts.failures });
  deckCount.textContent = t("decksSaved", { count: counts.decksSaved });

  if (result.fatalError instanceof BandaiRequestError && result.fatalError.auth) {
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
  const offered = offerZip(files, token);
  if (!result.complete && offered) {
    banner.hidden = false;
    banner.textContent = t("bannerIncomplete", { count: counts.failures });
  }
}

function setBusy(busy: boolean): void {
  running = busy;
  startButton.disabled = busy;
  resumeButton.disabled = busy;
  savedZipButton.disabled = busy;
  deleteSavedButton.disabled = busy;
}

/** Reads what a previous run left in this browser and shows the options. */
async function refreshSaved(): Promise<void> {
  saved = store ? summarizeSavedRun(await store.loadAll()) : null;
  savedSection.hidden = saved === null;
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
  savedZipButton.hidden = false;
}

async function start(mode: "new" | "resume"): Promise<void> {
  if (running) return;
  setBusy(true);
  const resuming = mode === "resume" ? saved : null;
  resetForNewRun();
  runStartedAt = Date.now();

  try {
    const token = await acquireToken();
    if (!token) return;

    // Only after the token is in hand is it safe to discard the old run.
    if (!resuming) await store?.clear();
    const storage = createPersistentStorage(store, resuming ? resuming.files : new Map(), token);
    const result = await downloadHistory({
      fetch: (request) => fetch(request, { redirect: "error", credentials: "omit" }),
      storage,
      authToken: token,
      onProgressEvent: handleProgress,
      ...(resuming ? { resumeFrom: resuming.manifest } : {}),
    });
    finishRun(result, storage.files, token);
    await refreshSaved();
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
}

function downloadSaved(): void {
  if (!saved) return;
  resetForNewRun();
  statusLine.textContent = t("savedZipReady");
  // Saved files were checked for the token when they were written.
  showSummary(saved.files);
  offerZip(saved.files, null);
}

async function deleteSaved(): Promise<void> {
  if (running) return;
  await store?.clear();
  resetForNewRun();
  statusLine.textContent = t("savedDeleted");
  await refreshSaved();
}

startButton.addEventListener("click", () => {
  void start("new");
});
resumeButton.addEventListener("click", () => {
  void start("resume");
});
savedZipButton.addEventListener("click", downloadSaved);
deleteSavedButton.addEventListener("click", () => {
  void deleteSaved();
});

void (async () => {
  const page = await initPageI18n();
  locale = page.locale;
  t = page.t;
  try {
    store = await createIndexedDBStore();
    // Retention: saved personal data does not outlive the retention period.
    if (await store.purgeExpired(SAVED_RUN_RETENTION_MS)) {
      banner.hidden = false;
      banner.textContent = t("savedExpired");
    }
  } catch {
    // No local storage: the download still works, it just cannot be resumed.
    store = null;
    banner.hidden = false;
    banner.textContent = t("storageUnavailable");
  }
  await refreshSaved();
})();

window.addEventListener("pagehide", revokeBlobURL);
