import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface ExtendedDiagnostics {
  files: number;
  lines: number;
  identifiers: number;
  symbols: number;
  types: number;
  instantiations: number;
  memoryKB: number;
  ioReadTimeSec: number;
  parseTimeSec: number;
  bindTimeSec: number;
  checkTimeSec: number;
  totalTimeSec: number;
}

interface TraceHotspot {
  name: string;
  durationMs: number;
  path?: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const TSC_BIN = path.join(REPO_ROOT, "node_modules", "typescript", "bin", "tsc");

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const builtMode = args.includes("--built");
const allowInRepoTrace = args.includes("--allow-in-repo-trace");
const TSCONFIG_PATH = path.join(__dirname, builtMode ? "tsconfig.built.json" : "tsconfig.json");

if (builtMode) {
  const builtDecl = path.join(REPO_ROOT, "packages", "zod", "v4", "index.d.ts");
  if (!existsSync(builtDecl)) {
    throw new Error(`Built declarations missing at ${builtDecl}. Run \`nub run build\` first.`);
  }
}

function readStringFlag(flag: string): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === flag && i + 1 < args.length) return args[i + 1];
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  return undefined;
}

function readNumberFlag(flag: string, fallback: number): number {
  const raw = readStringFlag(flag);
  if (!raw) return fallback;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 1 ? Math.floor(val) : fallback;
}

const RUNS = readNumberFlag("--runs", 1);
const traceDirArg = readStringFlag("--trace");

if (!existsSync(TSC_BIN)) {
  throw new Error(`TypeScript binary not found at ${TSC_BIN}`);
}

let resolvedTraceDir: string | undefined;
if (traceDirArg) {
  resolvedTraceDir = path.resolve(traceDirArg);
  const rel = path.relative(REPO_ROOT, resolvedTraceDir);
  const insideRepo = rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  if (insideRepo && !allowInRepoTrace) {
    throw new Error(
      `Refusing to write trace inside repo (${resolvedTraceDir}). Use an external dir like D:\\oss-labs\\.tmp\\tsc-trace or pass --allow-in-repo-trace.`
    );
  }
  mkdirSync(resolvedTraceDir, { recursive: true });
}

function parseMetric(output: string, label: string): number {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^${escaped}:\\s+([\\d.]+)`, "m").exec(output);
  if (!match) return 0;
  return Number(match[1]);
}

function parseDiagnostics(output: string): ExtendedDiagnostics {
  return {
    files: parseMetric(output, "Files"),
    lines: parseMetric(output, "Lines of TypeScript") + parseMetric(output, "Lines of Definitions"),
    identifiers: parseMetric(output, "Identifiers"),
    symbols: parseMetric(output, "Symbols"),
    types: parseMetric(output, "Types"),
    instantiations: parseMetric(output, "Instantiations"),
    memoryKB: parseMetric(output, "Memory used"),
    ioReadTimeSec: parseMetric(output, "I/O Read time"),
    parseTimeSec: parseMetric(output, "Parse time"),
    bindTimeSec: parseMetric(output, "Bind time"),
    checkTimeSec: parseMetric(output, "Check time"),
    totalTimeSec: parseMetric(output, "Total time"),
  };
}

function runOnce(traceDir?: string): ExtendedDiagnostics {
  const tscArgs = [TSC_BIN, "--noEmit", "-p", TSCONFIG_PATH, "--extendedDiagnostics"];
  if (traceDir) tscArgs.push("--generateTrace", traceDir);

  const res = spawnSync(process.execPath, tscArgs, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });

  const combined = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
  if (res.status !== 0) {
    console.error(`tsc exited with code ${String(res.status)}:\n${combined}`);
    process.exit(res.status ?? 1);
  }
  return parseDiagnostics(combined);
}

function summarizeTrace(traceDir: string): TraceHotspot[] {
  const tracePath = path.join(traceDir, "trace.json");
  if (!existsSync(tracePath)) return [];
  interface TraceEvent {
    name?: string;
    dur?: number;
    args?: { path?: string; fileName?: string };
  }
  const events = JSON.parse(readFileSync(tracePath, "utf8")) as TraceEvent[];
  return events
    .filter((e) => typeof e.dur === "number" && e.dur >= 10_000 && typeof e.name === "string")
    .sort((a, b) => (b.dur ?? 0) - (a.dur ?? 0))
    .slice(0, 15)
    .map((e) => ({
      name: e.name!,
      durationMs: Number(((e.dur ?? 0) / 1000).toFixed(2)),
      ...(e.args?.path || e.args?.fileName ? { path: e.args.path ?? e.args.fileName } : {}),
    }));
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const samples: ExtendedDiagnostics[] = [];
for (let r = 0; r < RUNS; r++) {
  samples.push(runOnce());
}
if (resolvedTraceDir) {
  // run trace capture outside timed samples so trace I/O never contaminates timing or memory
  runOnce(resolvedTraceDir);
}

const first = samples[0]!;
const diagnostics: ExtendedDiagnostics = {
  files: first.files,
  lines: first.lines,
  identifiers: first.identifiers,
  symbols: first.symbols,
  types: first.types,
  instantiations: first.instantiations,
  memoryKB: Math.round(median(samples.map((s) => s.memoryKB))),
  ioReadTimeSec: Number(median(samples.map((s) => s.ioReadTimeSec)).toFixed(3)),
  parseTimeSec: Number(median(samples.map((s) => s.parseTimeSec)).toFixed(3)),
  bindTimeSec: Number(median(samples.map((s) => s.bindTimeSec)).toFixed(3)),
  checkTimeSec: Number(median(samples.map((s) => s.checkTimeSec)).toFixed(3)),
  totalTimeSec: Number(median(samples.map((s) => s.totalTimeSec)).toFixed(3)),
};

const traceHotspots = resolvedTraceDir ? summarizeTrace(resolvedTraceDir) : undefined;
const report = {
  meta: {
    timestamp: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    runs: RUNS,
    mode: builtMode ? "built" : "source",
    tsconfig: path.relative(REPO_ROOT, TSCONFIG_PATH),
    ...(resolvedTraceDir ? { traceDir: resolvedTraceDir } : {}),
  },
  diagnostics,
  ...(traceHotspots ? { traceHotspots } : {}),
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log(
    `Zod v4 Real-World tsc Benchmark | mode=${report.meta.mode} | runs=${RUNS} | tsconfig=${report.meta.tsconfig}\n`
  );
  const rows: Array<[string, string]> = [
    ["Files", String(diagnostics.files)],
    ["Lines (TS+d.ts)", diagnostics.lines.toLocaleString("en-US")],
    ["Identifiers", diagnostics.identifiers.toLocaleString("en-US")],
    ["Symbols", diagnostics.symbols.toLocaleString("en-US")],
    ["Types", diagnostics.types.toLocaleString("en-US")],
    ["Instantiations", diagnostics.instantiations.toLocaleString("en-US")],
    ["Memory used", `${diagnostics.memoryKB.toLocaleString("en-US")} KB`],
    ["Check time", `${diagnostics.checkTimeSec.toFixed(2)} s`],
    ["Total time", `${diagnostics.totalTimeSec.toFixed(2)} s`],
  ];
  for (const [k, v] of rows) {
    console.log(`  ${k.padEnd(18)} ${v.padStart(14)}`);
  }
  if (traceHotspots && traceHotspots.length > 0) {
    console.log("\nTop trace spans (>=10ms):");
    for (const h of traceHotspots) {
      console.log(`  ${String(h.durationMs).padStart(8)} ms  ${h.name}${h.path ? `  (${h.path})` : ""}`);
    }
  }
}
