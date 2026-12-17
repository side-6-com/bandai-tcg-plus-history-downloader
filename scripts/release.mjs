#!/usr/bin/env node
// Bumps package.json, commits the release, tags it and pushes both to origin.
// Pushing the tag starts the Release workflow, which builds, attests and
// publishes the archives.
//
// Usage: node scripts/release.mjs [patch|minor|major|x.y.z] [--yes] [--skip-checks]

import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const exec = promisify(execFile);

/** Runs git in the repository root and returns its trimmed stdout. */
async function git(...args) {
  const { stdout } = await exec("git", args, { cwd: root });
  return stdout.trim();
}

/** Parses "MAJOR.MINOR.PATCH" (a leading "v" is accepted). */
function parseVersion(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (!match) throw new Error(`invalid version "${text}" (expected MAJOR.MINOR.PATCH)`);
  return match.slice(1).map(Number);
}

function formatVersion([major, minor, patch]) {
  return `${major}.${minor}.${patch}`;
}

function compareVersions(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/** "patch" | "minor" | "major" bump the current version; anything else is parsed. */
function nextVersion(current, argument) {
  const [major, minor, patch] = current;
  if (argument === "patch") return [major, minor, patch + 1];
  if (argument === "minor") return [major, minor + 1, 0];
  if (argument === "major") return [major + 1, 0, 0];
  return parseVersion(argument);
}

async function main() {
  const args = process.argv.slice(2);
  const yes = args.includes("--yes");
  const skipChecks = args.includes("--skip-checks");
  const bumpArg = args.find((arg) => !arg.startsWith("--")) ?? "patch";

  const branch = await git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== "main") throw new Error(`release from main, not ${branch}`);

  const trackedChanges = await git("status", "--porcelain", "--untracked-files=no");
  if (trackedChanges) {
    throw new Error(`commit or stash tracked changes first:\n${trackedChanges}`);
  }

  await git("fetch", "origin", "main", "--tags");
  const [ahead, behind] = (await git("rev-list", "--left-right", "--count", "HEAD...origin/main"))
    .split(/\s+/)
    .map(Number);
  if (ahead !== 0 || behind !== 0) {
    throw new Error(`main must match origin/main (ahead ${ahead}, behind ${behind})`);
  }

  const pkgPath = join(root, "package.json");
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  const current = parseVersion(pkg.version);
  const next = nextVersion(current, bumpArg);
  const version = formatVersion(next);
  const tag = `v${version}`;
  if (compareVersions(next, current) <= 0) {
    throw new Error(`${version} is not newer than the current ${pkg.version}`);
  }
  if (await git("tag", "--list", tag)) throw new Error(`tag ${tag} already exists locally`);
  if (await git("ls-remote", "--tags", "origin", `refs/tags/${tag}`)) {
    throw new Error(`tag ${tag} already exists on origin`);
  }

  if (!yes) {
    if (!process.stdin.isTTY) throw new Error("pass --yes when not running interactively");
    const head = await git("rev-parse", "--short", "HEAD");
    const readline = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await readline.question(
      `Release ${pkg.version} → ${version} from ${head} and push the tag? [y/N] `,
    );
    readline.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("aborted");
      return;
    }
  }

  if (!skipChecks) {
    for (const script of ["lint", "tsc", "test"]) {
      console.log(`$ pnpm ${script}`);
      await exec("pnpm", [script], { cwd: root, stdio: "inherit" });
    }
  }

  pkg.version = version;
  await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

  await git("add", "package.json");
  await git("commit", "-m", `chore: release ${tag}`);
  await git("tag", "-a", tag, "-m", `Release ${tag}`);

  try {
    await git("push", "--atomic", "origin", "main", tag);
  } catch (error) {
    console.error(`\nPush failed; nothing was published.\n${error.message.trim()}`);
    console.error(`\nRetry with:  git push --atomic origin main ${tag}`);
    console.error(`Or undo:     git tag -d ${tag} && git reset --hard HEAD~1`);
    throw new Error("release aborted");
  }

  console.log(`\nReleased ${tag}`);
  console.log(`  tag:      ${tag}`);
  console.log(`  workflow: https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
