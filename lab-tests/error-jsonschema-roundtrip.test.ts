import { describe, expect, test } from "vitest";
import * as z from "zod";
import * as zm from "zod/mini";

describe("precise issue.path reporting across runtime, compiled, and mini", () => {
  test("deep nested objects, arrays, tuples, records, and maps report exact paths", () => {
    const deepObj = z.object({
      a: z.object({
        b: z.object({
          c: z.object({
            d: z.number(),
          }),
        }),
      }),
    });
    const compiledDeep = z.compile(deepObj);
    const badDeep = { a: { b: { c: { d: "nope" } } } };
    const rDeep = deepObj.safeParse(badDeep);
    const rDeepC = compiledDeep.safeParse(badDeep);
    expect(rDeep.success).toBe(false);
    expect(rDeepC.success).toBe(false);
    if (!rDeep.success && !rDeepC.success) {
      expect(rDeep.error.issues[0]!.path).toEqual(["a", "b", "c", "d"]);
      expect(rDeepC.error.issues[0]!.path).toEqual(["a", "b", "c", "d"]);
    }

    const arrSchema = z.object({
      items: z.array(z.object({ name: z.string() })),
    });
    const badArr = { items: [{ name: "a" }, { name: "b" }, { name: 42 }] };
    const rArr = arrSchema.safeParse(badArr);
    const rArrC = z.compile(arrSchema).safeParse(badArr);
    expect(rArr.success).toBe(false);
    expect(rArrC.success).toBe(false);
    if (!rArr.success && !rArrC.success) {
      expect(rArr.error.issues[0]!.path).toEqual(["items", 2, "name"]);
      expect(rArrC.error.issues[0]!.path).toEqual(["items", 2, "name"]);
    }

    const tupleSchema = z.object({
      row: z.tuple([z.string(), z.number()], z.boolean()),
    });
    const rTupFixed = tupleSchema.safeParse({ row: ["ok", "bad"] });
    const rTupRest = tupleSchema.safeParse({ row: ["ok", 1, true, "bad"] });
    expect(rTupFixed.success).toBe(false);
    expect(rTupRest.success).toBe(false);
    if (!rTupFixed.success && !rTupRest.success) {
      expect(rTupFixed.error.issues[0]!.path).toEqual(["row", 1]);
      expect(rTupRest.error.issues[0]!.path).toEqual(["row", 3]);
    }

    const recSchema = z.object({
      scores: z.record(z.string().regex(/^[a-z]+$/), z.number()),
    });
    const rRecVal = recSchema.safeParse({ scores: { alice: "bad" } });
    const rRecKey = recSchema.safeParse({ scores: { BAD: 10 } });
    expect(rRecVal.success).toBe(false);
    expect(rRecKey.success).toBe(false);
    if (!rRecVal.success && !rRecKey.success) {
      expect(rRecVal.error.issues[0]!.path).toEqual(["scores", "alice"]);
      expect(rRecKey.error.issues[0]!.path).toEqual(["scores", "BAD"]);
    }

    const mapSchema = z.object({
      table: z.map(z.string().min(2), z.number()),
    });
    const rMapVal = mapSchema.safeParse({ table: new Map([["ok", "bad" as unknown as number]]) });
    const rMapKey = mapSchema.safeParse({ table: new Map([["x", 1]]) });
    expect(rMapVal.success).toBe(false);
    expect(rMapKey.success).toBe(false);
    if (!rMapVal.success && !rMapKey.success) {
      expect(rMapVal.error.issues[0]!.path).toEqual(["table", "ok"]);
      expect(rMapKey.error.issues[0]!.path).toEqual(["table", "x"]);
    }

    const miniDeep = zm.object({ a: zm.array(zm.object({ v: zm.number() })) });
    const rMini = miniDeep.safeParse({ a: [{ v: 1 }, { v: "bad" }] });
    expect(rMini.success).toBe(false);
    if (!rMini.success) expect(rMini.error.issues[0]!.path).toEqual(["a", 1, "v"]);
  });

  test("unions, discriminated unions, intersections, and pipes preserve paths", () => {
    const unionSchema = z.object({
      entry: z.union([z.object({ a: z.number() }), z.object({ b: z.string() })]),
    });
    const rUnion = unionSchema.safeParse({ entry: { a: "bad", b: 123 } });
    expect(rUnion.success).toBe(false);
    if (!rUnion.success) {
      const issue = rUnion.error.issues[0]!;
      expect(issue.code).toBe("invalid_union");
      expect(issue.path).toEqual(["entry"]);
      if (issue.code === "invalid_union") {
        expect(issue.errors[0]![0]!.path).toEqual(["a"]);
        expect(issue.errors[1]![0]!.path).toEqual(["b"]);
      }
    }

    const discSchema = z.object({
      event: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("click"), payload: z.object({ count: z.number() }) }),
        z.object({ kind: z.literal("key"), code: z.string() }),
      ]),
    });
    const compiledDisc = z.compile(discSchema);

    const rBadDisc = discSchema.safeParse({ event: { kind: "hover" } });
    const rBadDiscC = compiledDisc.safeParse({ event: { kind: "hover" } });
    expect(rBadDisc.success).toBe(false);
    expect(rBadDiscC.success).toBe(false);
    if (!rBadDisc.success && !rBadDiscC.success) {
      expect(rBadDisc.error.issues[0]!.path).toEqual(["event", "kind"]);
      expect(rBadDiscC.error.issues[0]!.path).toEqual(["event", "kind"]);
    }

    const rBadPayload = discSchema.safeParse({ event: { kind: "click", payload: { count: "bad" } } });
    const rBadPayloadC = compiledDisc.safeParse({ event: { kind: "click", payload: { count: "bad" } } });
    expect(rBadPayload.success).toBe(false);
    expect(rBadPayloadC.success).toBe(false);
    if (!rBadPayload.success && !rBadPayloadC.success) {
      expect(rBadPayload.error.issues[0]!.path).toEqual(["event", "payload", "count"]);
      expect(rBadPayloadC.error.issues[0]!.path).toEqual(["event", "payload", "count"]);
    }

    const interSchema = z.object({
      merged: z.intersection(z.object({ left: z.number() }), z.object({ right: z.string() })),
    });
    const rInter = interSchema.safeParse({ merged: { left: "x", right: 5 } });
    expect(rInter.success).toBe(false);
    if (!rInter.success) {
      expect(rInter.error.issues.map((i) => i.path)).toEqual([
        ["merged", "left"],
        ["merged", "right"],
      ]);
    }

    const pipeSchema = z.object({
      port: z
        .string()
        .transform((s) => Number(s))
        .pipe(z.number().int().min(1).max(65535)),
    });
    const rPipeIn = pipeSchema.safeParse({ port: 123 });
    const rPipeOut = pipeSchema.safeParse({ port: "99999" });
    expect(rPipeIn.success).toBe(false);
    expect(rPipeOut.success).toBe(false);
    if (!rPipeIn.success && !rPipeOut.success) {
      expect(rPipeIn.error.issues[0]!.path).toEqual(["port"]);
      expect(rPipeOut.error.issues[0]!.path).toEqual(["port"]);
    }
  });
});

describe("multi-locale smoke parity", () => {
  const LOCALES = {
    en: z.locales.en,
    zhCN: z.locales.zhCN,
    ja: z.locales.ja,
    de: z.locales.de,
    fr: z.locales.fr,
    es: z.locales.es,
    ko: z.locales.ko,
    pt: z.locales.pt,
    ru: z.locales.ru,
    ar: z.locales.ar,
  } as const;

  const probes: Array<[string, z.ZodType, unknown, string]> = [
    ["invalid_type", z.string(), 42, "invalid_type"],
    ["too_small_str", z.string().min(5), "hi", "too_small"],
    ["too_small_num", z.number().min(10), 3, "too_small"],
    ["too_small_arr", z.array(z.string()).min(2), ["a"], "too_small"],
    ["too_big_str", z.string().max(2), "abcd", "too_big"],
    ["too_big_num", z.number().max(5), 99, "too_big"],
    ["too_big_set", z.set(z.number()).max(1), new Set([1, 2]), "too_big"],
    ["fmt_email", z.email(), "not-email", "invalid_format"],
    ["fmt_uuid", z.uuid(), "not-uuid", "invalid_format"],
    ["fmt_starts", z.string().startsWith("pre_"), "nope", "invalid_format"],
    ["fmt_ends", z.string().endsWith("_suf"), "nope", "invalid_format"],
    ["fmt_includes", z.string().includes("mid"), "nope", "invalid_format"],
    ["fmt_regex", z.string().regex(/^\d+$/), "abc", "invalid_format"],
    ["fmt_datetime", z.iso.datetime(), "bad-dt", "invalid_format"],
    ["fmt_ipv4", z.ipv4(), "999.999.999.999", "invalid_format"],
    ["fmt_cc", z.creditCard(), "1234", "invalid_format"],
    ["fmt_iban", z.iban(), "ZZ00", "invalid_format"],
    ["not_multiple_of", z.number().multipleOf(5), 7, "not_multiple_of"],
    ["unrecognized_keys", z.strictObject({ a: z.string() }), { a: "ok", extra: 1 }, "unrecognized_keys"],
    ["invalid_value_enum", z.enum(["a", "b"]), "c", "invalid_value"],
    ["invalid_value_lit", z.literal("only"), "other", "invalid_value"],
    ["invalid_union", z.union([z.string(), z.number()]), true, "invalid_union"],
    [
      "invalid_disc_union",
      z.discriminatedUnion("t", [z.object({ t: z.literal("a") }), z.object({ t: z.literal("b") })]),
      { t: "c" },
      "invalid_union",
    ],
    ["invalid_key", z.record(z.string().min(3), z.number()), { ab: 1 }, "invalid_key"],
    ["custom", z.string().refine((s) => s === "secret"), "wrong", "custom"],
  ];

  test("all 10 locales render non-empty glitch-free messages for every core issue code", () => {
    const enMessages = new Map<string, string>();
    for (const [label, schema, badInput, expectedCode] of probes) {
      const res = schema.safeParse(badInput, { error: LOCALES.en().localeError });
      expect(res.success, `en probe ${label} should fail`).toBe(false);
      if (!res.success) {
        const issue = res.error.issues[0]!;
        expect(issue.code, `probe ${label} code`).toBe(expectedCode);
        expect(issue.message.length).toBeGreaterThan(0);
        expect(issue.message).not.toContain("undefined");
        enMessages.set(label, issue.message);
      }
    }

    for (const [localeName, localeFn] of Object.entries(LOCALES)) {
      if (localeName === "en") continue;
      let localizedCount = 0;
      const errorMap = localeFn().localeError;
      for (const [label, schema, badInput, expectedCode] of probes) {
        const res = schema.safeParse(badInput, { error: errorMap });
        expect(res.success, `${localeName} probe ${label} should fail`).toBe(false);
        if (!res.success) {
          const issue = res.error.issues[0]!;
          expect(issue.code, `${localeName} probe ${label} code`).toBe(expectedCode);
          expect(issue.message.trim().length, `${localeName} probe ${label} empty`).toBeGreaterThan(0);
          expect(issue.message, `${localeName} probe ${label} leaked undefined`).not.toContain("undefined");
          if (issue.message !== enMessages.get(label)) localizedCount++;
        }
      }
      expect(localizedCount, `${localeName} should translate most issue messages`).toBeGreaterThanOrEqual(20);
    }
  });
});

describe("toJSONSchema -> fromJSONSchema round-trip behavioral equivalence", () => {
  function assertRoundTrip(name: string, orig: z.ZodType, samples: unknown[], opts?: { checkData?: boolean }): void {
    const jsonSchema = z.toJSONSchema(orig);
    const restored = z.fromJSONSchema(jsonSchema);
    let validCount = 0;
    let invalidCount = 0;
    for (const sample of samples) {
      const a = orig.safeParse(sample);
      const b = restored.safeParse(sample);
      expect(
        b.success,
        `${name}: mismatch on ${JSON.stringify(sample)} (orig=${a.success}, restored=${b.success})`
      ).toBe(a.success);
      if (a.success) validCount++;
      else invalidCount++;
      if (opts?.checkData && a.success && b.success) {
        expect(b.data, `${name}: data mismatch on ${JSON.stringify(sample)}`).toEqual(a.data);
      }
    }
    expect(validCount, `${name}: expected at least one valid sample`).toBeGreaterThan(0);
    expect(invalidCount, `${name}: expected at least one invalid sample`).toBeGreaterThan(0);
  }

  test("primitives and string/number constraints round-trip cleanly", () => {
    assertRoundTrip("string", z.string(), ["", "hello", 123, null, undefined, {}]);
    assertRoundTrip("number", z.number(), [0, -4.5, 1e6, "1", null, true]);
    assertRoundTrip("int", z.int(), [0, -10, 42, 3.14, "42", null]);
    assertRoundTrip("boolean", z.boolean(), [true, false, 1, "true", null]);
    assertRoundTrip("null", z.null(), [null, undefined, false, 0, ""]);

    assertRoundTrip("string.min.max", z.string().min(2).max(5), ["a", "ab", "abcde", "abcdef", 123]);
    assertRoundTrip("string.length", z.string().length(3), ["ab", "abc", "abcd"]);
    assertRoundTrip("string.regex", z.string().regex(/^[a-z]{2}\d+$/), ["ab12", "AB12", "a1", "ab12x"]);
    assertRoundTrip("email", z.email(), ["user@example.com", "bad@", "@example.com", 42]);
    assertRoundTrip("uuid", z.uuid(), [
      "550e8400-e29b-41d4-a716-446655440000",
      "not-a-uuid",
      "550e8400-e29b-91d4-a716-446655440000",
    ]);
    assertRoundTrip("url", z.url(), ["https://example.com/a?b=1", "not a url", 123]);
    assertRoundTrip("iso.datetime", z.iso.datetime(), ["2026-05-01T12:00:00Z", "2026-05-01", "bad"]);
    assertRoundTrip("iso.date", z.iso.date(), ["2026-02-28", "2026-02-29", "2024-02-29", "bad"]);
    assertRoundTrip("iso.time", z.iso.time(), ["12:30:45", "25:00:00", "bad"]);
    assertRoundTrip("ipv4", z.ipv4(), ["192.168.1.1", "256.0.0.1", "abc"]);
    assertRoundTrip("ipv6", z.ipv6(), ["2001:db8::1", "::1", "not-ipv6"]);
    assertRoundTrip("base64", z.base64(), ["SGVsbG8=", "not!base64", ""]);

    assertRoundTrip("number.min.max.multipleOf", z.number().min(0).max(100).multipleOf(5), [0, 25, 100, -5, 105, 7]);
    assertRoundTrip("number.gt.lt", z.number().gt(0).lt(10), [0, 0.01, 5, 9.99, 10, -1]);
  });

  test("objects, arrays, tuples, unions, enums, literals, nullable, and defaults round-trip", () => {
    // default toJSONSchema uses io=output which emits additionalProperties:false since JSON Schema cannot express stripping
    assertRoundTrip(
      "object.default",
      z.object({ req: z.string(), opt: z.number().optional() }),
      [{ req: "ok" }, { req: "ok", opt: 1 }, { opt: 1 }, { req: 123 }],
      { checkData: true }
    );
    const inputModeRestored = z.fromJSONSchema(
      z.toJSONSchema(z.object({ req: z.string(), opt: z.number().optional() }), { io: "input" })
    );
    expect(inputModeRestored.safeParse({ req: "ok", extra: true }).success).toBe(true);
    assertRoundTrip("strictObject", z.strictObject({ req: z.string(), opt: z.boolean().optional() }), [
      { req: "ok" },
      { req: "ok", opt: false },
      { req: "ok", extra: 1 },
      {},
    ]);
    assertRoundTrip(
      "looseObject",
      z.looseObject({ req: z.string() }),
      [{ req: "ok" }, { req: "ok", extra: 123 }, { extra: 123 }],
      { checkData: true }
    );
    assertRoundTrip(
      "array.min.max",
      z
        .array(z.object({ id: z.int() }))
        .min(1)
        .max(3),
      [
        [],
        [{ id: 1 }],
        [{ id: 1 }, { id: 2 }, { id: 3 }],
        [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
        [{ id: "bad" }],
      ]
    );
    assertRoundTrip("tuple.fixed", z.tuple([z.string(), z.number(), z.boolean()]), [
      ["a", 1, true],
      ["a", 1],
      ["a", 1, true, "extra"],
      [1, "a", true],
    ]);
    assertRoundTrip("tuple.rest", z.tuple([z.string(), z.number()], z.boolean()), [
      ["a", 1],
      ["a", 1, true, false],
      ["a", 1, "bad"],
      ["a"],
    ]);
    assertRoundTrip("union", z.union([z.string(), z.number(), z.boolean()]), ["x", 42, false, null, {}]);
    assertRoundTrip(
      "discriminatedUnion",
      z.discriminatedUnion("type", [
        z.object({ type: z.literal("a"), x: z.number() }),
        z.object({ type: z.literal("b"), y: z.string() }),
      ]),
      [{ type: "a", x: 1 }, { type: "b", y: "hi" }, { type: "c" }, { type: "a", x: "bad" }]
    );
    assertRoundTrip("enum", z.enum(["red", "green", "blue"]), ["red", "blue", "yellow", 1]);
    assertRoundTrip("literal.str", z.literal("exact"), ["exact", "other", 1]);
    assertRoundTrip("literal.num", z.literal(42), [42, 43, "42"]);
    assertRoundTrip("literal.bool", z.literal(true), [true, false, "true"]);
    assertRoundTrip("nullable.str", z.string().nullable(), ["hi", null, undefined, 123]);
    assertRoundTrip("nullable.obj", z.object({ a: z.number() }).nullable(), [{ a: 1 }, null, { a: "x" }]);
    assertRoundTrip(
      "default.field",
      z.object({ a: z.string(), b: z.number().default(7) }),
      [{ a: "x", b: 3 }, { a: "x" }, { a: "x", b: "bad" }],
      { checkData: true }
    );
  });

  test("recursive $ref schemas round-trip cleanly", () => {
    interface Tree {
      value: string;
      children: Tree[];
    }
    const TreeSchema: z.ZodType<Tree> = z.object({
      value: z.string(),
      get children() {
        return z.array(TreeSchema);
      },
    });

    const js = z.toJSONSchema(TreeSchema);
    expect(JSON.stringify(js)).toContain("$ref");
    assertRoundTrip(
      "recursive.tree",
      TreeSchema,
      [
        { value: "root", children: [] },
        {
          value: "root",
          children: [
            { value: "left", children: [] },
            { value: "right", children: [{ value: "leaf", children: [] }] },
          ],
        },
        { value: "root", children: [{ value: 123, children: [] }] },
        { value: "root" },
      ],
      { checkData: true }
    );
  });
});
