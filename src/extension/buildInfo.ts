// Build provenance for the version line. The git version (describe, with
// "+dirty" when the tree has modified tracked files), short sha and date are
// written by scripts/build-extension.mjs into build-info.json at build time
// and fetched here at runtime, like the locale catalogs — never inlined into
// the JS.

import { extensionApi } from "./api";

interface BuildInfo {
  gitVersion?: string;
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
 * Fills the version line: `v0.2.0 · 0155a5f · 2026-11-19`, or
 * `v0.2.0+dirty · …` when the build came from a tree with modified tracked
 * files. The version comes from the manifest (what the browser itself shows);
 * if the build info cannot be read, only the version is shown.
 * Language-neutral separators.
 */
export async function renderBuildInfo(target: HTMLElement): Promise<void> {
  const version = extensionApi().runtime.getManifest().version;
  const info = await loadBuildInfo().catch(() => EMPTY_INFO);
  const dirty = info.gitVersion?.endsWith("+dirty") ? "+dirty" : "";
  const parts = [`v${version}${dirty}`];
  if (info.sha) parts.push(info.sha);
  if (info.date) parts.push(info.date);
  target.textContent = parts.join(" · ");
}
