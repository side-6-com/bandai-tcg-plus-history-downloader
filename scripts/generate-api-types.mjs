#!/usr/bin/env node
// Regenerates the narrow Bandai TCG+ client types committed in src/core/generated.
//
// Only the endpoints the history importer calls are kept, together with
// the schemas and parameters reachable from them. The input is the sibling
// `bandai-tcg-go` checkout by default; override it with --input.
//
// The generated header records a SHA-256 of the source spec. `--expect-hash`
// turns that into a drift check (used by tests and by reviewers regenerating
// against a newer sibling checkout).

import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import openapiTS, { astToString } from "openapi-typescript";
import { parse as parseYaml } from "yaml";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, "..");
const defaultInput = resolve(appDir, "../bandai-tcg-go/client/api.yaml");
const generatedDir = resolve(appDir, "src/core/generated");
const outputTypes = resolve(generatedDir, "bandai-api.d.ts");
const outputSpec = resolve(generatedDir, "bandai-api.openapi.json");
const outputMeta = resolve(generatedDir, "bandai-api.meta.json");
const outputMetaTS = resolve(generatedDir, "bandai-api.meta.ts");

const KEEP_PATHS = [
  "/api/user/my/event",
  "/api/user/my/event/{eventID}",
  "/api/user/event/{eventID}/history",
  "/api/user/event/deck/{eventID}",
  "/api/user/event/{eventID}/standing",
];

function usage(message) {
  if (message) console.error(message);
  console.error(
    "usage: generate-api-types.mjs [--input <api.yaml>] [--expect-hash <sha256>] [--check]",
  );
  process.exitCode = 2;
}

function parseArgs(argv) {
  const options = { input: defaultInput, expectHash: undefined, check: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input") options.input = resolve(argv[++i] ?? "");
    else if (arg === "--expect-hash") options.expectHash = argv[++i];
    else if (arg === "--check") options.check = true;
    else return usage(`unknown argument: ${arg}`);
  }
  if (!options.input) return usage("--input needs a path");
  if (options.expectHash && !/^[a-f0-9]{64}$/i.test(options.expectHash)) {
    return usage("--expect-hash must be a SHA-256 hex digest");
  }
  return options;
}

// Collects every local $ref reachable from a node.
function collectRefs(node, refs) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
    return;
  }
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (key === "$ref" && typeof value === "string" && value.startsWith("#/")) {
      refs.add(value);
    } else {
      collectRefs(value, refs);
    }
  }
}

function resolvePointer(document, ref) {
  const parts = ref
    .slice(2)
    .split("/")
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));
  let value = document;
  for (const part of parts) {
    if (value === undefined || value === null || typeof value !== "object") {
      throw new Error(`unresolvable $ref ${ref}`);
    }
    value = value[part];
  }
  return value;
}

// The source spec's examples are captured production responses: real player
// names, membership numbers, organizer phone numbers and addresses. They are
// documentation only, so they are dropped rather than published.
function stripExamples(node) {
  if (Array.isArray(node)) return node.map(stripExamples);
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "example" || key === "examples") continue;
    out[key] = stripExamples(value);
  }
  return out;
}

function filterSpec(document) {
  const paths = {};
  for (const path of KEEP_PATHS) {
    if (!document.paths?.[path]) throw new Error(`source spec is missing ${path}`);
    paths[path] = document.paths[path];
  }

  const pending = new Set();
  collectRefs(paths, pending);

  const components = {};
  while (pending.size > 0) {
    const ref = pending.values().next().value;
    pending.delete(ref);
    if (!ref.startsWith("#/components/")) {
      throw new Error(`only local components refs are supported, got ${ref}`);
    }
    const [, , kind, ...rest] = ref.split("/");
    const name = rest.join("/");
    components[kind] ??= {};
    if (components[kind][name] !== undefined) continue;
    const value = resolvePointer(document, ref);
    components[kind][name] = value;
    collectRefs(value, pending);
  }

  return {
    openapi: document.openapi,
    info: {
      ...document.info,
      title: `${document.info?.title ?? "Bandai TCG+"} (history importer subset)`,
    },
    servers: document.servers,
    paths,
    components,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (process.exitCode) return;

  const source = await readFile(options.input, "utf8");
  const hash = createHash("sha256").update(source).digest("hex");
  if (options.expectHash && hash !== options.expectHash.toLowerCase()) {
    throw new Error(
      `input hash ${hash} does not match --expect-hash ${options.expectHash}`,
    );
  }

  const document = parseYaml(source);
  const filtered = stripExamples(filterSpec(document));
  const filteredJSON = `${JSON.stringify(filtered, null, 2)}\n`;
  const ast = await openapiTS(filtered);
  const types = [
    "// Code generated by scripts/generate-api-types.mjs; DO NOT EDIT.",
    `// Source: ${relative(appDir, options.input)}`,
    `// Source SHA-256: ${hash}`,
    `// Endpoints: ${KEEP_PATHS.join(", ")}`,
    "",
    astToString(ast),
  ].join("\n");
  const meta = {
    schemaVersion: 1,
    source: relative(appDir, options.input),
    sourceHash: hash,
    endpoints: KEEP_PATHS,
    schemaCount: Object.values(filtered.components.schemas ?? {}).length,
    parameterCount: Object.values(filtered.components.parameters ?? {}).length,
  };

  if (options.check) {
    const current = await readFile(outputTypes, "utf8").catch(() => "");
    if (current !== types) {
      throw new Error(
        `${relative(appDir, outputTypes)} is stale; run pnpm generate-types`,
      );
    }
    return;
  }

  await mkdir(generatedDir, { recursive: true });
  const metaTS = [
    "// Code generated by scripts/generate-api-types.mjs; DO NOT EDIT.",
    `export const BANDAI_API_SPEC_META = ${JSON.stringify(meta, null, 2)} as const;`,
    "",
  ].join("\n");
  await writeFile(outputSpec, filteredJSON);
  await writeFile(outputTypes, types);
  await writeFile(outputMeta, `${JSON.stringify(meta, null, 2)}\n`);
  await writeFile(outputMetaTS, metaTS);
  console.log(
    `wrote ${relative(process.cwd(), outputTypes)} (${meta.schemaCount} schemas, ${hash})`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
