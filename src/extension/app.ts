import {
  BandaiRequestError,
  downloadHistory,
  type DownloadProgress,
  type DownloadResult,
} from "../core";
import { BANDAI_SITE_URL } from "./hosts";
import { createMemoryStorage } from "./memoryStorage";
import {
  etaText,
  eventStatusLine,
  listStatus,
  progressTitle,
} from "./progress";
import {
  listTokenTabs,
  readTokenFromTab,
  selectTokenTab,
  type TokenTab,
} from "./token";
import {
  buildHistoryZip,
  ExportBlockedError,
  zipFileName,
} from "./zip";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing element: ${id}`);
  return found as T;
}

const startButton = element<HTMLButtonElement>("start");
const picker = element<HTMLDivElement>("picker");
const progressBar = element<HTMLProgressElement>("progress");
const statusLine = element<HTMLParagraphElement>("status");
const eta = element<HTMLSpanElement>("eta");
const failures = element<HTMLSpanElement>("failures");
const deckCount = element<HTMLParagraphElement>("deck-count");
const banner = element<HTMLParagraphElement>("banner");
const downloadArea = element<HTMLDivElement>("download");

let blobURL: string | null = null;
let running = false;
let runStartedAt = 0;

function revokeBlobURL(): void {
  if (!blobURL) return;
  URL.revokeObjectURL(blobURL);
  blobURL = null;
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
  statusLine.textContent = "Starting…";
  progressBar.max = 1;
  progressBar.removeAttribute("value");
  document.title = "Bandai TCG+ history";
}

function showError(error: unknown): void {
  if (error instanceof BandaiRequestError && error.auth) {
    statusLine.textContent = "Session expired, sign in again.";
    return;
  }
  statusLine.textContent =
    error instanceof Error ? error.message : "Unexpected error.";
}

function pickTab(tabs: readonly TokenTab[]): Promise<TokenTab> {
  return new Promise((resolve) => {
    const buttons = tabs.map((tab) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = tab.title;
      button.addEventListener("click", () => {
        picker.replaceChildren();
        picker.hidden = true;
        resolve(tab);
      });
      return button;
    });
    picker.replaceChildren(...buttons);
    picker.hidden = false;
    statusLine.textContent = "Choose the Bandai TCG+ tab with your session.";
  });
}

/**
 * Resolves the token for this run. The token lives only in this call chain: it
 * is never stored, logged, or written into an error message.
 */
async function acquireToken(): Promise<string | null> {
  const tabs = await listTokenTabs();
  if (tabs.length === 0) {
    statusLine.textContent = "No Bandai TCG+ tab is open.";
    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.textContent = "Open Bandai TCG+";
    openButton.addEventListener("click", () => {
      window.open(BANDAI_SITE_URL, "_blank", "noopener");
    });
    picker.replaceChildren(openButton);
    picker.hidden = false;
    return null;
  }

  let chosen = selectTokenTab(tabs);
  if (!chosen) {
    chosen = await pickTab(tabs);
  }

  const token = await readTokenFromTab(chosen.tabId);
  if (!token) {
    statusLine.textContent = "Not signed in on Bandai TCG+ — sign in, then try again.";
    return null;
  }
  return token;
}

function handleProgress(progress: DownloadProgress): void {
  if (progress.phase === "lists") {
    progressBar.max = 1;
    progressBar.removeAttribute("value");
    statusLine.textContent = listStatus(progress.page, progress.totalPages);
    return;
  }

  if (progress.phase === "events") {
    progressBar.max = progress.total;
    progressBar.value = progress.index;
    statusLine.textContent = eventStatusLine(progress);
    document.title = progressTitle(progress.index, progress.total);
    const remaining = etaText(
      Date.now() - runStartedAt,
      progress.index,
      progress.total,
    );
    eta.textContent = remaining ?? "";
    return;
  }

  eta.textContent = "";
  failures.textContent = `Failures: ${progress.failures}`;
  if (progress.complete) {
    statusLine.textContent = "Download complete.";
    document.title = "Download complete";
  } else {
    statusLine.textContent = "Download finished with errors.";
    document.title = "Download incomplete";
  }
}

function offerZip(files: ReadonlyMap<string, string>, token: string): void {
  let bytes: Uint8Array;
  try {
    bytes = buildHistoryZip(files, token);
  } catch (error) {
    if (error instanceof ExportBlockedError) {
      statusLine.textContent = error.message;
      return;
    }
    throw error;
  }

  blobURL = URL.createObjectURL(
    new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = blobURL;
  link.download = zipFileName(Date.now());
  link.textContent = "Download zip";
  link.addEventListener("click", () => {
    const url = blobURL;
    if (!url) return;
    setTimeout(() => {
      URL.revokeObjectURL(url);
      if (blobURL === url) blobURL = null;
    }, 10_000);
  });
  downloadArea.replaceChildren(link);
}

function finishRun(
  result: DownloadResult,
  files: ReadonlyMap<string, string>,
  token: string,
): void {
  const counts = result.manifest.counts;
  eta.textContent = "";
  failures.textContent = `Failures: ${counts.failures}`;
  deckCount.textContent = `${counts.decksSaved} decklist${counts.decksSaved === 1 ? "" : "s"} saved`;

  if (result.fatalError instanceof BandaiRequestError && result.fatalError.auth) {
    statusLine.textContent = "Session expired, sign in again.";
  } else if (result.fatalError) {
    statusLine.textContent = result.fatalError.message;
  } else if (result.complete) {
    statusLine.textContent = `Download complete: ${counts.events} events.`;
  } else {
    statusLine.textContent = `Download finished with errors: ${counts.events} events.`;
  }
  document.title = result.complete ? "Download complete" : "Download incomplete";

  if (!result.complete) {
    banner.hidden = false;
    banner.textContent =
      `Incomplete download: ${counts.failures} failed request${counts.failures === 1 ? "" : "s"}. ` +
      "The zip still contains every response that was fetched.";
  }

  offerZip(files, token);
}

async function start(): Promise<void> {
  if (running) return;
  running = true;
  startButton.disabled = true;
  resetForNewRun();
  runStartedAt = Date.now();

  try {
    const token = await acquireToken();
    if (!token) return;

    const storage = createMemoryStorage();
    const result = await downloadHistory({
      fetch: (request) => fetch(request),
      storage,
      authToken: token,
      onProgressEvent: handleProgress,
    });
    finishRun(result, storage.files, token);
  } catch (error) {
    showError(error);
  } finally {
    running = false;
    startButton.disabled = false;
  }
}

startButton.addEventListener("click", () => {
  void start();
});

window.addEventListener("pagehide", revokeBlobURL);
