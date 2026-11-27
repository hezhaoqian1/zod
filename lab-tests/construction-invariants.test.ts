import { describe, expect, test } from "vitest";
import * as z from "zod";
import * as zm from "zod/mini";

describe("$constructor, traits, instanceof, and diamond .init() invariants", () => {
  test("instanceof holds across classic, core, and mini constructors", () => {
    const str = z.string();
    const obj = z.object({ a: str });
    const lit = z.literal("a");
    const opt = str.optional();
    const def = str.default("x");
    const enm = z.enum(["a", "b"]);
    const chk = z.minLength(1);
    const mStr = zm.string();

    expect(str).toBeInstanceOf(z.ZodString);
    expect(str).toBeInstanceOf(z.ZodType);
    expect(str).toBeInstanceOf(z.core.$ZodString);
    expect(str).toBeInstanceOf(z.core.$ZodType);

    expect(obj).toBeInstanceOf(z.ZodObject);
    expect(obj).toBeInstanceOf(z.ZodType);
    expect(lit).toBeInstanceOf(z.ZodLiteral);
    expect(opt).toBeInstanceOf(z.ZodOptional);
    expect(def).toBeInstanceOf(z.ZodDefault);
    expect(enm).toBeInstanceOf(z.ZodEnum);
    expect(chk).toBeInstanceOf(z.core.$ZodCheck);

    expect(mStr).toBeInstanceOf(zm.ZodMiniString);
    expect(mStr).toBeInstanceOf(zm.ZodMiniType);
    expect(mStr).toBeInstanceOf(z.core.$ZodString);
    expect(mStr).toBeInstanceOf(z.core.$ZodType);
  });

  test("diamond .init() deduplicates base trait initialization", () => {
    let baseRuns = 0;
    interface TraitInst {
      _zod: { def: { tag: string }; traits: Set<string>; [k: string]: unknown };
      baseTag?: string;
      leftTag?: boolean;
      rightTag?: boolean;
    }

    const Base: z.core.$constructor<TraitInst> = z.core.$constructor<TraitInst>("LabBase", (inst, def) => {
      baseRuns++;
      inst.baseTag = def.tag;
    });
    const Left: z.core.$constructor<TraitInst> = z.core.$constructor<TraitInst>("LabLeft", (inst, def) => {
      Base.init(inst, def);
      inst.leftTag = true;
    });
    const Right: z.core.$constructor<TraitInst> = z.core.$constructor<TraitInst>("LabRight", (inst, def) => {
      Base.init(inst, def);
      inst.rightTag = true;
    });
    const Diamond: z.core.$constructor<TraitInst> = z.core.$constructor<TraitInst>("LabDiamond", (inst, def) => {
      Left.init(inst, def);
      Right.init(inst, def);
    });

    const d = new Diamond({ tag: "ok" });
    expect(baseRuns).toBe(1);
    expect(d.baseTag).toBe("ok");
    expect(d.leftTag).toBe(true);
    expect(d.rightTag).toBe(true);
    expect(d).toBeInstanceOf(Base);
    expect(d).toBeInstanceOf(Left);
    expect(d).toBeInstanceOf(Right);
    expect(d).toBeInstanceOf(Diamond);

    // second instance exercises post-warmup constructor fast path
    const d2 = new Diamond({ tag: "ok2" });
    expect(baseRuns).toBe(2);
    expect(d2.baseTag).toBe("ok2");
    expect(d2.leftTag).toBe(true);
    expect(d2.rightTag).toBe(true);
    expect(d2).toBeInstanceOf(Base);
    expect(d2).toBeInstanceOf(Diamond);
  });

  test("nested construction and mid-construction throw do not corrupt subsequent instances", () => {
    interface NodeInst {
      _zod: { def: { fail?: boolean; child?: boolean }; traits: Set<string>; [k: string]: unknown };
      nested?: NodeInst;
    }

    const NodeCtor = z.core.$constructor<NodeInst>("LabNested", (inst, def) => {
      if (def.child) {
        inst.nested = new NodeCtor({});
      }
      if (def.fail) {
        throw new Error("init failed");
      }
    });

    const parent = new NodeCtor({ child: true });
    expect(parent).toBeInstanceOf(NodeCtor);
    expect(parent.nested).toBeInstanceOf(NodeCtor);
    expect(parent._zod).not.toBe(parent.nested!._zod);

    expect(() => new NodeCtor({ fail: true })).toThrow("init failed");

    const after = new NodeCtor({ child: false });
    expect(after).toBeInstanceOf(NodeCtor);
    expect(after._zod.def).toEqual({ child: false });
    expect(after._zod.traits.has("LabNested")).toBe(true);
  });

  test("direct Ctor.init(plainObj, def), user subclasses, and prototype mutations work cleanly", () => {
    interface PlainInst {
      _zod: { def: { v: number }; traits: Set<string>; [k: string]: unknown };
      val?: number;
    }
    const PlainCtor: z.core.$constructor<PlainInst> = z.core.$constructor<PlainInst>("LabPlain", (inst, def) => {
      inst.val = def.v;
    });

    const target = {} as PlainInst;
    PlainCtor.init(target, { v: 99 });
    expect(target.val).toBe(99);
    expect(target).toBeInstanceOf(PlainCtor);
    expect(Object.getOwnPropertyDescriptor(target, "_zod")?.enumerable).toBe(false);

    class CustomZodString extends z.ZodString {
      customLabel(): string {
        return "custom-sub";
      }
    }
    const sub = new CustomZodString({ type: "string" });
    expect(Object.getPrototypeOf(sub)).toBe(CustomZodString.prototype);
    expect(sub).toBeInstanceOf(CustomZodString);
    expect(sub).toBeInstanceOf(z.ZodString);
    expect(sub.customLabel()).toBe("custom-sub");
    expect(sub.parse("hi")).toBe("hi");
    expect("customLabel" in z.string()).toBe(false);

    // prototype mutation on ZodType.prototype must propagate to new instances
    const proto = z.ZodType.prototype as unknown as Record<string, unknown>;
    proto.__labCustomMethod = function (this: z.ZodType) {
      return `proto:${this.type}`;
    };
    try {
      const fresh = z.string() as unknown as { __labCustomMethod: () => string };
      expect(fresh.__labCustomMethod()).toBe("proto:string");
    } finally {
      delete proto.__labCustomMethod;
    }
  });
});

describe("literal, enum, and wrapper surface invariants", () => {
  test("literal .value descriptor, multi-literal throw, NaN SameValueZero, and -0 handling", () => {
    const lit = z.literal("a");
    expect(lit.value).toBe("a");
    const valueDesc =
      Object.getOwnPropertyDescriptor(lit, "value") ??
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(lit), "value");
    expect(valueDesc?.enumerable).toBe(false);
    expect(() => {
      (lit as unknown as { value: string }).value = "b";
    }).toThrow(TypeError);

    const multi = z.literal([1, 2]);
    expect(() => (multi as unknown as { value: unknown }).value).toThrow();
    expect(multi.values).toEqual(new Set([1, 2]));

    const nanLit = z.literal(Number.NaN);
    expect(Number.isNaN(nanLit.parse(Number.NaN))).toBe(true);
    expect(nanLit.safeParse(0).success).toBe(false);
    expect(nanLit.safeParse("NaN").success).toBe(false);

    const negZeroLit = z.literal(-0);
    expect(negZeroLit.safeParse(0).success).toBe(true);
    expect(negZeroLit.safeParse(-0).success).toBe(true);
  });

  test("default, catch, lazy, and enum preserve method aliases and detached destructuring", () => {
    const inner = z.string();

    const def = inner.default("x");
    expect(def.removeDefault).toBe(def.unwrap);
    const { unwrap: defUnwrap, removeDefault } = def;
    expect(defUnwrap()).toBe(inner);
    expect(removeDefault()).toBe(inner);

    const cat = inner.catch("x");
    expect(cat.removeCatch).toBe(cat.unwrap);
    const { unwrap: catUnwrap, removeCatch } = cat;
    expect(catUnwrap()).toBe(inner);
    expect(removeCatch()).toBe(inner);

    let getterCalls = 0;
    const lz = z.lazy(() => {
      getterCalls++;
      return inner;
    });
    expect(getterCalls).toBe(0);
    expect(lz.unwrap()).toBe(inner);
    const { unwrap: lazyUnwrap } = lz;
    expect(lazyUnwrap()).toBe(inner);
    expect(getterCalls).toBe(2);

    const enm = z.enum(["a", "b"]);
    expect(enm.options).toEqual(["a", "b"]);
    expect(enm.enum).toEqual({ a: "a", b: "b" });
    const { extract, exclude } = enm;
    expect(extract(["a"]).options).toEqual(["a"]);
    expect(exclude(["b"]).options).toEqual(["a"]);
  });
});

describe("def.shape, def.pattern, params normalization, and toJSONSchema invariants", () => {
  test("recursive getter shape defers evaluation and freezes snapshot on first read", () => {
    let getterHits = 0;
    interface RecNode {
      id: number;
      next?: RecNode | undefined;
    }
    const Node: z.ZodType<RecNode> = z.object({
      id: z.number(),
      get next() {
        getterHits++;
        return Node.optional();
      },
    });
    expect(getterHits).toBe(0);

    const parsed = Node.parse({ id: 1, next: { id: 2 } });
    expect(parsed).toEqual({ id: 1, next: { id: 2 } });
    expect(getterHits).toBe(1);

    // after first read/parse snapshots shape, mutating caller's original shape object does not affect schema
    const rawShape: Record<string, z.ZodType> = { a: z.string() };
    const obj = z.object(rawShape);
    expect(obj.parse({ a: "ok" })).toEqual({ a: "ok" });
    rawShape.b = z.number();
    expect(Object.keys(obj.shape)).toEqual(["a"]);
    expect(obj.parse({ a: "still-ok" })).toEqual({ a: "still-ok" });
  });

  test("endsWith, startsWith, and includes preserve def.pattern, spreadability, templateLiteral, and toJSONSchema", () => {
    const ew = z.string().endsWith("world");
    const sw = z.string().startsWith("hello");
    const inc = z.string().includes("dark", { position: 10 });

    expect(z.toJSONSchema(ew).pattern).toBe(".*world$");
    expect(z.toJSONSchema(sw).pattern).toBe("^hello.*");
    expect(z.toJSONSchema(inc).pattern).toBe("^.{10,}dark");

    const tl = z.templateLiteral(["", ew]);
    expect(tl.parse("hello world")).toBe("hello world");
    expect(tl.safeParse("world hello").success).toBe(false);

    for (const [schema, expectedSource] of [
      [ew, ".*world$"],
      [sw, "^hello.*"],
      [inc, "^.{10,}dark"],
    ] as const) {
      const checkDef = schema._zod.def.checks![0]!._zod.def as { pattern?: RegExp };
      expect(checkDef.pattern).toBeInstanceOf(RegExp);
      expect(checkDef.pattern!.source).toBe(expectedSource);
      const desc = Object.getOwnPropertyDescriptor(checkDef, "pattern");
      expect(desc?.enumerable).toBe(true);
      const spread = { ...checkDef };
      expect(spread.pattern).toBeInstanceOf(RegExp);
      expect(spread.pattern!.source).toBe(expectedSource);
    }
  });

  test("frozen params and empty default params do not mutate shared state", () => {
    const frozen = Object.freeze({ error: "req" });
    const sFrozen = z.string(frozen);
    const r = sFrozen.safeParse(123);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]!.message).toBe("req");

    const s1 = z.string();
    const s2 = z.string();
    const s1Min = s1.min(2);
    expect(s1._zod.def).not.toBe(s2._zod.def);
    expect(s2.safeParse("").success).toBe(true);
    expect(s1Min.safeParse("").success).toBe(false);
  });

  test("toJSONSchema succeeds across all core classic schema types", () => {
    const schemas: Array<[string, z.ZodType, (js: Record<string, unknown>) => void]> = [
      ["string", z.string().min(1), (js) => expect(js.type).toBe("string")],
      ["number", z.number().max(10), (js) => expect(js.type).toBe("number")],
      ["object", z.object({ a: z.string() }), (js) => expect(js.type).toBe("object")],
      ["array", z.array(z.number()), (js) => expect(js.type).toBe("array")],
      ["enum", z.enum(["x", "y"]), (js) => expect(js.enum).toEqual(["x", "y"])],
      ["literal", z.literal("only"), (js) => expect(js.const).toBe("only")],
      ["union.primitives", z.union([z.string(), z.number()]), (js) => expect(js.type).toEqual(["string", "number"])],
      [
        "union.anyOf",
        z.union([z.object({ a: z.string() }), z.array(z.number())]),
        (js) => expect(Array.isArray(js.anyOf)).toBe(true),
      ],
      [
        "discriminatedUnion",
        z.discriminatedUnion("t", [z.object({ t: z.literal("a") }), z.object({ t: z.literal("b") })]),
        (js) => expect(Array.isArray(js.oneOf)).toBe(true),
      ],
      ["tuple", z.tuple([z.string(), z.number()]), (js) => expect(Array.isArray(js.prefixItems)).toBe(true)],
      [
        "record",
        z.record(z.string(), z.boolean()),
        (js) => expect(js.additionalProperties).toEqual({ type: "boolean" }),
      ],
      ["optional", z.object({ opt: z.string().optional() }), (js) => expect(js.required).toBeUndefined()],
      ["nullable", z.string().nullable(), (js) => expect(js.type).toEqual(["string", "null"])],
      ["default", z.string().default("hi"), (js) => expect(js.default).toBe("hi")],
      ["pipe", z.string().pipe(z.string().min(2)), (js) => expect(js.type).toBe("string")],
    ];

    for (const [, schema, assertJs] of schemas) {
      assertJs(z.toJSONSchema(schema) as Record<string, unknown>);
      assertJs(schema.toJSONSchema() as Record<string, unknown>);
    }
  });

  test(".clone(), .describe(), and .meta() preserve immutability, parent inheritance, and registry lookup", () => {
    const base = z.string();

    // describe clones without mutating original and flows through toJSONSchema on wrappers
    const described = base.describe("a");
    expect(described).not.toBe(base);
    expect(base.description).toBeUndefined();
    expect(described.description).toBe("a");
    expect(z.globalRegistry.get(described)?.description).toBe("a");

    const descOpt = described.optional();
    expect(descOpt.description).toBeUndefined();
    expect(descOpt.unwrap().description).toBe("a");
    expect((z.toJSONSchema(descOpt) as Record<string, unknown>).description).toBe("a");
    expect((descOpt.toJSONSchema() as Record<string, unknown>).description).toBe("a");

    // meta inherits across chained checks via _zod.parent without mutating base
    const withMeta = base.meta({ title: "T", description: "D" });
    const withMin = withMeta.min(1);
    expect(base.meta()).toBeUndefined();
    expect(base.safeParse("").success).toBe(true);
    expect(withMeta.meta()).toEqual({ title: "T", description: "D" });
    expect(withMin._zod.parent).toBe(withMeta);
    expect(withMin.meta()).toEqual({ title: "T", description: "D" });
    expect(z.globalRegistry.get(withMin)).toEqual({ title: "T", description: "D" });
    expect(withMin.safeParse("").success).toBe(false);
    expect(z.toJSONSchema(withMin)).toMatchObject({ type: "string", minLength: 1, title: "T", description: "D" });
    expect(withMin.toJSONSchema()).toMatchObject({ type: "string", minLength: 1, title: "T", description: "D" });

    // clone() inherits parent metadata and overriding meta on clone does not mutate parent
    const cloned = withMeta.clone();
    expect(cloned).not.toBe(withMeta);
    expect(cloned._zod.parent).toBe(withMeta);
    expect(cloned.meta()).toEqual({ title: "T", description: "D" });
    const overridden = cloned.meta({ title: "T2" });
    expect(overridden.meta()).toEqual({ title: "T2", description: "D" });
    expect(withMeta.meta()).toEqual({ title: "T", description: "D" });
    expect(cloned.meta()).toEqual({ title: "T", description: "D" });

    // clone(def) without parent option breaks parent chain, while { parent: true } keeps it
    const detached = withMeta.clone({ ...withMeta._zod.def });
    expect(detached._zod.parent).toBeUndefined();
    expect(detached.meta()).toBeUndefined();
    const attached = withMeta.clone({ ...withMeta._zod.def }, { parent: true });
    expect(attached._zod.parent).toBe(withMeta);
    expect(attached.meta()).toEqual({ title: "T", description: "D" });

    // registry id metadata cleans up cleanly without leaking globalRegistry state
    const idSchema = base.meta({ id: "lab_construction_inv_test_id", title: "LabId" });
    try {
      expect(z.globalRegistry.get(idSchema)).toEqual({ id: "lab_construction_inv_test_id", title: "LabId" });
      expect(base.meta()).toBeUndefined();
    } finally {
      z.globalRegistry.remove(idSchema);
    }
  });
});

describe("PR 3 pre-flight construction invariants", () => {
  test("literal covers all primitive kinds, values Set, clone, describe, and toJSONSchema", () => {
    const litStr = z.literal("a");
    expect(litStr.value).toBe("a");
    expect(litStr.values).toEqual(new Set(["a"]));
    expect(litStr.clone().parse("a")).toBe("a");
    expect(litStr.describe("letter a").description).toBe("letter a");
    expect(litStr.description).toBeUndefined();
    expect(z.toJSONSchema(litStr)).toMatchObject({ type: "string", const: "a" });
    expect(litStr.toJSONSchema()).toMatchObject({ type: "string", const: "a" });

    expect(z.literal(0).parse(-0)).toBe(-0);
    expect(z.literal(-0).parse(0)).toBe(0);
    expect(Number.isNaN(z.literal(Number.NaN).parse(Number.NaN))).toBe(true);
    expect(z.literal(1n).parse(1n)).toBe(1n);
    expect(z.literal(true).parse(true)).toBe(true);
    expect(z.literal(null).parse(null)).toBeNull();
    expect(z.literal(undefined).parse(undefined)).toBeUndefined();

    const multi = z.literal(["a", 1, true, null]);
    expect(multi.values).toEqual(new Set(["a", 1, true, null]));
    expect(multi.clone().values).toEqual(new Set(["a", 1, true, null]));
    expect(z.toJSONSchema(multi)).toMatchObject({ enum: ["a", 1, true, null] });
    expect(multi.toJSONSchema()).toMatchObject({ enum: ["a", 1, true, null] });
  });

  test("includes position edge cases preserve def.pattern, toJSONSchema, and runtime semantics", () => {
    const incNoPos = z.string().includes("ab");
    const incPos0 = z.string().includes("ab", { position: 0 });
    const incPos2 = z.string().includes("ab", { position: 2 });
    const incPos100 = z.string().includes("ab", { position: 100 });
    const incPosNeg = z.string().includes("ab", { position: -1 });

    const patternOf = (s: z.ZodString) => (s._zod.def.checks![0]!._zod.def as { pattern?: RegExp }).pattern?.source;
    expect(patternOf(incNoPos)).toBe("ab");
    expect(patternOf(incPos0)).toBe("^.{0,}ab");
    expect(patternOf(incPos2)).toBe("^.{2,}ab");
    expect(patternOf(incPos100)).toBe("^.{100,}ab");
    expect(patternOf(incPosNeg)).toBe("^.{-1,}ab");

    expect(z.toJSONSchema(incPos0).pattern).toBe("^.{0,}ab");
    expect(z.toJSONSchema(incPos2).pattern).toBe("^.{2,}ab");
    expect(z.toJSONSchema(incPos100).pattern).toBe("^.{100,}ab");

    expect(incPos0.safeParse("ab").success).toBe(true);
    expect(incPos2.safeParse("ab").success).toBe(false);
    expect(incPos2.safeParse("xxab").success).toBe(true);
    expect(incPos100.safeParse("xxab").success).toBe(false);
    expect(incPos100.safeParse(`${"x".repeat(100)}ab`).success).toBe(true);
    expect(incPosNeg.safeParse("ab").success).toBe(true);
  });

  test("default primitive, default factory, and prefault preserve def.defaultValue, fresh clones, and unwrap", () => {
    const innerStr = z.string().trim();
    const defPrim = innerStr.default("raw");
    expect(defPrim._zod.def.defaultValue).toBe("raw");
    expect(defPrim.parse(undefined)).toBe("raw");
    expect(defPrim.removeDefault()).toBe(innerStr);
    expect(defPrim.unwrap()).toBe(innerStr);

    const defFactory = z.object({ a: z.number() }).default(() => ({ a: 1 }));
    const first = defFactory.parse(undefined);
    const second = defFactory.parse(undefined);
    expect(first).toEqual({ a: 1 });
    expect(second).toEqual({ a: 1 });
    expect(first).not.toBe(second);
    expect(defFactory._zod.def.defaultValue).not.toBe(defFactory._zod.def.defaultValue);

    const pref = innerStr.prefault("  hi  ");
    expect(pref._zod.def.defaultValue).toBe("  hi  ");
    expect(pref.parse(undefined)).toBe("hi");
    expect(pref.unwrap()).toBe(innerStr);
  });

  test("lazy object and enum preserve unwrap, clone, meta, extract, exclude, and recursion", () => {
    interface Item {
      id: string;
      child?: Item | undefined;
    }
    const LazyItem: z.ZodLazy<z.ZodType<Item>> = z.lazy(() =>
      z.object({
        id: z.string(),
        child: LazyItem.optional(),
      })
    );
    expect(LazyItem.unwrap()).toBeInstanceOf(z.ZodObject);
    const clonedLazy = LazyItem.clone();
    expect(clonedLazy.parse({ id: "r", child: { id: "c" } })).toEqual({ id: "r", child: { id: "c" } });
    const metaLazy = LazyItem.meta({ title: "ItemNode" });
    expect(metaLazy.meta()).toEqual({ title: "ItemNode" });
    expect(LazyItem.meta()).toBeUndefined();

    const enm = z.enum(["a", "b", "c"]);
    expect(enm.options).toEqual(["a", "b", "c"]);
    expect(enm.enum).toEqual({ a: "a", b: "b", c: "c" });
    expect(enm.extract(["a"]).options).toEqual(["a"]);
    expect(enm.exclude(["b"]).options).toEqual(["a", "c"]);
    const clonedEnm = enm.clone();
    expect(clonedEnm.options).toEqual(["a", "b", "c"]);
    expect(clonedEnm.parse("b")).toBe("b");
  });

  test("object handles Proxy shape, non-enumerable shape keys, and all structural modifiers", () => {
    const rawShape: Record<string, z.ZodType> = { a: z.string() };
    Object.defineProperty(rawShape, "hidden", { value: z.number(), enumerable: false, configurable: true });
    const nonEnumObj = z.object(rawShape);
    expect(Object.keys(nonEnumObj.shape)).toEqual(["a"]);
    expect(nonEnumObj.parse({ a: "ok", hidden: 123 })).toEqual({ a: "ok" });

    const proxyObj = z.object(new Proxy({ a: z.string(), b: z.number() }, {}));
    expect(proxyObj.parse({ a: "x", b: 2 })).toEqual({ a: "x", b: 2 });

    const extended = proxyObj.extend({ c: z.boolean() });
    expect(extended.parse({ a: "x", b: 2, c: true })).toEqual({ a: "x", b: 2, c: true });
    expect(extended.pick({ a: true }).parse({ a: "x", b: 2 })).toEqual({ a: "x" });
    expect(extended.omit({ c: true }).parse({ a: "x", b: 2, c: true })).toEqual({ a: "x", b: 2 });

    const part = proxyObj.partial();
    expect(part.parse({})).toEqual({});
    expect(part.required().safeParse({ a: "x" }).success).toBe(false);

    expect(proxyObj.strict().safeParse({ a: "x", b: 2, extra: 1 }).success).toBe(false);
    expect(proxyObj.passthrough().parse({ a: "x", b: 2, extra: 1 })).toEqual({ a: "x", b: 2, extra: 1 });
  });

  test("custom z.registry() supports add, get, has, and remove without mutating caller metadata", () => {
    const reg = z.registry<{ id: string; title: string }>();
    const schema = z.string();
    const inputMeta = { id: "x", title: "T" };
    reg.add(schema, inputMeta);
    expect(reg.has(schema)).toBe(true);
    expect(reg.get(schema)).toEqual({ id: "x", title: "T" });
    expect(inputMeta).toEqual({ id: "x", title: "T" });
    reg.remove(schema);
    expect(reg.has(schema)).toBe(false);
    expect(reg.get(schema)).toBeUndefined();
  });
});
