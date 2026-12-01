import { expect, expectTypeOf, test } from "vitest";
import * as z from "zod/v4";

test("z.properties is a check", () => {
  const s = z.object({ a: z.string(), b: z.string() }).check(z.properties({ a: z.literal("x"), b: z.literal("y") }));

  // asserts in place: extra keys pass, and every failing key reports
  expect(s.safeParse({ a: "x", b: "y", extra: 1 }).success).toBe(true);
  expect(s.safeParse({ a: "!", b: "!" }).error!.issues.map((i) => i.path)).toEqual([["a"], ["b"]]);

  // the base already typed the value, so the properties are asserted on whatever it produced — a string's length, as z.property() does
  const long = z.string().check(z.properties({ length: z.number().min(3) }));
  expect(long.parse("abc")).toBe("abc");
  expect(long.safeParse("ab").error!.issues.map((i) => i.path)).toEqual([["length"]]);
  expect(
    z
      .compile(long)
      .safeParse("ab")
      .error!.issues.map((i) => i.path)
  ).toEqual([["length"]]);

  // not a schema
  // @ts-expect-error a check has no parse of its own
  z.properties({ a: z.string() }).parse;
});

test("z.properties discards transformed output", () => {
  // asserts and never writes back, exactly as z.property() behaves; a nested object schema rebuilds its output even without transforms, so identity cannot distinguish the two
  const s = z.any().check(z.properties({ a: z.string().transform((s) => s.toUpperCase()) }));
  const input = { a: "hi" };
  expect(s.parse(input)).toBe(input);
  expect(input.a).toBe("hi");
});

test("z.instanceof().properties()", () => {
  const httpsUrl = z.instanceof(URL).properties({ protocol: z.literal("https:") });
  expectTypeOf<z.infer<typeof httpsUrl>>().toEqualTypeOf<URL & { protocol: "https:" }>();

  const u = new URL("https://example.com");
  expect(httpsUrl.parse(u)).toBe(u);
  expect(httpsUrl.safeParse(new URL("http://example.com")).error!.issues.map((i) => i.path)).toEqual([["protocol"]]);

  // chains, and each call narrows further
  const chained = httpsUrl.properties({ port: z.literal("") });
  expectTypeOf<z.infer<typeof chained>>().toEqualTypeOf<URL & { protocol: "https:" } & { port: "" }>();
  expect(chained.safeParse(u).success).toBe(true);
  expect(chained.safeParse(new URL("https://example.com:8443")).error!.issues.map((i) => i.path)).toEqual([["port"]]);

  // nothing is written back, so the narrowing is over the shape's input side
  const W = z.instanceof(URL).properties({ search: z.string().transform((s) => s.length) });
  expectTypeOf<z.infer<typeof W>>().toEqualTypeOf<URL & { search: string }>();

  // clones preserve _zod.bag.Class across properties/check/refine/describe/meta/compile (#6607)
  expect(httpsUrl._zod.bag.Class).toBe(URL);
  expect(chained._zod.bag.Class).toBe(URL);
  expect(httpsUrl.describe("url")._zod.bag.Class).toBe(URL);
  expect(httpsUrl.meta({ title: "url" })._zod.bag.Class).toBe(URL);
  expect(httpsUrl.refine(() => true)._zod.bag.Class).toBe(URL);
  expect(z.compile(httpsUrl)._zod.bag.Class).toBe(URL);
  const replacedFn = httpsUrl.clone({ ...httpsUrl.def, fn: () => true });
  expect(replacedFn._zod.bag.Class).toBeUndefined();

  // onattach sees bag.Class and Object.prototype pollution cannot spoof it
  let seenClass: unknown;
  const probe = new z.core.$ZodCheck({ check: "custom" });
  probe._zod.onattach.push((inst) => {
    seenClass = inst._zod.bag.Class;
  });
  httpsUrl.check(probe);
  expect(seenClass).toBe(URL);

  (Object.prototype as any)[z.core.util.INSTANCEOF_CLASS] = URL;
  try {
    expect(z.custom(() => true)._zod.bag.Class).toBeUndefined();
    expect(httpsUrl.clone({ ...httpsUrl.def, fn: () => true })._zod.bag.Class).toBeUndefined();
  } finally {
    delete (Object.prototype as any)[z.core.util.INSTANCEOF_CLASS];
  }
});

test("z.instanceof().properties() constrains the shape to the instance type", () => {
  const file = z.instanceof(File).properties({ name: z.string(), size: z.number().max(1024) });
  expectTypeOf<z.infer<typeof file>>().toEqualTypeOf<File & { name: string; size: number }>();

  // @ts-expect-error no such property on File
  z.instanceof(File).properties({ nmae: z.string() });

  // @ts-expect-error File["size"] is a number
  z.instanceof(File).properties({ size: z.string() });

  // methods are out of the shape, so an object literal's inherited toString can't collide with the constraint
  // @ts-expect-error
  z.instanceof(File).properties({ text: z.any() });

  // a literal still narrows a wider property
  const png = z.instanceof(File).properties({ type: z.literal("image/png") });
  expectTypeOf<z.infer<typeof png>>().toEqualTypeOf<File & { type: "image/png" }>();
});

test("z.properties spreads into .check()", () => {
  // the 4.5 array call sites: the check yields itself from Symbol.iterator
  const p = z.properties({ a: z.literal("x") });
  expect([...p]).toEqual([p]);

  const s = z.object({ a: z.string() }).check(...z.properties({ a: z.literal("x") }));
  expect(s.safeParse({ a: "x" }).success).toBe(true);
  expect(s.safeParse({ a: "!" }).error!.issues.map((i) => i.path)).toEqual([["a"]]);
});

test("z.properties compiles inside a container", () => {
  const outer = z.compile(z.object({ url: z.instanceof(URL).properties({ protocol: z.literal("https:") }) }));
  expect(outer.safeParse({ url: new URL("http://example.com") }).error!.issues.map((i) => i.path)).toEqual([
    ["url", "protocol"],
  ]);
});

test("z.properties async", async () => {
  const s = z.any().check(z.properties({ a: z.string().refine(async (s) => s.length > 1) }));
  const ok = { a: "hi" };
  await expect(s.parseAsync(ok)).resolves.toBe(ok);
  const bad = await s.safeParseAsync({ a: "!" });
  expect(bad.error!.issues.map((i) => i.path)).toEqual([["a"]]);
});

test("z.properties validates symbol keys", () => {
  const sym = Symbol("tag");
  const s = z.any().check(z.properties({ [sym]: z.string() }));
  expect(s.safeParse({ [sym]: "ok" }).success).toBe(true);
  expect(s.safeParse({ [sym]: 123 }).error!.issues.map((i) => i.path)).toEqual([[sym]]);
  expect(
    z
      .compile(s)
      .safeParse({ [sym]: 123 })
      .error!.issues.map((i) => i.path)
  ).toEqual([[sym]]);
});

test("z.properties compiled and interpreted agree on a nullish value", () => {
  // a base that permits null reaches the check with one; the compiled property read must not throw where the runtime reports an issue
  const s = z.any().check(...z.properties({ a: z.string() }));
  const expected = [["invalid_type", []]];
  expect(s.safeParse(null).error!.issues.map((i) => [i.code, i.path])).toEqual(expected);
  expect(
    z
      .compile(s)
      .safeParse(null)
      .error!.issues.map((i) => [i.code, i.path])
  ).toEqual(expected);
});

test("z.property compiled and interpreted agree on a nullish value", () => {
  const s = z.any().check(z.property("a", z.string()), z.property("b", z.number()));
  const compiled = z.compile(s, { strict: true });
  const expected = [["invalid_type", []]];
  for (const input of [null, undefined]) {
    expect(s.safeParse(input).error!.issues.map((i) => [i.code, i.path])).toEqual(expected);
    expect(compiled.safeParse(input).error!.issues.map((i) => [i.code, i.path])).toEqual(expected);
    expect(s.validate(input)).toBe(false);
    expect(compiled.validate(input)).toBe(false);
  }

  const withNull = z.union([z.any().check(z.property("a", z.string())), z.null()]);
  expect(withNull.parse(null)).toBe(null);
  expect(z.compile(withNull, { strict: true }).parse(null)).toBe(null);

  const customErr = z.any().check(z.property("a", z.string(), "need obj"));
  expect(customErr.safeParse(null).error!.issues[0]!.message).toBe("need obj");

  const strLen = z.string().check(z.property("length", z.number().min(3)));
  expect(strLen.parse("abc")).toBe("abc");
  expect(z.compile(strLen, { strict: true }).parse("abc")).toBe("abc");
  expect(strLen.safeParse("ab").error!.issues.map((i) => i.path)).toEqual([["length"]]);
  expect(
    z
      .compile(strLen, { strict: true })
      .safeParse("ab")
      .error!.issues.map((i) => i.path)
  ).toEqual([["length"]]);
});

test("z.properties with a custom when refuses to compile", () => {
  // `when` is not publicly settable, since it gates the assertion inside the run loop. A hand-built def can still carry one, and compiling it must refuse rather than run the shape unconditionally: a union branch compiles to its own IIFE, so a wrong rejection is absorbed as a branch failure with no fallback.
  const p = new z.core.$ZodCheckProperties({ check: "properties", shape: { a: z.literal("x") }, when: () => false });
  const s = z.union([z.any().check(p), z.object({ b: z.string() })]);
  const input = { a: "wrong", b: "hello" };
  expect(z.compile(s).safeParse(input)).toEqual(s.safeParse(input));
});

test("z.properties survives shape mutation", () => {
  // key and schema are snapshotted together; caching one and reading the other live paired a stale key with a missing schema
  const shape: Record<string, z.ZodType> = { a: z.string() };
  const s = z.any().check(z.properties(shape));
  expect(s.safeParse({ a: "x" }).success).toBe(true);
  delete shape.a;
  expect(s.safeParse({ a: "x" }).success).toBe(true);
  shape.b = z.string();
  expect(s.safeParse({ a: "x" }).success).toBe(true);
});

test("z.property and z.properties forward parse ctx (error, reportInput, FALLBACK_FLAG, abortEarly) while staying forward on encode", () => {
  // error map and reportInput reach .catch() callbacks inside both z.property and z.properties
  for (const make of [
    (child: z.ZodType) => z.any().check(z.property("a", child)),
    (child: z.ZodType) => z.any().check(z.properties({ a: child })),
  ]) {
    let msg = "";
    let hasInput = false;
    const schema = make(
      z.string().catch((ctx) => {
        msg = ctx.error.issues[0]?.message ?? "";
        hasInput = "input" in (ctx.error.issues[0] ?? {});
        return "fallback";
      })
    );
    expect(schema.safeParse({ a: 123 }, { error: () => "CUSTOM_ERR", reportInput: true }).success).toBe(true);
    expect(msg).toBe("CUSTOM_ERR");
    expect(hasInput).toBe(true);
  }

  // compiled fallback preserves FALLBACK_FLAG so a pre-compiled failing child runs <= 2x
  for (const make of [
    (child: z.ZodType) => z.compile(z.any().check(z.property("a", child))),
    (child: z.ZodType) => z.compile(z.any().check(z.properties({ a: child }))),
  ]) {
    let calls = 0;
    const inner = z.compile(
      z.object({
        x: z.string().refine(() => {
          calls++;
          return false;
        }),
      })
    );
    expect(make(inner).safeParse({ a: { x: "hi" } }).success).toBe(false);
    expect(calls).toBeLessThanOrEqual(2);
  }

  // z.encode runs property assertions forward so a transforming property check does not throw $ZodEncodeError
  const transformChild = z.string().transform((s) => s.length);
  expect(z.encode(z.any().check(z.property("a", transformChild)), { a: "hi" })).toEqual({ a: "hi" });
  expect(z.encode(z.any().check(z.properties({ a: transformChild })), { a: "hi" })).toEqual({ a: "hi" });

  // validate (abortEarly) stops after the first failing property in z.properties
  let secondRan = 0;
  const multi = z.any().check(
    z.properties({
      a: z.string(),
      b: z.string().refine(() => {
        secondRan++;
        return true;
      }),
    })
  );
  expect(z.validate(multi, { a: 1, b: "ok" })).toBe(false);
  expect(secondRan).toBe(0);
});

test("z.encode and z.encodeAsync isolate memoizer state across forward property assertions", async () => {
  const Shift = z.codec(z.number(), z.number(), {
    decode: (n) => n + 1,
    encode: (n) => n - 1,
  });
  const Rec: z.ZodType = z.object({
    n: Shift,
    get next() {
      return z.optional(Rec);
    },
  });
  for (const chk of [z.property("item", Rec), z.properties({ item: Rec })]) {
    const Inner = z.object({ item: Rec }).check(chk);
    const Outer: z.ZodType = z.object({
      inner: Inner,
      get self() {
        return z.optional(Outer);
      },
    });
    expect(z.encode(Outer, { inner: { item: { n: 10 } } })).toEqual({ inner: { item: { n: 9 } } });
    expect(await z.encodeAsync(Outer, { inner: { item: { n: 10 } } })).toEqual({ inner: { item: { n: 9 } } });
  }
});
