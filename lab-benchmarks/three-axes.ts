import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import * as z from "zod";
import * as zm from "zod/mini";

const exposeGc = (): (() => void) | undefined => (globalThis as { gc?: () => void }).gc;

interface BundleEntry {
  fixture: string;
  minifiedBytes: number;
  gzipBytes: number;
  resolvedFromSource: boolean;
}

interface MemoryEntry {
  schema: string;
  count: number;
  medianBytesEach: number;
  minBytesEach: number;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TREESHAKE_DIR = path.resolve(__dirname, "..", "packages", "treeshake");

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const fullMode = args.includes("--full");
const allowDist = args.includes("--allow-dist");
const defaultCount = fullMode ? 20_000 : 4_000;
const defaultRuns = fullMode ? 5 : 3;
const countArg = Number(args.find((a) => a.startsWith("--count="))?.slice("--count=".length) ?? defaultCount);
const COUNT = Number.isFinite(countArg) && countArg >= 100 ? Math.floor(countArg) : defaultCount;
const RUNS = defaultRuns;

function isSourcePath(resolved: string): boolean {
  const normalized = resolved.replace(/\\/g, "/");
  return /\/packages\/zod\/src\/.+\.ts$/.test(normalized);
}

const zodResolved = import.meta.resolve("zod");
const zodMiniResolved = import.meta.resolve("zod/mini");
const runtimeResolvedFromSource = isSourcePath(zodResolved) && isSourcePath(zodMiniResolved);
if (!runtimeResolvedFromSource && !allowDist) {
  throw new Error(
    `Expected @zod/source resolution under packages/zod/src/*.ts (got zod=${zodResolved}, zod/mini=${zodMiniResolved}). Run with --conditions @zod/source or pass --allow-dist.`
  );
}

const FIXTURES = [
  "zod-mini-boolean",
  "zod-mini-string",
  "zod-mini-object",
  "zod-mini-full",
  "zod-boolean",
  "zod-string",
  "zod-object",
  "zod-full",
] as const;

async function measureBundles(): Promise<BundleEntry[]> {
  const results: BundleEntry[] = [];
  for (const fixture of FIXTURES) {
    const entryPoint = path.join(TREESHAKE_DIR, `${fixture}.ts`);
    const res = await build({
      entryPoints: [entryPoint],
      bundle: true,
      minify: true,
      format: "esm",
      conditions: ["@zod/source"],
      write: false,
      metafile: true,
      logLevel: "silent",
    });
    const code = Buffer.from(res.outputFiles[0]!.contents);
    const gzipBytes = gzipSync(code, { level: 9 }).length;
    const inputs = Object.keys(res.metafile?.inputs ?? {});
    const zodInputs = inputs.filter((p) => p.includes("packages/zod/") || p.includes("packages\\zod\\"));
    const resolvedFromSource = zodInputs.length > 0 && zodInputs.every((p) => p.endsWith(".ts"));
    results.push({
      fixture,
      minifiedBytes: code.length,
      gzipBytes,
      resolvedFromSource,
    });
  }
  return results;
}

function collectGc(): void {
  const fn = exposeGc();
  if (typeof fn !== "function") {
    throw new Error("run with --expose-gc to measure retained schema memory");
  }
  for (let i = 0; i < 6; i++) fn();
}

function heapUsed(): number {
  collectGc();
  return process.memoryUsage().heapUsed;
}

function measureOnce(count: number, factory: (i: number) => unknown): number {
  factory(0);
  // pre-fill backing store before baseline snapshot so array storage is excluded from the delta
  const sink: unknown[] = new Array(count).fill(null);
  const before = heapUsed();
  for (let i = 0; i < count; i++) {
    sink[i] = factory(i);
  }
  const after = heapUsed();
  if (sink.length !== count) throw new Error("unreachable");
  return (after - before) / count;
}

function measureSchema(schema: string, count: number, factory: (i: number) => unknown, runs = 5): MemoryEntry {
  const samples: number[] = [];
  for (let r = 0; r < runs; r++) {
    samples.push(measureOnce(count, factory));
  }
  samples.sort((a, b) => a - b);
  return {
    schema,
    count,
    medianBytesEach: Number(samples[Math.floor(samples.length / 2)]!.toFixed(1)),
    minBytesEach: Number(samples[0]!.toFixed(1)),
  };
}

function measureMemory(): MemoryEntry[] {
  const sharedLeaf = z.string();
  const cases: Array<[string, (i: number) => unknown]> = [
    ["z.string()", () => z.string()],
    ["z.literal('a')", () => z.literal("a")],
    ["z.string().optional()", () => z.string().optional()],
    ["z.string().min(1).max(10)", () => z.string().min(1).max(10)],
    ["z.string().endsWith('x')", () => z.string().endsWith("x")],
    ["z.enum(['a','b','c'])", () => z.enum(["a", "b", "c"])],
    ["z.object() 3 keys", () => z.object({ a: z.string(), b: z.number(), c: z.boolean() })],
    [
      "z.object() 10 keys",
      () => {
        const shape: Record<string, z.ZodType> = {};
        for (let k = 0; k < 10; k++) shape[`k${k}`] = z.string();
        return z.object(shape);
      },
    ],
    [
      "z.object() 10 keys (shared leaf)",
      () => {
        const shape: Record<string, z.ZodType> = {};
        for (let k = 0; k < 10; k++) shape[`k${k}`] = sharedLeaf;
        return z.object(shape);
      },
    ],
    [
      "z.discriminatedUnion 2",
      () =>
        z.discriminatedUnion("t", [
          z.object({ t: z.literal("a"), a: z.string() }),
          z.object({ t: z.literal("b"), b: z.number() }),
        ]),
    ],
    ["z.record(str, num)", () => z.record(z.string(), z.number())],
    ["mini z.string()", () => zm.string()],
    ["mini z.object() 3 keys", () => zm.object({ a: zm.string(), b: zm.number(), c: zm.boolean() })],
    [
      "mini z.object() 10 keys",
      () => {
        const shape: Record<string, zm.ZodMiniType> = {};
        for (let k = 0; k < 10; k++) shape[`k${k}`] = zm.string();
        return zm.object(shape);
      },
    ],
  ];

  return cases.map(([label, factory]) => measureSchema(label, COUNT, factory, RUNS));
}

function fmtBytes(n: number): string {
  if (Math.abs(n) >= 1024) return `${(n / 1024).toFixed(2)} KB`;
  return `${n.toFixed(0)} B`;
}

async function main(): Promise<void> {
  // measure retained schema memory before spawning esbuild workers
  const memory = measureMemory();
  const bundles = await measureBundles();
  const report = {
    meta: {
      timestamp: new Date().toISOString(),
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      memorySampleCount: COUNT,
      runtimeResolvedFromSource,
    },
    bundles,
    memory,
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  console.log(`Zod v4 Three-Axes Report (Bundle + Memory) | node=${report.meta.node} | n=${COUNT}\n`);

  console.log("=== Bundle Size (esbuild --bundle --minify --conditions=@zod/source, gzip -9) ===");
  const bW = Math.max(18, ...bundles.map((b) => b.fixture.length));
  console.log(`${"fixture".padEnd(bW)}  ${"minified".padStart(10)}  ${"gzip".padStart(10)}  source`);
  console.log("-".repeat(bW + 32));
  for (const b of bundles) {
    console.log(
      `${b.fixture.padEnd(bW)}  ${`${b.minifiedBytes} B`.padStart(10)}  ${`${b.gzipBytes} B`.padStart(10)}  ${b.resolvedFromSource ? "yes" : "NO"}`
    );
  }

  console.log(`\n=== Schema Retained Memory Footprint (median of ${RUNS} runs) ===`);
  const mW = Math.max(24, ...memory.map((m) => m.schema.length));
  console.log(`${"schema".padEnd(mW)}  ${"med B/inst".padStart(11)}  ${"min B/inst".padStart(11)}  human`);
  console.log("-".repeat(mW + 36));
  for (const m of memory) {
    console.log(
      `${m.schema.padEnd(mW)}  ${m.medianBytesEach.toFixed(1).padStart(11)}  ${m.minBytesEach.toFixed(1).padStart(11)}  ${fmtBytes(m.medianBytesEach)}`
    );
  }
}

await main();
