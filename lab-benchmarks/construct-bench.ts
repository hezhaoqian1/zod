import * as z from "zod";
import * as zm from "zod/mini";

const exposeGc = (): (() => void) | undefined => (globalThis as { gc?: () => void }).gc;

interface BenchCase {
  name: string;
  iterations: number;
  build: () => { _zod: { def: { type: string } } };
}

interface BenchResult {
  name: string;
  iterations: number;
  rounds: number;
  minNsPerOp: number;
  medianNsPerOp: number;
  minOpsPerSec: number;
  medianOpsPerSec: number;
}

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const allowDist = args.includes("--allow-dist");
const allowNoGc = args.includes("--allow-no-gc");
const roundsArg = Number(args.find((a) => a.startsWith("--rounds="))?.slice("--rounds=".length) ?? 5);
const ROUNDS = Number.isFinite(roundsArg) && roundsArg >= 1 ? Math.floor(roundsArg) : 5;

function isSourcePath(resolved: string): boolean {
  return /\/packages\/zod\/src\/.+\.ts$/.test(resolved.replace(/\\/g, "/"));
}

const zodResolved = import.meta.resolve("zod");
const zodMiniResolved = import.meta.resolve("zod/mini");
const runtimeResolvedFromSource = isSourcePath(zodResolved) && isSourcePath(zodMiniResolved);
if (!runtimeResolvedFromSource && !allowDist) {
  throw new Error(`Expected @zod/source resolution (got zod=${zodResolved}, zod/mini=${zodMiniResolved}).`);
}
if (typeof exposeGc() !== "function" && !allowNoGc) {
  throw new Error("Expected --expose-gc for reproducible construction timing (or pass --allow-no-gc).");
}

function collectGc(): void {
  const fn = exposeGc();
  if (typeof fn === "function") {
    for (let i = 0; i < 3; i++) fn();
  }
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

// realistic 50-schema API module startup tree (nested objects, arrays, optionals, defaults, literals, enums, checks, discriminated unions)
function buildRealisticApiModule(): { _zod: { def: { type: string } } } {
  const id = z.string().min(1).max(64);
  const email = z.email();
  const slug = z.string().min(2).max(48).endsWith("-v1");
  const role = z.enum(["owner", "admin", "editor", "viewer"]);
  const status = z.enum(["draft", "active", "paused", "archived"]);
  const currency = z.literal(["USD", "EUR", "GBP"]);
  const timestamp = z.string().min(10);
  const tags = z.array(z.string().min(1).max(24));
  const meta = z.record(z.string(), z.string());
  const address = z.object({
    line1: z.string().min(1),
    line2: z.string().optional(),
    city: z.string().min(1),
    postal: z.string().min(3).max(16),
    country: z.string().min(2).max(2),
  });
  const profile = z.object({
    id,
    email,
    displayName: z.string().min(1).max(80),
    role,
    bio: z.string().max(300).optional(),
    locale: z.string().default("en-US"),
    verified: z.boolean().default(false),
    address: address.optional(),
  });
  const lineItem = z.object({
    sku: z.string().min(3).startsWith("SKU-"),
    title: z.string().min(1),
    qty: z.number().min(1).max(999),
    unitCents: z.number().min(0),
    discountPct: z.number().min(0).max(100).default(0),
  });
  const invoice = z.object({
    invoiceId: z.string().startsWith("inv_"),
    slug,
    currency,
    status,
    issuedAt: timestamp,
    dueAt: timestamp.nullable(),
    customer: profile,
    items: z.array(lineItem),
    notes: z.string().optional(),
    tags,
    meta,
  });
  const event = z.discriminatedUnion("type", [
    z.object({ type: z.literal("user.created"), user: profile, at: timestamp }),
    z.object({ type: z.literal("user.deleted"), userId: id, reason: z.string().optional(), at: timestamp }),
    z.object({ type: z.literal("invoice.issued"), invoice, at: timestamp }),
    z.object({ type: z.literal("invoice.paid"), invoiceId: id, amountCents: z.number().min(1), at: timestamp }),
    z.object({ type: z.literal("system.ping"), seq: z.number(), ok: z.boolean().catch(true) }),
  ]);
  return z.object({
    version: z.literal("2026-01"),
    requestId: id,
    actor: profile,
    invoices: z.array(invoice),
    events: z.array(event),
    nextCursor: z.string().nullable().default(null),
  });
}

const cases: BenchCase[] = [
  { name: "construct.string", iterations: 4_000, build: () => z.string() },
  { name: "construct.number", iterations: 4_000, build: () => z.number() },
  { name: "construct.boolean", iterations: 4_000, build: () => z.boolean() },
  { name: "construct.literal1", iterations: 4_000, build: () => z.literal("a") },
  { name: "construct.literal3", iterations: 4_000, build: () => z.literal(["a", "b", "c"]) },
  { name: "construct.string.min", iterations: 3_000, build: () => z.string().min(1) },
  { name: "construct.string.minMax", iterations: 2_000, build: () => z.string().min(1).max(10) },
  { name: "construct.string.endsWith", iterations: 2_000, build: () => z.string().endsWith("x") },
  { name: "construct.string.startsWith", iterations: 2_000, build: () => z.string().startsWith("a") },
  { name: "construct.string.includes", iterations: 2_000, build: () => z.string().includes("mid") },
  { name: "construct.string.optional", iterations: 3_000, build: () => z.string().optional() },
  { name: "construct.string.nullable", iterations: 3_000, build: () => z.string().nullable() },
  { name: "construct.string.default", iterations: 3_000, build: () => z.string().default("x") },
  { name: "construct.string.catch", iterations: 3_000, build: () => z.string().catch("x") },
  { name: "construct.enum4", iterations: 3_000, build: () => z.enum(["a", "b", "c", "d"]) },
  { name: "construct.array", iterations: 3_000, build: () => z.array(z.string()) },
  { name: "construct.record", iterations: 3_000, build: () => z.record(z.string(), z.number()) },
  {
    name: "construct.object3",
    iterations: 2_000,
    build: () => z.object({ a: z.string(), b: z.number(), c: z.boolean() }),
  },
  {
    name: "construct.object10",
    iterations: 1_000,
    build: () =>
      z.object({
        k0: z.string(),
        k1: z.string(),
        k2: z.string(),
        k3: z.string(),
        k4: z.string(),
        k5: z.number(),
        k6: z.number(),
        k7: z.number(),
        k8: z.boolean(),
        k9: z.boolean(),
      }),
  },
  {
    name: "construct.discUnion5",
    iterations: 500,
    build: () =>
      z.discriminatedUnion("t", [
        z.object({ t: z.literal("a"), v: z.string() }),
        z.object({ t: z.literal("b"), v: z.number() }),
        z.object({ t: z.literal("c"), v: z.boolean() }),
        z.object({ t: z.literal("d"), v: z.string() }),
        z.object({ t: z.literal("e"), v: z.number() }),
      ]),
  },
  { name: "appStartup.50schemas", iterations: 100, build: buildRealisticApiModule },
  { name: "mini.string", iterations: 4_000, build: () => zm.string() },
  {
    name: "mini.object3",
    iterations: 2_000,
    build: () => zm.object({ a: zm.string(), b: zm.number(), c: zm.boolean() }),
  },
  {
    name: "mini.object10",
    iterations: 1_000,
    build: () =>
      zm.object({
        k0: zm.string(),
        k1: zm.string(),
        k2: zm.string(),
        k3: zm.string(),
        k4: zm.string(),
        k5: zm.number(),
        k6: zm.number(),
        k7: zm.number(),
        k8: zm.boolean(),
        k9: zm.boolean(),
      }),
  },
  { name: "mini.string.optional", iterations: 3_000, build: () => zm.optional(zm.string()) },
  { name: "mini.string.endsWith", iterations: 2_000, build: () => zm.string().check(zm.endsWith("x")) },
];

function runBench(c: BenchCase): { result: BenchResult; sink: number } {
  const warm = Math.max(10, Math.min(400, Math.floor(c.iterations / 5)));
  let sink = 0;
  for (let i = 0; i < warm; i++) sink += c.build()._zod.def.type.length;

  const samples: number[] = [];
  for (let r = 0; r < ROUNDS; r++) {
    collectGc();
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < c.iterations; i++) sink += c.build()._zod.def.type.length;
    const ns = Number(process.hrtime.bigint() - t0);
    samples.push(ns / c.iterations);
  }
  samples.sort((a, b) => a - b);
  const minNs = samples[0]!;
  const medNs = median(samples);
  return {
    sink,
    result: {
      name: c.name,
      iterations: c.iterations,
      rounds: ROUNDS,
      minNsPerOp: Number(minNs.toFixed(2)),
      medianNsPerOp: Number(medNs.toFixed(2)),
      minOpsPerSec: Math.round(1e9 / minNs),
      medianOpsPerSec: Math.round(1e9 / medNs),
    },
  };
}

function fmtNs(ns: number): string {
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)} ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(2)} us`;
  return `${ns.toFixed(1)} ns`;
}

const tStart = process.hrtime.bigint();
const results: BenchResult[] = [];
let grandSink = 0;
for (const c of cases) {
  const { result, sink } = runBench(c);
  results.push(result);
  grandSink = (grandSink + sink) % 1_000_000_007;
}
const elapsedMs = Math.round(Number(process.hrtime.bigint() - tStart) / 1e6);

const meta = {
  timestamp: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  exposeGc: typeof exposeGc() === "function",
  runtimeResolvedFromSource,
  rounds: ROUNDS,
  elapsedMs,
  sink: grandSink,
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify({ meta, results }, null, 2)}\n`);
} else {
  console.log(
    `Zod v4 Startup Construction Benchmark | node=${meta.node} | gc=${meta.exposeGc} | source=${meta.runtimeResolvedFromSource} | rounds=${ROUNDS} | elapsed=${elapsedMs}ms | sink=${grandSink}\n`
  );
  const w = Math.max(24, ...results.map((r) => r.name.length));
  const head = `${"schema".padEnd(w)}  ${"med/op".padStart(10)}  ${"min/op".padStart(10)}  ${"med ops/s".padStart(11)}`;
  console.log(head);
  console.log("-".repeat(head.length));
  for (const r of results) {
    const ops =
      r.medianOpsPerSec >= 1e6
        ? `${(r.medianOpsPerSec / 1e6).toFixed(2)}M/s`
        : r.medianOpsPerSec >= 1e3
          ? `${(r.medianOpsPerSec / 1e3).toFixed(1)}k/s`
          : `${r.medianOpsPerSec}/s`;
    console.log(
      `${r.name.padEnd(w)}  ${fmtNs(r.medianNsPerOp).padStart(10)}  ${fmtNs(r.minNsPerOp).padStart(10)}  ${ops.padStart(11)}`
    );
  }
}
