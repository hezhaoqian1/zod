import os from "node:os";
import { performance } from "node:perf_hooks";
import * as z from "zod";
import * as zm from "zod/mini";

const exposeGc = (): (() => void) | undefined => (globalThis as { gc?: () => void }).gc;

interface BenchResult {
  name: string;
  category: string;
  mode: "runtime" | "compiled" | "mini";
  compiledStatus?: "aot" | "fallback";
  iterations: number;
  rounds: number;
  minNsPerOp: number;
  medianNsPerOp: number;
  minOpsPerSec: number;
  medianOpsPerSec: number;
}

interface BenchCase {
  name: string;
  category: string;
  mode: "runtime" | "compiled" | "mini";
  compiledStatus?: "aot" | "fallback";
  iterations: number;
  async?: boolean;
  verify: () => void;
  run: (iterations: number) => number | Promise<number>;
}

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const fullMode = args.includes("--full");
const allowDist = args.includes("--allow-dist");
const allowNoGc = args.includes("--allow-no-gc");
const filterArg = args.find((a) => a.startsWith("--filter="))?.slice("--filter=".length);
const defaultRounds = fullMode ? 9 : 5;
const roundsArg = Number(args.find((a) => a.startsWith("--rounds="))?.slice("--rounds=".length) ?? defaultRounds);
const ROUNDS = Number.isFinite(roundsArg) && roundsArg >= 1 ? Math.floor(roundsArg) : defaultRounds;
const ITER_SCALE = fullMode ? 1 : 0.4;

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
if (typeof exposeGc() !== "function" && !allowNoGc) {
  throw new Error("Expected --expose-gc for reproducible timing. Run with --expose-gc or pass --allow-no-gc.");
}

function collectGc(): void {
  const fn = exposeGc();
  if (typeof fn === "function") {
    for (let i = 0; i < 4; i++) fn();
  }
}

function tryCompile<T extends z.ZodType>(schema: T): { schema: T; status: "aot" | "fallback" } {
  try {
    return { schema: z.compile(schema, { strict: true }), status: "aot" };
  } catch {
    return { schema: z.compile(schema), status: "fallback" };
  }
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

// 1. deep nested object (4 levels, 15 fields including optionals and defaults)
const deepObjSchema = z.object({
  id: z.number(),
  name: z.string(),
  active: z.boolean(),
  role: z.enum(["admin", "editor", "viewer"]),
  tag: z.string().optional(),
  meta: z.object({
    createdAt: z.string(),
    version: z.number().default(1),
    flags: z.string().optional(),
    owner: z.object({
      email: z.string(),
      org: z.string(),
      tier: z.enum(["free", "pro", "enterprise"]),
      limits: z.object({
        maxRequests: z.number(),
        burst: z.number().default(10),
        region: z.string().optional(),
        retries: z.number(),
      }),
    }),
  }),
});
const deepObjCompiled = tryCompile(deepObjSchema);

const deepObjMiniSchema = zm.object({
  id: zm.number(),
  name: zm.string(),
  active: zm.boolean(),
  role: zm.enum(["admin", "editor", "viewer"]),
  tag: zm.optional(zm.string()),
  meta: zm.object({
    createdAt: zm.string(),
    version: zm._default(zm.number(), 1),
    flags: zm.optional(zm.string()),
    owner: zm.object({
      email: zm.string(),
      org: zm.string(),
      tier: zm.enum(["free", "pro", "enterprise"]),
      limits: zm.object({
        maxRequests: zm.number(),
        burst: zm._default(zm.number(), 10),
        region: zm.optional(zm.string()),
        retries: zm.number(),
      }),
    }),
  }),
});

const deepObjInput = {
  id: 42,
  name: "widget-alpha",
  active: true,
  role: "admin",
  meta: {
    createdAt: "2026-05-01T00:00:00Z",
    flags: "beta",
    owner: {
      email: "owner@example.com",
      org: "acme",
      tier: "enterprise",
      limits: {
        maxRequests: 10_000,
        region: "us-east-1",
        retries: 3,
      },
    },
  },
};

// 2. large arrays (1k objects and 10k primitives)
const itemObjSchema = z.object({
  id: z.number(),
  name: z.string(),
  active: z.boolean(),
  score: z.number(),
});
const arrObj1kSchema = z.array(itemObjSchema);
const arrObj1kCompiled = tryCompile(arrObj1kSchema);
const arrObj1kInput = Array.from({ length: 1_000 }, (_, i) => ({
  id: i,
  name: `item-${i}`,
  active: i % 2 === 0,
  score: i * 1.5,
}));

const arrPrim10kSchema = z.array(z.number());
const arrPrim10kCompiled = tryCompile(arrPrim10kSchema);
const arrPrim10kInput = Array.from({ length: 10_000 }, (_, i) => i * 0.5);

// 3. discriminated union (10 branches)
const discUnion10Schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("k0"), a: z.string(), n: z.number() }),
  z.object({ kind: z.literal("k1"), b: z.number(), flag: z.boolean() }),
  z.object({ kind: z.literal("k2"), c: z.string(), count: z.number() }),
  z.object({ kind: z.literal("k3"), d: z.boolean(), code: z.string() }),
  z.object({ kind: z.literal("k4"), e: z.number(), label: z.string() }),
  z.object({ kind: z.literal("k5"), f: z.string(), score: z.number() }),
  z.object({ kind: z.literal("k6"), g: z.boolean(), tag: z.string() }),
  z.object({ kind: z.literal("k7"), h: z.number(), ok: z.boolean() }),
  z.object({ kind: z.literal("k8"), i: z.string(), idx: z.number() }),
  z.object({ kind: z.literal("k9"), j: z.number(), name: z.string() }),
]);
const discUnion10Compiled = tryCompile(discUnion10Schema);
const discFirstInput = { kind: "k0", a: "first", n: 1 };
const discMidInput = { kind: "k4", e: 44, label: "middle" };
const discLastInput = { kind: "k9", j: 99, name: "last" };

// 4. regular union (5 branches)
const union5Schema = z.union([
  z.object({ typeA: z.number(), text: z.string() }),
  z.object({ typeB: z.string(), active: z.boolean() }),
  z.object({ typeC: z.boolean(), score: z.number() }),
  z.object({ typeD: z.array(z.number()), tag: z.string() }),
  z.object({ typeE: z.string(), count: z.number(), enabled: z.boolean() }),
]);
const union5Compiled = tryCompile(union5Schema);
const unionFirstInput = { typeA: 10, text: "hello" };
const unionLastInput = { typeE: "tail", count: 5, enabled: true };

// 5. records
const record50Schema = z.record(z.string(), z.number());
const record50Compiled = tryCompile(record50Schema);
const record50Input: Record<string, number> = {};
for (let i = 0; i < 50; i++) record50Input[`key_${i}`] = i * 3;

const partialRecordSchema = z.partialRecord(z.enum(["a", "b", "c", "d", "e", "f", "g", "h"]), z.string());
const partialRecordCompiled = tryCompile(partialRecordSchema);
const partialRecordInput = { a: "alpha", c: "gamma", e: "epsilon", g: "eta", h: "theta" };

// 6. tuple (required, optional, rest)
const tupleSchema = z.tuple([z.string(), z.number(), z.boolean().optional()], z.string());
const tupleCompiled = tryCompile(tupleSchema);
const tupleInput = ["head", 42, true, "r1", "r2"];

// 7. intersection (two 5-key objects)
const interLeft = z.object({ a1: z.string(), a2: z.number(), a3: z.boolean(), a4: z.string(), a5: z.number() });
const interRight = z.object({ b1: z.string(), b2: z.number(), b3: z.boolean(), b4: z.string(), b5: z.number() });
const interSchema = z.intersection(interLeft, interRight);
const interCompiled = tryCompile(interSchema);
const interInput = {
  a1: "x",
  a2: 1,
  a3: true,
  a4: "y",
  a5: 2,
  b1: "p",
  b2: 3,
  b3: false,
  b4: "q",
  b5: 4,
};

// 8. coerce
const coerceNumSchema = z.coerce.number();
const coerceStrSchema = z.coerce.string();
const coerceBoolSchema = z.coerce.boolean();
const coerceDateSchema = z.coerce.date();
const coerceBigIntSchema = z.coerce.bigint();

// 9. pipe, transform, and preprocess
const pipeChainSchema = z
  .string()
  .trim()
  .transform((s) => s.length)
  .pipe(z.number().min(1));
const pipeChainCompiled = tryCompile(pipeChainSchema);

const preprocessSchema = z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(1));
const preprocessCompiled = tryCompile(preprocessSchema);

// 10. async refine
const asyncObjSchema = z
  .object({ id: z.number(), name: z.string() })
  .refine(async (v) => v.id > 0 && v.name.length > 0);
const asyncObjInput = { id: 7, name: "async-item" };

const asyncArrSchema = z.array(z.number().refine(async (n) => n >= 0));
const asyncArrInput = Array.from({ length: 20 }, (_, i) => i);

// 11. string checks
const startsWithSchema = z.string().startsWith("https://");
const startsWithCompiled = tryCompile(startsWithSchema);
const startsWithInput = "https://example.com/api/v4/items";

const endsWithSchema = z.string().endsWith(".json");
const endsWithCompiled = tryCompile(endsWithSchema);
const endsWithInput = "config/production/settings.json";

const includesPosSchema = z.string().includes("needle", { position: 7 });
const includesPosCompiled = tryCompile(includesPosSchema);
const includesPosInput = "prefix-needle-suffix-payload";

const creditCardSchema = z.creditCard();
const creditCardCompiled = tryCompile(creditCardSchema);
const creditCardInput = "4532-0151-1283-0366";

const emailSchema = z.email();
const emailCompiled = tryCompile(emailSchema);
const emailInput = "alice.smith+lab@sub.example.com";

const uuidSchema = z.uuid();
const uuidCompiled = tryCompile(uuidSchema);
const uuidInput = "550e8400-e29b-41d4-a716-446655440000";

// 12. failure path
const failObjSchema = z.object({ a: z.string(), b: z.number(), c: z.boolean() });
const failObjCompiled = tryCompile(failObjSchema);
const failObjBadInput = { a: 123, b: "not-a-number", c: null };

const cases: BenchCase[] = [
  // 1. deep nested object
  {
    name: "deepObject.parse",
    category: "object",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      const out = deepObjSchema.parse(deepObjInput);
      if (out.meta.version !== 1 || out.meta.owner.limits.burst !== 10) throw new Error("deepObject verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = deepObjSchema.parse(deepObjInput);
        sink += out.id + out.meta.version + out.meta.owner.limits.burst;
      }
      return sink;
    },
  },
  {
    name: "deepObject.safeParse",
    category: "object",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      const out = deepObjSchema.safeParse(deepObjInput);
      if (!out.success) throw new Error("deepObject safeParse verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = deepObjSchema.safeParse(deepObjInput);
        if (out.success) sink += out.data.id + out.data.meta.version;
      }
      return sink;
    },
  },
  {
    name: "deepObject.parse [compiled]",
    category: "object",
    mode: "compiled",
    compiledStatus: deepObjCompiled.status,
    iterations: 15_000,
    verify: () => {
      const out = deepObjCompiled.schema.parse(deepObjInput);
      if (out.meta.version !== 1) throw new Error("deepObject compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = deepObjCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(deepObjInput);
        sink += out.id + out.meta.version + out.meta.owner.limits.burst;
      }
      return sink;
    },
  },
  {
    name: "deepObject.safeParse [compiled]",
    category: "object",
    mode: "compiled",
    compiledStatus: deepObjCompiled.status,
    iterations: 15_000,
    verify: () => {
      const out = deepObjCompiled.schema.safeParse(deepObjInput);
      if (!out.success) throw new Error("deepObject compiled safeParse verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = deepObjCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.safeParse(deepObjInput);
        if (out.success) sink += out.data.id + out.data.meta.version;
      }
      return sink;
    },
  },
  {
    name: "deepObject.parse [mini]",
    category: "object",
    mode: "mini",
    iterations: 10_000,
    verify: () => {
      const out = deepObjMiniSchema.parse(deepObjInput);
      if (out.meta.version !== 1) throw new Error("deepObject mini verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = deepObjMiniSchema.parse(deepObjInput);
        sink += out.id + out.meta.version + out.meta.owner.limits.burst;
      }
      return sink;
    },
  },

  // 2. large arrays
  {
    name: "array.objects1k.parse",
    category: "array",
    mode: "runtime",
    iterations: 100,
    verify: () => {
      const out = arrObj1kSchema.parse(arrObj1kInput);
      if (out.length !== 1_000) throw new Error("arrObj1k verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = arrObj1kSchema.parse(arrObj1kInput);
        sink += out.length + out[999]!.id;
      }
      return sink;
    },
  },
  {
    name: "array.objects1k.parse [compiled]",
    category: "array",
    mode: "compiled",
    compiledStatus: arrObj1kCompiled.status,
    iterations: 200,
    verify: () => {
      const out = arrObj1kCompiled.schema.parse(arrObj1kInput);
      if (out.length !== 1_000) throw new Error("arrObj1k compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = arrObj1kCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(arrObj1kInput);
        sink += out.length + out[999]!.id;
      }
      return sink;
    },
  },
  {
    name: "array.primitives10k.parse",
    category: "array",
    mode: "runtime",
    iterations: 100,
    verify: () => {
      const out = arrPrim10kSchema.parse(arrPrim10kInput);
      if (out.length !== 10_000) throw new Error("arrPrim10k verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = arrPrim10kSchema.parse(arrPrim10kInput);
        sink += out.length + out[9_999]!;
      }
      return sink;
    },
  },
  {
    name: "array.primitives10k.parse [compiled]",
    category: "array",
    mode: "compiled",
    compiledStatus: arrPrim10kCompiled.status,
    iterations: 200,
    verify: () => {
      const out = arrPrim10kCompiled.schema.parse(arrPrim10kInput);
      if (out.length !== 10_000) throw new Error("arrPrim10k compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = arrPrim10kCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(arrPrim10kInput);
        sink += out.length + out[9_999]!;
      }
      return sink;
    },
  },

  // 3. discriminated union (10 branches)
  {
    name: "discUnion10.first.parse",
    category: "discriminatedUnion",
    mode: "runtime",
    iterations: 50_000,
    verify: () => {
      const out = discUnion10Schema.parse(discFirstInput);
      if (out.kind !== "k0") throw new Error("discUnion10 first verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = discUnion10Schema.parse(discFirstInput);
        sink += out.kind.length;
      }
      return sink;
    },
  },
  {
    name: "discUnion10.middle.parse",
    category: "discriminatedUnion",
    mode: "runtime",
    iterations: 50_000,
    verify: () => {
      const out = discUnion10Schema.parse(discMidInput);
      if (out.kind !== "k4") throw new Error("discUnion10 middle verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = discUnion10Schema.parse(discMidInput);
        sink += out.kind.length;
      }
      return sink;
    },
  },
  {
    name: "discUnion10.last.parse",
    category: "discriminatedUnion",
    mode: "runtime",
    iterations: 50_000,
    verify: () => {
      const out = discUnion10Schema.parse(discLastInput);
      if (out.kind !== "k9") throw new Error("discUnion10 last verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = discUnion10Schema.parse(discLastInput);
        sink += out.kind.length;
      }
      return sink;
    },
  },
  {
    name: "discUnion10.first.parse [compiled]",
    category: "discriminatedUnion",
    mode: "compiled",
    compiledStatus: discUnion10Compiled.status,
    iterations: 100_000,
    verify: () => {
      const out = discUnion10Compiled.schema.parse(discFirstInput);
      if (out.kind !== "k0") throw new Error("discUnion10 first compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = discUnion10Compiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(discFirstInput);
        sink += out.kind.length;
      }
      return sink;
    },
  },
  {
    name: "discUnion10.middle.parse [compiled]",
    category: "discriminatedUnion",
    mode: "compiled",
    compiledStatus: discUnion10Compiled.status,
    iterations: 100_000,
    verify: () => {
      const out = discUnion10Compiled.schema.parse(discMidInput);
      if (out.kind !== "k4") throw new Error("discUnion10 middle compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = discUnion10Compiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(discMidInput);
        sink += out.kind.length;
      }
      return sink;
    },
  },
  {
    name: "discUnion10.last.parse [compiled]",
    category: "discriminatedUnion",
    mode: "compiled",
    compiledStatus: discUnion10Compiled.status,
    iterations: 100_000,
    verify: () => {
      const out = discUnion10Compiled.schema.parse(discLastInput);
      if (out.kind !== "k9") throw new Error("discUnion10 last compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = discUnion10Compiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(discLastInput);
        sink += out.kind.length;
      }
      return sink;
    },
  },

  // 4. union (5 branches)
  {
    name: "union5.first.parse",
    category: "union",
    mode: "runtime",
    iterations: 30_000,
    verify: () => {
      const out = union5Schema.parse(unionFirstInput);
      if (!("typeA" in out)) throw new Error("union5 first verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = union5Schema.parse(unionFirstInput);
        sink += "typeA" in out ? out.typeA : 0;
      }
      return sink;
    },
  },
  {
    name: "union5.last.parse",
    category: "union",
    mode: "runtime",
    iterations: 20_000,
    verify: () => {
      const out = union5Schema.parse(unionLastInput);
      if (!("typeE" in out)) throw new Error("union5 last verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = union5Schema.parse(unionLastInput);
        sink += "typeE" in out ? out.count : 0;
      }
      return sink;
    },
  },
  {
    name: "union5.first.parse [compiled]",
    category: "union",
    mode: "compiled",
    compiledStatus: union5Compiled.status,
    iterations: 60_000,
    verify: () => {
      const out = union5Compiled.schema.parse(unionFirstInput);
      if (!("typeA" in out)) throw new Error("union5 first compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = union5Compiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(unionFirstInput);
        sink += "typeA" in out ? out.typeA : 0;
      }
      return sink;
    },
  },
  {
    name: "union5.last.parse [compiled]",
    category: "union",
    mode: "compiled",
    compiledStatus: union5Compiled.status,
    iterations: 40_000,
    verify: () => {
      const out = union5Compiled.schema.parse(unionLastInput);
      if (!("typeE" in out)) throw new Error("union5 last compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = union5Compiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(unionLastInput);
        sink += "typeE" in out ? out.count : 0;
      }
      return sink;
    },
  },

  // 5. record & partialRecord
  {
    name: "record.stringNumber50.parse",
    category: "record",
    mode: "runtime",
    iterations: 3_000,
    verify: () => {
      const out = record50Schema.parse(record50Input);
      if (out.key_49 !== 147) throw new Error("record50 verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = record50Schema.parse(record50Input);
        sink += out.key_0! + out.key_49!;
      }
      return sink;
    },
  },
  {
    name: "record.stringNumber50.parse [compiled]",
    category: "record",
    mode: "compiled",
    compiledStatus: record50Compiled.status,
    iterations: 6_000,
    verify: () => {
      const out = record50Compiled.schema.parse(record50Input);
      if (out.key_49 !== 147) throw new Error("record50 compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = record50Compiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(record50Input);
        sink += out.key_0! + out.key_49!;
      }
      return sink;
    },
  },
  {
    name: "partialRecord.enumString.parse",
    category: "record",
    mode: "runtime",
    iterations: 15_000,
    verify: () => {
      const out = partialRecordSchema.parse(partialRecordInput);
      if (out.a !== "alpha") throw new Error("partialRecord verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = partialRecordSchema.parse(partialRecordInput);
        sink += (out.a?.length ?? 0) + (out.h?.length ?? 0);
      }
      return sink;
    },
  },
  {
    name: "partialRecord.enumString.parse [compiled]",
    category: "record",
    mode: "compiled",
    compiledStatus: partialRecordCompiled.status,
    iterations: 20_000,
    verify: () => {
      const out = partialRecordCompiled.schema.parse(partialRecordInput);
      if (out.a !== "alpha") throw new Error("partialRecord compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = partialRecordCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(partialRecordInput);
        sink += (out.a?.length ?? 0) + (out.h?.length ?? 0);
      }
      return sink;
    },
  },

  // 6. tuple
  {
    name: "tuple.mixedOptionalRest.parse",
    category: "tuple",
    mode: "runtime",
    iterations: 40_000,
    verify: () => {
      const out = tupleSchema.parse(tupleInput);
      if (out.length !== 5 || out[1] !== 42) throw new Error("tuple verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = tupleSchema.parse(tupleInput);
        sink += out[1] + out.length;
      }
      return sink;
    },
  },
  {
    name: "tuple.mixedOptionalRest.parse [compiled]",
    category: "tuple",
    mode: "compiled",
    compiledStatus: tupleCompiled.status,
    iterations: 80_000,
    verify: () => {
      const out = tupleCompiled.schema.parse(tupleInput);
      if (out.length !== 5 || out[1] !== 42) throw new Error("tuple compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = tupleCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(tupleInput);
        sink += out[1] + out.length;
      }
      return sink;
    },
  },

  // 7. intersection
  {
    name: "intersection.two5KeyObjects.parse",
    category: "intersection",
    mode: "runtime",
    iterations: 15_000,
    verify: () => {
      const out = interSchema.parse(interInput);
      if (out.a2 !== 1 || out.b5 !== 4) throw new Error("intersection verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = interSchema.parse(interInput);
        sink += out.a2 + out.b5;
      }
      return sink;
    },
  },
  {
    name: "intersection.two5KeyObjects.parse [compiled]",
    category: "intersection",
    mode: "compiled",
    compiledStatus: interCompiled.status,
    iterations: 20_000,
    verify: () => {
      const out = interCompiled.schema.parse(interInput);
      if (out.a2 !== 1 || out.b5 !== 4) throw new Error("intersection compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = interCompiled.schema;
      for (let i = 0; i < n; i++) {
        const out = s.parse(interInput);
        sink += out.a2 + out.b5;
      }
      return sink;
    },
  },

  // 8. coerce
  {
    name: "coerce.number.parse",
    category: "coerce",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (coerceNumSchema.parse("42.5") !== 42.5) throw new Error("coerce.number verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += coerceNumSchema.parse("42.5");
      return sink;
    },
  },
  {
    name: "coerce.string.parse",
    category: "coerce",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (coerceStrSchema.parse(12345) !== "12345") throw new Error("coerce.string verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += coerceStrSchema.parse(12345).length;
      return sink;
    },
  },
  {
    name: "coerce.boolean.parse",
    category: "coerce",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (coerceBoolSchema.parse("true") !== true) throw new Error("coerce.boolean verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += coerceBoolSchema.parse("true") ? 1 : 0;
      return sink;
    },
  },
  {
    name: "coerce.date.parse",
    category: "coerce",
    mode: "runtime",
    iterations: 30_000,
    verify: () => {
      if (Number.isNaN(coerceDateSchema.parse("2026-01-15T12:00:00.000Z").getTime()))
        throw new Error("coerce.date verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += coerceDateSchema.parse("2026-01-15T12:00:00.000Z").getTime();
      return sink;
    },
  },
  {
    name: "coerce.bigint.parse",
    category: "coerce",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (coerceBigIntSchema.parse("9007199254740993") !== 9007199254740993n)
        throw new Error("coerce.bigint verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += Number(coerceBigIntSchema.parse("9007199254740993") & 0xffn);
      return sink;
    },
  },

  // 9. pipe, transform, and preprocess
  {
    name: "pipe.stringTrimTransformPipe.parse",
    category: "pipe",
    mode: "runtime",
    iterations: 40_000,
    verify: () => {
      if (pipeChainSchema.parse("  hello world  ") !== 11) throw new Error("pipeChain verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += pipeChainSchema.parse("  hello world  ");
      return sink;
    },
  },
  {
    name: "pipe.stringTrimTransformPipe.parse [compiled]",
    category: "pipe",
    mode: "compiled",
    compiledStatus: pipeChainCompiled.status,
    iterations: 60_000,
    verify: () => {
      if (pipeChainCompiled.schema.parse("  hello world  ") !== 11) throw new Error("pipeChain compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = pipeChainCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse("  hello world  ");
      return sink;
    },
  },
  {
    name: "preprocess.trimString.parse",
    category: "pipe",
    mode: "runtime",
    iterations: 40_000,
    verify: () => {
      if (preprocessSchema.parse("  hello  ") !== "hello") throw new Error("preprocess verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += preprocessSchema.parse("  hello  ").length;
      return sink;
    },
  },
  {
    name: "preprocess.trimString.parse [compiled]",
    category: "pipe",
    mode: "compiled",
    compiledStatus: preprocessCompiled.status,
    iterations: 60_000,
    verify: () => {
      if (preprocessCompiled.schema.parse("  hello  ") !== "hello")
        throw new Error("preprocess compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = preprocessCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse("  hello  ").length;
      return sink;
    },
  },

  // 10. async refine
  {
    name: "asyncRefine.object.parseAsync",
    category: "async",
    mode: "runtime",
    iterations: 5_000,
    async: true,
    verify: () => {},
    run: async (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = await asyncObjSchema.parseAsync(asyncObjInput);
        sink += out.id;
      }
      return sink;
    },
  },
  {
    name: "asyncRefine.array20.parseAsync",
    category: "async",
    mode: "runtime",
    iterations: 1_000,
    async: true,
    verify: () => {},
    run: async (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const out = await asyncArrSchema.parseAsync(asyncArrInput);
        sink += out.length;
      }
      return sink;
    },
  },

  // 11. string checks (runtime and compiled)
  {
    name: "stringCheck.startsWith",
    category: "stringCheck",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (startsWithSchema.parse(startsWithInput) !== startsWithInput) throw new Error("startsWith verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += startsWithSchema.parse(startsWithInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.startsWith [compiled]",
    category: "stringCheck",
    mode: "compiled",
    compiledStatus: startsWithCompiled.status,
    iterations: 200_000,
    verify: () => {
      if (startsWithCompiled.schema.parse(startsWithInput) !== startsWithInput)
        throw new Error("startsWith compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = startsWithCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse(startsWithInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.endsWith",
    category: "stringCheck",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (endsWithSchema.parse(endsWithInput) !== endsWithInput) throw new Error("endsWith verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += endsWithSchema.parse(endsWithInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.endsWith [compiled]",
    category: "stringCheck",
    mode: "compiled",
    compiledStatus: endsWithCompiled.status,
    iterations: 200_000,
    verify: () => {
      if (endsWithCompiled.schema.parse(endsWithInput) !== endsWithInput)
        throw new Error("endsWith compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = endsWithCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse(endsWithInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.includesPos",
    category: "stringCheck",
    mode: "runtime",
    iterations: 80_000,
    verify: () => {
      if (includesPosSchema.parse(includesPosInput) !== includesPosInput) throw new Error("includesPos verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += includesPosSchema.parse(includesPosInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.includesPos [compiled]",
    category: "stringCheck",
    mode: "compiled",
    compiledStatus: includesPosCompiled.status,
    iterations: 200_000,
    verify: () => {
      if (includesPosCompiled.schema.parse(includesPosInput) !== includesPosInput)
        throw new Error("includesPos compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = includesPosCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse(includesPosInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.creditCard",
    category: "stringCheck",
    mode: "runtime",
    iterations: 50_000,
    verify: () => {
      if (creditCardSchema.parse(creditCardInput) !== creditCardInput) throw new Error("creditCard verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += creditCardSchema.parse(creditCardInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.creditCard [compiled]",
    category: "stringCheck",
    mode: "compiled",
    compiledStatus: creditCardCompiled.status,
    iterations: 100_000,
    verify: () => {
      if (creditCardCompiled.schema.parse(creditCardInput) !== creditCardInput)
        throw new Error("creditCard compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = creditCardCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse(creditCardInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.email",
    category: "stringCheck",
    mode: "runtime",
    iterations: 60_000,
    verify: () => {
      if (emailSchema.parse(emailInput) !== emailInput) throw new Error("email verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += emailSchema.parse(emailInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.email [compiled]",
    category: "stringCheck",
    mode: "compiled",
    compiledStatus: emailCompiled.status,
    iterations: 120_000,
    verify: () => {
      if (emailCompiled.schema.parse(emailInput) !== emailInput) throw new Error("email compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = emailCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse(emailInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.uuid",
    category: "stringCheck",
    mode: "runtime",
    iterations: 60_000,
    verify: () => {
      if (uuidSchema.parse(uuidInput) !== uuidInput) throw new Error("uuid verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += uuidSchema.parse(uuidInput).length;
      return sink;
    },
  },
  {
    name: "stringCheck.uuid [compiled]",
    category: "stringCheck",
    mode: "compiled",
    compiledStatus: uuidCompiled.status,
    iterations: 120_000,
    verify: () => {
      if (uuidCompiled.schema.parse(uuidInput) !== uuidInput) throw new Error("uuid compiled verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = uuidCompiled.schema;
      for (let i = 0; i < n; i++) sink += s.parse(uuidInput).length;
      return sink;
    },
  },

  // 12. failure path
  {
    name: "fail.safeParse.unreadError",
    category: "failure",
    mode: "runtime",
    iterations: 20_000,
    verify: () => {
      if (failObjSchema.safeParse(failObjBadInput).success) throw new Error("fail unread verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const res = failObjSchema.safeParse(failObjBadInput);
        sink += res.success ? 1 : 0;
      }
      return sink;
    },
  },
  {
    name: "fail.safeParse.readIssues",
    category: "failure",
    mode: "runtime",
    iterations: 15_000,
    verify: () => {
      const res = failObjSchema.safeParse(failObjBadInput);
      if (res.success || res.error.issues.length !== 3) throw new Error("fail readIssues verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const res = failObjSchema.safeParse(failObjBadInput);
        if (!res.success) sink += res.error.issues.length;
      }
      return sink;
    },
  },
  {
    name: "fail.parse.throw",
    category: "failure",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      let threw = false;
      try {
        failObjSchema.parse(failObjBadInput);
      } catch {
        threw = true;
      }
      if (!threw) throw new Error("fail throw verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        try {
          failObjSchema.parse(failObjBadInput);
        } catch (err) {
          sink += (err as z.ZodError).issues.length;
        }
      }
      return sink;
    },
  },
  {
    name: "fail.safeParse.unreadError [compiled]",
    category: "failure",
    mode: "compiled",
    compiledStatus: failObjCompiled.status,
    iterations: 20_000,
    verify: () => {
      if (failObjCompiled.schema.safeParse(failObjBadInput).success)
        throw new Error("fail compiled unread verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = failObjCompiled.schema;
      for (let i = 0; i < n; i++) {
        const res = s.safeParse(failObjBadInput);
        sink += res.success ? 1 : 0;
      }
      return sink;
    },
  },
  {
    name: "fail.safeParse.readIssues [compiled]",
    category: "failure",
    mode: "compiled",
    compiledStatus: failObjCompiled.status,
    iterations: 15_000,
    verify: () => {
      const res = failObjCompiled.schema.safeParse(failObjBadInput);
      if (res.success || res.error.issues.length !== 3) throw new Error("fail compiled readIssues verify failed");
    },
    run: (n) => {
      let sink = 0;
      const s = failObjCompiled.schema;
      for (let i = 0; i < n; i++) {
        const res = s.safeParse(failObjBadInput);
        if (!res.success) sink += res.error.issues.length;
      }
      return sink;
    },
  },

  // 13. schema construction (10k each)
  {
    name: "construct.string",
    category: "construction",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      if (z.string()._zod.def.type !== "string") throw new Error("construct.string verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += z.string()._zod.def.type.length;
      return sink;
    },
  },
  {
    name: "construct.literal",
    category: "construction",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      if (z.literal("a")._zod.def.type !== "literal") throw new Error("construct.literal verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += z.literal("a")._zod.def.values.length;
      return sink;
    },
  },
  {
    name: "construct.object3",
    category: "construction",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      const s = z.object({ a: z.string(), b: z.number(), c: z.boolean() });
      if (s._zod.def.type !== "object") throw new Error("construct.object3 verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const s = z.object({ a: z.string(), b: z.number(), c: z.boolean() });
        sink += s._zod.def.type.length;
      }
      return sink;
    },
  },
  {
    name: "construct.stringOptional",
    category: "construction",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      if (z.string().optional()._zod.def.type !== "optional") throw new Error("construct.stringOptional verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += z.string().optional()._zod.def.type.length;
      return sink;
    },
  },
  {
    name: "construct.stringEndsWith",
    category: "construction",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      if ((z.string().endsWith("x")._zod.def.checks?.length ?? 0) !== 1)
        throw new Error("construct.stringEndsWith verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += z.string().endsWith("x")._zod.def.checks!.length;
      return sink;
    },
  },
  {
    name: "construct.enum4",
    category: "construction",
    mode: "runtime",
    iterations: 10_000,
    verify: () => {
      if (z.enum(["alpha", "beta", "gamma", "delta"])._zod.def.type !== "enum")
        throw new Error("construct.enum4 verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += z.enum(["alpha", "beta", "gamma", "delta"])._zod.def.type.length;
      return sink;
    },
  },
  {
    name: "construct.object3 [mini]",
    category: "construction",
    mode: "mini",
    iterations: 10_000,
    verify: () => {
      const s = zm.object({ a: zm.string(), b: zm.number(), c: zm.boolean() });
      if (s._zod.def.type !== "object") throw new Error("construct.object3 mini verify failed");
    },
    run: (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const s = zm.object({ a: zm.string(), b: zm.number(), c: zm.boolean() });
        sink += s._zod.def.type.length;
      }
      return sink;
    },
  },
];

async function runCase(c: BenchCase): Promise<{ result: BenchResult; sink: number }> {
  c.verify();
  if (c.async) {
    const out = await c.run(1);
    if (out <= 0) throw new Error(`async verify failed for ${c.name}`);
  }

  const iters = Math.max(20, Math.round(c.iterations * ITER_SCALE));

  // warmup so V8 compiles the hot path before timed samples
  const warmupIters = Math.max(10, Math.min(1_000, Math.floor(iters / 5)));
  let totalSink = c.async ? await c.run(warmupIters) : (c.run(warmupIters) as number);

  const samplesNs: number[] = [];
  for (let r = 0; r < ROUNDS; r++) {
    collectGc();
    const start = process.hrtime.bigint();
    totalSink += c.async ? await c.run(iters) : (c.run(iters) as number);
    const elapsedNs = Number(process.hrtime.bigint() - start);
    samplesNs.push(elapsedNs / iters);
  }

  samplesNs.sort((a, b) => a - b);
  const minNsPerOp = samplesNs[0]!;
  const medianNsPerOp = median(samplesNs);

  return {
    sink: totalSink,
    result: {
      name: c.name,
      category: c.category,
      mode: c.mode,
      ...(c.compiledStatus ? { compiledStatus: c.compiledStatus } : {}),
      iterations: iters,
      rounds: ROUNDS,
      minNsPerOp: Number(minNsPerOp.toFixed(2)),
      medianNsPerOp: Number(medianNsPerOp.toFixed(2)),
      minOpsPerSec: Math.round(1e9 / minNsPerOp),
      medianOpsPerSec: Math.round(1e9 / medianNsPerOp),
    },
  };
}

function formatOps(ops: number): string {
  if (ops >= 1e6) return `${(ops / 1e6).toFixed(2)}M/s`;
  if (ops >= 1e3) return `${(ops / 1e3).toFixed(1)}k/s`;
  return `${ops}/s`;
}

function formatNs(ns: number): string {
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)} ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(2)} us`;
  return `${ns.toFixed(1)} ns`;
}

async function main(): Promise<void> {
  const selected = filterArg ? cases.filter((c) => c.name.includes(filterArg) || c.category === filterArg) : cases;
  const startedAt = performance.now();
  const results: BenchResult[] = [];
  let grandSink = 0;

  for (const c of selected) {
    const { result, sink } = await runCase(c);
    results.push(result);
    grandSink = (grandSink + (sink % 1_000_003)) % 1_000_000_007;
  }

  const totalMs = Math.round(performance.now() - startedAt);
  const meta = {
    timestamp: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    cpu: os.cpus()[0]?.model ?? "unknown",
    exposeGc: typeof exposeGc() === "function",
    runtimeResolvedFromSource,
    rounds: ROUNDS,
    totalMs,
    sink: grandSink,
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify({ meta, results }, null, 2)}\n`);
    return;
  }

  console.log(
    `Zod v4 Hot-Path Microbenchmarks | node=${meta.node} | gc=${meta.exposeGc} | source=${meta.runtimeResolvedFromSource} | rounds=${ROUNDS} | elapsed=${totalMs}ms`
  );
  console.log(`cpu=${meta.cpu} | sink=${grandSink}\n`);

  const nameW = Math.max(24, ...results.map((r) => r.name.length));
  const header = [
    "benchmark".padEnd(nameW),
    "mode".padEnd(10),
    "med ns/op".padStart(11),
    "min ns/op".padStart(11),
    "med ops/s".padStart(11),
    "min ops/s".padStart(11),
  ].join("  ");
  console.log(header);
  console.log("-".repeat(header.length));
  for (const r of results) {
    const modeLabel = r.compiledStatus ? `${r.mode}:${r.compiledStatus}` : r.mode;
    console.log(
      [
        r.name.padEnd(nameW),
        modeLabel.padEnd(10),
        formatNs(r.medianNsPerOp).padStart(11),
        formatNs(r.minNsPerOp).padStart(11),
        formatOps(r.medianOpsPerSec).padStart(11),
        formatOps(r.minOpsPerSec).padStart(11),
      ].join("  ")
    );
  }
}

await main();
