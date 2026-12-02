import { expect, expectTypeOf, test } from "vitest";

import * as z from "zod/v4";

test("function parsing", () => {
  const schema = z.union([z.string().refine(() => false), z.number().refine(() => false)]);
  const result = schema.safeParse("asdf");
  expect(result.success).toEqual(false);
});

test("union 2", () => {
  const result = z.union([z.number(), z.string().refine(() => false)]).safeParse("a");
  expect(result.success).toEqual(false);
});

test("return valid over invalid", () => {
  const schema = z.union([
    z.object({
      email: z.string().email(),
    }),
    z.string(),
  ]);
  expect(schema.parse("asdf")).toEqual("asdf");
  expect(schema.parse({ email: "asdlkjf@lkajsdf.com" })).toEqual({
    email: "asdlkjf@lkajsdf.com",
  });
});

test("return errors from both union arms", () => {
  const result = z.union([z.number(), z.boolean()]).safeParse("a");
  expect(result.success).toEqual(false);
  if (!result.success) {
    expect(result.error.issues).toMatchInlineSnapshot(`
      [
        {
          "code": "invalid_union",
          "errors": [
            [
              {
                "code": "invalid_type",
                "expected": "number",
                "message": "Invalid input: expected number, received string",
                "path": [],
              },
            ],
            [
              {
                "code": "invalid_type",
                "expected": "boolean",
                "message": "Invalid input: expected boolean, received string",
                "path": [],
              },
            ],
          ],
          "message": "Invalid input",
          "path": [],
        },
      ]
    `);
  }
});

test("options getter", async () => {
  const union = z.union([z.string(), z.number()]);
  union.options[0].parse("asdf");
  union.options[1].parse(1234);
  await union.options[0].parseAsync("asdf");
  await union.options[1].parseAsync(1234);
});

test("readonly union", async () => {
  const options = [z.string(), z.number()] as const;
  const union = z.union(options);
  union.parse("asdf");
  union.parse(12);
});

test("union inferred types", () => {
  const test = z.object({}).or(z.array(z.object({})));

  type Test = z.output<typeof test>; // <— any
  expectTypeOf<Test>().toEqualTypeOf<Record<string, never> | Array<Record<string, never>>>();
});

test("union values", () => {
  const schema = z.union([z.literal("a"), z.literal("b"), z.literal("c")]);

  expect(schema._zod.values).toMatchInlineSnapshot(`
    Set {
      "a",
      "b",
      "c",
    }
  `);
});

test("non-aborted errors", () => {
  const zItemTest = z.union([
    z.object({
      date: z.number(),
      startDate: z.optional(z.null()),
      endDate: z.optional(z.null()),
    }),
    z
      .object({
        date: z.optional(z.null()),
        startDate: z.number(),
        endDate: z.number(),
      })
      .refine((data) => data.startDate !== data.endDate, {
        error: "startDate and endDate must be different",
        path: ["endDate"],
      }),
  ]);

  const res = zItemTest.safeParse({
    date: null,
    startDate: 1,
    endDate: 1,
  });

  expect(res).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "custom",
        "path": [
          "endDate"
        ],
        "message": "startDate and endDate must be different"
      }
    ]],
      "success": false,
    }
  `);
});

test("surface continuable errors only if they exist", () => {
  const schema = z.union([z.boolean(), z.uuid(), z.jwt()]);

  expect(schema.safeParse("asdf")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_union",
        "errors": [
          [
            {
              "expected": "boolean",
              "code": "invalid_type",
              "path": [],
              "message": "Invalid input: expected boolean, received string"
            }
          ],
          [
            {
              "origin": "string",
              "code": "invalid_format",
              "format": "uuid",
              "pattern": "/^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/",
              "path": [],
              "message": "Invalid UUID"
            }
          ],
          [
            {
              "code": "invalid_format",
              "format": "jwt",
              "path": [],
              "message": "Invalid JWT"
            }
          ]
        ],
        "path": [],
        "message": "Invalid input"
      }
    ]],
      "success": false,
    }
  `);
});

test("surface an option a check stopped when none can continue", () => {
  // the size cap aborts before parsing elements
  const schema = z.union([z.array(z.string()).max(2), z.string()]);
  expect(schema.safeParse(["a", "b", "c"]).error!.issues).toMatchObject([
    { code: "too_big", origin: "array", path: [] },
  ]);
  expect(z.union([z.int(), z.number().max(5)]).safeParse(7.5).error!.issues).toMatchObject([{ code: "too_big" }]);
  const both = z.union([z.array(z.string()).max(2), z.array(z.number()).max(1)]);
  expect(both.safeParse(["a", "b", "c"]).error!.issues).toMatchObject([{ code: "invalid_union" }]);
});

test("surface an option a size cap stopped on encode", () => {
  const over = ["a", "b", "c"];
  const tooBig = [{ code: "too_big", path: [] }];
  const encode = (option: z.ZodType, input: unknown) =>
    z.safeEncode(z.union([option, z.string()]), input as any).error!.issues;

  expect(encode(z.array(z.string()).max(2), over)).toMatchObject(tooBig);
  expect(
    encode(
      z
        .array(z.string())
        .refine(() => true)
        .max(2),
      over
    )
  ).toMatchObject(tooBig);
  expect(encode(z.set(z.string()).max(2), new Set(over))).toMatchObject(tooBig);
  expect(encode(z.map(z.string(), z.string()).max(0), new Map([["a", "b"]]))).toMatchObject(tooBig);
  // a container check runs its own first pass around the cap below it
  expect(
    encode(
      z.object({ l: z.array(z.string()).max(2) }).refine(() => true),
      { l: over }
    )
  ).toMatchObject([{ code: "too_big", path: ["l"] }]);

  // a type failure beside the cap, or a second capped option, still gives invalid_union
  expect(
    encode(
      z.object({ a: z.string(), l: z.array(z.string()).max(2) }).refine(() => true),
      { a: 1, l: over }
    )
  ).toMatchObject([{ code: "invalid_union" }]);
  const both = z.union([z.array(z.string()).max(2), z.array(z.number()).max(1)]);
  expect(z.safeEncode(both, over).error!.issues).toMatchObject([{ code: "invalid_union" }]);
});

// z.xor() tests
test("z.xor() - exactly one match succeeds", () => {
  const schema = z.xor([z.string(), z.number()]);
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse(42)).toBe(42);
});

test("z.xor() - zero matches fails", () => {
  const schema = z.xor([z.string(), z.number()]);
  const result = schema.safeParse(true);
  expect(result.success).toBe(false);
});

test("z.xor() - multiple matches fails", () => {
  const schema = z.xor([z.string(), z.any()]);
  const result = schema.safeParse("hello");
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues).toMatchInlineSnapshot(`
      [
        {
          "code": "invalid_union",
          "errors": [],
          "inclusive": false,
          "matches": [
            0,
            1,
          ],
          "message": "Invalid input: more than one option matched",
          "path": [],
        },
      ]
    `);
  }
});

test("z.xor() - multiple matches reports every matching option", () => {
  // non-strict objects strip unknown keys, so both branches accept the extra key
  const name = z.object({ name: z.string() });
  const version = name.extend({ version: z.string() });
  const result = z.xor([name, version, z.unknown()]).safeParse({ name: "windows", version: "10" });
  expect(result.success).toBe(false);
  if (!result.success) {
    const issue = result.error.issues[0] as z.core.$ZodIssueInvalidUnion;
    expect(issue.inclusive).toBe(false);
    expect((issue as Extract<typeof issue, { inclusive: false }>).matches).toEqual([0, 1, 2]);
    expect(issue.message).toBe("Invalid input: more than one option matched");
  }
});

test("z.xor() - zero matches keeps the per-option errors", () => {
  const result = z.xor([z.string(), z.number()]).safeParse(true);
  expect(result.success).toBe(false);
  if (!result.success) {
    const issue = result.error.issues[0] as z.core.$ZodIssueInvalidUnion;
    expect(issue.errors).toHaveLength(2);
    expect(issue.message).toBe("Invalid input");
  }
});

test("z.xor() with custom error message", () => {
  const schema = z.xor([z.string(), z.number()], "Expected exactly one of string or number");
  const result = schema.safeParse(true);
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues[0].message).toBe("Expected exactly one of string or number");
  }
});

test("z.xor() type inference", () => {
  const schema = z.xor([z.string(), z.number(), z.boolean()]);
  type Result = z.infer<typeof schema>;
  expectTypeOf<Result>().toEqualTypeOf<string | number | boolean>();
});

test("z.union([]) constructs and rejects all input", () => {
  const schema = z.union([]);
  expectTypeOf<z.infer<typeof schema>>().toEqualTypeOf<never>();
  const result = schema.safeParse("anything");
  expect(result.success).toEqual(false);
  if (!result.success) {
    expect(result.error.issues).toMatchInlineSnapshot(`
      [
        {
          "code": "invalid_union",
          "errors": [],
          "message": "Invalid input",
          "path": [],
        },
      ]
    `);
  }
});

test("z.xor([]) constructs and rejects all input", () => {
  const schema = z.xor([]);
  expectTypeOf<z.infer<typeof schema>>().toEqualTypeOf<never>();
  const result = schema.safeParse("anything");
  expect(result.success).toEqual(false);
  if (!result.success) {
    expect(result.error.issues).toMatchInlineSnapshot(`
      [
        {
          "code": "invalid_union",
          "errors": [],
          "message": "Invalid input",
          "path": [],
        },
      ]
    `);
  }
});

test("z.discriminatedUnion with empty options constructs and rejects", () => {
  const schema = z.discriminatedUnion("type", [] as any);
  const nonObject = schema.safeParse("nope");
  expect(nonObject.success).toEqual(false);
  if (!nonObject.success) {
    expect(nonObject.error.issues[0].code).toBe("invalid_type");
  }
  const obj = schema.safeParse({ type: "x" });
  expect(obj.success).toEqual(false);
  if (!obj.success) {
    expect(obj.error.issues[0].code).toBe("invalid_union");
    expect((obj.error.issues[0] as any).errors).toEqual([]);
    expect((obj.error.issues[0] as any).options).toEqual([]);
  }
});

test("an issue every option reports is reported once, beside the union", () => {
  const schema = z.union([
    z.object({ a: z.string(), t: z.literal("x") }),
    z.object({ a: z.string(), t: z.literal("y") }),
    z.object({ a: z.string({ error: "own message" }), t: z.literal("z") }),
  ]);
  const paths = (r: any) =>
    r.error.issues.map((iss: any) => [iss.path, iss.errors?.map((o: any) => o.map((i: any) => i.path))]);

  // the third option words its `a` issue differently, so only `t` is left per option
  expect(paths(schema.safeParse({ a: 1, t: "w" }))).toEqual([
    [
      [],
      [
        [["a"], ["t"]],
        [["a"], ["t"]],
        [["a"], ["t"]],
      ],
    ],
  ]);
  expect(paths(z.union(schema.options.slice(0, 2)).safeParse({ a: 1, t: "w" }))).toEqual([
    [[], [[["t"]], [["t"]]]],
    [["a"], undefined],
  ]);

  // an option failing on nothing else is the closest match, so the shared issue alone is reported
  expect(z.union(schema.options.slice(0, 2)).safeParse({ a: 1, t: "x" }).error!.issues).toMatchObject([
    { code: "invalid_type", path: ["a"] },
  ]);
});

test("a recursive union reports a failing chain in linear size", () => {
  const U: any = z.union([
    z.object({
      kind: z.literal("a"),
      get child() {
        return U.optional();
      },
    }),
    z.object({
      kind: z.literal("b"),
      get child() {
        return U.optional();
      },
    }),
  ]);
  let input: any = { kind: "c" };
  for (let i = 0; i < 40; i++) input = { kind: "c", child: input };
  const { error } = U.safeParse(input);
  expect(error.issues.length).toBe(41);
  expect(error.issues[40].path.length).toBe(40);
  expect(error.message.length).toBeLessThan(100_000);
});

test("union handles 150k shared issues without stack overflow and buckets distinct symbols in linear time", () => {
  // 150k shared issues previously blew the JS stack in pushUnionIssues (`push(...shared)`)
  const big = z.union([z.array(z.number()), z.array(z.number()).min(200_000)]);
  const bigRes = big.safeParse(new Array(150_000).fill("x"));
  expect(bigRes.success).toBe(false);
  expect(bigRes.error!.issues.length).toBe(150_000);

  // distinct Symbol() keys all stringify to "Symbol()" and must stay distinct in bucketing
  const symUnion = z.union([z.record(z.string(), z.number()), z.record(z.string(), z.string())]);
  const obj: Record<PropertyKey, unknown> = {};
  const syms: symbol[] = [];
  for (let i = 0; i < 2000; i++) {
    const s = Symbol("k");
    syms.push(s);
    obj[s] = i;
  }
  const t0 = performance.now();
  const symRes = symUnion.safeParse(obj);
  const elapsed = performance.now() - t0;
  expect(symRes.success).toBe(false);
  expect(symRes.error!.issues.length).toBe(2000);
  expect(symRes.error!.issues[0]!.path).toEqual([syms[0]]);
  expect(symRes.error!.issues[1999]!.path).toEqual([syms[1999]]);
  // previously ~1,500-1,900ms quadratic; linear bucketing finishes in well under 500ms even under load
  expect(elapsed).toBeLessThan(500);
});

test("union and xor preserve async branch precedence, silence discarded rejections, and retain upstream pipe issues", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    // earlier async branch takes precedence over later sync match
    const asyncFirst = z.union([
      z.string().transform(async (s) => `first:${s}`),
      z.string().transform((s) => `second:${s}`),
    ]);
    expect(await asyncFirst.parseAsync("x")).toBe("first:x");

    // failing earlier async branch falls through to sync match without invoking branches after the sync match
    let thirdRan = false;
    const asyncFallback = z.union([
      z.string().refine(async () => false),
      z.string().transform((s) => `second:${s}`),
      z.any().transform(() => {
        thirdRan = true;
        return "third";
      }),
    ]);
    expect(await asyncFallback.parseAsync("x")).toBe("second:x");
    expect(thirdRan).toBe(false);

    // rejecting earlier async branch rejects cleanly instead of leaking unhandledRejection while later sync branch matches
    const asyncRejectFirst = z.union([
      z.string().refine(async () => {
        throw new Error("b0");
      }),
      z.string(),
    ]);
    await expect(asyncRejectFirst.parseAsync("x")).rejects.toThrow("b0");

    // sync throw in a later branch silences already-started pending rejections in both union and xor
    const syncThrowAfterAsync = [
      z.string().refine(async () => {
        throw new Error("pending");
      }),
      z.string().refine(() => {
        throw new Error("sync boom");
      }),
    ] as const;
    await expect(z.union(syncThrowAfterAsync).parseAsync("x")).rejects.toThrow("sync boom");
    await expect(z.xor(syncThrowAfterAsync).parseAsync("x")).rejects.toThrow("sync boom");

    // strictObject().pipe(union) preserves unrecognized_keys on both matching and single-matched-issue paths
    const pipedMatch = z
      .strictObject({ a: z.string() })
      .pipe(z.union([z.object({ a: z.string() }), z.object({ a: z.literal("alt") })]));
    expect(pipedMatch.safeParse({ a: "ok" })).toEqual({ success: true, data: { a: "ok" } });
    for (const res of [
      pipedMatch.safeParse({ a: "ok", extra: 1 }),
      await pipedMatch.safeParseAsync({ a: "ok", extra: 1 }),
      z.compile(pipedMatch).safeParse({ a: "ok", extra: 1 }),
    ]) {
      expect(res.success).toBe(false);
      if (!res.success) expect(res.error.issues.map((i) => i.code)).toEqual(["unrecognized_keys"]);
    }

    const pipedSingleIssue = z
      .strictObject({ a: z.string() })
      .pipe(z.union([z.object({ a: z.string().min(5) }), z.object({ a: z.literal("alt") })]));
    const singleRes = pipedSingleIssue.safeParse({ a: "ok", extra: 1 });
    expect(singleRes.success).toBe(false);
    if (!singleRes.success) {
      expect(singleRes.error.issues.map((i) => i.code)).toEqual(["unrecognized_keys", "too_small"]);
    }

    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("xor sync and mixed sync/async backfill semantics across 0, 1, and multi-match cases", async () => {
  const s1 = z.string().transform((v) => `s1:${v}`);
  const s2 = z.number().transform((v) => v + 1);
  const s3 = z.string().min(3);
  const primXor = z.xor([s1, s2, s3]);
  expect(primXor.parse("ab")).toBe("s1:ab");
  expect(primXor.parse(5)).toBe(6);

  const twoMatch = primXor.safeParse("abc");
  expect(twoMatch.success).toBe(false);
  if (!twoMatch.success) expect((twoMatch.error.issues[0] as any).matches).toEqual([0, 2]);

  const noMatch = primXor.safeParse(true);
  expect(noMatch.success).toBe(false);
  if (!noMatch.success) expect((noMatch.error.issues[0] as any).errors.length).toBe(3);

  // mixed sync + async backfill: single sync match + failing/passing async
  const asyncPass = z.string().refine(async () => true);
  const asyncFail = z.string().refine(async () => false);
  expect(await z.xor([z.number(), s1, asyncFail]).parseAsync("ok")).toBe("s1:ok");

  const syncPlusAsync = await z.xor([z.number(), s1, asyncPass]).safeParseAsync("ok");
  expect(syncPlusAsync.success).toBe(false);
  if (!syncPlusAsync.success) expect((syncPlusAsync.error.issues[0] as any).matches).toEqual([1, 2]);

  // multiple sync matches before async branch preserve all match indices
  const multiSyncAsync = await z.xor([s1, s3, asyncPass]).safeParseAsync("abc");
  expect(multiSyncAsync.success).toBe(false);
  if (!multiSyncAsync.success) expect((multiSyncAsync.error.issues[0] as any).matches).toEqual([0, 1, 2]);

  const multiSyncAsyncFail = await z.xor([s1, s3, asyncFail]).safeParseAsync("abc");
  expect(multiSyncAsyncFail.success).toBe(false);
  if (!multiSyncAsyncFail.success) expect((multiSyncAsyncFail.error.issues[0] as any).matches).toEqual([0, 1]);

  // all fail across sync + async keeps original sync failure issues intact
  const syncAndAsyncFail = await z.xor([z.number(), asyncFail]).safeParseAsync("abc");
  expect(syncAndAsyncFail.success).toBe(false);
  if (!syncAndAsyncFail.success) {
    const errs = (syncAndAsyncFail.error.issues[0] as any).errors;
    expect(errs.length).toBe(2);
    expect(errs[0][0].code).toBe("invalid_type");
    expect(errs[1][0].code).toBe("custom");
  }

  // async option first, sync match second
  expect(await z.xor([asyncFail, s1]).parseAsync("hi")).toBe("s1:hi");
  expect(await z.xor([asyncPass, z.number()]).parseAsync("hi")).toBe("hi");
});
