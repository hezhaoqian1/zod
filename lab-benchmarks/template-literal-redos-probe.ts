import * as z from "zod";

interface ProbeCase {
  id: number;
  name: string;
  complexity: "O(n^2)" | "O(n^3)" | "O(2^n)";
  buildSchema: (len: number) => z.ZodTemplateLiteral<string>;
  buildInput: (len: number) => string;
  exponential?: boolean;
}

interface ProbeResult {
  id: number;
  name: string;
  complexity: "O(n^2)" | "O(n^3)" | "O(2^n)";
  inputLen: number;
  runtimeMs: number;
  compiledMs: number;
  patternSource: string;
}

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const allowDist = args.includes("--allow-dist");

function readNumberFlag(flag: string, fallback: number): number {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === flag && i + 1 < args.length) {
      const val = Number(args[i + 1]);
      return Number.isFinite(val) && val > 0 ? Math.floor(val) : fallback;
    }
    if (arg.startsWith(`${flag}=`)) {
      const val = Number(arg.slice(flag.length + 1));
      return Number.isFinite(val) && val > 0 ? Math.floor(val) : fallback;
    }
  }
  return fallback;
}

const POLY_N = readNumberFlag("--n", 400);
const EXP_N = readNumberFlag("--exp-n", 22);
const ROUNDS = readNumberFlag("--rounds", 3);

const zodResolved = import.meta.resolve("zod");
const runtimeResolvedFromSource = /\/packages\/zod\/src\/.+\.ts$/.test(zodResolved.replace(/\\/g, "/"));
if (!runtimeResolvedFromSource && !allowDist) {
  throw new Error(`Expected @zod/source resolution under packages/zod/src/*.ts (got zod=${zodResolved}).`);
}

const PROBES: readonly ProbeCase[] = [
  {
    id: 1,
    name: "adj.number2",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.number(), z.number(), "Z"]),
    buildInput: (n) => "1".repeat(n),
  },
  {
    id: 2,
    name: "adj.number3",
    complexity: "O(n^3)",
    buildSchema: () => z.templateLiteral([z.number(), z.number(), z.number(), "Z"]),
    buildInput: (n) => "1".repeat(n),
  },
  {
    id: 3,
    name: "adj.int2",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.int(), z.int(), "Z"]),
    buildInput: (n) => "1".repeat(n),
  },
  {
    id: 4,
    name: "adj.bigint2",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.bigint(), z.bigint(), "Z"]),
    buildInput: (n) => "1".repeat(n),
  },
  {
    id: 5,
    name: "adj.hex_a_hex",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.hex(), "a", z.hex(), "Z"]),
    buildInput: (n) => "a".repeat(n),
  },
  {
    id: 6,
    name: "adj.cuid2_2",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.cuid2(), z.cuid2(), "Z"]),
    buildInput: (n) => "a".repeat(n),
  },
  {
    id: 7,
    name: "adj.lowercase_dash",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.string().lowercase(), "-", z.string().lowercase(), "A"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 8,
    name: "adj.uppercase_dash",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.string().uppercase(), "-", z.string().uppercase(), "a"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 9,
    name: "adj.base64url_dash",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.base64url(), "-", z.base64url(), "!"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 10,
    name: "adj.base64_2",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.base64(), z.base64(), "!"]),
    buildInput: (n) => "AAAA".repeat(Math.ceil(n / 4)).slice(0, n),
  },
  {
    id: 11,
    name: "overlap.optionalStr",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.string().optional(), "-", z.string().optional(), "!"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 12,
    name: "overlap.nullableStr",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.string().nullable(), "-", z.string().nullable(), "!"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 13,
    name: "adj.boundedStrMin",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.string().min(1), "-", z.string().min(1), "!"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 14,
    name: "adj.boundedStrMax",
    complexity: "O(n^2)",
    buildSchema: (n) => z.templateLiteral([z.string().max(n), "-", z.string().max(n), "!"]),
    buildInput: (n) => "-".repeat(n),
  },
  {
    id: 15,
    name: "adj.str_num",
    complexity: "O(n^2)",
    buildSchema: () => z.templateLiteral([z.string(), z.number(), "!"]),
    buildInput: (n) => "1".repeat(n),
  },
  {
    id: 16,
    name: "overlap.union2",
    complexity: "O(n^2)",
    buildSchema: () =>
      z.templateLiteral([z.union([z.number(), z.string().min(1)]), z.union([z.number(), z.string().min(1)]), "!"]),
    buildInput: (n) => "1".repeat(n),
  },
  {
    id: 17,
    name: "exp.nestedQuantifier",
    complexity: "O(2^n)",
    exponential: true,
    buildSchema: () => z.templateLiteral([z.string().regex(/(?:a+)+/), "!"]),
    buildInput: (n) => "a".repeat(n),
  },
];

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function warmupReject(schema: z.ZodTemplateLiteral<string>, warmInputs: string[], label: string): void {
  for (const sample of warmInputs) {
    const warm = schema.safeParse(sample);
    if (warm.success) throw new Error(`Expected warmup rejection on ${label}`);
  }
}

function timeRejectOnce(schema: z.ZodTemplateLiteral<string>, input: string, label: string): number {
  const t0 = process.hrtime.bigint();
  const res = schema.safeParse(input);
  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  if (res.success !== false) {
    throw new Error(`Expected rejection on adversarial input for ${label}`);
  }
  return elapsedMs;
}

const results: ProbeResult[] = [];
for (const probe of PROBES) {
  const len = probe.exponential ? EXP_N : POLY_N;
  const schema = probe.buildSchema(len);
  const compiled = z.compile(schema, { strict: true });
  const input = probe.buildInput(len);
  const warmInputs = ["?", probe.buildInput(Math.min(len, 12))];

  // warm both runtime and compiled paths before timing to avoid cold-first bias
  warmupReject(schema, warmInputs, `${probe.name}:runtime`);
  warmupReject(compiled, warmInputs, `${probe.name}:compiled`);

  const rtSamples: number[] = [];
  const cmpSamples: number[] = [];
  for (let r = 0; r < ROUNDS; r++) {
    if (r % 2 === 0) {
      rtSamples.push(timeRejectOnce(schema, input, `${probe.name}:runtime`));
      cmpSamples.push(timeRejectOnce(compiled, input, `${probe.name}:compiled`));
    } else {
      cmpSamples.push(timeRejectOnce(compiled, input, `${probe.name}:compiled`));
      rtSamples.push(timeRejectOnce(schema, input, `${probe.name}:runtime`));
    }
  }

  const runtimeMs = Number(median(rtSamples).toFixed(3));
  const compiledMs = Number(median(cmpSamples).toFixed(3));

  results.push({
    id: probe.id,
    name: probe.name,
    complexity: probe.complexity,
    inputLen: input.length,
    runtimeMs,
    compiledMs,
    patternSource: schema._zod.pattern.source,
  });
}

const maxRuntimeMs = Math.max(...results.map((r) => r.runtimeMs));
const maxCompiledMs = Math.max(...results.map((r) => r.compiledMs));
const totalRuntimeMs = Number(results.reduce((a, r) => a + r.runtimeMs, 0).toFixed(3));
const totalCompiledMs = Number(results.reduce((a, r) => a + r.compiledMs, 0).toFixed(3));

const report = {
  meta: {
    timestamp: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    runtimeResolvedFromSource,
    polyN: POLY_N,
    expN: EXP_N,
    rounds: ROUNDS,
    probeCount: results.length,
    maxRuntimeMs,
    maxCompiledMs,
    totalRuntimeMs,
    totalCompiledMs,
  },
  results,
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log(
    `Zod v4 templateLiteral ReDoS Probe (17 classes) | node=${report.meta.node} | source=${runtimeResolvedFromSource} | polyN=${POLY_N} | expN=${EXP_N} | rounds=${ROUNDS}\n`
  );
  const w = Math.max(22, ...results.map((r) => r.name.length));
  const head = [
    "#".padStart(2),
    "class".padEnd(w),
    "worst".padEnd(7),
    "len".padStart(5),
    "runtime".padStart(11),
    "compiled".padStart(11),
  ].join("  ");
  console.log(head);
  console.log("-".repeat(head.length));
  for (const r of results) {
    console.log(
      [
        String(r.id).padStart(2),
        r.name.padEnd(w),
        r.complexity.padEnd(7),
        String(r.inputLen).padStart(5),
        `${r.runtimeMs.toFixed(3)} ms`.padStart(11),
        `${r.compiledMs.toFixed(3)} ms`.padStart(11),
      ].join("  ")
    );
  }
  console.log(
    `\nsummary: maxRuntime=${maxRuntimeMs.toFixed(3)} ms | maxCompiled=${maxCompiledMs.toFixed(3)} ms | totalRuntime=${totalRuntimeMs.toFixed(3)} ms | totalCompiled=${totalCompiledMs.toFixed(3)} ms`
  );
}
