#!/usr/bin/env node
// Builds the unpacked Chrome and Firefox extensions and their zip artifacts.
//
// The core, popup and app are bundled with esbuild; the per-browser manifest is
// produced by the unit-tested builder in src/extension/manifest.ts. The builder
// is bundled on the fly so this script and the tests share one implementation.

import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { zipSync } from "fflate";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const sourceDir = resolve(root, "src/extension");
const distDir = resolve(root, "dist");
const artifactsDir = resolve(root, "web-artifacts");
const staticFiles = ["popup.html", "app.html", "style.css"];
const staticDirs = ["icons", "_locales"];

async function loadManifestBuilder() {
  const bundled = await build({
    entryPoints: [join(sourceDir, "manifest.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    write: false,
    logLevel: "silent",
  });
  const code = bundled.outputFiles[0].text;
  const dataURL = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  const module = await import(dataURL);
  return module.buildManifest;
}

async function walk(directory, prefix = "") {
  const paths = [];
  const entries = await readdir(join(directory, prefix), { withFileTypes: true });
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      paths.push(...(await walk(directory, path)));
    } else {
      paths.push(path);
    }
  }
  return paths.sort();
}

async function zipDirectory(directory, outFile) {
  const entries = {};
  for (const path of await walk(directory)) {
    entries[path] = new Uint8Array(await readFile(join(directory, path)));
  }
  const zipped = zipSync(entries, { level: 9 });
  await writeFile(outFile, zipped);
  return zipped.length;
}

async function buildBrowser(browser, version, buildManifest) {
  const outDir = join(distDir, browser);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  await build({
    entryPoints: [join(sourceDir, "popup.ts"), join(sourceDir, "app.ts")],
    outdir: outDir,
    bundle: true,
    format: "iife",
    platform: "browser",
    target: browser === "chrome" ? "chrome128" : "firefox128",
    sourcemap: false,
    logLevel: "warning",
  });

  for (const name of staticFiles) {
    await cp(join(sourceDir, name), join(outDir, name));
  }
  for (const name of staticDirs) {
    await cp(join(sourceDir, name), join(outDir, name), { recursive: true });
  }

  const manifest = buildManifest(browser, version);
  await writeFile(
    join(outDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  const zipName = `bandai-tcg-history-${browser}-${version}.zip`;
  const bytes = await zipDirectory(outDir, join(artifactsDir, zipName));
  return { outDir, zipName, bytes };
}

async function main() {
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const buildManifest = await loadManifestBuilder();
  await mkdir(artifactsDir, { recursive: true });

  for (const browser of ["chrome", "firefox"]) {
    const result = await buildBrowser(browser, pkg.version, buildManifest);
    console.log(
      `${browser}: ${result.outDir} → web-artifacts/${result.zipName} (${result.bytes} bytes)`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
