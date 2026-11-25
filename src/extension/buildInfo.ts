// Reads the packaged Git commit and working tree status for the version line.

import { extensionApi } from "./api";

interface BuildInfo {
  dirty?: boolean;
  sha?: string;
  date?: string;
}

const EMPTY_INFO: BuildInfo = {};

/** Reads the packaged build-info.json; missing fields are simply left out. */
async function loadBuildInfo(): Promise<BuildInfo> {
  const response = await fetch(new URL("./build-info.json", import.meta.url));
  if (!response.ok) throw new Error(`build-info.json: HTTP ${response.status}`);
  return (await response.json()) as BuildInfo;
}

/**
 * Fills the version line: `v0.2.0 · 0155a5f12345 · 2026-11-19`, or
 * `v0.2.0 · 0155a5f12345+dirty · …` when the build came from a tree with modified tracked
 * files. The version comes from the manifest (what the browser itself shows);
 * if the build info cannot be read, only the version is shown.
 * Language-neutral separators.
 */
export async function renderBuildInfo(target: HTMLElement): Promise<void> {
  const version = extensionApi().runtime.getManifest().version;
  const info = await loadBuildInfo().catch(() => EMPTY_INFO);
  const dirty = info.dirty ? "+dirty" : "";
  const parts = [`v${version}`];
  if (info.sha) parts.push(`${info.sha.slice(0, 12)}${dirty}`);
  if (info.date) parts.push(info.date);
  target.textContent = parts.join(" · ");
}
