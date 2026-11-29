import { expect, test } from "vitest";

import * as z from "zod/v4";

/// string
const stringSchema = z.string();

test("string async parse", async () => {
  const goodData = "XXX";
  const badData = 12;

  const goodResult = await stringSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await stringSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// number
const numberSchema = z.number();
test("number async parse", async () => {
  const goodData = 1234.2353;
  const badData = "1234";

  const goodResult = await numberSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await numberSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// bigInt
const bigIntSchema = z.bigint();
test("bigInt async parse", async () => {
  const goodData = BigInt(145);
  const badData = 134;

  const goodResult = await bigIntSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await bigIntSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// boolean
const booleanSchema = z.boolean();
test("boolean async parse", async () => {
  const goodData = true;
  const badData = 1;

  const goodResult = await booleanSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await booleanSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// date
const dateSchema = z.date();
test("date async parse", async () => {
  const goodData = new Date();
  const badData = new Date().toISOString();

  const goodResult = await dateSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await dateSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// undefined
const undefinedSchema = z.undefined();
test("undefined async parse", async () => {
  const goodData = undefined;
  const badData = "XXX";

  const goodResult = await undefinedSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(undefined);

  const badResult = await undefinedSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// null
const nullSchema = z.null();
test("null async parse", async () => {
  const goodData = null;
  const badData = undefined;

  const goodResult = await nullSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await nullSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// any
const anySchema = z.any();
test("any async parse", async () => {
  const goodData = [{}];
  // const badData = 'XXX';

  const goodResult = await anySchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  // const badResult = await anySchema.safeParseAsync(badData);
  // expect(badResult.success).toBe(false);
  // if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// unknown
const unknownSchema = z.unknown();
test("unknown async parse", async () => {
  const goodData = ["asdf", 124, () => {}];
  // const badData = 'XXX';

  const goodResult = await unknownSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  // const badResult = await unknownSchema.safeParseAsync(badData);
  // expect(badResult.success).toBe(false);
  // if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// void
const voidSchema = z.void();
test("void async parse", async () => {
  const goodData = undefined;
  const badData = 0;

  const goodResult = await voidSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await voidSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// array
const arraySchema = z.array(z.string());
test("array async parse", async () => {
  const goodData = ["XXX"];
  const badData = "XXX";

  const goodResult = await arraySchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await arraySchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// object
const objectSchema = z.object({ string: z.string() });
test("object async parse", async () => {
  const goodData = { string: "XXX" };
  const badData = { string: 12 };

  const goodResult = await objectSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await objectSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// union
const unionSchema = z.union([z.string(), z.undefined()]);
test("union async parse", async () => {
  const goodData = undefined;
  const badData = null;

  const goodResult = await unionSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await unionSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// record
const recordSchema = z.record(z.string(), z.object({}));
test("record async parse", async () => {
  const goodData = { adsf: {}, asdf: {} };
  const badData = [{}];

  const goodResult = await recordSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await recordSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// function
// const functionSchema = z.function();
// test("function async parse", async () => {
//   const goodData = () => {};
//   const badData = "XXX";

//   const goodResult = await functionSchema.safeParseAsync(goodData);
//   expect(goodResult.success).toBe(true);
//   if (goodResult.success) expect(typeof goodResult.data).toEqual("function");

//   const badResult = await functionSchema.safeParseAsync(badData);
//   expect(badResult.success).toBe(false);
//   if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
// });

/// literal
const literalSchema = z.literal("asdf");
test("literal async parse", async () => {
  const goodData = "asdf";
  const badData = "asdff";

  const goodResult = await literalSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await literalSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// enum
const enumSchema = z.enum(["fish", "whale"]);
test("enum async parse", async () => {
  const goodData = "whale";
  const badData = "leopard";

  const goodResult = await enumSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await enumSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// nativeEnum
enum nativeEnumTest {
  asdf = "qwer",
}
// @ts-ignore
const nativeEnumSchema = z.nativeEnum(nativeEnumTest);
test("nativeEnum async parse", async () => {
  const goodData = nativeEnumTest.asdf;
  const badData = "asdf";

  const goodResult = await nativeEnumSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  if (goodResult.success) expect(goodResult.data).toEqual(goodData);

  const badResult = await nativeEnumSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  if (!badResult.success) expect(badResult.error).toBeInstanceOf(z.ZodError);
});

/// promise
const promiseSchema = z.promise(z.number());
test("promise async parse good", async () => {
  const goodData = Promise.resolve(123);

  const goodResult = await promiseSchema.safeParseAsync(goodData);
  expect(goodResult.success).toBe(true);
  expect(typeof goodResult.data).toEqual("number");
  expect(goodResult.data).toEqual(123);
});

test("promise async parse bad", async () => {
  const badData = Promise.resolve("XXX");
  const badResult = await promiseSchema.safeParseAsync(badData);
  expect(badResult.success).toBe(false);
  expect(badResult.error).toBeInstanceOf(z.ZodError);
});

test("async validation non-empty strings", async () => {
  const base = z.object({
    hello: z.string().refine((x) => x && x.length > 0),
    foo: z.string().refine((x) => x && x.length > 0),
  });

  const testval = { hello: "", foo: "" };
  const result1 = base.safeParse(testval);
  const result2 = base.safeParseAsync(testval);

  const r1 = result1;
  await result2.then((r2) => {
    expect(r1.error!.issues.length).toBe(r2.error!.issues.length);
  });
});

test("async validation multiple errors 1", async () => {
  const base = z.object({
    hello: z.string(),
    foo: z.number(),
  });

  const testval = { hello: 3, foo: "hello" };
  const result1 = base.safeParse(testval);
  const result2 = base.safeParseAsync(testval);

  await result2.then((result2) => {
    expect(result2.error!.issues.length).toBe(result1.error!.issues.length);
  });
});

test("async validation multiple errors 2", async () => {
  const base = (is_async?: boolean) =>
    z.object({
      hello: z.string(),
      foo: z.object({
        bar: z.number().refine(
          is_async
            ? async () =>
                new Promise((resolve) => {
                  setTimeout(() => resolve(false), 500);
                })
            : () => false
        ),
      }),
    });

  const testval = { hello: 3, foo: { bar: 4 } };
  const result1 = base().safeParse(testval);
  const result2 = base(true).safeParseAsync(testval);

  await result2.then((result2) => {
    expect(result1.error!.issues.length).toBe(result2.error!.issues.length);
  });
});

test("ensure early async failure prevents follow-up refinement checks", async () => {
  let count = 0;
  const base = z.object({
    hello: z.string(),
    foo: z
      .number()
      .refine(async () => {
        count++;
        return true;
      })
      .refine(async () => {
        count++;
        return true;
      }, "Good"),
  });

  const testval = { hello: "bye", foo: 3 };
  const result = await base.safeParseAsync(testval);
  if (result.success === false) {
    expect(result.error.issues.length).toBe(1);
    expect(count).toBe(1);
  }

  // await result.then((r) => {
  //   if (r.success === false) expect(r.error.issues.length).toBe(1);
  //   expect(count).toBe(2);
  // });
});

test("async checks run sequentially, honor abort/when/mutations, keep issue order, and skip checks after rejection", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    // async abort:true stops subsequent sync, async, and when-guarded checks
    const ran: string[] = [];
    const gated = z.refine(() => {
      ran.push("gated");
      return false;
    }, "gated");
    gated._zod.def.when = () => {
      ran.push("when");
      return true;
    };
    const abortSchema = z
      .string()
      .refine(
        async () => {
          await new Promise((r) => setTimeout(r, 10));
          ran.push("first");
          return false;
        },
        { message: "first", abort: true }
      )
      .refine(() => {
        ran.push("sync");
        return false;
      }, "sync")
      .refine(async () => {
        ran.push("async");
        return false;
      }, "async")
      .check(gated);
    const abortRes = await abortSchema.safeParseAsync("x");
    expect(abortRes.success).toBe(false);
    if (!abortRes.success) expect(abortRes.error.issues.map((i) => i.message)).toEqual(["first"]);
    expect(ran).toEqual(["first"]);

    // custom when() sees earlier async value mutations and non-aborting issues
    let seenInWhen: { value: unknown; issues: number } | undefined;
    const mutateCheck = z.refine(async () => false, "c0");
    const origCheck = mutateCheck._zod.check;
    mutateCheck._zod.check = async (payload) => {
      await new Promise((r) => setTimeout(r, 10));
      payload.value = `${String(payload.value)}!`;
      return origCheck(payload);
    };
    const observeCheck = z.refine(() => false, "c1");
    observeCheck._zod.def.when = (payload) => {
      seenInWhen = { value: payload.value, issues: payload.issues.length };
      return payload.value === "hi!" && payload.issues.length === 1;
    };
    const whenRes = await z.string().check(mutateCheck, observeCheck).safeParseAsync("hi");
    expect(seenInWhen).toEqual({ value: "hi!", issues: 1 });
    expect(whenRes.success).toBe(false);
    if (!whenRes.success) expect(whenRes.error.issues.map((i) => i.message)).toEqual(["c0", "c1"]);

    // slower earlier check still emits issues in declaration order
    const ordered = z
      .string()
      .refine(async () => {
        await new Promise((r) => setTimeout(r, 15));
        return false;
      }, "slow-first")
      .refine(async () => false, "fast-second");
    const orderRes = await ordered.safeParseAsync("x");
    expect(orderRes.success).toBe(false);
    if (!orderRes.success) expect(orderRes.error.issues.map((i) => i.message)).toEqual(["slow-first", "fast-second"]);

    // rejecting earlier check skips later checks without leaking unhandledRejection
    let afterReject = false;
    const rejecting = z
      .string()
      .refine(async () => {
        throw new Error("check0 boom");
      })
      .refine(async () => {
        afterReject = true;
        throw new Error("check1 boom");
      });
    await expect(rejecting.parseAsync("x")).rejects.toThrow("check0 boom");
    expect(afterReject).toBe(false);

    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("containers silence discarded pending rejections when a sibling throws synchronously", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const asyncReject = z.string().refine(async () => {
      throw new Error("pending");
    });
    const syncThrow = z.string().refine(() => {
      throw new Error("sync boom");
    });
    const hybrid = z.string().refine((v) => {
      if (v === "throw") throw new Error("sync boom");
      return Promise.reject(new Error("pending"));
    });

    const cases: Array<() => Promise<unknown>> = [
      () => z.object({ a: asyncReject, b: syncThrow }).parseAsync({ a: "x", b: "y" }),
      () => z.object({ a: asyncReject }).catchall(syncThrow).parseAsync({ a: "x", extra: "y" }),
      () => z.object({}).catchall(hybrid).parseAsync({ first: "reject", second: "throw" }),
      () => z.array(hybrid).parseAsync(["reject", "throw"]),
      () => z.tuple([asyncReject, syncThrow]).parseAsync(["x", "y"]),
      () => z.tuple([asyncReject], syncThrow).parseAsync(["x", "y"]),
      () => z.record(z.enum(["a", "b"]), hybrid).parseAsync({ a: "reject", b: "throw" }),
      () => z.record(z.string(), hybrid).parseAsync({ a: "reject", b: "throw" }),
      () => z.map(asyncReject, syncThrow).parseAsync(new Map([["k", "v"]])),
      () =>
        z.map(z.string(), hybrid).parseAsync(
          new Map([
            ["a", "reject"],
            ["b", "throw"],
          ])
        ),
      () => z.set(hybrid).parseAsync(new Set(["reject", "throw"])),
      () => z.intersection(z.object({ a: asyncReject }), z.object({ b: syncThrow })).parseAsync({ a: "x", b: "y" }),
    ];

    for (const run of cases) {
      await expect(run()).rejects.toThrow("sync boom");
    }

    // record async keys on all 3 paths silence rejecting key/retry promises before throwing
    const asyncKeyReject = async () => {
      throw new Error("key boom");
    };
    await expect(z.record(z.string().refine(asyncKeyReject), z.string()).parseAsync({ a: "x" })).rejects.toThrow(
      "Async schemas not supported in object keys currently"
    );
    await expect(z.record(z.enum(["a"]).refine(asyncKeyReject), z.string()).parseAsync({ a: "x" })).rejects.toThrow(
      "Async schemas not supported in object keys currently"
    );
    await expect(z.record(z.number().refine(asyncKeyReject), z.string()).parseAsync({ "42": "x" })).rejects.toThrow(
      "Async schemas not supported in object keys currently"
    );

    // z.properties and z.property enforce async:false on sync parse and silence discarded pending rejections on parseAsync
    const propChecked = z.object({ a: z.any(), b: z.any() }).check(
      z.properties({
        a: asyncReject,
        b: syncThrow,
      })
    );
    expect(() => propChecked.parse({ a: "ok", b: "ok" })).toThrow(z.core.$ZodAsyncError);
    await expect(propChecked.parseAsync({ a: "ok", b: "ok" })).rejects.toThrow("sync boom");
    const propPromiseChecked = z.object({ a: z.any(), b: z.any() }).check(
      z.properties({
        a: z.promise(z.string()),
        b: syncThrow,
      })
    );
    expect(() => propPromiseChecked.parse({ a: Promise.reject(new Error("prom")), b: "ok" })).toThrow(
      z.core.$ZodAsyncError
    );
    await expect(propPromiseChecked.parseAsync({ a: Promise.reject(new Error("prom")), b: "ok" })).rejects.toThrow(
      "sync boom"
    );
    expect(() =>
      z
        .any()
        .check(z.property("a", z.promise(z.string())))
        .parse({ a: Promise.reject(new Error("prop-prom")) })
    ).toThrow(z.core.$ZodAsyncError);

    // user check callbacks receive only payload without leaking internal ctx
    const checkArities: number[] = [];
    z.string()
      .check(
        z.check((...args: unknown[]) => {
          checkArities.push(args.length);
        })
      )
      .parse("ok");
    expect(checkArities).toEqual([1]);

    // Standard Schema validate silences a rejected Promise returned despite ctx.async === false
    const customAsync = z.string();
    let calls = 0;
    customAsync._zod.run = () => {
      calls++;
      if (calls === 1) return Promise.reject(new Error("ignored-sync"));
      return Promise.resolve({ value: "ok", issues: [] });
    };
    expect(await customAsync["~standard"].validate("ok")).toEqual({ value: "ok" });

    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});
