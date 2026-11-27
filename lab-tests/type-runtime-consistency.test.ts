import { describe, expect, expectTypeOf, test } from "vitest";
import * as z from "zod";
import * as zm from "zod/mini";

describe("type and runtime consistency across generic chains", () => {
  test("transform and pipe preserve input/output type split and runtime behavior", () => {
    const schema = z
      .string()
      .trim()
      .transform((s) => s.length)
      .pipe(z.number().min(2))
      .transform((n) => ({ count: n, even: n % 2 === 0 }));

    expectTypeOf<z.input<typeof schema>>().toEqualTypeOf<string>();
    expectTypeOf<z.output<typeof schema>>().toEqualTypeOf<{ count: number; even: boolean }>();

    const compiled = z.compile(schema);
    expect(schema.parse("  abcd  ")).toEqual({ count: 4, even: true });
    expect(compiled.parse("  abcd  ")).toEqual({ count: 4, even: true });
    expect(schema.safeParse(" a ").success).toBe(false);
    expect(compiled.safeParse(" a ").success).toBe(false);

    const miniPipe = zm.pipe(
      zm.transform((s: string) => s.trim().length),
      zm.number()
    );
    expectTypeOf<zm.input<typeof miniPipe>>().toEqualTypeOf<string>();
    expectTypeOf<zm.output<typeof miniPipe>>().toEqualTypeOf<number>();
    expect(miniPipe.parse("  abc  ")).toBe(3);
  });

  test("preprocess widens input type to unknown and transforms before inner schema", () => {
    const schema = z.preprocess((val) => (typeof val === "string" ? Number(val.trim()) : val), z.number().int());
    expectTypeOf<z.input<typeof schema>>().toEqualTypeOf<unknown>();
    expectTypeOf<z.output<typeof schema>>().toEqualTypeOf<number>();

    expect(schema.parse(" 42 ")).toBe(42);
    expect(schema.parse(7)).toBe(7);
    expect(schema.safeParse("3.5").success).toBe(false);
    expect(schema.safeParse("nope").success).toBe(false);
  });

  test("lazy supports recursive schema types and runtime validation", () => {
    interface Category {
      name: string;
      subcategories: Category[];
    }
    const CategorySchema: z.ZodType<Category> = z.lazy(() =>
      z.object({
        name: z.string(),
        subcategories: z.array(CategorySchema),
      })
    );

    expectTypeOf<z.output<typeof CategorySchema>>().toEqualTypeOf<Category>();
    const valid: Category = { name: "root", subcategories: [{ name: "leaf", subcategories: [] }] };
    expect(CategorySchema.parse(valid)).toEqual(valid);
    expect(CategorySchema.safeParse({ name: "root", subcategories: [{ name: 123 }] }).success).toBe(false);
  });

  test("catch returns static or callback fallback while keeping output type", () => {
    const staticCatch = z.number().int().catch(0);
    expectTypeOf<z.input<typeof staticCatch>>().toEqualTypeOf<number>();
    expectTypeOf<z.output<typeof staticCatch>>().toEqualTypeOf<number>();
    expect(staticCatch.parse(5)).toBe(5);
    expect(staticCatch.parse("bad" as unknown as number)).toBe(0);

    const fnCatch = z
      .string()
      .min(3)
      .catch((ctx) => `fallback:${ctx.issues.length}`);
    expectTypeOf<z.output<typeof fnCatch>>().toEqualTypeOf<string>();
    expect(fnCatch.parse("ok")).toBe("fallback:1");
    expect(fnCatch.parse("good")).toBe("good");
  });

  test("codec maintains bidirectional types and runtime decode/encode parity", () => {
    const isoDateCodec = z.codec(z.iso.datetime(), z.date(), {
      decode: (iso) => new Date(iso),
      encode: (date) => date.toISOString(),
    });
    const eventSchema = z.object({
      id: z.string(),
      at: isoDateCodec,
    });

    expectTypeOf<z.input<typeof isoDateCodec>>().toEqualTypeOf<string>();
    expectTypeOf<z.output<typeof isoDateCodec>>().toEqualTypeOf<Date>();
    expectTypeOf<z.input<typeof eventSchema>>().toEqualTypeOf<{ id: string; at: string }>();
    expectTypeOf<z.output<typeof eventSchema>>().toEqualTypeOf<{ id: string; at: Date }>();

    const iso = "2026-05-01T12:30:00.000Z";
    const decoded = z.decode(eventSchema, { id: "e1", at: iso });
    expect(decoded.at).toBeInstanceOf(Date);
    expect(decoded.at.toISOString()).toBe(iso);

    const encoded = z.encode(eventSchema, decoded);
    expect(encoded).toEqual({ id: "e1", at: iso });
    expect(z.safeDecode(isoDateCodec, "not-a-date").success).toBe(false);
    expect(z.safeEncode(isoDateCodec, new Date(iso)).success).toBe(true);

    const miniCodec = zm.codec(zm.string(), zm.number(), {
      decode: (s) => Number(s),
      encode: (n) => String(n),
    });
    expectTypeOf<zm.input<typeof miniCodec>>().toEqualTypeOf<string>();
    expectTypeOf<zm.output<typeof miniCodec>>().toEqualTypeOf<number>();
    expect(zm.decode(miniCodec, "123")).toBe(123);
    expect(zm.encode(miniCodec, 123)).toBe("123");
  });

  test("default short-circuits while prefault runs inner transforms and checks", () => {
    const withDefault = z
      .string()
      .trim()
      .transform((s) => s.length)
      .default(99);
    expectTypeOf<z.input<typeof withDefault>>().toEqualTypeOf<string | undefined>();
    expectTypeOf<z.output<typeof withDefault>>().toEqualTypeOf<number>();
    expect(withDefault.parse(undefined)).toBe(99);
    expect(withDefault.parse("  hi  ")).toBe(2);

    const withPrefault = z
      .string()
      .trim()
      .transform((s) => s.length)
      .prefault("  hello  ");
    expectTypeOf<z.input<typeof withPrefault>>().toEqualTypeOf<string | undefined>();
    expectTypeOf<z.output<typeof withPrefault>>().toEqualTypeOf<number>();
    expect(withPrefault.parse(undefined)).toBe(5);
    expect(withPrefault.parse("  hi  ")).toBe(2);

    const miniPrefault = zm.prefault(
      zm.pipe(
        zm.string(),
        zm.transform((s) => s.toUpperCase())
      ),
      "abc"
    );
    expectTypeOf<zm.input<typeof miniPrefault>>().toEqualTypeOf<string | undefined>();
    expectTypeOf<zm.output<typeof miniPrefault>>().toEqualTypeOf<string>();
    expect(miniPrefault.parse(undefined)).toBe("ABC");
  });

  test("optional, exactOptional, and nonoptional enforce exact key presence semantics", () => {
    const schema = z.object({
      opt: z.string().optional(),
      exact: z.exactOptional(z.number()),
      req: z.string().optional().nonoptional(),
    });

    expectTypeOf<z.input<typeof schema>>().toEqualTypeOf<{
      opt?: string | undefined;
      exact?: number;
      req: string;
    }>();
    expectTypeOf<z.output<typeof schema>>().toEqualTypeOf<{
      opt?: string | undefined;
      exact?: number;
      req: string;
    }>();

    const compiled = z.compile(schema);
    expect(schema.parse({ req: "ok" })).toEqual({ req: "ok" });
    expect(compiled.parse({ req: "ok" })).toEqual({ req: "ok" });
    expect(schema.parse({ opt: undefined, req: "ok" })).toEqual({ opt: undefined, req: "ok" });
    expect(schema.parse({ exact: 5, req: "ok" })).toEqual({ exact: 5, req: "ok" });

    // exactOptional rejects explicit undefined value while optional allows it
    expect(schema.safeParse({ exact: undefined, req: "ok" }).success).toBe(false);
    expect(compiled.safeParse({ exact: undefined, req: "ok" }).success).toBe(false);
    expect(schema.safeParse({ req: undefined }).success).toBe(false);

    const miniObj = zm.object({ exact: zm.exactOptional(zm.string()) });
    expect(miniObj.safeParse({}).success).toBe(true);
    expect(miniObj.safeParse({ exact: undefined }).success).toBe(false);
  });

  test("readonly produces readonly types and freezes runtime containers", () => {
    const roObj = z.object({ a: z.number(), list: z.array(z.string()).readonly() }).readonly();
    expectTypeOf<z.output<typeof roObj>>().toEqualTypeOf<Readonly<{ a: number; list: readonly string[] }>>();

    const parsed = roObj.parse({ a: 1, list: ["x"] });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.list)).toBe(true);

    const miniRo = zm.readonly(zm.object({ k: zm.string() }));
    expectTypeOf<zm.output<typeof miniRo>>().toEqualTypeOf<Readonly<{ k: string }>>();
    expect(Object.isFrozen(miniRo.parse({ k: "v" }))).toBe(true);
  });

  test("brand adds nominal output brand without altering input type or runtime value", () => {
    const UserId = z.string().min(1).brand<"UserId">();
    type UserIdType = z.output<typeof UserId>;

    expectTypeOf<z.input<typeof UserId>>().toEqualTypeOf<string>();
    expectTypeOf<UserIdType>().toMatchTypeOf<string>();
    expectTypeOf<string>().not.toMatchTypeOf<UserIdType>();

    const id = UserId.parse("usr_123");
    expect(id).toBe("usr_123");
    expect(z.compile(UserId).parse("usr_123")).toBe("usr_123");
  });

  test("discriminatedUnion narrows types and matches across runtime, compiled, and mini", () => {
    const schema = z.discriminatedUnion("status", [
      z.object({ status: z.literal("ok"), data: z.number() }),
      z.object({ status: z.literal("err"), message: z.string() }),
    ]);
    expectTypeOf<z.output<typeof schema>>().toEqualTypeOf<
      { status: "ok"; data: number } | { status: "err"; message: string }
    >();

    const compiled = z.compile(schema);
    const okVal = { status: "ok" as const, data: 42 };
    const errVal = { status: "err" as const, message: "boom" };
    expect(schema.parse(okVal)).toEqual(okVal);
    expect(compiled.parse(okVal)).toEqual(okVal);
    expect(schema.parse(errVal)).toEqual(errVal);
    expect(compiled.parse(errVal)).toEqual(errVal);
    expect(schema.safeParse({ status: "unknown" }).success).toBe(false);
    expect(compiled.safeParse({ status: "unknown" }).success).toBe(false);

    const miniDu = zm.discriminatedUnion("status", [
      zm.object({ status: zm.literal("ok"), data: zm.number() }),
      zm.object({ status: zm.literal("err"), message: zm.string() }),
    ]);
    expect(miniDu.parse(okVal)).toEqual(okVal);
  });

  test("tuple with optional tail and rest aligns static types and runtime bounds", () => {
    const optTail = z.tuple([z.string(), z.number().optional()]);
    expectTypeOf<z.output<typeof optTail>>().toEqualTypeOf<[string, (number | undefined)?]>();
    expect(optTail.parse(["a"])).toEqual(["a"]);
    expect(optTail.parse(["a", 1])).toEqual(["a", 1]);
    expect(optTail.parse(["a", undefined])).toEqual(["a", undefined]);
    expect(optTail.safeParse([]).success).toBe(false);
    expect(optTail.safeParse(["a", 1, 2]).success).toBe(false);

    const withRest = z.tuple([z.string(), z.number().optional()], z.boolean());
    expectTypeOf<z.output<typeof withRest>>().toEqualTypeOf<[string, (number | undefined)?, ...boolean[]]>();
    const compiledRest = z.compile(withRest);
    expect(withRest.parse(["a", 1, true, false])).toEqual(["a", 1, true, false]);
    expect(compiledRest.parse(["a", 1, true, false])).toEqual(["a", 1, true, false]);
    expect(withRest.safeParse(["a", 1, "bad"]).success).toBe(false);

    const miniTuple = zm.tuple([zm.string(), zm.optional(zm.number())], zm.boolean());
    expect(miniTuple.parse(["a", 2, true])).toEqual(["a", 2, true]);
  });

  test("record with optional value and partialRecord with enum key match types and runtime", () => {
    const recOpt = z.record(z.string(), z.number().optional());
    expectTypeOf<z.output<typeof recOpt>>().toEqualTypeOf<Record<string, number | undefined>>();
    expect(recOpt.parse({ a: 1, b: undefined })).toEqual({ a: 1, b: undefined });
    expect(recOpt.safeParse({ a: "bad" }).success).toBe(false);

    const fullEnumRec = z.record(z.enum(["a", "b"]), z.number());
    expectTypeOf<z.output<typeof fullEnumRec>>().toEqualTypeOf<Record<"a" | "b", number>>();
    expect(fullEnumRec.parse({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
    expect(fullEnumRec.safeParse({ a: 1 }).success).toBe(false);

    const partEnumRec = z.partialRecord(z.enum(["a", "b"]), z.number());
    expectTypeOf<z.output<typeof partEnumRec>>().toEqualTypeOf<Partial<Record<"a" | "b", number>>>();
    expect(partEnumRec.parse({ a: 1 })).toEqual({ a: 1 });
    expect(partEnumRec.parse({})).toEqual({});
    expect(partEnumRec.safeParse({ c: 1 }).success).toBe(false);

    const miniPart = zm.partialRecord(zm.enum(["x", "y"]), zm.string());
    expect(miniPart.parse({ x: "ok" })).toEqual({ x: "ok" });
  });
});
