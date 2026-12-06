import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import resolve from "@rollup/plugin-node-resolve";
import { type Plugin, rollup, type WarningHandlerWithDefault } from "rollup";
import { beforeAll, describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Unlike the rest of the suite, this file bundles the BUILT package: `resolve()` knows
// nothing about vitest's `@zod/source` condition, so `zod` resolves through `exports` to
// `packages/zod/index.js`. That is the faithful thing to measure — it is what consumers
// actually bundle — but it means the assertions are stale until you `nub run build`. CI is
// fine, since `nub run build` precedes `nub run test`.
const BUILT_ENTRY = path.join(__dirname, "node_modules", "zod", "index.js");

// Strings unique to a single locale. Grepping the bundle for them proves inclusion
// rather than inferring it from byte counts.
const GERMAN = "Zu klein: erwartet";
const JAPANESE = "小さすぎる値";

// `import z from "zod"` used to pull all 53 locale modules into the bundle, because
// `export default z` made the default export a fresh namespace value rather than a
// re-export of the `z` binding — see #6050. Rollup and Webpack share that blind spot and
// were fixed by the same one-line change, so guarding Rollup guards both; esbuild cannot
// shake a re-exported namespace at all (evanw/esbuild#1420) and is out of scope here.
//
// Both specifiers are covered because they were fixed in separate files — a regression in
// `src/v4/index.ts` alone would otherwise go unnoticed. `zod/mini` and `zod/v4-mini` are
// deliberately absent: they have no default export, so Rollup errors on `import z from`.
const SPECIFIERS = ["zod", "zod/v4"];

function entry(code: string): Plugin {
  const id = path.join(__dirname, "__entry__.mjs");
  return {
    name: "entry",
    resolveId: (source) => (source === id ? id : null),
    load: (loaded) => (loaded === id ? code : null),
    options: (opts) => ({ ...opts, input: id }),
  };
}

async function bundle(code: string, onwarn: WarningHandlerWithDefault = () => {}): Promise<string> {
  const build = await rollup({
    input: "ignored",
    plugins: [entry(code), resolve()],
    treeshake: { preset: "smallest", annotations: true },
    onwarn,
  });
  const { output } = await build.generate({ format: "esm" });
  await build.close();
  return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("");
}

describe("locale tree-shaking", () => {
  beforeAll(() => {
    if (!existsSync(BUILT_ENTRY)) throw new Error(`zod is not built — run \`nub run build\` first (${BUILT_ENTRY})`);
  });

  for (const spec of SPECIFIERS) {
    it(`drops unused locales from a default import of ${spec}`, async () => {
      const code = await bundle(`import z from "${spec}";\nconsole.log(z.string().min(5).safeParse("hi"));`);
      expect(code).not.toContain(GERMAN);
      expect(code).not.toContain(JAPANESE);
    });

    it(`drops unused locales from a named import of ${spec}`, async () => {
      const code = await bundle(`import { z } from "${spec}";\nconsole.log(z.string().min(5).safeParse("hi"));`);
      expect(code).not.toContain(GERMAN);
      expect(code).not.toContain(JAPANESE);
    });

    it(`keeps the one locale used via ${spec}, and only that one`, async () => {
      const code = await bundle(
        `import z from "${spec}";\nz.config(z.locales.de());\nconsole.log(z.string().min(5).safeParse("hi"));`
      );
      expect(code).toContain(GERMAN);
      expect(code).not.toContain(JAPANESE);
    });
  }
});

// a comment naming an annotation token where none can apply makes every consumer's rollup build warn (#6712)
it("ships no comment that Rollup reads as a misplaced annotation", async () => {
  const flagged: string[] = [];
  await bundle(`import * as z from "zod";\nimport * as m from "zod/mini";\nconsole.log(z, m);`, (w) => {
    if (w.code === "INVALID_ANNOTATION") flagged.push(path.relative(__dirname, w.id ?? ""));
  });
  expect(flagged).toEqual([]);
});

// built ESM and CJS module graphs must stay cycle-free for strict bundlers like Webpack circular-dependency-plugin (#6724)
it("ships no circular runtime imports in built v4 ESM or CJS graphs (#6724)", async () => {
  const esmCycles: string[][] = [];
  await bundle(
    `import * as z from "zod";\nimport * as m from "zod/mini";\nimport * as c from "zod/v4/core";\nconsole.log(z, m, c);`,
    (w) => {
      if (w.code === "CIRCULAR_DEPENDENCY" && w.ids) {
        esmCycles.push(w.ids.map((id) => path.relative(__dirname, id).replace(/\\/g, "/")));
      }
    }
  );
  expect(esmCycles).toEqual([]);

  const v4Dir = path.resolve(__dirname, "../zod/v4");
  const cjsFiles: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".cjs")) cjsFiles.push(path.relative(v4Dir, full).replace(/\\/g, "/"));
    }
  };
  walk(v4Dir);
  const deps = new Map<string, string[]>();
  for (const rel of cjsFiles) {
    const full = path.join(v4Dir, rel);
    const src = readFileSync(full, "utf8");
    const edges: string[] = [];
    for (const m of src.matchAll(/require\(["'](\.\.?\/[^"']+\.cjs)["']\)/g)) {
      edges.push(path.relative(v4Dir, path.resolve(path.dirname(full), m[1]!)).replace(/\\/g, "/"));
    }
    deps.set(rel, edges);
  }
  const cjsCycles: string[][] = [];
  const state = new Map<string, number>();
  const stack: string[] = [];
  const visit = (node: string) => {
    state.set(node, 1);
    stack.push(node);
    for (const next of deps.get(node) ?? []) {
      const s = state.get(next) ?? 0;
      if (s === 1) cjsCycles.push([...stack.slice(stack.indexOf(next)), next]);
      else if (s === 0 && deps.has(next)) visit(next);
    }
    stack.pop();
    state.set(node, 2);
  };
  for (const file of cjsFiles) {
    if (!state.get(file)) visit(file);
  }
  expect(cjsFiles.length).toBeGreaterThanOrEqual(100);
  expect(cjsCycles).toEqual([]);
});

it("drops unused zod/mini factory calls annotated with @__NO_SIDE_EFFECTS__", async () => {
  const code = await bundle(`
    import * as z from "zod/mini";
    import * as c from "zod/v4/core";
    const a = z.int();
    const b = z.float32();
    const c1 = z.int64();
    const d = z.xor([z.string(), z.number()]);
    const e = z.looseRecord(z.string(), z.number());
    const f = z.nativeEnum({ A: "a" });
    const g = z.stringbool();
    const u = z.object({ a: z.string() });
    const p = z.deepPartial(u);
    const i = z.input(u);
    const o = z.output(u);
    const m = z.describe("x");
    const n = z.meta({ id: "x" });
    const ce = c._nativeEnum(c.$ZodEnum, { A: "a" });
    const cx = c._xor(c.$ZodXor, [c._string(c.$ZodString)]);
    export const ok = 1;
  `);
  for (const sym of [
    "ZodMiniNumberFormat",
    "ZodMiniXor",
    "ZodMiniRecord",
    "ZodMiniEnum",
    "ZodMiniCodec",
    "ZodMiniObject",
    "$ZodRegistry",
    "$ZodEnum",
    "$ZodXor",
  ]) {
    expect(code).not.toContain(sym);
  }
});

describe("CJS lazy locale loading (#6781)", () => {
  const ZOD_ROOT = path.resolve(__dirname, "../zod");
  const runNode = (script: string, args: string[] = []) =>
    JSON.parse(execFileSync(process.execPath, [...args, "-e", script], { cwd: ZOD_ROOT, encoding: "utf8" }).trim());

  beforeAll(() => {
    if (!existsSync(BUILT_ENTRY)) throw new Error(`zod is not built — run \`nub run build\` first (${BUILT_ENTRY})`);
  });

  it("defers loading unused CJS locale files across zod, zod/mini, zod/v4/core, and zod/locales", () => {
    const res = runNode(`
      "use strict";
      const loadedLocales = () => Object.keys(require.cache).filter((f) => /[\\\\/]locales[\\\\/]/.test(f)).map((f) => f.replace(/^.*[\\\\/]locales[\\\\/]/, "")).sort();

      const z = require("./index.cjs");
      const afterZod = loadedLocales();
      const keyCount = Object.keys(z.locales).length;
      const afterKeys = loadedLocales();
      const frozen = Object.isFrozen(z.locales);
      let threwOnWrite = false;
      try { z.locales.de = null; } catch { threwOnWrite = true; }

      const de1 = z.locales.de;
      const de2 = z.locales.de;
      const afterDe = loadedLocales();
      z.config(de1());
      const deMsg = z.string().min(5).safeParse("hi").error.issues[0].message;

      console.log(JSON.stringify({ afterZod, keyCount, afterKeys, frozen, threwOnWrite, sameRef: de1 === de2, afterDe, deMsg }));
    `);
    expect(res.afterZod).toEqual(["en.cjs", "index.cjs"]);
    expect(res.keyCount).toBeGreaterThanOrEqual(63);
    expect(res.afterKeys).toEqual(["en.cjs", "index.cjs"]);
    expect(res.frozen).toBe(true);
    expect(res.threwOnWrite).toBe(true);
    expect(res.sameRef).toBe(true);
    expect(res.afterDe).toEqual(["de.cjs", "en.cjs", "index.cjs"]);
    expect(res.deMsg).toContain(GERMAN);

    for (const entryFile of ["./mini/index.cjs", "./v4/core/index.cjs", "./locales/index.cjs"]) {
      const sub = runNode(`
        "use strict";
        const loadedLocales = () => Object.keys(require.cache).filter((f) => /[\\\\/]locales[\\\\/]/.test(f)).map((f) => f.replace(/^.*[\\\\/]locales[\\\\/]/, "")).sort();
        const mod = require(${JSON.stringify(entryFile)});
        const before = loadedLocales();
        const locales = mod.locales ?? mod;
        const fr = locales.fr;
        const after = loadedLocales();
        console.log(JSON.stringify({ before, after, fn: typeof fr }));
      `);
      expect(sub.before.every((f: string) => f === "index.cjs")).toBe(true);
      expect(sub.after).toContain("fr.cjs");
      expect(sub.after).not.toContain("de.cjs");
      expect(sub.fn).toBe("function");
    }
  });

  it("preserves Node ESM static named-export detection when importing CJS locale indexes", () => {
    const res = runNode(
      `
      import { pathToFileURL } from "node:url";
      import { resolve } from "node:path";
      const v4 = await import(pathToFileURL(resolve("./v4/locales/index.cjs")).href);
      const root = await import(pathToFileURL(resolve("./locales/index.cjs")).href);
      console.log(JSON.stringify({ v4HasDe: typeof v4.de === "function", rootHasDe: typeof root.de === "function", same: v4.de === root.de }));
      `,
      ["--input-type=module"]
    );
    expect(res).toEqual({ v4HasDe: true, rootHasDe: true, same: true });
  });
});
