import {
  BandaiRequestError,
  DEFAULT_BASE_URL,
  DownloadCancelledError,
  downloadHistory,
  type DownloadProgress,
  type DownloadResult,
} from "../core";
import { extensionApi } from "./api";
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
import {
  isUploadEnabled,
  sendUpload,
  uploadPermissionRequest,
  uploadPermissionsGranted,
  type UploadArchive,
  type UploadOutcome,
} from "./upload";
import { UPLOAD_DELETION_CONTACT, UPLOAD_KEYS, UPLOAD_ORIGIN } from "./uploadConfig";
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
const mainActions = element<HTMLDivElement>("main-actions");
const setupSection = element<HTMLElement>("setup");
const setupMessage = element<HTMLParagraphElement>("setup-message");
const retryButton = element<HTMLButtonElement>("retry");
const openSiteButton = element<HTMLButtonElement>("open-site");
const accountLine = element<HTMLParagraphElement>("account");
const includeToken = element<HTMLInputElement>("include-token");
const tokenStatus = element<HTMLParagraphElement>("token-status");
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
const failureMore = element<HTMLParagraphElement>("failure-more");
const summarySection = element<HTMLElement>("summary");
const summaryList = element<HTMLUListElement>("summary-list");
const uploadSection = element<HTMLElement>("upload");
const uploadIncludeToken = element<HTMLInputElement>("upload-include-token");
const uploadSendButton = element<HTMLButtonElement>("upload-send");
const uploadStatus = element<HTMLParagraphElement>("upload-status");
const uploadConsentDeletion = element<HTMLLIElement>("upload-consent-deletion");
const savedSection = element<HTMLElement>("saved");
const savedInfo = element<HTMLParagraphElement>("saved-info");
const savedChoices = element<HTMLDivElement>("saved-choices");
const resumeButton = element<HTMLButtonElement>("resume");
const savedZipButton = element<HTMLButtonElement>("saved-zip");
const savedZipHint = element<HTMLParagraphElement>("saved-zip-hint");
const deleteSavedButton = element<HTMLButtonElement>("delete-saved");
const confirmSection = element<HTMLElement>("confirm");
const confirmText = element<HTMLParagraphElement>("confirm-text");
const confirmYes = element<HTMLButtonElement>("confirm-yes");
const confirmCancel = element<HTMLButtonElement>("confirm-cancel");
const versionLine = element<HTMLParagraphElement>("version");

// Version, git sha and build date; written by renderBuildInfo at startup.
void renderBuildInfo(versionLine);

type AccountFailureReason = "no-tab" | "not-signed-in" | "expired" | "unavailable";

type AccountResult =
  | { ok: true; token: string; membershipNumber: string; playerName: string | null }
  | { ok: false; reason: AccountFailureReason };

const ACCOUNT_FAILURE_KEYS = {
  "no-tab": "noTab",
  "not-signed-in": "notSignedIn",
  expired: "sessionExpired",
  unavailable: "accountUnavailable",
} as const;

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
/** Display name from the same profile lookup; the number remains the key. */
let displayedPlayerName: string | null = null;
let refreshOnIdle = false;
let hasSavedRun = false;
let pendingConfirm: "delete" | null = null;
let confirmTrigger: HTMLElement | null = null;
/** No pinned upload key means no upload UI and no upload code path. */
const uploadEnabled = isUploadEnabled(UPLOAD_KEYS);
uploadSection.hidden = !uploadEnabled;
/** Poll for the sign-in after the setup card opens the site in a background tab. */
let autoRetryTimer: ReturnType<typeof setInterval> | null = null;
/** Guards the poll so a slow check never overlaps the next tick. */
let autoRetryBusy = false;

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

function renderAccount(): void {
  accountLine.hidden = displayedAccount === null;
  const member =
    displayedAccount === null
      ? ""
      : displayedPlayerName === null
        ? displayedAccount
        : `${displayedPlayerName} (${displayedAccount})`;
  accountLine.textContent = displayedAccount ? t("signedInAs", { member }) : "";
}

function hideSetup(): void {
  setupSection.hidden = true;
}

function showAccountProblem(reason: AccountFailureReason): void {
  hideConfirm(false);
  hasSavedRun = false;
  setupSection.hidden = false;
  setupMessage.textContent = t(ACCOUNT_FAILURE_KEYS[reason]);
  mainActions.hidden = true;
  savedSection.hidden = true;
  accountLine.hidden = true;
  statusLine.textContent = t("statusWaiting");
  eventDetail.textContent = "";
  eta.textContent = "";
  failures.textContent = "";
  deckCount.textContent = "";
  document.title = t("appTitle");
  showStorageWarning();
}

function hideConfirm(restoreFocus = true): void {
  const trigger = confirmTrigger;
  pendingConfirm = null;
  confirmTrigger = null;
  confirmSection.hidden = true;
  savedChoices.hidden = false;
  if (restoreFocus && trigger?.isConnected) trigger.focus();
}

function showConfirm(kind: "delete"): void {
  if (!hasSavedRun || running) return;
  pendingConfirm = kind;
  confirmTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  confirmText.textContent = t("confirmDelete");
  confirmYes.textContent = t("deleteSavedButton");
  savedChoices.hidden = true;
  confirmSection.hidden = false;
  confirmCancel.focus();
}

function resetForNewRun(): void {
  revokeBlobURL();
  offeredZip = null;
  tokenStatus.hidden = true;
  hideConfirm(false);
  downloadArea.replaceChildren();
  banner.hidden = true;
  banner.textContent = "";
  deckCount.textContent = "";
  eta.textContent = "";
  failures.textContent = "";
  failureMore.hidden = true;
  failureMore.textContent = "";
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

/**
 * Storage is optional: downloads still work in memory, but a stopped run
 * cannot be resumed. Keep that warning visible whenever the page resets.
 */
function showStorageWarning(): void {
  if (database) return;
  banner.hidden = false;
  banner.textContent = t("storageUnavailable");
}

function showError(error: unknown): void {
  if (error instanceof ExportBlockedError) {
    statusLine.textContent = t("exportBlocked");
    return;
  }
  if (error instanceof BandaiRequestError && error.auth) {
    statusLine.textContent = t("sessionExpired");
    return;
  }
  statusLine.textContent =
    error instanceof Error ? t("errorDetail", { message: error.message }) : t("unexpectedError");
}

function renderFailureCount(count: number): void {
  failures.textContent = count > 0 ? t("failuresCount", { count }) : "";
}

/** The token and its verified membership number come from the same session. */
async function acquireAccount(): Promise<AccountResult> {
  let tab: number | null;
  try {
    tab = await findAccountTab();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (tab === null) return { ok: false, reason: "no-tab" };

  const token = await readTokenFromTab(tab).catch(() => null);
  if (!token) return { ok: false, reason: "not-signed-in" };

  const account = await lookupAccount(token, fetch, DEFAULT_BASE_URL);
  if ("membershipNumber" in account) {
    return {
      ok: true,
      token,
      membershipNumber: account.membershipNumber,
      playerName: account.playerName,
    };
  }
  return {
    ok: false,
    reason: account.reason === "expired" ? "expired" : "unavailable",
  };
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
    document.title = t("titleProgress", {
      progress: progressTitle(progress.index, progress.total),
    });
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
  renderFailureCount(progress.failures);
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
    savedZipHint.hidden = false;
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
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = t("zipReadyNote");
  downloadArea.replaceChildren(link, note);
  // The saved-data button would offer the same zip: keep one download action.
  savedZipButton.hidden = true;
  savedZipHint.hidden = true;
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
  tokenStatus.hidden = true;
  if (!offeredZip) return;
  const { files, token, membershipNumber, generatedAt } = offeredZip;
  // Ticking the box never saves anything: say so, and point at the save link.
  if (offerZip(files, token, membershipNumber, generatedAt)) {
    tokenStatus.textContent = t(includeToken.checked ? "tokenIncluded" : "tokenRemoved");
    tokenStatus.hidden = false;
  }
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

  const hiddenCount = Math.max(0, failureEntries.length - MAX_LISTED_FAILURES);
  failureMore.hidden = hiddenCount === 0;
  failureMore.textContent = hiddenCount > 0 ? t("failureMore", { count: hiddenCount }) : "";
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
  renderFailureCount(counts.failures);
  deckCount.textContent = t("decksSaved", { count: counts.decksSaved });

  if (result.fatalError instanceof DownloadCancelledError) {
    statusLine.textContent = t("statusStopped");
  } else if (result.fatalError) {
    showError(result.fatalError);
  } else if (result.complete) {
    statusLine.textContent = t("doneComplete", { count: counts.events });
  } else {
    statusLine.textContent = t("doneErrors", { count: counts.events });
  }
  document.title = result.complete ? t("titleDone") : t("titleIncomplete");

  renderFailures(result.manifest.failures);
  showSummary(files);
  const offered = offerZip(files, token, membershipNumber, result.manifest.generatedAt);
  if (
    !result.complete &&
    offered &&
    database !== null &&
    counts.failures > 0 &&
    !(result.fatalError instanceof DownloadCancelledError)
  ) {
    banner.hidden = false;
    banner.textContent = t("bannerIncomplete", { count: counts.failures });
  }
}

function setBusy(busy: boolean): void {
  running = busy;
  startButton.disabled = busy;
  includeToken.disabled = busy;
  uploadIncludeToken.disabled = busy;
  uploadSendButton.disabled = busy || !uploadEnabled;
  resumeButton.disabled = busy;
  savedZipButton.disabled = busy;
  deleteSavedButton.disabled = busy;
  confirmYes.disabled = busy;
  retryButton.disabled = busy;
  if (!busy && refreshOnIdle) void refreshAccountView();
}

function renderSaved(saved: SavedRunSummary | null): void {
  hasSavedRun = saved !== null;
  savedSection.hidden = saved === null;
  mainActions.hidden = saved !== null;
  hideConfirm(false);
  if (!saved) {
    savedInfo.textContent = "";
    // Keep a summary that belongs to a zip still offered above; otherwise it
    // would describe data that no longer exists on this page.
    if (!offeredZip) {
      summarySection.hidden = true;
      summaryList.replaceChildren();
    }
    return;
  }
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
  savedZipHint.textContent = t(saved.complete ? "savedZipHint" : "savedZipHintResume");
  // A zip link already on the page is the same download: do not offer both.
  savedZipButton.hidden = offeredZip !== null;
  savedZipHint.hidden = offeredZip !== null;
  // A finished download keeps its summary visible whenever the page is opened.
  // (Never hidden here: a run that just ended already showed its own.)
  if (saved.complete) showSummary(saved.files);
}

/**
 * Re-reads the displayed account's saved copy after a run, including when the
 * run threw before it could render a result. A storage read failure leaves the
 * page usable rather than breaking the whole flow.
 */
async function refreshSavedPanel(): Promise<void> {
  if (!displayedAccount) return;
  if (!database) {
    renderSaved(null);
    return;
  }
  try {
    const saved = summarizeSavedRun(await database.forAccount(displayedAccount).loadAll());
    renderSaved(saved);
  } catch {
    renderSaved(null);
  }
}

/**
 * Token for the displayed account, read only when the user opted to include it.
 * The saved files themselves are local and need no session.
 */
async function savedExportToken(membershipNumber: string): Promise<string | null> {
  let tab: number | null;
  try {
    tab = await findAccountTab();
  } catch {
    statusLine.textContent = t("accountUnavailable");
    return null;
  }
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

/**
 * The archive to upload: the zip already offered above, or the displayed
 * account's saved copy. The upload checkbox decides whether the session token
 * is needed, and it is read only then.
 */
async function loadUploadArchive(includeToken: boolean): Promise<UploadArchive | null> {
  if (offeredZip) {
    let token = offeredZip.token;
    if (includeToken && !token) {
      token = await savedExportToken(offeredZip.membershipNumber);
      if (!token) return null;
    }
    return {
      files: offeredZip.files,
      token,
      membershipNumber: offeredZip.membershipNumber,
      nowMs: runTime(offeredZip.generatedAt),
      includeToken,
    };
  }

  if (!database || !displayedAccount) return null;
  const membershipNumber = displayedAccount;
  const saved = summarizeSavedRun(await database.forAccount(membershipNumber).loadAll());
  if (!saved) return null;
  const token = includeToken ? await savedExportToken(membershipNumber) : null;
  if (includeToken && !token) return null;
  return {
    files: saved.files,
    token,
    membershipNumber,
    nowMs: runTime(saved.manifest.generatedAt),
    includeToken,
  };
}

const UPLOAD_OUTCOME_KEYS = {
  "permission-denied": "uploadPermissionDenied",
  "nothing-to-send": "uploadNothingToSend",
  blocked: "exportBlocked",
  "too-large": "uploadTooLarge",
  "rate-limited": "uploadRateLimited",
  unavailable: "uploadUnavailable",
  invalid: "uploadInvalid",
  "bad-response": "uploadBadResponse",
  network: "uploadNetworkError",
  failed: "uploadFailed",
} as const;

function showUploadOutcome(outcome: UploadOutcome): void {
  if (outcome.kind === "not-configured") {
    uploadSection.hidden = true;
    return;
  }
  uploadStatus.hidden = false;
  if (outcome.kind === "sent") {
    uploadStatus.textContent = t("uploadReceipt", { receipt: outcome.receiptId });
    return;
  }
  const parameters = "receiptId" in outcome ? { receipt: outcome.receiptId } : undefined;
  uploadStatus.textContent = t(UPLOAD_OUTCOME_KEYS[outcome.kind], parameters);
}

/**
 * Sends the current archive to side-6. The permission request is the first
 * await (inside sendUpload): Firefox drops the user gesture as soon as the
 * click handler awaits, and a denial leaves the button in place so the next
 * click asks again.
 */
async function sendToSide6(): Promise<void> {
  if (running || !uploadEnabled) return;
  setBusy(true);
  uploadStatus.hidden = false;
  uploadStatus.textContent = t("uploadSending");
  try {
    const api = extensionApi();
    const includeToken = uploadIncludeToken.checked;
    const permission = uploadPermissionRequest(
      UPLOAD_ORIGIN,
      Boolean(api.runtime.getManifest().browser_specific_settings?.gecko),
      includeToken,
    );
    const outcome = await sendUpload(() => loadUploadArchive(includeToken), {
      origin: UPLOAD_ORIGIN,
      keys: UPLOAD_KEYS,
      fetchImpl: (input, init) => fetch(input, init),
      requestPermission: () => api.permissions.request(permission),
      containsPermission: () => uploadPermissionsGranted(api.permissions, permission),
    });
    showUploadOutcome(outcome);
  } catch {
    uploadStatus.textContent = t("uploadFailed");
  } finally {
    setBusy(false);
  }
}

/**
 * Deletes only the saved copy already shown for the displayed account. It is
 * local data, so no live Bandai session is needed; starting or resuming a run
 * still re-verifies the account.
 */
async function deleteSaved(): Promise<void> {
  if (running || !database || !displayedAccount) return;
  const membershipNumber = displayedAccount;
  setBusy(true);
  try {
    await database.forAccount(membershipNumber).clear();
    renderSaved(null);
    statusLine.textContent = t("savedDeleted");
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
}

async function act(action: "new" | "resume"): Promise<void> {
  if (running) return;
  stopAutoRetry();
  setBusy(true);
  const previousAccount = displayedAccount;
  resetForNewRun();
  renderSaved(null);
  displayedAccount = null;
  displayedPlayerName = null;
  renderAccount();
  hideSetup();

  try {
    const account = await acquireAccount();
    if (!account.ok) {
      showAccountProblem(account.reason);
      return;
    }
    const { token, membershipNumber, playerName } = account;
    const store = database?.forAccount(membershipNumber);
    const saved = store ? summarizeSavedRun(await store.loadAll()) : null;
    displayedAccount = membershipNumber;
    displayedPlayerName = playerName;
    renderAccount();
    hideSetup();

    // A button on the previous account's view must never act on another
    // account's files. Show the newly verified account and let the user retry.
    if (previousAccount !== membershipNumber && (previousAccount || action !== "new" || saved)) {
      renderSaved(saved);
      showStorageWarning();
      statusLine.textContent = t("accountChanged");
      return;
    }

    if (action === "resume" && !saved) {
      renderSaved(null);
      showStorageWarning();
      statusLine.textContent = t("statusReady");
      return;
    }
    const resuming = action === "resume" ? saved : null;
    if (!resuming) {
      await store?.clear();
    }
    renderSaved(null);
    resetForNewRun();
    showStorageWarning();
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
    await refreshSavedPanel();
  } catch (error) {
    showError(error);
    await refreshSavedPanel();
  } finally {
    downloadController = null;
    stopButton.hidden = true;
    setBusy(false);
  }
}

/**
 * The site opens in a background tab, so the user signs in there while this
 * page keeps the foreground. Check immediately (the browser likely keeps the
 * session), again when the new tab finishes loading, then poll until it
 * appears. Failures stay silent because the setup card already explains them,
 * and **Try again** remains as the manual fallback.
 */
const AUTO_RETRY_INTERVAL_MS = 250;
const AUTO_RETRY_TIMEOUT_MS = 5 * 60_000;

/** The tab opened by the setup card; its first load can reveal the session. */
let watchedTabId: number | null = null;

function unwatchAutoRetryTab(): void {
  if (watchedTabId === null) return;
  extensionApi().tabs.onUpdated.removeListener(handleWatchedTabUpdate);
  watchedTabId = null;
}

function watchAutoRetryTab(tabId: number): void {
  unwatchAutoRetryTab();
  watchedTabId = tabId;
  extensionApi().tabs.onUpdated.addListener(handleWatchedTabUpdate);
}

function handleWatchedTabUpdate(tabId: number, changeInfo: { status?: string }): void {
  if (tabId !== watchedTabId || changeInfo.status !== "complete") return;
  unwatchAutoRetryTab();
  runAutoRetryCheck();
}

function stopAutoRetry(): void {
  unwatchAutoRetryTab();
  if (autoRetryTimer === null) return;
  clearInterval(autoRetryTimer);
  autoRetryTimer = null;
}

/**
 * One silent check: the setup card already explains failures, and a passed
 * check is handed to refreshAccountView so the session is not looked up twice.
 */
function runAutoRetryCheck(): void {
  if (displayedAccount !== null) {
    stopAutoRetry();
    return;
  }
  if (running || autoRetryBusy) return;
  autoRetryBusy = true;
  void (async () => {
    try {
      const account = await acquireAccount().catch(() => null);
      if (!account?.ok) return;
      await refreshAccountView(account);
    } finally {
      autoRetryBusy = false;
    }
  })();
}

function startAutoRetry(): void {
  stopAutoRetry();
  const deadline = Date.now() + AUTO_RETRY_TIMEOUT_MS;
  autoRetryTimer = setInterval(() => {
    if (displayedAccount !== null || Date.now() > deadline) {
      stopAutoRetry();
      return;
    }
    runAutoRetryCheck();
  }, AUTO_RETRY_INTERVAL_MS);
}

async function refreshAccountView(knownAccount?: AccountResult): Promise<void> {
  refreshOnIdle = true;
  if (running) return;

  refreshOnIdle = false;
  setBusy(true);
  if (displayedAccount === null) statusLine.textContent = t("statusChecking");
  try {
    const account = knownAccount ?? (await acquireAccount());
    if (!account.ok) {
      // A background check must not overwrite a finished run's status. Only
      // when nothing is verified yet does the setup card take over; starting or
      // resuming will re-check the session and show the reason there.
      if (displayedAccount === null) showAccountProblem(account.reason);
      return;
    }
    stopAutoRetry();
    const { membershipNumber, playerName } = account;
    if (displayedAccount === membershipNumber) {
      hideSetup();
      return;
    }

    const changed = displayedAccount !== null;
    const files = database
      ? await database.forAccount(membershipNumber).loadAll()
      : new Map<string, string>();
    const saved = summarizeSavedRun(files);
    resetForNewRun();
    showStorageWarning();
    displayedAccount = membershipNumber;
    displayedPlayerName = playerName;
    renderAccount();
    hideSetup();
    renderSaved(saved);
    statusLine.textContent = changed
      ? t("accountChanged")
      : t(saved ? "statusSaved" : "statusReady");
  } catch {
    if (displayedAccount === null) showAccountProblem("unavailable");
  } finally {
    setBusy(false);
  }
}

startButton.addEventListener("click", () => void act("new"));
includeToken.addEventListener("change", refreshZipOffer);
stopButton.addEventListener("click", () => {
  if (!downloadController) return;
  downloadController.abort();
  stopButton.disabled = true;
  statusLine.textContent = t("statusStopping");
});
resumeButton.addEventListener("click", () => void act("resume"));
uploadSendButton.addEventListener("click", () => void sendToSide6());
savedZipButton.addEventListener("click", () => void exportSaved());
deleteSavedButton.addEventListener("click", () => showConfirm("delete"));
confirmCancel.addEventListener("click", () => hideConfirm());
confirmYes.addEventListener("click", () => {
  const kind = pendingConfirm;
  hideConfirm(false);
  if (kind === "delete") void deleteSaved();
});
confirmSection.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    hideConfirm();
  }
});
openSiteButton.addEventListener("click", () => {
  // The user is probably signed in already, so pull right away instead of
  // waiting for the first poll; the created tab's first load also re-checks
  // (the site keeps the session in the browser, so the tab only needs to open).
  void extensionApi()
    .tabs.create({ url: BANDAI_SITE_URL, active: false })
    .then((tab) => {
      if (tab.id !== undefined) watchAutoRetryTab(tab.id);
    })
    .catch(() => {});
  startAutoRetry();
  runAutoRetryCheck();
});
retryButton.addEventListener("click", () => void refreshAccountView());

window.addEventListener("focus", () => void refreshAccountView());
window.addEventListener("pagehide", stopAutoRetry);

setBusy(true);
void (async () => {
  try {
    const page = await initPageI18n();
    locale = page.locale;
    t = page.t;
    statusLine.textContent = t("statusChecking");
    if (uploadEnabled) {
      uploadConsentDeletion.textContent = t("uploadConsentDeletion", {
        contact: UPLOAD_DELETION_CONTACT,
      });
    }

    let purged = new Set<string>();
    try {
      const store = await createIndexedDBStore();
      purged = await store.purgeExpired(SAVED_RUN_RETENTION_MS);
      database = store;
    } catch {
      showStorageWarning();
    }

    const account = await acquireAccount();
    if (!account.ok) {
      showAccountProblem(account.reason);
      return;
    }
    const { membershipNumber, playerName } = account;
    displayedAccount = membershipNumber;
    displayedPlayerName = playerName;
    renderAccount();
    hideSetup();
    const files = database
      ? await database.forAccount(membershipNumber).loadAll()
      : new Map<string, string>();
    const saved = summarizeSavedRun(files);
    renderSaved(saved);
    statusLine.textContent = saved ? t("statusSaved") : t("statusReady");
    if (purged.has(membershipNumber)) {
      banner.hidden = false;
      banner.textContent = t("savedExpired");
    }
  } catch (error) {
    showError(error);
  } finally {
    // Never start a run here: opening the page only reports what is available.
    // A focus event during the initial check is replayed once the page is idle.
    setBusy(false);
  }
})();

window.addEventListener("pagehide", revokeBlobURL);
