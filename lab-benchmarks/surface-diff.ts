import * as z from "zod";

interface DescriptorSummary {
  enumerable: boolean;
  writable: boolean;
  configurable: boolean;
  hasGet: boolean;
  hasSet: boolean;
}

interface ProtoMemberSummary extends DescriptorSummary {
  foundOn: string;
}

interface TargetSnapshot {
  label: string;
  ownPropCount: number;
  ownPropNames: string[];
  ownDescriptors: Record<string, DescriptorSummary>;
  protoDescriptors: Record<string, ProtoMemberSummary>;
  aliases: Record<string, boolean>;
  fastMode: {
    first: "fast" | "DICT" | "n/a";
    second: "fast" | "DICT" | "n/a";
    zodInternals?: "fast" | "DICT" | "n/a";
    zodDef?: "fast" | "DICT" | "n/a";
  };
}

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const allowDist = args.includes("--allow-dist");

function isSourcePath(resolved: string): boolean {
  const normalized = resolved.replace(/\\/g, "/");
  return /\/packages\/zod\/src\/.+\.ts$/.test(normalized);
}

const zodResolved = import.meta.resolve("zod");
const runtimeResolvedFromSource = isSourcePath(zodResolved);
if (!runtimeResolvedFromSource && !allowDist) {
  throw new Error(
    `Expected @zod/source resolution under packages/zod/src/*.ts (got zod=${zodResolved}). Run with --conditions @zod/source or pass --allow-dist.`
  );
}

const hasFastProperties: ((o: object) => boolean) | null = (() => {
  try {
    // biome-ignore lint/security/noGlobalEval: V8 natives syntax requires eval when --allow-natives-syntax is passed
    return eval("(o) => %HasFastProperties(o)") as (o: object) => boolean;
  } catch {
    return null;
  }
})();

function fastLabel(obj: unknown): "fast" | "DICT" | "n/a" {
  if (!hasFastProperties || !obj || typeof obj !== "object") return "n/a";
  return hasFastProperties(obj) ? "fast" : "DICT";
}

function keyName(k: string | symbol): string {
  return typeof k === "symbol" ? k.toString() : k;
}

function summarizeDescriptor(d: PropertyDescriptor): DescriptorSummary {
  return {
    enumerable: Boolean(d.enumerable),
    writable: Boolean(d.writable),
    configurable: Boolean(d.configurable),
    hasGet: typeof d.get === "function",
    hasSet: typeof d.set === "function",
  };
}

function findProtoMember(obj: object, prop: string): ProtoMemberSummary | null {
  let proto: object | null = Object.getPrototypeOf(obj);
  while (proto && proto !== Object.prototype) {
    const desc = Object.getOwnPropertyDescriptor(proto, prop);
    if (desc) {
      const ctorName =
        typeof (proto as { constructor?: { name?: string } }).constructor?.name === "string"
          ? (proto as { constructor: { name: string } }).constructor.name
          : "proto";
      return { foundOn: ctorName, ...summarizeDescriptor(desc) };
    }
    proto = Object.getPrototypeOf(proto);
  }
  return null;
}

const KEY_MEMBERS = [
  "value",
  "values",
  "unwrap",
  "removeDefault",
  "removeCatch",
  "message",
  "toString",
  "spa",
  "safeParseAsync",
] as const;

const targets: Array<[string, () => object]> = [
  ["z.string()", () => z.string()],
  ['z.literal("a")', () => z.literal("a")],
  ['z.literal(["a","b"])', () => z.literal(["a", "b"])],
  ['z.enum(["a","b"])', () => z.enum(["a", "b"])],
  ["z.object({a: z.string()})", () => z.object({ a: z.string() })],
  ["z.string().optional()", () => z.string().optional()],
  ['z.string().default("x")', () => z.string().default("x")],
  ['z.string().catch("x")', () => z.string().catch("x")],
  ["z.lazy(() => z.string())", () => z.lazy(() => z.string())],
  ["z.string().safeParse(1).error", () => z.string().safeParse(1).error!],
];

function snapshotTarget(label: string, factory: () => object): TargetSnapshot {
  const first = factory();
  const second = factory();

  // sample fast-mode before reading prototype getters that materialize own properties onto first
  const secondInternals = (second as { _zod?: { def?: object } })._zod;
  const fastMode: TargetSnapshot["fastMode"] = {
    first: fastLabel(first),
    second: fastLabel(second),
    ...(secondInternals ? { zodInternals: fastLabel(secondInternals), zodDef: fastLabel(secondInternals.def) } : {}),
  };

  const keys = Reflect.ownKeys(first);
  const ownPropNames = keys.map(keyName).sort();
  const ownDescriptors: Record<string, DescriptorSummary> = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(first, k);
    if (d) ownDescriptors[keyName(k)] = summarizeDescriptor(d);
  }

  const protoDescriptors: Record<string, ProtoMemberSummary> = {};
  for (const member of KEY_MEMBERS) {
    const found = findProtoMember(first, member);
    if (found) protoDescriptors[member] = found;
  }

  const rec = first as Record<string, unknown>;
  const aliases: Record<string, boolean> = {};
  if ("spa" in rec || "safeParseAsync" in rec) {
    aliases["spa === safeParseAsync"] = rec.spa === rec.safeParseAsync;
  }
  if ("removeDefault" in rec && "unwrap" in rec) {
    aliases["removeDefault === unwrap"] = rec.removeDefault === rec.unwrap;
  }
  if ("removeCatch" in rec && "unwrap" in rec) {
    aliases["removeCatch === unwrap"] = rec.removeCatch === rec.unwrap;
  }

  return {
    label,
    ownPropCount: keys.length,
    ownPropNames,
    ownDescriptors,
    protoDescriptors,
    aliases,
    fastMode,
  };
}

const snapshots = targets.map(([label, factory]) => snapshotTarget(label, factory));
const report = {
  meta: {
    node: process.version,
    nativesSyntax: hasFastProperties !== null,
    runtimeResolvedFromSource,
  },
  snapshots,
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log(`Zod v4 Property-Surface Snapshot | node=${report.meta.node} | natives=${report.meta.nativesSyntax}\n`);
  const w = Math.max(28, ...snapshots.map((s) => s.label.length));
  console.log(
    `${"target".padEnd(w)}  ${"own".padStart(3)}  ${"1st".padEnd(4)}  ${"2nd".padEnd(4)}  ${"_zod".padEnd(4)}  ${"def".padEnd(4)}  aliases`
  );
  console.log("-".repeat(w + 52));
  for (const s of snapshots) {
    const aliasStr = Object.entries(s.aliases)
      .map(([k, v]) => `${k}:${v}`)
      .join(", ");
    console.log(
      `${s.label.padEnd(w)}  ${String(s.ownPropCount).padStart(3)}  ${s.fastMode.first.padEnd(4)}  ${s.fastMode.second.padEnd(4)}  ${(s.fastMode.zodInternals ?? "-").padEnd(4)}  ${(s.fastMode.zodDef ?? "-").padEnd(4)}  ${aliasStr}`
    );
  }
  console.log("\n=== Key Member Descriptors (own & prototype) ===");
  for (const s of snapshots) {
    const protoKeys = Object.keys(s.protoDescriptors);
    const ownStr = s.ownPropNames.join(", ");
    const protoStr = protoKeys
      .map((k) => {
        const p = s.protoDescriptors[k]!;
        const flags = `${p.hasGet ? "get" : ""}${p.hasSet ? "/set" : ""}${!p.hasGet && !p.hasSet ? (p.writable ? "val:w" : "val:ro") : ""}:${p.enumerable ? "e" : "-"}${p.configurable ? "c" : "-"}`;
        return `${k}@${p.foundOn}(${flags})`;
      })
      .join(", ");
    console.log(`${s.label}`);
    console.log(`  own[${s.ownPropCount}]: ${ownStr}`);
    if (protoStr) console.log(`  proto: ${protoStr}`);
  }
}
