import { expect, test, vi } from "vitest";
import * as z from "zod/v4";

/**
 * Schema methods are exposed in a way that works when detached from the
 * schema instance — `const opt = schema.optional; opt()` must produce a
 * working `ZodOptional`, not a corrupt one. This pattern is used in real
 * code (e.g. `arr.map(schema.parse)`, `arr.map(schema.optional)`,
 * destructuring inside utility functions).
 *
 * This test caught a regression in colinhacks/zod#5870 where a memory
 * optimization moved methods to the prototype and made `this`-binding
 * required, silently breaking any detached usage.
 */

const probeArgs: Record<string, unknown[]> = {
  // ZodType
  optional: [],
  exactOptional: [],
  nullable: [],
  nullish: [],
  array: [],
  describe: ["x"],
  brand: [],
  readonly: [],
  default: ["fallback"],
  catch: ["fallback"],
  // _ZodString
  min: [1],
  max: [10],
  length: [5],
  nonempty: [],
  trim: [],
  toLowerCase: [],
  toUpperCase: [],
  // ZodString format methods
  email: [],
  url: [],
  uuid: [],
  cuid: [],
  cuid2: [],
  ulid: [],
  base64: [],
  base64url: [],
  ipv4: [],
  ipv6: [],
  // ZodNumber
  int: [],
  positive: [],
  negative: [],
  finite: [],
};

test("detached parse-family methods work without `this` binding", () => {
  const schema = z.string();
  const { parse, safeParse } = schema;

  expect(parse("hello")).toBe("hello");
  expect(safeParse("hello").success).toBe(true);
});

test("detached schema.optional() returns a working ZodOptional", () => {
  const schema = z.string();
  const opt = schema.optional;

  const detached = opt();

  expect(detached).toBeInstanceOf(z.ZodOptional);
  expect(detached.safeParse("hello").success).toBe(true);
  expect(detached.safeParse(undefined).success).toBe(true);
  expect(detached.safeParse(123).success).toBe(false);
});

test("detached schema.nullable() returns a working ZodNullable", () => {
  const schema = z.string();
  const nul = schema.nullable;

  const detached = nul();

  expect(detached).toBeInstanceOf(z.ZodNullable);
  expect(detached.safeParse("hello").success).toBe(true);
  expect(detached.safeParse(null).success).toBe(true);
  expect(detached.safeParse(123).success).toBe(false);
});

test("detached schema.array() returns a working ZodArray", () => {
  const schema = z.string();
  const arr = schema.array;

  const detached = arr();

  expect(detached).toBeInstanceOf(z.ZodArray);
  expect(detached.safeParse(["a", "b"]).success).toBe(true);
  expect(detached.safeParse([1, 2]).success).toBe(false);
});

test("detached schema.describe() returns a described schema", () => {
  const schema = z.string();
  const describe = schema.describe;

  const described = describe("hello world");

  expect(described.description).toBe("hello world");
});

test("detached refinement still validates", () => {
  const schema = z.string();
  const refine = schema.refine;

  const refined = refine((s: string) => s.startsWith("x"), "must start with x");

  expect(refined.safeParse("xhello").success).toBe(true);
  expect(refined.safeParse("hello").success).toBe(false);
});

test("detached chained calls work — schema.optional then parse", () => {
  const schema = z.string();
  const opt = schema.optional;
  const optionalSchema = opt();
  const { parse } = optionalSchema;

  expect(parse("hi")).toBe("hi");
  expect(parse(undefined)).toBe(undefined);
});

test("detached parse can be called as a free function", () => {
  const schema = z.string();
  const parse = schema.parse;
  const inputs = ["a", "b", "c"];

  const results = inputs.map((v) => parse(v));

  expect(results).toEqual(["a", "b", "c"]);
});

test("detached methods on z.number() work", () => {
  const schema = z.number();

  const min = schema.min;
  const max = schema.max;
  const positive = schema.positive;

  expect(min(5).safeParse(3).success).toBe(false);
  expect(max(5).safeParse(7).success).toBe(false);
  expect(positive().safeParse(-1).success).toBe(false);
});

test("detached object methods work", () => {
  const schema = z.object({ a: z.string(), b: z.number() });

  const pick = schema.pick;
  const omit = schema.omit;
  const partial = schema.partial;
  const exactPartial = schema.exactPartial;
  const extend = schema.extend;

  expect(Object.keys(pick({ a: true })._zod.def.shape)).toEqual(["a"]);
  expect(Object.keys(omit({ a: true })._zod.def.shape)).toEqual(["b"]);
  expect(partial().safeParse({}).success).toBe(true);
  expect(exactPartial().safeParse({}).success).toBe(true);
  expect(exactPartial().safeParse({ a: undefined }).success).toBe(false);
  const extended = extend({ c: z.boolean() });
  expect(Object.keys(extended._zod.def.shape).sort()).toEqual(["a", "b", "c"]);
});

// Sweep across many builder methods at once. If any of them break with the `const m = schema.foo; m(...)` pattern, this test will report which.
test("broad sweep: detaching builder methods does not throw or produce a corrupt schema", () => {
  const stringSchema = z.string();
  const numberSchema = z.number();

  const broken: Array<{ method: string; reason: string }> = [];

  for (const [methodName, args] of Object.entries(probeArgs)) {
    const target: any = methodName in stringSchema ? stringSchema : methodName in numberSchema ? numberSchema : null;
    if (!target) continue;

    const detached = target[methodName] as Function | undefined;
    if (typeof detached !== "function") continue;

    try {
      const result = detached(...args);
      // If the detached call returned a schema, sanity-check it parses its base type. (e.g. `optional()` should accept its inner type.)
      if (result && typeof result === "object" && "_zod" in result && typeof (result as any).safeParse === "function") {
        const probeValue = target === stringSchema ? "x" : 1;
        const r = (result as any).safeParse(probeValue);
        // success or a clean failure are both fine — we only fail on throw or on a schema with corrupt internal state (innerType undefined etc).
        if (r === undefined || (typeof r === "object" && !("success" in r))) {
          broken.push({ method: methodName, reason: "safeParse returned malformed result" });
        }
      }
    } catch (err: any) {
      broken.push({ method: methodName, reason: err?.message ?? String(err) });
    }
  }

  expect(broken).toEqual([]);
});

test("vi.spyOn wraps a prototype method that was never read", () => {
  const schema = z.object({ a: z.string() });
  const spy = vi.spyOn(schema, "safeParse").mockReturnValue({ success: true, data: { a: "mocked" } });

  expect(schema.safeParse({})).toEqual({ success: true, data: { a: "mocked" } });
  expect(spy).toHaveBeenCalledOnce();

  spy.mockRestore();
  expect(schema.safeParse({ a: "x" })).toEqual({ success: true, data: { a: "x" } });
  expect(schema.safeParse({}).success).toBe(false);

  const json = vi.spyOn(schema, "toJSONSchema").mockReturnValue({ type: "null" } as any);
  expect(schema.toJSONSchema()).toEqual({ type: "null" });
  json.mockRestore();
  expect(schema.toJSONSchema().type).toBe("object");
});

test("a getter member answers a bare read without a receiver", () => {
  const schema = z.string();
  const get = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(schema), "spa")!.get!;
  expect(get.call(undefined)).toBeUndefined();
  expect(schema.spa).toBe(schema.safeParseAsync);
});

test("chained builders do not materialize check or clone onto retained parents", () => {
  const s = z.string().min(3).max(20);
  const p1 = s._zod.parent!;
  const p0 = p1._zod.parent!;
  for (const parent of [p1, p0]) {
    expect(Object.prototype.hasOwnProperty.call(parent, "check")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parent, "clone")).toBe(false);
  }
  const d = z.string().describe("x");
  expect(Object.prototype.hasOwnProperty.call(d._zod.parent!, "clone")).toBe(false);
});

test("mergeDefs preserves descriptors, symbols, __proto__, and overrides without invoking getters", () => {
  const sym = Symbol("k");
  let reads = 0;
  const a: Record<PropertyKey, any> = { plain: 1, [sym]: "s" };
  Object.defineProperty(a, "lazy", {
    get() {
      reads++;
      return 42;
    },
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(a, "locked", { value: "old", writable: false, enumerable: false, configurable: false });
  Object.defineProperty(a, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
  Object.defineProperty(a, "__proto__", { value: "own", writable: true, enumerable: true, configurable: true });

  const b: Record<PropertyKey, any> = { locked: "new", ro: 2 };
  const merged = z.core.util.mergeDefs(a, b);
  expect(reads).toBe(0);
  expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
  expect(Object.getOwnPropertyDescriptor(merged, "__proto__")?.value).toBe("own");
  expect(merged[sym]).toBe("s");
  expect(merged.locked).toBe("new");
  expect(merged.ro).toBe(2);
  expect(Object.getOwnPropertyDescriptor(merged, "ro")?.writable).toBe(true);
  expect(merged.lazy).toBe(42);
  expect(reads).toBe(1);

  // overriding a getter on an earlier def never invokes it
  let boom = 0;
  const g = Object.defineProperty({}, "x", {
    get() {
      boom++;
      return 1;
    },
    configurable: true,
  });
  const over = z.core.util.mergeDefs(g, { x: 2 });
  expect(boom).toBe(0);
  expect(over.x).toBe(2);

  // cloneDefWith mirrors mergeDefs for single-key overrides including prototype pollution on Object.prototype.value
  let reads2 = 0;
  const c: Record<PropertyKey, any> = { plain: 1, [sym]: "s" };
  Object.defineProperty(c, "lazy", {
    get() {
      reads2++;
      return 7;
    },
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(c, "checks", { value: [], writable: false, enumerable: false, configurable: false });
  Object.defineProperty(c, "__proto__", { value: "own", writable: true, enumerable: true, configurable: true });
  (Object.prototype as any).value = "polluted";
  let cloned: any;
  try {
    cloned = z.core.util.cloneDefWith(c, "checks", ["next"]);
  } finally {
    delete (Object.prototype as any).value;
  }
  expect(reads2).toBe(0);
  expect(Object.getPrototypeOf(cloned)).toBe(Object.prototype);
  expect(Object.getOwnPropertyDescriptor(cloned, "__proto__")?.value).toBe("own");
  expect(cloned[sym]).toBe("s");
  expect(cloned.checks).toEqual(["next"]);
  expect(cloned.lazy).toBe(7);
  expect(reads2).toBe(1);

  // 3-way mergeDefs skips earlier symbol/string getters without invoking them
  let symReads = 0;
  const s1: Record<PropertyKey, any> = {};
  Object.defineProperty(s1, sym, {
    get() {
      symReads++;
      return "s1";
    },
    configurable: true,
    enumerable: true,
  });
  const m3 = z.core.util.mergeDefs(s1, { [sym]: "s2", k: 1 }, { [sym]: "s3", k: 2 });
  expect(symReads).toBe(0);
  expect(m3[sym]).toBe("s3");
  expect(m3.k).toBe(2);

  // derived object builders keep shape lazy, preserve custom def symbols/catchall getters, and guard Object.prototype.checks
  let shapeReads = 0;
  const lazyObj = z.object({
    a: z.string(),
    get b() {
      shapeReads++;
      return z.number();
    },
  });
  (lazyObj._zod.def as any)[sym] = "kept";
  let checksSetterHits = 0;
  Object.defineProperty(Object.prototype, "checks", {
    configurable: true,
    set() {
      checksSetterHits++;
    },
  });
  let picked: any;
  let omitted: any;
  let extended: any;
  let partialed: any;
  let mergedObj: any;
  let requiredObj: any;
  try {
    picked = lazyObj.pick({ b: true });
    omitted = lazyObj.omit({ a: true });
    extended = lazyObj.extend({ c: z.boolean() });
    partialed = lazyObj.partial();
    mergedObj = lazyObj.merge(z.strictObject({ d: z.string() }));
    requiredObj = partialed.required();
  } finally {
    delete (Object.prototype as any).checks;
  }
  expect(shapeReads).toBe(0);
  expect(checksSetterHits).toBe(0);
  expect(picked._zod.def[sym]).toBe("kept");
  expect(omitted._zod.def[sym]).toBe("kept");
  expect(extended._zod.def[sym]).toBe("kept");
  expect(partialed._zod.def[sym]).toBe("kept");
  expect(mergedObj._zod.def[sym]).toBe("kept");
  expect(requiredObj._zod.def[sym]).toBe("kept");
  expect(mergedObj.safeParse({ a: "x", b: 1, d: "y", extra: 1 }).success).toBe(false);
  expect(picked.parse({ b: 42 })).toEqual({ b: 42 });
  expect(shapeReads).toBe(1);
});

test("detached methods on enum, date, map, set, file, and wrappers work without `this` binding", () => {
  const en = z.enum(["a", "b", "c"]);
  const { extract, exclude } = en;
  expect(extract(["a"]).options).toEqual(["a"]);
  expect(exclude(["c"]).options).toEqual(["a", "b"]);

  const d0 = new Date("2020-01-01");
  const d1 = new Date("2025-01-01");
  const dateSchema = z.date();
  const { min: dateMin, max: dateMax } = dateSchema;
  expect(dateMin(d0).safeParse(d1).success).toBe(true);
  expect(dateMax(d0).safeParse(d1).success).toBe(false);
  const chainedDate = z.date().min(d0).max(d1);
  expect(Object.prototype.hasOwnProperty.call(chainedDate._zod.parent!, "check")).toBe(false);

  const { min: setMin, nonempty: setNonempty, max: setMax, size: setSize } = z.set(z.string());
  expect(setMin(1).safeParse(new Set()).success).toBe(false);
  expect(setNonempty().safeParse(new Set(["a"])).success).toBe(true);
  expect(setMax(1).safeParse(new Set(["a", "b"])).success).toBe(false);
  expect(setSize(1).safeParse(new Set(["a"])).success).toBe(true);
  const chainedSet = z.set(z.string()).min(1).max(3);
  expect(Object.prototype.hasOwnProperty.call(chainedSet._zod.parent!, "check")).toBe(false);

  const { min: mapMin, nonempty: mapNonempty, max: mapMax, size: mapSize } = z.map(z.string(), z.number());
  expect(mapMin(1).safeParse(new Map()).success).toBe(false);
  expect(mapNonempty().safeParse(new Map([["a", 1]])).success).toBe(true);
  expect(
    mapMax(1).safeParse(
      new Map([
        ["a", 1],
        ["b", 2],
      ])
    ).success
  ).toBe(false);
  expect(mapSize(1).safeParse(new Map([["a", 1]])).success).toBe(true);

  const { min: fileMin, max: fileMax, mime: fileMime } = z.file();
  expect(fileMin(1).def.checks?.length).toBe(1);
  expect(fileMax(10).def.checks?.length).toBe(1);
  expect(fileMime("text/plain").def.checks?.length).toBe(1);
  const chainedFile = z.file().min(1).max(10);
  expect(Object.prototype.hasOwnProperty.call(chainedFile._zod.parent!, "check")).toBe(false);

  const inner = z.string();
  const wrappers = [
    inner.optional(),
    inner.exactOptional(),
    inner.nullable(),
    inner.default("x"),
    inner.prefault("x"),
    inner.optional().nonoptional(),
    z.success(inner),
    inner.catch("x"),
    inner.readonly(),
    z.lazy(() => inner),
    z.promise(inner),
  ];
  for (const w of wrappers) {
    const { unwrap } = w;
    expect(unwrap()).toBeInstanceOf(z.ZodType);
  }
  const { removeDefault } = inner.default("x");
  expect(removeDefault()).toBe(inner);
  const { removeCatch } = inner.catch("x");
  expect(removeCatch()).toBe(inner);
});

test("direct sync parse/validate/codec closures preserve detached calls, descriptors, spyOn getters, and stack traces", () => {
  const numStr = z.codec(z.string(), z.number(), { decode: (s) => Number(s), encode: (n) => String(n) });
  const { parse, safeParse, validate, encode, decode, safeEncode, safeDecode } = numStr;
  expect(parse("7")).toBe(7);
  expect(safeParse("7")).toEqual({ success: true, data: 7 });
  expect(validate("7")).toBe(true);
  expect(decode("7")).toBe(7);
  expect(safeDecode("7")).toEqual({ success: true, data: 7 });
  expect(encode(7)).toBe("7");
  expect(safeEncode(7)).toEqual({ success: true, data: "7" });
  expect(numStr.safeParse).toBe(safeParse);

  // nullish receiver on prototype getters yields raw unbound methods without mutating instances
  const fresh = z.string();
  const proto = Object.getPrototypeOf(fresh);
  for (const key of ["parse", "safeParse", "validate", "encode", "decode", "safeEncode", "safeDecode"] as const) {
    const desc = Object.getOwnPropertyDescriptor(proto, key)!;
    expect(desc.enumerable).toBe(false);
    expect(desc.configurable).toBe(true);
    const raw = desc.get!.call(null);
    expect(typeof raw).toBe("function");
    expect(Object.prototype.hasOwnProperty.call(fresh, key)).toBe(false);
  }

  // assign/delete override semantics stay identical to util.members
  const custom = () => ({ success: true as const, data: "custom" });
  fresh.safeParse = custom as any;
  expect(fresh.safeParse("x")).toEqual({ success: true, data: "custom" });
  delete (fresh as any).safeParse;
  expect(fresh.safeParse("ok")).toEqual({ success: true, data: "ok" });

  // thrown ZodError strips internal parse/encode/decode frames
  const firstFrame = (err: any) => err.stack.split("\n").find((l: string) => l.trim().startsWith("at "));
  const callParse = () => fresh.parse(123);
  try {
    callParse();
    expect.unreachable();
  } catch (err: any) {
    expect(firstFrame(err)).toContain("callParse");
  }
  const callEncode = () => numStr.encode("bad" as any);
  try {
    callEncode();
    expect.unreachable();
  } catch (err: any) {
    expect(firstFrame(err)).toContain("callEncode");
  }
});
