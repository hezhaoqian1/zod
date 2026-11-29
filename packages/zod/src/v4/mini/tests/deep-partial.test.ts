import { describe, expect, expectTypeOf, test } from "vitest";
import * as z from "zod/mini";
import type { DeepPartial } from "../deep-partial.js";

describe("mini deepPartial", () => {
  test("makes a ZodMiniObject's fields optional recursively", () => {
    const schema = z.object({
      name: z.string(),
      profile: z.object({ bio: z.string(), age: z.number() }),
    });
    const partial = z.deepPartial(schema);
    expectTypeOf(partial).toExtend<z.ZodMiniObject>();
    expect(partial.parse({})).toEqual({});
    expect(partial.parse({ profile: {} })).toEqual({ profile: {} });
    expect(partial.parse({ name: "x", profile: { bio: "b" } })).toEqual({
      name: "x",
      profile: { bio: "b" },
    });
  });

  test("preserves ZodMiniObject structural type (shape accessible)", () => {
    const schema = z.object({ a: z.string(), nested: z.object({ b: z.number() }) });
    const partial = z.deepPartial(schema);
    expectTypeOf(partial.shape.a).toExtend<z.ZodMiniOptional<z.ZodMiniString>>();
    expectTypeOf(partial.shape.nested).toExtend<z.ZodMiniOptional<z.ZodMiniObject>>();
  });

  test("tuple elements stay required", () => {
    const schema = z.tuple([z.object({ a: z.string() }), z.string()]);
    const partial = z.deepPartial(schema);
    expect(() => partial.parse([{}])).toThrow();
    expect(partial.parse([{}, "x"])).toEqual([{}, "x"]);
  });

  test("ZodMiniCodec preserved through deepPartial", () => {
    const schema = z.codec(z.object({ a: z.string() }), z.object({ a: z.string() }), {
      decode: (v) => v,
      encode: (v) => v,
    });
    const partial = z.deepPartial(schema);
    expectTypeOf(partial).toExtend<z.ZodMiniCodec>();
  });

  test("recursive getter-based object is typeable", () => {
    const Category = z.object({
      name: z.string(),
      get subcategories() {
        return z.optional(z.array(Category));
      },
    });
    const partial = z.deepPartial(Category);
    expectTypeOf(partial).toExtend<z.ZodMiniObject>();
    expect(partial.parse({ subcategories: [{}] })).toEqual({ subcategories: [{}] });
  });

  test("preserves default factory getters and discriminated union checks", () => {
    let calls = 0;
    const dpDef = z.deepPartial(z._default(z.object({ id: z.number() }), () => ({ id: ++calls })));
    expect(calls).toBe(0);
    expect(dpDef.parse(undefined)).toEqual({ id: 1 });
    expect(dpDef.parse(undefined)).toEqual({ id: 2 });

    const du = z
      .discriminatedUnion(
        "kind",
        [z.object({ kind: z.literal("a"), x: z.number() }), z.object({ kind: z.literal("b"), y: z.string() })],
        { error: "bad mini union" }
      )
      .check(z.refine((v) => v.kind === "a", { error: "mini must be a" }));
    const dpDu = z.deepPartial(du);
    expect(dpDu.parse({ kind: "a" })).toEqual({ kind: "a" });
    const badCheck = dpDu.safeParse({ kind: "b", y: "hi" });
    expect(badCheck.success).toBe(false);
    expect(badCheck.error!.issues[0]!.message).toBe("mini must be a");
    const badUnion = dpDu.safeParse({ kind: "c" });
    expect(badUnion.success).toBe(false);
    expect(badUnion.error!.issues[0]!.message).toBe("bad mini union");
    expect((dpDu._zod.def as { inclusive?: boolean }).inclusive).toBeUndefined();
    const json = z.toJSONSchema(dpDu);
    expect(json).toHaveProperty("anyOf");
    expect(json).not.toHaveProperty("oneOf");
    expect(z.compile(dpDu, { strict: true }).parse({ kind: "a" })).toEqual({ kind: "a" });
  });

  test("DeepPartial preserves abstract, union, never, any, exactOptional, and wrapper types", () => {
    type Obj = z.ZodMiniObject<{ a: z.ZodMiniString }, z.core.$strip>;
    expectTypeOf<DeepPartial<z.ZodMiniType>>().toEqualTypeOf<z.ZodMiniType>();
    expectTypeOf<DeepPartial<any>>().toEqualTypeOf<any>();
    expectTypeOf<DeepPartial<never>>().toBeNever();
    expectTypeOf<DeepPartial<z.ZodMiniString | Obj>>().toEqualTypeOf<
      z.ZodMiniString | z.ZodMiniObject<{ a: z.ZodMiniOptional<z.ZodMiniString> }, z.core.$strip>
    >();
    expectTypeOf<DeepPartial<z.ZodMiniExactOptional<Obj>>>().toEqualTypeOf<
      z.ZodMiniOptional<z.ZodMiniObject<{ a: z.ZodMiniOptional<z.ZodMiniString> }, z.core.$strip>>
    >();
    expectTypeOf<DeepPartial<z.ZodMiniReadonly<z.ZodMiniLazy<Obj>>>>().toEqualTypeOf<
      z.ZodMiniReadonly<z.ZodMiniLazy<z.ZodMiniObject<{ a: z.ZodMiniOptional<z.ZodMiniString> }, z.core.$strip>>>
    >();

    // generic T preserves narrowed base constraint without leaking un-partialed T
    const dpObj = <T extends z.ZodMiniObject<{ a: z.ZodMiniString }>>(s: T) => {
      const r: z.ZodMiniObject<{ a: z.ZodMiniOptional<z.ZodMiniString> }, z.core.$strip> = z.deepPartial(s);
      return r;
    };
    const dpUnion = <T extends z.ZodMiniObject<{ a: z.ZodMiniString }> | z.ZodMiniNumber>(s: T) => {
      const r: z.ZodMiniObject<{ a: z.ZodMiniOptional<z.ZodMiniString> }, z.core.$strip> | z.ZodMiniNumber =
        z.deepPartial(s);
      return r;
    };
    void [dpObj, dpUnion];
  });
});
