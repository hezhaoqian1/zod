import { describe, expect, test } from "vitest";
import * as z from "zod";
import * as zm from "zod/mini";

type IssueSummary = Array<{ code: string; path: PropertyKey[] }>;

function summarize(res: {
  success: boolean;
  error?: { issues: Array<{ code: string; path: PropertyKey[] }> };
}): IssueSummary {
  expect(res.success).toBe(false);
  return res.error!.issues.map((i) => ({ code: i.code, path: [...i.path] }));
}

async function assertParity(
  classic: z.ZodType,
  mini: zm.ZodMiniType,
  input: unknown,
  expected: IssueSummary
): Promise<void> {
  const compiled = z.compile(classic);
  const miniCompiled = zm.compile(mini);
  expect(summarize(classic.safeParse(input))).toEqual(expected);
  expect(summarize(compiled.safeParse(input))).toEqual(expected);
  expect(summarize(mini.safeParse(input))).toEqual(expected);
  expect(summarize(miniCompiled.safeParse(input))).toEqual(expected);
  expect(summarize(await classic.safeParseAsync(input))).toEqual(expected);
  expect(summarize(await compiled.safeParseAsync(input))).toEqual(expected);
  expect(summarize(await mini.safeParseAsync(input))).toEqual(expected);
  expect(summarize(await miniCompiled.safeParseAsync(input))).toEqual(expected);
}

describe("exact issue.path, issue.code, and ordering across runtime, compiled, and mini", () => {
  test("nested object, strictObject, looseObject, array, and tuple (optional + rest)", async () => {
    await assertParity(
      z.object({ a: z.number(), nested: z.strictObject({ b: z.string(), c: z.boolean() }) }),
      zm.object({ a: zm.number(), nested: zm.strictObject({ b: zm.string(), c: zm.boolean() }) }),
      { a: "x", nested: { b: 1, c: "no", extra: true } },
      [
        { code: "invalid_type", path: ["a"] },
        { code: "invalid_type", path: ["nested", "b"] },
        { code: "invalid_type", path: ["nested", "c"] },
        { code: "unrecognized_keys", path: ["nested"] },
      ]
    );

    await assertParity(
      z.looseObject({ head: z.string(), items: z.array(z.object({ id: z.number() })) }),
      zm.looseObject({ head: zm.string(), items: zm.array(zm.object({ id: zm.number() })) }),
      { head: 9, items: [{ id: 1 }, { id: "bad" }, { id: true }], extra: "kept" },
      [
        { code: "invalid_type", path: ["head"] },
        { code: "invalid_type", path: ["items", 1, "id"] },
        { code: "invalid_type", path: ["items", 2, "id"] },
      ]
    );

    // tuple validates rest elements before fixed positions in Zod v4
    await assertParity(
      z.object({ row: z.tuple([z.string(), z.number().optional()], z.boolean()) }),
      zm.object({ row: zm.tuple([zm.string(), zm.optional(zm.number())], zm.boolean()) }),
      { row: [123, "bad", true, "bad-rest"] },
      [
        { code: "invalid_type", path: ["row", 3] },
        { code: "invalid_type", path: ["row", 0] },
        { code: "invalid_type", path: ["row", 1] },
      ]
    );
  });

  test("records (exhaustive enum, partial, loose), map, and set", async () => {
    await assertParity(
      z.object({ rec: z.record(z.enum(["a", "b"]), z.number()) }),
      zm.object({ rec: zm.record(zm.enum(["a", "b"]), zm.number()) }),
      { rec: { a: "bad" } },
      [
        { code: "invalid_type", path: ["rec", "a"] },
        { code: "invalid_type", path: ["rec", "b"] },
      ]
    );

    await assertParity(
      z.object({ part: z.partialRecord(z.enum(["a", "b"]), z.number()) }),
      zm.object({ part: zm.partialRecord(zm.enum(["a", "b"]), zm.number()) }),
      { part: { a: "bad", c: 1 } },
      [
        { code: "invalid_type", path: ["part", "a"] },
        { code: "unrecognized_keys", path: ["part"] },
      ]
    );

    await assertParity(
      z.object({ keyed: z.record(z.string().min(3), z.number()) }),
      zm.object({ keyed: zm.record(zm.string().check(zm.minLength(3)), zm.number()) }),
      { keyed: { ab: 1 } },
      [{ code: "invalid_key", path: ["keyed", "ab"] }]
    );

    // looseRecord passes through non-matching keys untouched while validating matching keys
    await assertParity(
      z.object({ loose: z.looseRecord(z.string().startsWith("k_"), z.number()) }),
      zm.object({ loose: zm.looseRecord(zm.string().check(zm.startsWith("k_")), zm.number()) }),
      { loose: { k_1: "bad", other: "ignored" } },
      [{ code: "invalid_type", path: ["loose", "k_1"] }]
    );

    await assertParity(
      z.object({ m: z.map(z.string().min(2), z.number()) }),
      zm.object({ m: zm.map(zm.string().check(zm.minLength(2)), zm.number()) }),
      { m: new Map<unknown, unknown>([["x", "bad"]]) },
      [
        { code: "too_small", path: ["m", "x"] },
        { code: "invalid_type", path: ["m", "x"] },
      ]
    );

    await assertParity(
      z.object({ s: z.set(z.number()) }),
      zm.object({ s: zm.set(zm.number()) }),
      { s: new Set<unknown>([1, "bad"]) },
      [{ code: "invalid_type", path: ["s"] }]
    );
  });

  test("union, xor, discriminatedUnion, intersection, pipe, catch, default, and prefault", async () => {
    await assertParity(
      z.object({ u: z.union([z.string(), z.number()]) }),
      zm.object({ u: zm.union([zm.string(), zm.number()]) }),
      { u: false },
      [{ code: "invalid_union", path: ["u"] }]
    );

    // xor rejects values matching more than one branch as well as zero branches
    await assertParity(
      z.object({ x: z.xor([z.object({ a: z.string() }), z.object({ b: z.number() })]) }),
      zm.object({ x: zm.xor([zm.object({ a: zm.string() }), zm.object({ b: zm.number() })]) }),
      { x: { a: "ok", b: 1 } },
      [{ code: "invalid_union", path: ["x"] }]
    );

    await assertParity(
      z.object({
        ev: z.discriminatedUnion("t", [
          z.object({ t: z.literal("a"), v: z.number() }),
          z.object({ t: z.literal("b"), v: z.string() }),
        ]),
      }),
      zm.object({
        ev: zm.discriminatedUnion("t", [
          zm.object({ t: zm.literal("a"), v: zm.number() }),
          zm.object({ t: zm.literal("b"), v: zm.string() }),
        ]),
      }),
      { ev: { t: "a", v: "wrong" } },
      [{ code: "invalid_type", path: ["ev", "v"] }]
    );

    await assertParity(
      z.object({
        both: z.intersection(z.object({ l: z.number() }), z.object({ r: z.string() })),
      }),
      zm.object({
        both: zm.intersection(zm.object({ l: zm.number() }), zm.object({ r: zm.string() })),
      }),
      { both: { l: "no", r: 99 } },
      [
        { code: "invalid_type", path: ["both", "l"] },
        { code: "invalid_type", path: ["both", "r"] },
      ]
    );

    await assertParity(
      z.object({
        p: z
          .string()
          .transform((s) => Number(s))
          .pipe(z.number().min(10)),
      }),
      zm.object({
        p: zm.pipe(
          zm.pipe(
            zm.string(),
            zm.transform((s) => Number(s))
          ),
          zm.number().check(zm.gte(10))
        ),
      }),
      { p: "3" },
      [{ code: "too_small", path: ["p"] }]
    );

    // catch swallows errors, default skips inner parse on undefined, prefault parses its default through inner checks
    const classicWrap = z.object({
      c: z.number().catch(7),
      d: z.string().min(5).default("ok"),
      pf: z.string().min(5).prefault("no"),
    });
    const miniWrap = zm.object({
      c: zm.catch(zm.number(), 7),
      d: zm._default(zm.string().check(zm.minLength(5)), "ok"),
      pf: zm.prefault(zm.string().check(zm.minLength(5)), "no"),
    });
    await assertParity(classicWrap, miniWrap, { c: "bad" }, [{ code: "too_small", path: ["pf"] }]);
    expect(z.object({ c: z.number().catch(7), d: z.string().min(5).default("ok") }).parse({ c: "bad" })).toEqual({
      c: 7,
      d: "ok",
    });
  });
});

describe("abort: true short-circuiting vs default multi-issue collection", () => {
  test("sync chained checks collect all issues by default and short-circuit on abort: true", () => {
    const collectAll = z
      .string()
      .min(5)
      .max(1)
      .regex(/^\d+$/)
      .refine((s) => s.startsWith("Z"));
    const shortCircuit = z
      .string()
      .min(5, { abort: true })
      .max(1)
      .regex(/^\d+$/)
      .refine((s) => s.startsWith("Z"));

    const miniCollectAll = zm.string().check(
      zm.minLength(5),
      zm.maxLength(1),
      zm.regex(/^\d+$/),
      zm.refine((s) => s.startsWith("Z"))
    );
    const miniShortCircuit = zm.string().check(
      zm.minLength(5, { abort: true }),
      zm.maxLength(1),
      zm.regex(/^\d+$/),
      zm.refine((s) => s.startsWith("Z"))
    );

    for (const schema of [collectAll, z.compile(collectAll), miniCollectAll, zm.compile(miniCollectAll)]) {
      const res = schema.safeParse("abc");
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues.map((i) => i.code)).toEqual(["too_small", "too_big", "invalid_format", "custom"]);
      }
    }

    for (const schema of [shortCircuit, z.compile(shortCircuit), miniShortCircuit, zm.compile(miniShortCircuit)]) {
      const res = schema.safeParse("abc");
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues.map((i) => i.code)).toEqual(["too_small"]);
      }
    }
  });

  test("async chained checks collect all issues and respect abort: true across classic, compiled, and mini", async () => {
    let asyncRan = 0;
    const classicAll = z
      .string()
      .min(5)
      .regex(/^\d+$/)
      .refine(async (s) => {
        asyncRan++;
        return s === "99999";
      });
    const miniAll = zm.string().check(
      zm.minLength(5),
      zm.regex(/^\d+$/),
      zm.refine(async (s) => {
        asyncRan++;
        return s === "99999";
      })
    );

    for (const schema of [classicAll, z.compile(classicAll), miniAll, zm.compile(miniAll)]) {
      asyncRan = 0;
      const resAll = await schema.safeParseAsync("ab");
      expect(resAll.success).toBe(false);
      expect(asyncRan).toBe(1);
      if (!resAll.success) {
        expect(resAll.error.issues.map((i) => i.code)).toEqual(["too_small", "invalid_format", "custom"]);
      }
    }

    let abortedAsyncRan = 0;
    const classicAbort = z
      .string()
      .min(5, { abort: true })
      .regex(/^\d+$/)
      .refine(async () => {
        abortedAsyncRan++;
        return false;
      });
    const miniAbort = zm.string().check(
      zm.minLength(5, { abort: true }),
      zm.regex(/^\d+$/),
      zm.refine(async () => {
        abortedAsyncRan++;
        return false;
      })
    );

    for (const schema of [classicAbort, z.compile(classicAbort), miniAbort, zm.compile(miniAbort)]) {
      abortedAsyncRan = 0;
      const resAbort = await schema.safeParseAsync("ab");
      expect(resAbort.success).toBe(false);
      expect(abortedAsyncRan).toBe(0);
      if (!resAbort.success) {
        expect(resAbort.error.issues.map((i) => i.code)).toEqual(["too_small"]);
      }
    }
  });
});

describe("bidirectional z.codec sync/async round-trip and error paths", () => {
  const numStringCodec = z.codec(z.string().regex(/^\d+$/), z.number().int().min(0), {
    decode: (s) => Number(s),
    encode: (n) => String(n),
  });
  const payloadCodec = z.object({
    id: z.string(),
    counts: z.array(numStringCodec),
  });

  test("decode, encode, safeDecode, safeEncode and compiled variants preserve round-trip and paths", () => {
    const compiled = z.compile(payloadCodec);
    for (const schema of [payloadCodec, compiled]) {
      const decoded = z.decode(schema, { id: "x", counts: ["10", "25"] });
      expect(decoded).toEqual({ id: "x", counts: [10, 25] });

      const encoded = z.encode(schema, decoded);
      expect(encoded).toEqual({ id: "x", counts: ["10", "25"] });

      const badDecode = z.safeDecode(schema, { id: "x", counts: ["10", "abc"] });
      expect(summarize(badDecode)).toEqual([{ code: "invalid_format", path: ["counts", 1] }]);

      const badEncode = z.safeEncode(schema, { id: "x", counts: [10, -5] });
      expect(summarize(badEncode)).toEqual([{ code: "too_small", path: ["counts", 1] }]);
    }

    const miniCodec = zm.object({
      counts: zm.array(
        zm.codec(zm.string().check(zm.regex(/^\d+$/)), zm.number().check(zm.gte(0)), {
          decode: (s) => Number(s),
          encode: (n) => String(n),
        })
      ),
    });
    for (const schema of [miniCodec, zm.compile(miniCodec)]) {
      expect(zm.decode(schema, { counts: ["4"] })).toEqual({ counts: [4] });
      expect(zm.encode(schema, { counts: [4] })).toEqual({ counts: ["4"] });
      expect(summarize(zm.safeDecode(schema, { counts: ["bad"] }))).toEqual([
        { code: "invalid_format", path: ["counts", 0] },
      ]);
      expect(summarize(zm.safeEncode(schema, { counts: [-1] }))).toEqual([{ code: "too_small", path: ["counts", 0] }]);
    }
  });

  test("decodeAsync, encodeAsync, safeDecodeAsync, and safeEncodeAsync preserve round-trip and paths across classic, compiled, and mini", async () => {
    const asyncCodec = z.object({
      val: z.codec(
        z.string().refine(async (s) => /^\d+$/.test(s)),
        z.number().refine(async (n) => n >= 0),
        {
          decode: (s) => Number(s),
          encode: (n) => String(n),
        }
      ),
    });
    const miniAsyncCodec = zm.object({
      val: zm.codec(
        zm.string().check(zm.refine(async (s) => /^\d+$/.test(s))),
        zm.number().check(zm.refine(async (n) => n >= 0)),
        {
          decode: (s) => Number(s),
          encode: (n) => String(n),
        }
      ),
    });

    for (const schema of [asyncCodec, z.compile(asyncCodec)]) {
      const dec = await z.decodeAsync(schema, { val: "42" });
      expect(dec).toEqual({ val: 42 });
      const enc = await z.encodeAsync(schema, dec);
      expect(enc).toEqual({ val: "42" });

      expect(await z.safeDecodeAsync(schema, { val: "7" })).toEqual({ success: true, data: { val: 7 } });
      expect(await z.safeEncodeAsync(schema, { val: 7 })).toEqual({ success: true, data: { val: "7" } });

      expect(summarize(await z.safeDecodeAsync(schema, { val: "nope" }))).toEqual([{ code: "custom", path: ["val"] }]);
      expect(summarize(await z.safeEncodeAsync(schema, { val: -3 }))).toEqual([{ code: "custom", path: ["val"] }]);
    }

    for (const schema of [miniAsyncCodec, zm.compile(miniAsyncCodec)]) {
      const dec = await zm.decodeAsync(schema, { val: "42" });
      expect(dec).toEqual({ val: 42 });
      const enc = await zm.encodeAsync(schema, dec);
      expect(enc).toEqual({ val: "42" });

      expect(await zm.safeDecodeAsync(schema, { val: "7" })).toEqual({ success: true, data: { val: 7 } });
      expect(await zm.safeEncodeAsync(schema, { val: 7 })).toEqual({ success: true, data: { val: "7" } });

      expect(summarize(await zm.safeDecodeAsync(schema, { val: "nope" }))).toEqual([{ code: "custom", path: ["val"] }]);
      expect(summarize(await zm.safeEncodeAsync(schema, { val: -3 }))).toEqual([{ code: "custom", path: ["val"] }]);
    }
  });
});

describe("error formatting utilities snapshot compatibility", () => {
  test("toDotPath, flattenError, formatError, treeifyError, and prettifyError match exact structure", () => {
    expect(z.core.toDotPath([])).toBe("");
    expect(z.core.toDotPath(["user", "items", 2, "name"])).toBe("user.items[2].name");
    expect(z.core.toDotPath([0, "a", 1, "b"])).toBe("[0].a[1].b");
    expect(z.core.toDotPath(["a.b", "c"])).toBe('["a.b"].c');

    const schema = z
      .object({
        name: z.string().min(3),
        scores: z.array(z.number()),
      })
      .refine(() => false, { message: "root failed" });

    // nested aborting invalid_type skips root refine so form-level errors stay empty
    const abortRes = schema.safeParse({ name: "a", scores: [1, "bad"] });
    expect(abortRes.success).toBe(false);
    if (abortRes.success) return;

    const abortFlat = z.flattenError(abortRes.error);
    expect(abortFlat.formErrors).toEqual([]);
    expect(abortFlat.fieldErrors.name).toEqual(["Too small: expected string to have >=3 characters"]);
    expect(abortFlat.fieldErrors.scores).toEqual(["Invalid input: expected number, received string"]);

    const abortFormatted = z.formatError(abortRes.error);
    expect(abortFormatted._errors).toEqual([]);
    expect(abortFormatted.name?._errors).toEqual(["Too small: expected string to have >=3 characters"]);
    expect(abortFormatted.scores?.[1]?._errors).toEqual(["Invalid input: expected number, received string"]);

    const abortTree = z.treeifyError(abortRes.error);
    expect(abortTree.errors).toEqual([]);
    expect(abortTree.properties?.name?.errors).toEqual(["Too small: expected string to have >=3 characters"]);
    expect(abortTree.properties?.scores?.items?.[1]?.errors).toEqual([
      "Invalid input: expected number, received string",
    ]);

    expect(z.prettifyError(abortRes.error)).toBe(
      [
        "✖ Too small: expected string to have >=3 characters",
        "  → at name",
        "✖ Invalid input: expected number, received string",
        "  → at scores[1]",
      ].join("\n")
    );

    // continuable field issue allows root refine to run so form-level and field-level errors coexist
    const rootRes = schema.safeParse({ name: "a", scores: [1, 2] });
    expect(rootRes.success).toBe(false);
    if (rootRes.success) return;

    const rootFlat = z.flattenError(rootRes.error);
    expect(rootFlat.formErrors).toEqual(["root failed"]);
    expect(rootFlat.fieldErrors.name).toEqual(["Too small: expected string to have >=3 characters"]);

    const rootFormatted = z.formatError(rootRes.error);
    expect(rootFormatted._errors).toEqual(["root failed"]);
    expect(rootFormatted.name?._errors).toEqual(["Too small: expected string to have >=3 characters"]);

    const rootTree = z.treeifyError(rootRes.error);
    expect(rootTree.errors).toEqual(["root failed"]);
    expect(rootTree.properties?.name?.errors).toEqual(["Too small: expected string to have >=3 characters"]);

    expect(z.prettifyError(rootRes.error)).toBe(
      ["✖ root failed", "✖ Too small: expected string to have >=3 characters", "  → at name"].join("\n")
    );
  });
});
