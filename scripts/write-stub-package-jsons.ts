#!/usr/bin/env nub

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const STUB_PACKAGE_JSON_CONTENT = `{ 
  "type": "module",
  "main": "./index.cjs",
  "module": "./index.js",
  "types": "./index.d.cts",
  "sideEffects": false
}
`;

/**
 * Recursively find all index.d.cts files in a directory
 */
function findIndexJsFiles(dir: string, relativePath = ""): string[] {
  const results: string[] = [];

  try {
    const entries = readdirSync(dir);

    for (const entry of entries) {
      // Skip node_modules
      if (entry !== "node_modules") {
        const fullPath = join(dir, entry);
        const relativeFilePath = relativePath ? join(relativePath, entry) : entry;

        try {
          const stat = statSync(fullPath);

          if (stat.isDirectory()) {
            // Recursively search subdirectories
            results.push(...findIndexJsFiles(fullPath, relativeFilePath));
          } else if (entry === "index.d.cts") {
            // Found an index.d.cts file
            results.push(relativePath || ".");
          }
        } catch {
          // Skip files/directories we can't access
        }
      }
    }
  } catch {
    // Skip directories we can't read
  }

  return results;
}

/**
 * Script to write stub package.json files to directories containing index.d.cts files.
 * This resolves TypeScript assignability issues by providing explicit type declarations.
 */
function writeStubPackageJsons() {
  const zodPackageRoot = join(import.meta.dirname, "../packages/zod");

  // Find all directories containing index.d.cts files
  const dirsWithIndexJs = findIndexJsFiles(zodPackageRoot);

  const processedDirs = new Set<string>();

  for (const dir of dirsWithIndexJs) {
    // Skip root directory (it already has a proper package.json)
    if (dir === ".") {
      continue;
    }

    // Avoid duplicate processing
    if (processedDirs.has(dir)) {
      continue;
    }
    processedDirs.add(dir);

    const packageJsonPath = join(zodPackageRoot, dir, "package.json");

    // Write the stub package.json
    writeFileSync(packageJsonPath, STUB_PACKAGE_JSON_CONTENT, "utf8");
    console.log(`✅ Created ${dir}/package.json`);
  }

  console.log("\n✨ Done! All stub package.json files have been created.");
}

// rewrite CJS locale barrel files to lazy require() getters so require("zod") skips unused locales (#6781)
function writeLazyCjsLocales(zodPackageRoot: string) {
  const srcIndex = join(zodPackageRoot, "src/v4/locales/index.ts");
  const v4Cjs = join(zodPackageRoot, "v4/locales/index.cjs");
  const rootCjs = join(zodPackageRoot, "locales/index.cjs");
  if (!existsSync(v4Cjs)) return;

  const entries: [string, string][] = [];
  for (const raw of readFileSync(srcIndex, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("//")) continue;
    const m = /^export\s*\{\s*default\s+as\s+([A-Za-z_$][\w$]*)\s*\}\s*from\s*"(\.\/[A-Za-z0-9_.-]+)\.js";$/.exec(line);
    if (!m) throw new Error(`Unsupported export in ${srcIndex}: ${line}`);
    entries.push([m[1]!, m[2]!]);
  }
  if (!entries.length) throw new Error(`No locale exports found in ${srcIndex}`);

  const lines = [
    '"use strict";',
    "var __importDefault = (this && this.__importDefault) || function (mod) {",
    '  return (mod && mod.__esModule) ? mod : { "default": mod };',
    "};",
    'Object.defineProperty(exports, "__esModule", { value: true });',
  ];
  for (const [name, rel] of entries) {
    lines.push(
      `exports.${name} = void 0;`,
      `var _${name};`,
      `Object.defineProperty(exports, "${name}", {`,
      "  enumerable: true,",
      "  get: function () {",
      `    if (_${name} === undefined) _${name} = __importDefault(require("${rel}.cjs")).default;`,
      `    return _${name};`,
      "  },",
      "});"
    );
  }
  lines.push("Object.freeze(exports);", "");
  writeFileSync(v4Cjs, lines.join("\n"), "utf8");

  if (existsSync(rootCjs)) {
    writeFileSync(rootCjs, '"use strict";\nmodule.exports = require("../v4/locales/index.cjs");\n', "utf8");
  }
}

// Run the script
writeStubPackageJsons();
writeLazyCjsLocales(join(import.meta.dirname, "../packages/zod"));
