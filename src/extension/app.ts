import {
  BandaiRequestError,
  DEFAULT_BASE_URL,
  DownloadCancelledError,
  downloadHistory,
  seal,
  type DownloadProgress,
  type DownloadResult,
} from "../core";
import { extensionApi } from "./api";
import { renderBuildInfo } from "./buildInfo";
import { BANDAI_SITE_URL } from "./hosts";
import { parseStoredLocale, type Locale, type Translate } from "./i18n";
import { initPageI18n, rememberLocale, switchLocale } from "./i18n/page";
import { summarizeHistory } from "./summary";
import { summaryView } from "./summaryView";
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
  postEnvelope,
  sendUpload,
  uploadPermissionRequest,
  uploadPermissionsGranted,
  type UploadOutcome,
  type UploadPermissionRequest,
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

// ---- elements -------------------------------------------------------------

const accountChip = element<HTMLParagraphElement>("account");
const accountText = element<HTMLSpanElement>("account-text");
const langSelect = element<HTMLSelectElement>("lang");
const banner = element<HTMLParagraphElement>("banner");

const pickScreen = element<HTMLElement>("pick");
const savedSection = element<HTMLElement>("saved");
const savedInfo = element<HTMLParagraphElement>("saved-info");
const savedZipButton = element<HTMLButtonElement>("saved-zip");
const deleteSavedButton = element<HTMLButtonElement>("delete-saved");
const pickStatus = element<HTMLParagraphElement>("pick-status");
const ctaHistory = element<HTMLButtonElement>("cta-history");
const ctaToken = element<HTMLButtonElement>("cta-token");
const noKey = element<HTMLDivElement>("no-key");
const localLine = element<HTMLParagraphElement>("local-line");
const localButton = element<HTMLButtonElement>("local");

const runScreen = element<HTMLElement>("run");
const runTitle = element<HTMLHeadingElement>("run-title");
const setupSection = element<HTMLElement>("setup");
const setupMessage = element<HTMLParagraphElement>("setup-message");
const setupWaiting = element<HTMLParagraphElement>("setup-waiting");
const openSiteButton = element<HTMLButtonElement>("open-site");
const retryButton = element<HTMLButtonElement>("retry");
const stepSignIn = element<HTMLLIElement>("step-signin");
const stepFetch = element<HTMLLIElement>("step-fetch");
const stepEncrypt = element<HTMLLIElement>("step-encrypt");
const stepSend = element<HTMLLIElement>("step-send");
const progressBar = element<HTMLProgressElement>("progress");
const statusLine = element<HTMLParagraphElement>("status");
const eventDetail = element<HTMLParagraphElement>("event-detail");
const eta = element<HTMLSpanElement>("eta");
const failures = element<HTMLSpanElement>("failures");
const stopButton = element<HTMLButtonElement>("stop");
const halt = element<HTMLElement>("halt");
const haltTitle = element<HTMLHeadingElement>("halt-title");
const haltMessage = element<HTMLParagraphElement>("halt-message");
const haltNote = element<HTMLParagraphElement>("halt-note");
const resumeFailedButton = element<HTMLButtonElement>("resume-failed");
const sendNowButton = element<HTMLButtonElement>("send-now");
const retrySendButton = element<HTMLButtonElement>("retry-send");
const allowSendButton = element<HTMLButtonElement>("allow-send");
const sendAnywayButton = element<HTMLButtonElement>("send-anyway");
const haltSaveButton = element<HTMLButtonElement>("halt-save");
const haltBackButton = element<HTMLButtonElement>("halt-back");

const doneScreen = element<HTMLElement>("done");
const doneTitle = element<HTMLHeadingElement>("done-title");
const doneMessage = element<HTMLParagraphElement>("done-message");
const receiptLine = element<HTMLParagraphElement>("receipt-line");
const receiptValue = element<HTMLSpanElement>("receipt");
const doneBanner = element<HTMLParagraphElement>("done-banner");
const summarySection = element<HTMLElement>("summary");
const summaryList = element<HTMLDListElement>("summary-list");
const summaryExtra = element<HTMLParagraphElement>("summary-extra");
const failureDetails = element<HTMLDetailsElement>("failure-details");
const failureList = element<HTMLUListElement>("failure-list");
const failureMore = element<HTMLParagraphElement>("failure-more");
const openSide6 = element<HTMLAnchorElement>("open-side6");
const doneSaveButton = element<HTMLButtonElement>("done-save");
const doneBackButton = element<HTMLButtonElement>("done-back");
const doneStatus = element<HTMLParagraphElement>("done-status");
const versionLine = element<HTMLParagraphElement>("version");

const tokenDialog = element<HTMLDialogElement>("dlg-token");
const ackBox = element<HTMLInputElement>("ack");
const goTokenButton = element<HTMLButtonElement>("go-token");
const tokenDialogError = element<HTMLParagraphElement>("dlg-token-error");
const historyDialog = element<HTMLDialogElement>("dlg-history");
const goHistoryButton = element<HTMLButtonElement>("go-history");
const historyDialogError = element<HTMLParagraphElement>("dlg-history-error");
const switchTokenButton = element<HTMLButtonElement>("switch-token");
const deleteDialog = element<HTMLDialogElement>("dlg-delete");
const confirmDeleteButton = element<HTMLButtonElement>("confirm-delete");

// Version, git sha and build date; written by renderBuildInfo at startup.
void renderBuildInfo(versionLine);

// ---- text that follows the language picker --------------------------------

/**
 * Text set from code is kept as a function of `t`, so switching the language
 * re-renders it along with the static `data-i18n` markup.
 */
const boundText = new Map<HTMLElement, () => string>();

function bind(target: HTMLElement, text: () => string): void {
  boundText.set(target, text);
  target.textContent = text();
}

function clear(target: HTMLElement): void {
  bind(target, () => "");
}

/** Re-renders that are not plain text: lists built from data. */
const rerenders: Array<() => void> = [];

function rerenderAll(): void {
  for (const [target, text] of boundText) target.textContent = text();
  for (const render of rerenders) render();
}

// ---- state ----------------------------------------------------------------

type AccountFailureReason = "no-tab" | "not-signed-in" | "expired" | "unavailable";

type VerifiedAccount = {
  ok: true;
  token: string;
  membershipNumber: string;
  playerName: string | null;
};

type AccountResult = VerifiedAccount | { ok: false; reason: AccountFailureReason };

const ACCOUNT_FAILURE_KEYS = {
  "no-tab": "noTab",
  "not-signed-in": "notSignedIn",
  expired: "sessionExpired",
  unavailable: "accountUnavailable",
} as const;

type Mode = "token" | "history" | "local";

/**
 * What the player chose, frozen at the click. The token is included only for
 * the token mode with the acknowledgement ticked in that dialog, and the
 * permission object is the one the player granted, so a send rechecks exactly
 * that grant.
 */
interface RunIntent {
  mode: Mode;
  includeToken: boolean;
  permission: UploadPermissionRequest | null;
  /** The account shown when the player clicked, or null when none was. */
  expectedAccount: string | null;
  /** Continue the saved copy shown (resume or update), or start fresh. */
  action: "new" | "resume";
  /** A run resumed after a stop never sends on its own: it waits for a click. */
  holdBeforeSend: boolean;
}

/** One finished download and what became of its upload. Cleared on reset. */
interface RunResult {
  membershipNumber: string;
  /** Kept in memory only, for the leak guard and an opted-in upload. */
  token: string;
  files: ReadonlyMap<string, string>;
  generatedAt: string;
  /** The exact sealed bytes of the first upload attempt; a retry posts these. */
  envelope: Uint8Array | null;
}

type Screen = "pick" | "run" | "done";

let screen: Screen = "pick";
let running = false;
let database: Awaited<ReturnType<typeof createIndexedDBStore>> | null = null;
let displayedAccount: string | null = null;
/** Display name from the same profile lookup; the number remains the key. */
let displayedPlayerName: string | null = null;
let displayedSaved: SavedRunSummary | null = null;
let refreshOnIdle = false;
/** Set while the run screen waits for a Bandai sign-in before it can go on. */
let pendingIntent: RunIntent | null = null;
let currentIntent: RunIntent | null = null;
let runResult: RunResult | null = null;
let lastResult: DownloadResult | null = null;
let downloadController: AbortController | null = null;
let runStartedAt = 0;
/** Index of the first event this run actually requests (earlier ones were
 * already saved when resuming), so the time estimate ignores skipped events. */
let baseIndex: number | null = null;
/** No pinned upload key means no upload code path runs. */
const uploadEnabled = isUploadEnabled(UPLOAD_KEYS);
// Without a key the archive is the only thing the page can do: make it a real
// button under the note instead of a link in a sentence.
if (!uploadEnabled) {
  localButton.className = "b bo";
  noKey.append(localButton);
  localLine.hidden = true;
  for (const cta of [ctaHistory, ctaToken]) cta.setAttribute("aria-describedby", "send-unavailable");
}
const uploadHost = new URL(UPLOAD_ORIGIN).host;
const CIPHER_META = "ECDH P-256 · AES-256-GCM";

function isFirefox(): boolean {
  return Boolean(extensionApi().runtime.getManifest().browser_specific_settings?.gecko);
}

// ---- screens --------------------------------------------------------------

function showScreen(next: Screen): void {
  screen = next;
  pickScreen.hidden = next !== "pick";
  runScreen.hidden = next !== "run";
  doneScreen.hidden = next !== "done";
}

/** Drops everything a run held: intent, token reference, sealed bytes, files. */
function clearRunState(): void {
  pendingIntent = null;
  currentIntent = null;
  runResult = null;
  lastResult = null;
  ackBox.checked = false;
}

function showPickStatus(text: (() => string) | null, tone: "ok" | "warn" = "ok"): void {
  pickStatus.hidden = text === null;
  pickStatus.classList.toggle("ok", tone === "ok");
  pickStatus.classList.toggle("warn", tone === "warn");
  if (text) bind(pickStatus, text);
  else clear(pickStatus);
}

function backToPick(status: (() => string) | null = null, tone: "ok" | "warn" = "ok"): void {
  stopAutoRetry();
  clearRunState();
  showScreen("pick");
  showPickStatus(status, tone);
  document.title = t("appTitle");
  renderPickActions();
}

/** Back to start from the run or done screen, with the saved copy re-read. */
async function leaveRun(): Promise<void> {
  if (displayedAccount) renderSaved(await loadSaved(displayedAccount));
  backToPick();
}

function renderAccount(): void {
  accountChip.hidden = displayedAccount === null;
  const member = displayedPlayerName ?? displayedAccount ?? "";
  bind(accountText, () => (displayedAccount ? t("signedInAs", { member }) : ""));
}

function renderSaved(saved: SavedRunSummary | null): void {
  displayedSaved = saved;
  savedSection.hidden = saved === null;
  if (!saved) {
    clear(savedInfo);
  } else {
    const day = eventDate(saved.manifest.generatedAt);
    bind(savedInfo, () => {
      const date = day ? formatDay(day) : "";
      return saved.complete
        ? t("savedComplete", { date, events: saved.events })
        : t("savedIncomplete", { date, done: saved.eventsComplete, total: saved.events });
    });
  }
  renderPickActions();
}

/** `YYYY-MM-DD` in the page's language ("Dec 2, 2026", "2026年12月2日"). */
function formatDay(day: string): string {
  const parsed = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return day;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}

/** The go label depends on the saved copy: fresh, resume or update. */
function goLabel(): string {
  if (!displayedSaved) return t("goNew");
  return t(displayedSaved.complete ? "goUpdate" : "goResume");
}

function renderPickActions(): void {
  ctaHistory.disabled = running || !uploadEnabled;
  ctaToken.disabled = running || !uploadEnabled;
  noKey.hidden = uploadEnabled;
  localButton.disabled = running;
  savedZipButton.disabled = running;
  deleteSavedButton.disabled = running;
  bind(goTokenButton, goLabel);
  bind(goHistoryButton, goLabel);
  goTokenButton.disabled = !ackBox.checked;
}

function showBanner(text: () => string): void {
  banner.hidden = false;
  bind(banner, text);
}

/**
 * Storage is optional: downloads still work in memory, but a stopped run
 * cannot be resumed. Keep that warning visible.
 */
function showStorageWarning(): void {
  if (!database) showBanner(() => t("storageUnavailable"));
}

// ---- account --------------------------------------------------------------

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
  return { ok: false, reason: account.reason === "expired" ? "expired" : "unavailable" };
}

async function loadSaved(membershipNumber: string): Promise<SavedRunSummary | null> {
  if (!database) return null;
  try {
    return summarizeSavedRun(await database.forAccount(membershipNumber).loadAll());
  } catch {
    return null;
  }
}

/** Shows a verified account and its saved copy on the pick screen. */
async function displayAccount(account: VerifiedAccount): Promise<void> {
  const saved = await loadSaved(account.membershipNumber);
  displayedAccount = account.membershipNumber;
  displayedPlayerName = account.playerName;
  renderAccount();
  renderSaved(saved);
}

// ---- steps ----------------------------------------------------------------

type StepState = "" | "active" | "done" | "failed";

function setStep(step: HTMLLIElement, state: StepState, meta?: () => string): void {
  if (state) step.dataset.state = state;
  else delete step.dataset.state;
  const metaNode = step.querySelector<HTMLElement>(".meta");
  if (metaNode) {
    if (meta) bind(metaNode, meta);
    else clear(metaNode);
  }
}

/**
 * The bar is always determinate. It never uses the animated indeterminate
 * state, which would suggest progress before any event is being processed.
 */
function setProgress(value: number, max: number): void {
  progressBar.max = max;
  progressBar.value = value;
}

function resetRunView(intent: RunIntent, update: boolean): void {
  bind(runTitle, () => t(update ? "runTitleUpdate" : "runTitle"));
  const fetchLabel = stepFetch.querySelector<HTMLElement>(".label");
  if (fetchLabel) bind(fetchLabel, () => t(update ? "stepFetchNew" : "stepFetch"));
  const upload = intent.mode !== "local";
  stepEncrypt.hidden = !upload;
  stepSend.hidden = !upload;
  for (const step of [stepSignIn, stepFetch, stepEncrypt, stepSend]) setStep(step, "");
  setProgress(0, 1);
  clear(statusLine);
  clear(eventDetail);
  clear(eta);
  clear(failures);
  baseIndex = null;
  setupSection.hidden = true;
  setupWaiting.hidden = true;
  failureDetails.hidden = true;
  hideHalt();
  stopButton.hidden = false;
  stopButton.disabled = false;
}

// ---- halt panel: every stop before or after sending ------------------------

type HaltButton = "resumeFailed" | "sendNow" | "retrySend" | "allowSend" | "sendAnyway" | "save";

const HALT_BUTTONS: Record<HaltButton, HTMLButtonElement> = {
  resumeFailed: resumeFailedButton,
  sendNow: sendNowButton,
  retrySend: retrySendButton,
  allowSend: allowSendButton,
  sendAnyway: sendAnywayButton,
  save: haltSaveButton,
};

function hideHalt(): void {
  halt.hidden = true;
}

function showHalt(
  tone: "warn" | "alert" | "ready",
  title: () => string,
  message: () => string,
  buttons: HaltButton[],
  note: (() => string) | null = null,
): void {
  halt.className = `panel ${tone}`;
  bind(haltTitle, title);
  bind(haltMessage, message);
  haltNote.hidden = note === null;
  if (note) bind(haltNote, note);
  else clear(haltNote);
  for (const [name, button] of Object.entries(HALT_BUTTONS) as [HaltButton, HTMLButtonElement][]) {
    button.hidden = !buttons.includes(name);
    button.disabled = false;
  }
  haltBackButton.disabled = false;
  halt.hidden = false;
  stopButton.hidden = true;
  clear(eta);
  // The failed-requests list next to the panel carries the count.
  clear(failures);
  const first = buttons[0] ? HALT_BUTTONS[buttons[0]] : haltBackButton;
  first.focus();
}

function setHaltBusy(busy: boolean): void {
  for (const button of Object.values(HALT_BUTTONS)) button.disabled = busy;
  haltBackButton.disabled = busy;
}

// ---- dialogs --------------------------------------------------------------

function openTokenDialog(): void {
  if (running || !uploadEnabled) return;
  if (historyDialog.open) historyDialog.close();
  ackBox.checked = false;
  tokenDialogError.hidden = true;
  renderPickActions();
  tokenDialog.showModal();
}

function openHistoryDialog(): void {
  if (running || !uploadEnabled) return;
  historyDialogError.hidden = true;
  renderPickActions();
  historyDialog.showModal();
}

for (const dialog of [tokenDialog, historyDialog, deleteDialog]) {
  for (const closer of Array.from(dialog.querySelectorAll<HTMLElement>("[data-close]"))) {
    closer.addEventListener("click", () => dialog.close());
  }
  // A click on the backdrop lands on the dialog element itself.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
// The acknowledgement holds for one decision only.
tokenDialog.addEventListener("close", () => {
  ackBox.checked = false;
  goTokenButton.disabled = true;
});

function intentFor(mode: Mode, permission: UploadPermissionRequest | null): RunIntent {
  return {
    mode,
    includeToken: mode === "token" && ackBox.checked,
    permission,
    expectedAccount: displayedAccount,
    action: displayedSaved ? "resume" : "new",
    holdBeforeSend: false,
  };
}

/**
 * The go button of a send dialog. The permission request is the first call in
 * this click handler: Firefox drops the user gesture at the first await, so it
 * is made synchronously and only then awaited. A denial keeps the dialog open
 * and starts nothing.
 */
function beginUpload(mode: "token" | "history"): void {
  if (running || !uploadEnabled) return;
  if (mode === "token" && !ackBox.checked) return;
  const permission = uploadPermissionRequest(UPLOAD_ORIGIN, isFirefox(), mode === "token");
  const request = extensionApi().permissions.request(permission);
  const dialog = mode === "token" ? tokenDialog : historyDialog;
  const error = mode === "token" ? tokenDialogError : historyDialogError;
  const intent = intentFor(mode, permission);
  void (async () => {
    const granted = await request.catch(() => false);
    if (!granted) {
      bind(error, () => t("uploadPermissionDenied"));
      error.hidden = false;
      return;
    }
    dialog.close();
    void startRun(intent);
  })();
}

// ---- running a download ---------------------------------------------------

function handleProgress(progress: DownloadProgress): void {
  if (progress.phase === "lists") {
    setProgress(0, 1);
    bind(statusLine, () => listStatus(progress.page, progress.totalPages, t));
    return;
  }

  if (progress.phase === "events") {
    // Count finished events, plus the finished steps of the current one.
    const stepsDone = { detail: 0, history: 1, standing: 2, deck: 3 }[progress.step];
    setProgress(progress.index - 1 + stepsDone / 4, progress.total);
    bind(statusLine, () => eventStatusLine(progress, t));
    bind(eventDetail, () => eventDetailLine(progress));
    setStep(stepFetch, "active", () => `${progress.index} / ${progress.total}`);
    document.title = t("titleProgress", {
      progress: progressTitle(progress.index, progress.total),
    });
    if (baseIndex === null) baseIndex = progress.index;
    const elapsed = Date.now() - runStartedAt;
    const done = progress.index - baseIndex;
    const total = progress.total - baseIndex;
    bind(eta, () => etaText(elapsed, done, total, t, locale) ?? "");
    return;
  }

  clear(eta);
  clear(eventDetail);
  renderFailureCount(progress.failures);
}

function renderFailureCount(count: number): void {
  bind(failures, () => (count > 0 ? t("failuresCount", { count }) : ""));
}

/** The run's own date names the archive; fall back to now if it is unreadable. */
function runTime(generatedAt: string): number {
  const parsed = Date.parse(generatedAt);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

/**
 * The account rule for starting (or automatically continuing) a run: a run
 * never acts on an account other than the one the player clicked for, and
 * never clears a saved copy the player has not seen. Returns false after
 * sending the player back to the pick screen.
 */
function accountAllowsRun(
  intent: RunIntent,
  membershipNumber: string,
  saved: SavedRunSummary | null,
): boolean {
  if (intent.expectedAccount !== null) {
    if (intent.expectedAccount !== membershipNumber) {
      backToPick(() => t("accountChanged"), "warn");
      return false;
    }
    if (intent.action === "resume" && !saved) {
      backToPick(() => t("accountChanged"), "warn");
      return false;
    }
    return true;
  }
  // Nothing was shown at the click: go on only if there is nothing to show.
  if (saved !== null || intent.action !== "new") {
    backToPick();
    return false;
  }
  return true;
}

function showSignInNeeded(reason: AccountFailureReason): void {
  setupSection.hidden = false;
  bind(setupMessage, () => t(ACCOUNT_FAILURE_KEYS[reason]));
  setStep(stepSignIn, "active", () => t("stepWaiting"));
  document.title = t("appTitle");
}

/** Enters the run screen and starts as soon as the account checks out. */
async function startRun(intent: RunIntent): Promise<void> {
  if (running) return;
  stopAutoRetry();
  runResult = null;
  lastResult = null;
  currentIntent = intent;
  showScreen("run");
  showPickStatus(null);
  resetRunView(intent, displayedSaved?.complete === true && intent.action === "resume");
  setStep(stepSignIn, "active");
  await continueRun(intent);
}

/**
 * Checks the session and, when the account rule allows, downloads. Without a
 * session the run screen shows the sign-in panel and keeps the intent; a later
 * successful check (Try again, the poll, page focus) comes back here.
 */
async function continueRun(intent: RunIntent, known?: VerifiedAccount): Promise<void> {
  if (running || currentIntent !== intent) return;
  running = true;
  renderPickActions();
  try {
    const account = known ?? (await acquireAccount());
    if (currentIntent !== intent) return;
    if (!account.ok) {
      pendingIntent = intent;
      showSignInNeeded(account.reason);
      return;
    }
    pendingIntent = null;
    stopAutoRetry();

    const saved = await loadSaved(account.membershipNumber);
    if (!accountAllowsRun(intent, account.membershipNumber, saved)) {
      await displayAccount(account);
      return;
    }
    displayedAccount = account.membershipNumber;
    displayedPlayerName = account.playerName;
    renderAccount();
    setupSection.hidden = true;
    hideHalt();
    failureDetails.hidden = true;
    setStep(stepSignIn, "done");
    await download(intent, account, saved);
  } catch (error) {
    showRunError(error);
  } finally {
    running = false;
    downloadController = null;
    renderPickActions();
    if (refreshOnIdle) void refreshAccountView();
  }
}

async function download(
  intent: RunIntent,
  account: VerifiedAccount,
  saved: SavedRunSummary | null,
): Promise<void> {
  const { token, membershipNumber } = account;
  const store = database?.forAccount(membershipNumber) ?? null;
  const resuming = intent.action === "resume" ? saved : null;
  if (!resuming) await store?.clear();
  runStartedAt = Date.now();
  setStep(stepFetch, "active");

  const controller = new AbortController();
  downloadController = controller;
  stopButton.hidden = false;
  stopButton.disabled = false;

  const storage = createPersistentStorage(store, resuming?.files, token);
  const result = await downloadHistory({
    fetch: (request) =>
      fetch(request, { redirect: "error", credentials: "omit", cache: "no-store" }),
    storage,
    authToken: token,
    membershipNumber,
    onProgressEvent: handleProgress,
    signal: controller.signal,
    ...(resuming ? { resumeFrom: resuming.manifest } : {}),
  });
  downloadController = null;
  stopButton.hidden = true;
  await afterDownload(intent, result, storage.files, account);
}

function errorText(error: unknown): string {
  if (error instanceof ExportBlockedError) return t("exportBlocked");
  if (error instanceof BandaiRequestError && error.auth) return t("sessionExpired");
  return error instanceof Error
    ? t("errorDetail", { message: error.message })
    : t("unexpectedError");
}

function showRunError(error: unknown): void {
  setStep(stepFetch, "failed", () => t("stepFailed"));
  showHalt("alert", () => t("errorTitle"), () => errorText(error), runResult ? ["save"] : []);
}

async function afterDownload(
  intent: RunIntent,
  result: DownloadResult,
  files: ReadonlyMap<string, string>,
  account: VerifiedAccount,
): Promise<void> {
  lastResult = result;
  const counts = result.manifest.counts;
  renderFailureCount(counts.failures);
  setProgress(counts.events, Math.max(counts.events, 1));
  document.title = result.complete ? t("titleDone") : t("titleIncomplete");
  displayedSaved = await loadSaved(account.membershipNumber);

  if (result.fatalError instanceof DownloadCancelledError) {
    renderSaved(displayedSaved);
    backToPick(() => t("statusStopped"));
    return;
  }

  runResult = {
    membershipNumber: account.membershipNumber,
    token: account.token,
    files,
    generatedAt: result.manifest.generatedAt,
    envelope: null,
  };
  renderFailures(result.manifest.failures);

  // A download that did not finish cleanly is never sent on its own.
  if (result.fatalError) {
    setStep(stepFetch, "failed", () => t("stepFailed"));
    const fatal = result.fatalError;
    if (fatal instanceof BandaiRequestError && fatal.auth) {
      // Signing in again resumes this account's copy; sending then waits for a click.
      const resumed: RunIntent = {
        ...intent,
        expectedAccount: account.membershipNumber,
        action: "resume",
        holdBeforeSend: true,
      };
      currentIntent = resumed;
      pendingIntent = resumed;
      showSignInNeeded("expired");
    }
    showHalt("alert", () => t("errorTitle"), () => errorText(fatal), ["save"]);
    return;
  }

  setStep(stepFetch, "done", () => `${counts.events} / ${counts.events}`);
  if (intent.mode === "local") {
    showDone("local", null);
    return;
  }
  if (!result.complete) {
    const count = counts.failures;
    showHalt(
      "warn",
      () => t("incompleteTitle"),
      () => t("bannerIncomplete", { count }),
      database ? ["resumeFailed", "sendAnyway", "save"] : ["sendAnyway", "save"],
    );
    halt.after(failureDetails);
    return;
  }
  if (intent.holdBeforeSend) {
    showHalt(
      "ready",
      () => t("readyTitle"),
      () => t("readyDesc"),
      ["sendNow", "save"],
      () => t(intent.includeToken ? "readyWithToken" : "readyWithoutToken"),
    );
    return;
  }
  await send(intent);
}

// ---- sending --------------------------------------------------------------

const RETRYABLE = new Set<UploadOutcome["kind"]>([
  "network",
  "rate-limited",
  "unavailable",
  "failed",
]);

const UPLOAD_OUTCOME_KEYS = {
  "not-configured": "uploadFailed",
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

/**
 * Seals and posts the run's files. A run holds at most one envelope: once an
 * attempt has sealed one, every later attempt posts those exact bytes, so
 * side-6 can recognise a repeat. The grant, Firefox data grants included, is
 * rechecked right before anything is posted.
 */
async function send(intent: RunIntent): Promise<void> {
  const run = runResult;
  if (!run || !uploadEnabled || !intent.permission || intent.mode === "local") return;
  if (currentIntent !== intent) return;
  const api = extensionApi();
  const permission = intent.permission;
  const containsPermission = () => uploadPermissionsGranted(api.permissions, permission);
  hideHalt();
  failureDetails.hidden = true;
  running = true;
  renderPickActions();
  stopButton.hidden = true;
  setStep(stepEncrypt, run.envelope ? "done" : "active", () => CIPHER_META);
  setStep(stepSend, run.envelope ? "active" : "", () => uploadHost);

  let outcome: UploadOutcome;
  try {
    if (run.envelope) {
      outcome = await postEnvelope(run.envelope, {
        origin: UPLOAD_ORIGIN,
        fetchImpl: (input, init) => fetch(input, init),
        containsPermission,
      });
    } else {
      outcome = await sendUpload(
        async () => ({
          files: run.files,
          token: run.token,
          membershipNumber: run.membershipNumber,
          nowMs: runTime(run.generatedAt),
          includeToken: intent.includeToken,
        }),
        {
          origin: UPLOAD_ORIGIN,
          keys: UPLOAD_KEYS,
          fetchImpl: (input, init) => fetch(input, init),
          // Already granted by the click that started this attempt.
          requestPermission: () => Promise.resolve(true),
          containsPermission,
          sealImpl: async (zip, recipient) => {
            const envelope = await seal(zip, recipient);
            run.envelope = envelope;
            setStep(stepEncrypt, "done", () => CIPHER_META);
            setStep(stepSend, "active", () => uploadHost);
            return envelope;
          },
        },
      );
    }
  } catch {
    outcome = { kind: "failed" };
  } finally {
    running = false;
    renderPickActions();
  }
  // The account changed or the player left while the request was in flight.
  if (currentIntent !== intent || runResult !== run) return;
  showSendOutcome(outcome, run);
}

function showSendOutcome(outcome: UploadOutcome, run: RunResult): void {
  if (outcome.kind === "sent") {
    setStep(stepSend, "done", () => uploadHost);
    showDone(currentIntent?.mode ?? "history", outcome.receiptId);
    return;
  }
  setStep(run.envelope ? stepSend : stepEncrypt, "failed", () => t("stepFailed"));
  const values = "receiptId" in outcome ? { receipt: outcome.receiptId } : undefined;
  const buttons: HaltButton[] = [];
  if (outcome.kind === "permission-denied") buttons.push("allowSend");
  else if (run.envelope && RETRYABLE.has(outcome.kind)) buttons.push("retrySend");
  buttons.push("save");
  showHalt(
    "alert",
    () => t("sendFailedTitle"),
    () => t(UPLOAD_OUTCOME_KEYS[outcome.kind], values),
    buttons,
  );
}

/**
 * Send now, Send anyway, Try sending again and Allow and send: each is a fresh
 * click, so the run's own grant is requested first, synchronously.
 */
function sendFromClick(): void {
  const intent = currentIntent;
  const run = runResult;
  if (running || !intent?.permission || !run || !uploadEnabled) return;
  const request = extensionApi().permissions.request(intent.permission);
  setHaltBusy(true);
  void (async () => {
    const granted = await request.catch(() => false);
    setHaltBusy(false);
    if (currentIntent !== intent || runResult !== run) return;
    if (!granted) {
      showSendOutcome({ kind: "permission-denied" }, run);
      return;
    }
    await send(intent);
  })();
}

// ---- done -----------------------------------------------------------------

function showDone(mode: Mode, receipt: string | null): void {
  const sent = receipt !== null;
  showScreen("done");
  bind(doneTitle, () => t(sent ? "doneSent" : "doneLocal"));
  doneMessage.hidden = mode === "local";
  bind(doneMessage, () =>
    mode === "token" ? t("doneToken") : mode === "history" ? t("doneHistory") : "",
  );
  receiptLine.hidden = !sent;
  receiptValue.textContent = receipt ?? "";
  openSide6.hidden = !sent;
  doneStatus.hidden = true;

  const result = lastResult;
  const count = result?.manifest.counts.failures ?? 0;
  doneBanner.hidden = !(result && !result.complete && count > 0);
  bind(doneBanner, () => t("bannerIncomplete", { count }));
  summarySection.after(failureDetails);
  renderFailures(result?.manifest.failures ?? []);
  showSummary(runResult?.files ?? null);
  document.title = result?.complete === false ? t("titleIncomplete") : t("titleDone");
  doneTitle.tabIndex = -1;
  doneTitle.focus();
}

let summaryFiles: ReadonlyMap<string, string> | null = null;

/** Brief report of what was downloaded; never blocks the download itself. */
function showSummary(files: ReadonlyMap<string, string> | null): void {
  summaryFiles = files;
  renderSummary();
}

function renderSummary(): void {
  summarySection.hidden = true;
  summaryList.replaceChildren();
  if (!summaryFiles) return;
  try {
    const summary = summarizeHistory(summaryFiles);
    if (!summary) return;
    const view = summaryView(summary, t, locale);
    summaryList.replaceChildren(
      ...view.stats.map((stat) => {
        const group = document.createElement("div");
        if (stat.wide) group.className = "wide-stat";
        const label = document.createElement("dt");
        label.textContent = stat.label;
        const value = document.createElement("dd");
        value.className = "value";
        value.textContent = stat.value;
        group.append(label, value);
        if (stat.sub) {
          const sub = document.createElement("dd");
          sub.textContent = stat.sub;
          group.append(sub);
        }
        return group;
      }),
    );
    summaryExtra.hidden = view.notes.length === 0;
    summaryExtra.textContent = view.notes.join(" ");
    summarySection.hidden = false;
  } catch {
    summarySection.hidden = true;
  }
}
rerenders.push(renderSummary);

const MAX_LISTED_FAILURES = 20;
let listedFailures: DownloadResult["manifest"]["failures"] = [];

/** Which request failed, without response bodies or anything credential-like. */
function renderFailures(entries: DownloadResult["manifest"]["failures"]): void {
  listedFailures = entries;
  renderFailureList();
}

function renderFailureList(): void {
  const labels = {
    lists: t("stepList"),
    detail: t("stepDetail"),
    history: t("stepHistory"),
    standing: t("stepStanding"),
    deck: t("stepDeck"),
  } as const;
  const rows = listedFailures.slice(0, MAX_LISTED_FAILURES).map((failure) => {
    const item = document.createElement("li");
    const where = failure.eventID ?? failure.gameTitleID ?? "";
    item.textContent = [labels[failure.scope], where, failure.message]
      .filter((part) => part !== "")
      .join(" · ");
    return item;
  });
  failureList.replaceChildren(...rows);
  failureDetails.hidden = rows.length === 0;
  const hiddenCount = Math.max(0, listedFailures.length - MAX_LISTED_FAILURES);
  failureMore.hidden = hiddenCount === 0;
  failureMore.textContent = hiddenCount > 0 ? t("failureMore", { count: hiddenCount }) : "";
}
rerenders.push(renderFailureList);

// ---- archive to disk ------------------------------------------------------

/**
 * Downloads a zip right away. The disk copy never holds the token, but the
 * leak guard still runs with it whenever the run's token is at hand.
 */
function downloadZip(
  files: ReadonlyMap<string, string>,
  token: string | null,
  membershipNumber: string,
  generatedAt: string,
): boolean {
  const at = runTime(generatedAt);
  let bytes: Uint8Array;
  try {
    bytes = buildHistoryZip(files, token, membershipNumber, at, { includeToken: false });
  } catch (error) {
    if (error instanceof ExportBlockedError) return false;
    throw error;
  }
  const url = URL.createObjectURL(
    new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = zipFileName(membershipNumber, at);
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Saves the current run's files from the run or done screen. */
function saveRunToDisk(report: HTMLElement): void {
  const run = runResult;
  if (!run) return;
  const ok = downloadZip(run.files, run.token, run.membershipNumber, run.generatedAt);
  report.hidden = false;
  bind(report, () => t(ok ? "savedZipReady" : "exportBlocked"));
}

/**
 * Saves the displayed account's saved copy from the pick screen. The files
 * live in IndexedDB, so no Bandai session is needed and no token is read.
 */
async function exportSaved(): Promise<void> {
  if (running || !database || !displayedAccount) return;
  const membershipNumber = displayedAccount;
  running = true;
  renderPickActions();
  try {
    const files = await database.forAccount(membershipNumber).loadAll();
    const saved = summarizeSavedRun(files);
    if (!saved) {
      renderSaved(null);
      return;
    }
    const ok = downloadZip(files, null, membershipNumber, saved.manifest.generatedAt);
    showPickStatus(() => t(ok ? "savedZipReady" : "exportBlocked"), ok ? "ok" : "warn");
  } catch (error) {
    showPickStatus(() => errorText(error), "warn");
  } finally {
    running = false;
    renderPickActions();
  }
}

/**
 * Deletes only the saved copy shown for the displayed account. It is local
 * data, so no live Bandai session is needed; starting a run re-verifies.
 */
async function deleteSaved(): Promise<void> {
  if (running || !database || !displayedAccount) return;
  const membershipNumber = displayedAccount;
  running = true;
  renderPickActions();
  try {
    await database.forAccount(membershipNumber).clear();
    renderSaved(null);
    showPickStatus(() => t("savedDeleted"));
  } catch (error) {
    showPickStatus(() => errorText(error), "warn");
  } finally {
    running = false;
    renderPickActions();
  }
}

// ---- sign-in polling ------------------------------------------------------

/**
 * The site opens in a background tab, so the player signs in there while this
 * page keeps the foreground. Check immediately (the browser likely keeps the
 * session), again when the new tab finishes loading, then poll until it
 * appears. Failures stay silent because the sign-in panel already explains
 * them, and **Try again** remains as the manual fallback.
 */
const AUTO_RETRY_INTERVAL_MS = 250;
const AUTO_RETRY_TIMEOUT_MS = 5 * 60_000;

let autoRetryTimer: ReturnType<typeof setInterval> | null = null;
let autoRetryBusy = false;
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
  setupWaiting.hidden = true;
  if (autoRetryTimer === null) return;
  clearInterval(autoRetryTimer);
  autoRetryTimer = null;
}

/** One silent check; a passed one continues the waiting run (the account rule applies). */
function runAutoRetryCheck(): void {
  if (!pendingIntent) {
    stopAutoRetry();
    return;
  }
  if (running || autoRetryBusy) return;
  autoRetryBusy = true;
  void (async () => {
    try {
      const account = await acquireAccount().catch(() => null);
      const intent = pendingIntent;
      if (!account?.ok || !intent) return;
      await continueRun(intent, account);
    } finally {
      autoRetryBusy = false;
    }
  })();
}

function startAutoRetry(): void {
  stopAutoRetry();
  setupWaiting.hidden = false;
  const deadline = Date.now() + AUTO_RETRY_TIMEOUT_MS;
  autoRetryTimer = setInterval(() => {
    if (!pendingIntent || Date.now() > deadline) {
      stopAutoRetry();
      return;
    }
    runAutoRetryCheck();
  }, AUTO_RETRY_INTERVAL_MS);
}

// ---- background account check ---------------------------------------------

/**
 * Runs on focus. On the pick screen it shows the verified account and its
 * saved copy. If a different account is verified while the run screen, a halt
 * panel or the done screen is up, every piece of run state is dropped: retry,
 * save and send must never act on another account's run.
 */
async function refreshAccountView(): Promise<void> {
  refreshOnIdle = true;
  if (running || autoRetryBusy) return;
  refreshOnIdle = false;
  try {
    const account = await acquireAccount();
    if (running) return;
    if (pendingIntent) {
      if (account.ok) await continueRun(pendingIntent, account);
      return;
    }
    if (!account.ok) return;
    if (account.membershipNumber === displayedAccount) {
      if (screen === "pick") renderSaved(await loadSaved(account.membershipNumber));
      return;
    }
    const hadAccount = displayedAccount !== null;
    const midRun = screen !== "pick" || runResult !== null;
    await displayAccount(account);
    if (midRun || hadAccount) backToPick(() => t("accountChanged"), "warn");
  } catch {
    // The next focus or click checks again.
  }
}

// ---- language -------------------------------------------------------------

async function changeLanguage(next: Locale): Promise<void> {
  rememberLocale(next);
  const page = await switchLocale(next);
  locale = page.locale;
  t = page.t;
  rerenderAll();
  renderPickActions();
}

// ---- wiring ---------------------------------------------------------------

ctaToken.addEventListener("click", openTokenDialog);
ctaHistory.addEventListener("click", openHistoryDialog);
switchTokenButton.addEventListener("click", openTokenDialog);
ackBox.addEventListener("change", () => {
  goTokenButton.disabled = !ackBox.checked;
  tokenDialogError.hidden = true;
});
goTokenButton.addEventListener("click", () => beginUpload("token"));
goHistoryButton.addEventListener("click", () => beginUpload("history"));
localButton.addEventListener("click", () => {
  if (running) return;
  void startRun(intentFor("local", null));
});

savedZipButton.addEventListener("click", () => void exportSaved());
deleteSavedButton.addEventListener("click", () => {
  if (running || !displayedSaved) return;
  deleteDialog.showModal();
});
confirmDeleteButton.addEventListener("click", () => {
  deleteDialog.close();
  void deleteSaved();
});

stopButton.addEventListener("click", () => {
  if (downloadController) {
    downloadController.abort();
    stopButton.disabled = true;
    bind(statusLine, () => t("statusStopping"));
    return;
  }
  // Still waiting for a sign-in: nothing has started, so just leave.
  if (pendingIntent && !running) void leaveRun();
});

openSiteButton.addEventListener("click", () => {
  // The player is probably signed in already, so pull right away instead of
  // waiting for the first poll; the created tab's first load also re-checks.
  void extensionApi()
    .tabs.create({ url: BANDAI_SITE_URL, active: false })
    .then((tab) => {
      if (tab.id !== undefined) watchAutoRetryTab(tab.id);
    })
    .catch(() => {});
  startAutoRetry();
  runAutoRetryCheck();
});
retryButton.addEventListener("click", () => {
  if (pendingIntent) void continueRun(pendingIntent);
});

resumeFailedButton.addEventListener("click", () => {
  const intent = currentIntent;
  const run = runResult;
  if (running || !intent || !run) return;
  void startRun({
    ...intent,
    expectedAccount: run.membershipNumber,
    action: "resume",
    holdBeforeSend: true,
  });
});
for (const button of [sendNowButton, retrySendButton, allowSendButton, sendAnywayButton]) {
  button.addEventListener("click", sendFromClick);
}
haltSaveButton.addEventListener("click", () => saveRunToDisk(haltNote));
haltBackButton.addEventListener("click", () => {
  if (running) return;
  void leaveRun();
});

doneSaveButton.addEventListener("click", () => saveRunToDisk(doneStatus));
doneBackButton.addEventListener("click", () => void leaveRun());

langSelect.addEventListener("change", () => {
  const next = parseStoredLocale(langSelect.value);
  if (next) void changeLanguage(next);
});

window.addEventListener("focus", () => void refreshAccountView());
window.addEventListener("pagehide", stopAutoRetry);

// ---- start ----------------------------------------------------------------

running = true;
renderPickActions();
void (async () => {
  try {
    const page = await initPageI18n();
    locale = page.locale;
    t = page.t;
    langSelect.value = locale;
    for (const note of Array.from(document.querySelectorAll<HTMLElement>(".deletion-note"))) {
      bind(note, () => t("deletionNote", { contact: UPLOAD_DELETION_CONTACT }));
    }
    renderPickActions();

    let purged = new Set<string>();
    try {
      const store = await createIndexedDBStore();
      purged = await store.purgeExpired(SAVED_RUN_RETENTION_MS);
      database = store;
    } catch {
      showStorageWarning();
    }

    // Opening the page only reports what is available; it never starts a run.
    const account = await acquireAccount();
    if (!account.ok) return;
    await displayAccount(account);
    if (purged.has(account.membershipNumber)) showBanner(() => t("savedExpired"));
  } catch {
    // Without an account the pick screen still works; a run checks again.
  } finally {
    running = false;
    renderPickActions();
    if (refreshOnIdle) void refreshAccountView();
  }
})();
