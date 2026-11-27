import { readFileSync } from "node:fs";

interface HotPathMeta {
  runtimeResolvedFromSource?: boolean;
  exposeGc?: boolean;
  rounds?: number;
}

interface HotPathEntry {
  name: string;
  iterations?: number;
  medianNsPerOp: number;
  minNsPerOp: number;
}

interface HotPathsReport {
  meta?: HotPathMeta;
  results: HotPathEntry[];
}

interface BundleEntry {
  fixture: string;
  minifiedBytes: number;
  gzipBytes: number;
  resolvedFromSource?: boolean;
}

interface MemoryEntry {
  schema: string;
  count?: number;
  medianBytesEach: number;
  minBytesEach: number;
}

interface ThreeAxesMeta {
  runtimeResolvedFromSource?: boolean;
  memorySampleCount?: number;
}

interface ThreeAxesReport {
  meta?: ThreeAxesMeta;
  bundles: BundleEntry[];
  memory: MemoryEntry[];
}

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const strictMode = args.includes("--strict");
const allowMismatch = args.includes("--allow-mismatch");
const minSpeedupArg = Number(args.find((a) => a.startsWith("--min-speedup="))?.slice("--min-speedup=".length) ?? 10);
const MIN_SPEEDUP = Number.isFinite(minSpeedupArg) ? minSpeedupArg : 10;
const REGRESS_THRESHOLD = -5;
const positional = args.filter((a) => !a.startsWith("--"));

if (positional.length < 2) {
  console.error(
    "Usage: nub --conditions @zod/source lab-benchmarks/compare.ts <before.json> <after.json> [--min-speedup=10] [--strict] [--allow-mismatch] [--json]"
  );
  process.exit(1);
}

const beforePath = positional[0]!;
const afterPath = positional[1]!;
const beforeDoc = JSON.parse(readFileSync(beforePath, "utf8")) as Partial<HotPathsReport & ThreeAxesReport>;
const afterDoc = JSON.parse(readFileSync(afterPath, "utf8")) as Partial<HotPathsReport & ThreeAxesReport>;

function fmtNs(ns: number): string {
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)}ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(2)}us`;
  return `${ns.toFixed(1)}ns`;
}

function fmtSignedPct(pct: number): string {
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

function fmtSignedBytes(delta: number): string {
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta} B`;
}

function speedupPct(beforeNs: number, afterNs: number): number {
  if (beforeNs <= 0) return 0;
  return ((beforeNs - afterNs) / beforeNs) * 100;
}

function diffKeys(beforeKeys: string[], afterKeys: string[]): { missingInAfter: string[]; extraInAfter: string[] } {
  const beforeSet = new Set(beforeKeys);
  const afterSet = new Set(afterKeys);
  return {
    missingInAfter: beforeKeys.filter((k) => !afterSet.has(k)),
    extraInAfter: afterKeys.filter((k) => !beforeSet.has(k)),
  };
}

function checkCommonSourceMeta(
  beforeMeta: { runtimeResolvedFromSource?: boolean } | undefined,
  afterMeta: { runtimeResolvedFromSource?: boolean } | undefined,
  mismatches: string[]
): void {
  if (beforeMeta?.runtimeResolvedFromSource !== true) {
    mismatches.push(
      `before.meta.runtimeResolvedFromSource=${String(beforeMeta?.runtimeResolvedFromSource)} (expected true)`
    );
  }
  if (afterMeta?.runtimeResolvedFromSource !== true) {
    mismatches.push(
      `after.meta.runtimeResolvedFromSource=${String(afterMeta?.runtimeResolvedFromSource)} (expected true)`
    );
  }
}

function compareHotPaths(before: HotPathsReport, after: HotPathsReport): void {
  const mismatches: string[] = [];
  checkCommonSourceMeta(before.meta, after.meta, mismatches);

  if (before.meta?.exposeGc !== after.meta?.exposeGc) {
    mismatches.push(
      `meta.exposeGc mismatch: before=${String(before.meta?.exposeGc)} after=${String(after.meta?.exposeGc)}`
    );
  }
  if (before.meta?.rounds !== after.meta?.rounds) {
    mismatches.push(`meta.rounds mismatch: before=${String(before.meta?.rounds)} after=${String(after.meta?.rounds)}`);
  }

  const afterMap = new Map(after.results.map((r) => [r.name, r]));
  const { missingInAfter, extraInAfter } = diffKeys(
    before.results.map((r) => r.name),
    after.results.map((r) => r.name)
  );

  const rows = before.results
    .filter((b) => afterMap.has(b.name))
    .map((b) => {
      const a = afterMap.get(b.name)!;
      if (b.iterations !== a.iterations) {
        mismatches.push(
          `iterations mismatch on ${b.name}: before=${String(b.iterations)} after=${String(a.iterations)}`
        );
      }
      const medPct = speedupPct(b.medianNsPerOp, a.medianNsPerOp);
      const minPct = speedupPct(b.minNsPerOp, a.minNsPerOp);
      // require median speedup to clear the gate and min not to regress
      const status =
        medPct < REGRESS_THRESHOLD || minPct < REGRESS_THRESHOLD
          ? "REGRESS"
          : medPct >= MIN_SPEEDUP && minPct >= 0
            ? "PASS_GATE"
            : "~";
      return {
        name: b.name,
        beforeMedNs: b.medianNsPerOp,
        afterMedNs: a.medianNsPerOp,
        medSpeedupPct: Number(medPct.toFixed(2)),
        beforeMinNs: b.minNsPerOp,
        afterMinNs: a.minNsPerOp,
        minSpeedupPct: Number(minPct.toFixed(2)),
        status,
      };
    });

  const summary = {
    type: "hot-paths",
    minSpeedupGate: MIN_SPEEDUP,
    total: rows.length,
    passGate: rows.filter((r) => r.status === "PASS_GATE").length,
    regressions: rows.filter((r) => r.status === "REGRESS").length,
    missingInAfter,
    extraInAfter,
    mismatches,
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify({ summary, rows }, null, 2)}\n`);
  } else {
    console.log(
      `Hot-Paths Diff | gate: med>=+${MIN_SPEEDUP}% & min>=0% | regress<${REGRESS_THRESHOLD}% | pass=${summary.passGate} regress=${summary.regressions}/${summary.total}\n`
    );
    const w = Math.max(24, ...rows.map((r) => r.name.length));
    const header = [
      "benchmark".padEnd(w),
      "bef med".padStart(9),
      "aft med".padStart(9),
      "med Δ%".padStart(8),
      "bef min".padStart(9),
      "aft min".padStart(9),
      "min Δ%".padStart(8),
      "status",
    ].join("  ");
    console.log(header);
    console.log("-".repeat(header.length + 4));
    for (const r of rows) {
      console.log(
        [
          r.name.padEnd(w),
          fmtNs(r.beforeMedNs).padStart(9),
          fmtNs(r.afterMedNs).padStart(9),
          fmtSignedPct(r.medSpeedupPct).padStart(8),
          fmtNs(r.beforeMinNs).padStart(9),
          fmtNs(r.afterMinNs).padStart(9),
          fmtSignedPct(r.minSpeedupPct).padStart(8),
          r.status,
        ].join("  ")
      );
    }
    if (missingInAfter.length > 0)
      console.error(`\nMISSING_IN_AFTER (${missingInAfter.length}): ${missingInAfter.join(", ")}`);
    if (extraInAfter.length > 0) console.error(`EXTRA_IN_AFTER (${extraInAfter.length}): ${extraInAfter.join(", ")}`);
    if (mismatches.length > 0) {
      console.error(`\nMETA_MISMATCH (${mismatches.length}):`);
      for (const m of mismatches) console.error(`  - ${m}`);
    }
  }

  const mismatchFailed = mismatches.length > 0 && !allowMismatch;
  const strictFailed = strictMode && (summary.regressions > 0 || missingInAfter.length > 0);
  if (mismatchFailed || strictFailed) process.exit(1);
}

function compareThreeAxes(before: ThreeAxesReport, after: ThreeAxesReport): void {
  const mismatches: string[] = [];
  checkCommonSourceMeta(before.meta, after.meta, mismatches);

  if (before.meta?.memorySampleCount !== after.meta?.memorySampleCount) {
    mismatches.push(
      `meta.memorySampleCount mismatch: before=${String(before.meta?.memorySampleCount)} after=${String(after.meta?.memorySampleCount)}`
    );
  }

  const afterBundles = new Map(after.bundles.map((b) => [b.fixture, b]));
  const bundleDiff = diffKeys(
    before.bundles.map((b) => b.fixture),
    after.bundles.map((b) => b.fixture)
  );
  const bundleRows = before.bundles
    .filter((b) => afterBundles.has(b.fixture))
    .map((b) => {
      const a = afterBundles.get(b.fixture)!;
      if (b.resolvedFromSource !== true || a.resolvedFromSource !== true) {
        mismatches.push(`bundle ${b.fixture} was not resolved from @zod/source`);
      }
      const rawDelta = a.minifiedBytes - b.minifiedBytes;
      const gzipDelta = a.gzipBytes - b.gzipBytes;
      const status = gzipDelta > 0 ? "BUNDLE_BLOAT" : gzipDelta < 0 ? "SMALLER" : "OK";
      return {
        fixture: b.fixture,
        beforeRaw: b.minifiedBytes,
        afterRaw: a.minifiedBytes,
        rawDelta,
        beforeGzip: b.gzipBytes,
        afterGzip: a.gzipBytes,
        gzipDelta,
        status,
      };
    });

  const afterMem = new Map(after.memory.map((m) => [m.schema, m]));
  const memDiff = diffKeys(
    before.memory.map((m) => m.schema),
    after.memory.map((m) => m.schema)
  );
  const memoryRows = before.memory
    .filter((m) => afterMem.has(m.schema))
    .map((m) => {
      const a = afterMem.get(m.schema)!;
      if (m.count !== a.count) {
        mismatches.push(`memory count mismatch on ${m.schema}: before=${String(m.count)} after=${String(a.count)}`);
      }
      const delta = Number((a.medianBytesEach - m.medianBytesEach).toFixed(1));
      const pct = m.medianBytesEach > 0 ? Number(((delta / m.medianBytesEach) * 100).toFixed(2)) : 0;
      const status = pct > 2 ? "MEM_UP" : pct <= -5 ? "MEM_SAVED" : "OK";
      return {
        schema: m.schema,
        beforeBytes: m.medianBytesEach,
        afterBytes: a.medianBytesEach,
        deltaBytes: delta,
        deltaPct: pct,
        status,
      };
    });

  const missingInAfter = [
    ...bundleDiff.missingInAfter.map((k) => `bundle:${k}`),
    ...memDiff.missingInAfter.map((k) => `memory:${k}`),
  ];
  const extraInAfter = [
    ...bundleDiff.extraInAfter.map((k) => `bundle:${k}`),
    ...memDiff.extraInAfter.map((k) => `memory:${k}`),
  ];

  const summary = {
    type: "three-axes",
    bundleBloatCount: bundleRows.filter((r) => r.status === "BUNDLE_BLOAT").length,
    bundleSmallerCount: bundleRows.filter((r) => r.status === "SMALLER").length,
    memUpCount: memoryRows.filter((r) => r.status === "MEM_UP").length,
    memSavedCount: memoryRows.filter((r) => r.status === "MEM_SAVED").length,
    missingInAfter,
    extraInAfter,
    mismatches,
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify({ summary, bundles: bundleRows, memory: memoryRows }, null, 2)}\n`);
  } else {
    console.log(
      `Three-Axes Diff | bloat=${summary.bundleBloatCount} smaller=${summary.bundleSmallerCount} | memUp=${summary.memUpCount} memSaved=${summary.memSavedCount}\n`
    );
    console.log("=== Bundle Size Deltas ===");
    const bW = Math.max(18, ...bundleRows.map((r) => r.fixture.length));
    const bHead = [
      "fixture".padEnd(bW),
      "raw bef".padStart(9),
      "raw aft".padStart(9),
      "raw Δ".padStart(8),
      "gz bef".padStart(8),
      "gz aft".padStart(8),
      "gz Δ".padStart(8),
      "status",
    ].join("  ");
    console.log(bHead);
    console.log("-".repeat(bHead.length + 6));
    for (const r of bundleRows) {
      console.log(
        [
          r.fixture.padEnd(bW),
          `${r.beforeRaw} B`.padStart(9),
          `${r.afterRaw} B`.padStart(9),
          fmtSignedBytes(r.rawDelta).padStart(8),
          `${r.beforeGzip} B`.padStart(8),
          `${r.afterGzip} B`.padStart(8),
          fmtSignedBytes(r.gzipDelta).padStart(8),
          r.status,
        ].join("  ")
      );
    }

    console.log("\n=== Retained Memory Deltas ===");
    const mW = Math.max(24, ...memoryRows.map((r) => r.schema.length));
    const mHead = [
      "schema".padEnd(mW),
      "before".padStart(9),
      "after".padStart(9),
      "delta".padStart(9),
      "Δ%".padStart(8),
      "status",
    ].join("  ");
    console.log(mHead);
    console.log("-".repeat(mHead.length + 4));
    for (const r of memoryRows) {
      const sign = r.deltaBytes > 0 ? "+" : "";
      console.log(
        [
          r.schema.padEnd(mW),
          `${r.beforeBytes.toFixed(1)}`.padStart(9),
          `${r.afterBytes.toFixed(1)}`.padStart(9),
          `${sign}${r.deltaBytes.toFixed(1)}`.padStart(9),
          fmtSignedPct(r.deltaPct).padStart(8),
          r.status,
        ].join("  ")
      );
    }

    if (missingInAfter.length > 0)
      console.error(`\nMISSING_IN_AFTER (${missingInAfter.length}): ${missingInAfter.join(", ")}`);
    if (extraInAfter.length > 0) console.error(`EXTRA_IN_AFTER (${extraInAfter.length}): ${extraInAfter.join(", ")}`);
    if (mismatches.length > 0) {
      console.error(`\nMETA_MISMATCH (${mismatches.length}):`);
      for (const m of mismatches) console.error(`  - ${m}`);
    }
  }

  const mismatchFailed = mismatches.length > 0 && !allowMismatch;
  const strictFailed = strictMode && (summary.bundleBloatCount > 0 || missingInAfter.length > 0);
  if (mismatchFailed || strictFailed) process.exit(1);
}

if (Array.isArray(beforeDoc.results) && Array.isArray(afterDoc.results)) {
  compareHotPaths(beforeDoc as HotPathsReport, afterDoc as HotPathsReport);
} else if (
  Array.isArray(beforeDoc.bundles) &&
  Array.isArray(afterDoc.bundles) &&
  Array.isArray(beforeDoc.memory) &&
  Array.isArray(afterDoc.memory)
) {
  compareThreeAxes(beforeDoc as ThreeAxesReport, afterDoc as ThreeAxesReport);
} else {
  console.error("Unrecognized or mismatched snapshot formats (expected two hot-paths or two three-axes JSON files).");
  process.exit(1);
}
