#!/usr/bin/env node
// Builds the unpacked browser extensions and their zip artifacts.
//
// Every first-party TypeScript module is emitted by tsc as its own readable
// .js file (one dist file per source file, comments kept); the build then
// rewrites import specifiers to the exact dist file names and redirects the
// two third-party libraries to their esbuild bundles under vendor/. The
// per-browser manifest is produced by
// the unit-tested builder in src/extension/manifest.ts, bundled on the fly so
// this script and the tests share one implementation.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { build } from "esbuild";
import { zipSync } from "fflate";
import ts from "typescript";

// ZIP entry timestamps are written in local time. Pin the timezone so the
// same commit produces byte-identical archives on every machine, and pair it
// with the fixed entry mtime below so SHA-256 checksums are stable.
process.env.TZ = "UTC";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const srcDir = resolve(root, "src");
const sourceDir = resolve(root, "src/extension");
const distDir = resolve(root, "dist");
const artifactsDir = resolve(root, "web-artifacts");
const browserTargets = {
  chrome: "chrome128",
  firefox: "firefox142",
  edge: "edge128",
  opera: "chrome128",
  safari: "safari17.4",
};
const staticFiles = [
  "app.html",
  "style.css",
  "icons/icon-128.png",
  "fonts/ibm-plex-sans.woff2",
  "fonts/dm-mono-400.woff2",
  "fonts/dm-mono-500.woff2",
  "fonts/OFL-IBMPlexSans.txt",
  "fonts/OFL-DMMono.txt",
  ...["en", "es", "ja", "ms", "pt_BR", "zh_CN", "zh_TW"].map((locale) => `_locales/${locale}/messages.json`),
  ...["en", "es", "ja", "ms", "pt-BR", "zh-CN", "zh-TW"].map(
    (locale) => `i18n/locales/${locale}.json`,
  ),
];
const entries = [join(sourceDir, "background.ts"), join(sourceDir, "app.ts")];

/** npm packages the browser build vendors under vendor/. */
const thirdParty = new Set(["openapi-fetch", "fflate"]);

const runFile = promisify(execFile);

/** Reads HEAD once so all browser artifacts describe the same checkout. */
async function buildProvenance() {
  const git = (args) =>
    runFile("git", args, { cwd: root }).then(({ stdout }) => stdout.trim());

  try {
    if (await git(["rev-parse", "--show-prefix"])) {
      throw new Error("the extension must be built from its own Git checkout");
    }
    const sha = await git(["rev-parse", "--verify", "HEAD^{commit}"]);
    const [date, epoch, trackedChanges] = await Promise.all([
      git(["show", "-s", "--format=%cs", sha]),
      git(["show", "-s", "--format=%ct", sha]),
      git(["status", "--porcelain", "--untracked-files=no"]),
    ]);
    return { sha, date, epoch: Number(epoch), dirty: trackedChanges.length > 0 };
  } catch (error) {
    throw new Error(`Cannot stamp extension build with a Git commit: ${error.message}`);
  }
}

// --- first-party module discovery -----------------------------------------
// Walks the value imports of the entry modules so exactly the reachable source
// files are emitted — without build-only files (manifest.ts), test-only files
// (memoryStorage.ts) or generated declarations. Type-only imports are erased
// by tsc and skipped.

const importFromRe = /(import|export)(\s+type\b)?[^;]*?\bfrom\s*(["'])([^"']+)\3/g;
const sideEffectRe = /(^|[;\n])\s*import\s*(["'])([^"']+)\2/g;

/** Candidates for a "./name" specifier, mirroring TypeScript resolution. */
function firstModuleFile(base) {
  for (const candidate of [`${base}.ts`, base, join(base, "index.ts")]) {
    if (candidate.endsWith(".d.ts")) continue;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/**
 * Finds every first-party module reachable from the entries. Throws when the
 * graph contains something the browser build cannot resolve, so drift fails
 * the build instead of shipping.
 */
function collectModules(entryFiles) {
  const modules = new Set();
  const queue = [...entryFiles];
  while (queue.length > 0) {
    const file = queue.pop();
    if (modules.has(file)) continue;
    modules.add(file);
    const code = readFileSync(file, "utf8");
    const specifiers = [
      ...[...code.matchAll(importFromRe)].map((match) => [match[2], match[4]]),
      ...[...code.matchAll(sideEffectRe)].map((match) => ["", match[3]]),
    ];
    for (const [typeMarker, specifier] of specifiers) {
      if (typeMarker) continue; // erased by the TypeScript emit
      if (!specifier.startsWith(".")) {
        if (!thirdParty.has(specifier)) {
          throw new Error(`${relative(root, file)}: bare import "${specifier}" is not vendored`);
        }
        continue;
      }
      const target = firstModuleFile(resolve(dirname(file), specifier));
      if (!target) {
        throw new Error(`${relative(root, file)}: cannot resolve "${specifier}"`);
      }
      queue.push(target);
    }
  }
  return [...modules];
}

// --- emit -------------------------------------------------------------------

/**
 * Emits one .js per first-party module with the TypeScript compiler, comments
 * preserved. Throws on any type error.
 */
function emitModules(modules, outDir) {
  const program = ts.createProgram(modules, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2023.d.ts", "lib.dom.d.ts"],
    types: ["chrome"],
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    resolveJsonModule: true,
    isolatedModules: true,
    rootDir: srcDir,
    outDir,
    rewriteRelativeImportExtensions: true,
    noEmitOnError: true,
    sourceMap: false,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length > 0) {
    const report = ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => root,
      getCanonicalFileName: (name) => name,
      getNewLine: () => "\n",
    });
    throw new Error(`TypeScript emit failed:\n${report}`);
  }
  program.emit();
}

// --- vendor specifier rewriting and integrity ------------------------------
// tsc leaves bare npm specifiers alone; they must point at the vendored
// bundles. Afterwards every remaining import in dist must resolve to a real
// file, so a forgotten module fails the build instead of the browser.

const importSpecRe = /(\bfrom\s*|\bimport\s*|\bimport\s*\(\s*)(["'])([^"']+)\2/g;

async function rewriteAndCheckImports(outDir) {
  const jsFiles = [];
  for (const dir of ["extension", "core"]) {
    jsFiles.push(...(await walk(join(outDir, dir))).map((path) => join(outDir, dir, path)));
  }
  for (const file of jsFiles) {
    const relFile = relative(root, file);
    const code = await readFile(file, "utf8");
    const rewritten = code.replace(importSpecRe, (whole, lead, quote, specifier) => {
      if (!specifier.startsWith(".")) {
        if (!thirdParty.has(specifier)) {
          throw new Error(`${relFile}: unhandled bare import "${specifier}"`);
        }
        const target = relative(dirname(file), join(outDir, "vendor", `${specifier}.js`));
        return `${lead}${quote}${target}${quote}`;
      }
      // tsc keeps extensionless relative specifiers; the browser needs the
      // exact emitted file name (including a directory's index.js).
      const candidates = [`${specifier}.js`, `${specifier}/index.js`];
      const found = candidates.find((candidate) => existsSync(resolve(dirname(file), candidate)));
      if (!found) {
        throw new Error(`${relFile}: "${specifier}" resolves to no dist file`);
      }
      return `${lead}${quote}${found}${quote}`;
    });
    if (rewritten !== code) await writeFile(file, rewritten);
  }
}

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
  return { buildManifest: module.buildManifest, uploadEnvironments: module.UPLOAD_ENVIRONMENTS };
}

/**
 * Rewrites the emitted upload environment constant. The source default is
 * production; a staging build flips the one-line constant in the emitted
 * module, because the origin and the pinned keys are compile-time trust
 * anchors, not runtime settings.
 */
async function patchUploadEnvironment(outDir, uploadEnv) {
  if (uploadEnv === "production") return;
  const file = join(outDir, "extension", "uploadConfig.js");
  const code = await readFile(file, "utf8");
  const from = 'const UPLOAD_ENV = "production";';
  const to = `const UPLOAD_ENV = "${uploadEnv}";`;
  const occurrences = code.split(from).length - 1;
  if (occurrences !== 1) {
    throw new Error(`${relative(root, file)}: expected one "${from}", found ${occurrences}`);
  }
  await writeFile(file, code.replace(from, to));
}

async function walk(directory, prefix = "") {
  const paths = [];
  const list = await readdir(join(directory, prefix), { withFileTypes: true });
  for (const entry of list) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      paths.push(...(await walk(directory, path)));
    } else {
      paths.push(path);
    }
  }
  return paths.sort();
}

async function zipDirectory(directory, outFile, mtime) {
  const paths = {};
  for (const path of await walk(directory)) {
    paths[path] = new Uint8Array(await readFile(join(directory, path)));
  }
  const zipped = zipSync(paths, { level: 9, mtime });
  await writeFile(outFile, zipped);
  return zipped.length;
}

async function buildBrowser(browser, version, buildManifest, provenance, uploadEnv, uploadOrigins) {
  const outDir = join(distDir, browser);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const target = browserTargets[browser];

  // Third-party libraries keep their own bundled, clearly separated files.
  await build({
    entryPoints: [...thirdParty],
    outdir: join(outDir, "vendor"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target,
    sourcemap: false,
    logLevel: "warning",
  });

  emitModules(collectModules(entries), outDir);
  await rewriteAndCheckImports(outDir);
  await patchUploadEnvironment(outDir, uploadEnv);

  // Build provenance for the pages' version line, fetched at runtime like the
  // locale catalogs. The commit epoch only feeds the ZIP timestamps.
  const { epoch, ...buildInfo } = provenance;
  await writeFile(
    join(outDir, "extension", "build-info.json"),
    `${JSON.stringify(buildInfo, null, 2)}\n`,
  );

  const assetRoot = await realpath(sourceDir);
  for (const name of staticFiles) {
    const path = name.startsWith("i18n/") ? join(outDir, "extension", name) : join(outDir, name);
    const source = join(sourceDir, name);
    if (!(await lstat(source)).isFile() || await realpath(source) !== join(assetRoot, name)) {
      throw new Error(`Packaged asset must be a regular file: ${name}`);
    }
    await mkdir(dirname(path), { recursive: true });
    await copyFile(source, path);
  }

  const manifest = buildManifest(browser, version, uploadOrigins);
  await writeFile(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  const dirty = provenance.dirty ? "+dirty" : "";
  const channel = uploadEnv === "production" ? "" : `-${uploadEnv}`;
  const zipName = `bandai-tcg-history-${browser}-${version}-${provenance.sha}${dirty}${channel}.zip`;
  const bytes = await zipDirectory(outDir, join(artifactsDir, zipName), epoch * 1000);

  // Unversioned "latest" link, replaced on every build of the same channel.
  const latest = `bandai-tcg-history-${browser}${channel}.zip`;
  await rm(join(artifactsDir, latest), { force: true });
  await symlink(zipName, join(artifactsDir, latest));

  return { outDir, zipName, latest, bytes, files: (await walk(outDir)).length };
}

async function main() {
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const provenance = await buildProvenance();
  const uploadEnv = process.env.UPLOAD_ENV ?? "production";
  if (uploadEnv !== "production" && uploadEnv !== "staging") {
    throw new Error(`UPLOAD_ENV must be "production" or "staging", not "${uploadEnv}"`);
  }
  const { buildManifest, uploadEnvironments } = await loadManifestBuilder();
  const uploadOrigins = uploadEnvironments[uploadEnv].origins;
  await mkdir(artifactsDir, { recursive: true });

  const results = [];
  for (const browser of Object.keys(browserTargets)) {
    const result = await buildBrowser(
      browser,
      pkg.version,
      buildManifest,
      provenance,
      uploadEnv,
      uploadOrigins,
    );
    results.push(result);
    console.log(
      `${browser} (${uploadEnv} → ${uploadOrigins.join(",")}): ${result.outDir} (${result.files} files) → web-artifacts/${result.zipName} → web-artifacts/${result.latest} (${result.bytes} bytes)`,
    );
  }

  // One checksum file next to the archives: `sha256sum -c SHA256SUMS`.
  const lines = [];
  for (const result of results.sort((a, b) => a.zipName.localeCompare(b.zipName))) {
    const digest = createHash("sha256")
      .update(await readFile(join(artifactsDir, result.zipName)))
      .digest("hex");
    lines.push(`${digest}  ${result.zipName}`);
  }
  await writeFile(join(artifactsDir, "SHA256SUMS"), `${lines.join("\n")}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
