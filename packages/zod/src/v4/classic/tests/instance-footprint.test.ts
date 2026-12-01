import { expect, test } from "vitest";

import * as zm from "zod/mini";
import * as z from "zod/v4";
import * as core from "zod/v4/core";

// V8 sizes an instance's property backing store in steps, and schema instances get no in-object slots (their constructor assigns nothing itself): 12 own properties cost 128 bytes, 13 cost 848, 21 cost 1616. Methods therefore live on the prototype and materialize per instance on first read. These bounds are what keeps a schema graph small; crossing one silently multiplies its memory by 6x.
const MAX_OWN_PROPS = 12;

test("schema instances stay under V8's property-count step", () => {
  const cases: Array<[string, object]> = [
    ["string", z.string()],
    ["number", z.number()],
    ["bigint", z.bigint()],
    ["boolean", z.boolean()],
    ["date", z.date()],
    ["enum", z.enum(["a", "b"])],
    ["array", z.array(z.string())],
    ["object", z.object({ a: z.string() })],
    ["record", z.record(z.string(), z.string())],
    ["map", z.map(z.string(), z.string())],
    ["set", z.set(z.string())],
    ["union", z.union([z.string(), z.number()])],
    ["optional", z.string().optional()],
    ["pipe", z.string().pipe(z.string())],
    ["email", z.email()],
    ["mini string", zm.string()],
    ["mini object", zm.object({ a: zm.string() })],
  ];

  const over = cases
    .map(([name, schema]) => [name, Reflect.ownKeys(schema).length] as const)
    .filter(([, count]) => count > MAX_OWN_PROPS);

  expect(over).toEqual([]);
});

test("prototype-installed members survive detaching", () => {
  const schema = z.string();
  const { parse, safeParse, spa } = schema;

  expect(parse("hi")).toEqual("hi");
  expect(safeParse("hi").success).toEqual(true);
  expect(["a", "b"].map((v) => parse(v))).toEqual(["a", "b"]);
  expect(spa).toBe(schema.safeParseAsync);

  const email = schema.email;
  expect(email().safeParse("a@b.co").success).toEqual(true);
});

test("prototype-installed members can be overwritten per instance", () => {
  const schema: any = z.string();
  schema.parse = () => "overridden";

  expect(schema.parse("anything")).toEqual("overridden");
  expect(z.string().parse("untouched")).toEqual("untouched");
});

test("~standard is lazy but complete", () => {
  const schema = z.string();

  expect(Object.prototype.hasOwnProperty.call(schema, "~standard")).toEqual(false);
  expect(schema["~standard"].vendor).toEqual("zod");
  expect(schema["~standard"].version).toEqual(1);
  expect(schema["~standard"].validate("hi")).toEqual({ value: "hi" });
  expect((schema["~standard"] as any).jsonSchema.input()).toMatchObject({ type: "string" });
  // Reading it caches on the instance, so the getter runs once.
  expect(Object.prototype.hasOwnProperty.call(schema, "~standard")).toEqual(true);
});

test("caching a lazy member preserves its original enumerability", () => {
  const schema = z.string();

  // Methods were enumerable own properties before they moved to the prototype, so touching one still surfaces it to `Object.keys`.
  void schema.parse;
  void schema.optional;
  expect(Object.keys(schema)).toContain("parse");
  expect(Object.keys(schema)).toContain("optional");

  // `~standard` never was an own data property, so caching it must not add it to `Object.keys` or to `JSON.stringify` of a schema.
  void schema["~standard"];
  expect(Object.keys(schema)).not.toContain("~standard");
  expect(JSON.stringify(schema)).not.toContain("~standard");

  // An explicit assignment behaves like one, as before.
  const other: any = z.string();
  other["~standard"] = { vendor: "x" };
  expect(Object.keys(other)).toContain("~standard");
});

test("_def stays read-only", () => {
  expect(() => {
    (z.string() as any)._def = {};
  }).toThrow(TypeError);
  expect(() => {
    (z.function({ input: [z.string()], output: z.number() }) as any)._def = {};
  }).toThrow(TypeError);
  const schema = z.string();
  expect(schema._def).toBe(schema._zod.def);
  expect(z.object({ a: z.string() })._def.type).toEqual("object");
});

test("deferred initializers are released after construction", () => {
  expect(z.string()._zod.deferred).toEqual(undefined);
  expect(z.object({ a: z.string() })._zod.deferred).toEqual(undefined);
});

test("trait initializers run once per instance across repeated entry", () => {
  const calls: string[] = [];
  const Base: core.$constructor<any> = core.$constructor<any>("CountedBase", () => calls.push("base"));
  const Child: core.$constructor<any> = core.$constructor<any>("CountedChild", (inst, def) => {
    calls.push("child");
    Base.init(inst, def);
    Base.init(inst, def);
  });
  const constructed = new Child({});
  Child.init(constructed, {});
  const direct = Object.create({});
  Child.init(direct, {});
  Child.init(direct, {});
  expect(calls).toEqual(["child", "base", "child", "base"]);
  for (const inst of [constructed, direct]) {
    expect([...inst._zod.traits]).toEqual(["CountedChild", "CountedBase"]);
    expect(inst instanceof Base).toBe(true);
    expect(inst instanceof Child).toBe(true);
  }
  expect(constructed._zod.traits).not.toBe(direct._zod.traits);
});

test("a trait initializer called directly still installs its members", () => {
  // a direct `init` installs onto the receiver's own prototype, since it is not below the constructor's
  z.string();

  const proto = {};
  const inst = Object.create(proto) as z.ZodString;
  z.ZodString.init(inst, { type: "string" });

  expect(typeof inst.email).toBe("function");
  expect(typeof inst.optional).toBe("function");
  expect(Object.prototype.hasOwnProperty.call(proto, "email")).toBe(true);
});

test("a nested init during a repeat construction still installs its members", () => {
  // the install used to read a module-level flag the outer construction set, so a nested `init` on an unrelated receiver inherited an answer that was not about it
  const seen: string[] = [];

  // an assertion signature needs the call target explicitly annotated
  const Nested: core.$constructor<any> = core.$constructor<any>("Nested", () => {}, {
    tag() {
      return "nested";
    },
  });
  const Outer = core.$constructor<any>("Outer", (_inst, def) => {
    if (!def.nest) return;
    // not a plain `{}`: the install target would resolve to `Object.prototype` and leak `tag` into every object the worker touches
    const plain: any = Object.create({});
    Nested.init(plain, {});
    seen.push(typeof plain.tag);
  });

  new Outer({ nest: false });
  new Outer({ nest: true });

  expect(seen).toEqual(["function"]);
});

test("a derived trait's members win over the ones it composes", () => {
  // Classic installs a richer `~standard` over core's. Trait dedupe is what orders them: core's initializer runs once, at the first `init` that reaches it, so classic's always lands second.
  expect(typeof (z.string()["~standard"] as any).jsonSchema.input).toBe("function");
});

test("a live member keeps the descriptor a prototype member had", () => {
  // An object literal's getter is enumerable; the `defineProperty` it replaced was not. `for..in` over a schema is public surface, and the construction path walks the prototype with it.
  const proto = Object.getPrototypeOf(z.string());
  expect(Object.getOwnPropertyDescriptor(proto, "description")?.enumerable).toBe(false);
  expect(Object.getOwnPropertyDescriptor(proto, "_def")?.enumerable).toBe(false);
  // a derived member installs like a literal's accessor: not enumerable, still configurable
  expect(Object.getOwnPropertyDescriptor(proto, "minLength")).toMatchObject({ enumerable: false, configurable: true });

  // the derived metadata members live on the prototype and shadow as own data on first read
  const schema = z.string();
  const keys: string[] = [];
  for (const k in schema) keys.push(k);
  expect(keys).toEqual(["def", "type"]);
  expect(schema.minLength).toBe(null);
  expect(Object.keys(schema)).toContain("minLength");
});

test("a live member is not cached per instance", () => {
  const schema = z.string();

  expect(schema.description).toBe(undefined);
  core.globalRegistry.add(schema, { description: "later" });
  expect(schema.description).toBe("later");
  expect(Object.prototype.hasOwnProperty.call(schema, "description")).toBe(false);
});

test("constructing through a subclass does not strip the base prototype", () => {
  // `super(def)` gives `this` a prototype of `new.target.prototype`, so a constructor can complete a construction without having built its own prototype.
  const MyString: new (def: { type: "string" }) => z.ZodString = class extends (z.ZodString as any) {} as any;
  new MyString({ type: "string" });

  const plain = z.string();
  expect(plain.parse("x")).toBe("x");
  expect(typeof plain.email).toBe("function");
  expect(typeof new MyString({ type: "string" }).email).toBe("function");
});

test("a subclass's own members survive the install", () => {
  // The members go on the prototype of the constructor that built the instance, so a subclass's own prototype keeps what it declared. `z.symbol()` is constructed nowhere else here, which puts the subclass before its base — the ordering the install has to get right. Asserted rather than assumed, so warming it elsewhere fails the test instead of hollowing it out.
  expect(Object.prototype.hasOwnProperty.call((z.ZodSymbol as any).prototype, "parse")).toBe(false);
  const First = class extends (z.ZodSymbol as any) {
    parse() {
      return "PARSE";
    }
    optional() {
      return "OPTIONAL";
    }
  } as any;
  const first = new First({ type: "symbol" });
  expect(first.parse(Symbol())).toBe("PARSE");
  expect(first.optional()).toBe("OPTIONAL");
  const sym = Symbol();
  expect(z.symbol().parse(sym)).toBe(sym);

  // and the other way round, with the base prototype already built by one of the `z.number()` calls above. Asserted for the same reason: warm it nowhere and this block quietly becomes a second copy of the cold case.
  expect(Object.prototype.hasOwnProperty.call((z.ZodNumber as any).prototype, "parse")).toBe(true);
  const Second = class extends (z.ZodNumber as any) {
    parse() {
      return "SECOND";
    }
  } as any;
  expect(new Second({ type: "number" }).parse(1)).toBe("SECOND");

  // two levels deep: neither prototype takes a copy, so the inherited member is one function
  const Third = class extends (Second as any) {} as any;
  new Third({ type: "number" });
  expect(Second.prototype.parse).toBe(Third.prototype.parse);
});

test("a hand-written getter member accepts assignment", () => {
  // Every member was an accessor with a setter before they moved onto `proto`, so a getter written by hand needs one too.
  const schema: any = z.string();
  schema.spa = () => "SPA";
  schema.toJSONSchema = () => "JSON";
  expect(schema.spa()).toBe("SPA");
  expect(schema.toJSONSchema()).toBe("JSON");

  const mini: any = zm.string();
  mini.with = () => "WITH";
  expect(mini.with()).toBe("WITH");

  // a derived metadata member accepts assignment before its first read, as it did as an own property
  const derived = z.number().min(2);
  derived.minValue = 99;
  expect(derived.minValue).toBe(99);
  expect(Object.keys(derived)).toContain("minValue");

  // and, like every prototype member, recomputes after deletion rather than staying absent
  delete (derived as any).minValue;
  expect(derived.minValue).toBe(2);
});

test("shape is lazy and stays out of Object.keys", () => {
  const schema = z.object({ a: z.string() });

  expect(Object.prototype.hasOwnProperty.call(schema, "shape")).toEqual(false);
  expect("shape" in schema).toEqual(true);
  expect(Object.keys(schema)).not.toContain("shape");
  expect({ ...schema }).not.toHaveProperty("shape");

  expect(Object.keys(schema.shape)).toEqual(["a"]);

  // Reading caches a non-enumerable own data property. An own accessor here would put every later object schema into V8 dictionary mode.
  expect(Object.prototype.hasOwnProperty.call(schema, "shape")).toEqual(true);
  expect(Object.getOwnPropertyDescriptor(schema, "shape")).toMatchObject({
    writable: true,
    enumerable: false,
    configurable: true,
  });
  expect(Object.keys(schema)).not.toContain("shape");

  const mini = zm.object({ a: zm.string() });
  expect(Object.prototype.hasOwnProperty.call(mini, "shape")).toEqual(false);
  expect(Object.keys(mini.shape)).toEqual(["a"]);
  expect(Object.keys(mini)).not.toContain("shape");
});

test("shape accepts repeated assignment and recomputes after deletion", () => {
  const schema: any = z.object({ a: z.string() });

  schema.shape = { b: z.number() };
  expect(Object.keys(schema.shape)).toEqual(["b"]);
  // The cached property stays writable, so a second assignment does not throw in strict mode.
  schema.shape = { c: z.boolean() };
  expect(Object.keys(schema.shape)).toEqual(["c"]);

  // Deleting clears the memo rather than removing the property, since the accessor lives on the prototype.
  delete schema.shape;
  expect(Object.keys(schema.shape)).toEqual(["a"]);
});

test("a self-referential shape getter breaks the cycle instead of recursing", () => {
  const Self: any = z.object({
    a: z.string(),
    get b() {
      return z.array(z.object(Self.shape));
    },
  });
  expect(Object.keys(Self.shape)).toEqual(["a", "b"]);

  const Mini: any = zm.object({
    a: zm.string(),
    get b() {
      return zm.array(zm.object(Mini.shape));
    },
  });
  expect(Object.keys(Mini.shape)).toEqual(["a", "b"]);
});

test("remaining classic builders and wrappers keep stateless members on prototypes", () => {
  const own = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
  const cases: Array<[object, string[]]> = [
    [z.date(), ["min", "max"]],
    [z.map(z.string(), z.string()), ["min", "nonempty", "max", "size"]],
    [z.set(z.string()), ["min", "nonempty", "max", "size"]],
    [z.file(), ["min", "max", "mime"]],
    [z.enum(["a", "b"]), ["options", "extract", "exclude"]],
    [z.literal("a"), ["values", "value"]],
    [z.string().optional(), ["unwrap"]],
    [z.string().exactOptional(), ["unwrap"]],
    [z.string().nullable(), ["unwrap"]],
    [z.string().default("x"), ["unwrap", "removeDefault"]],
    [z.string().prefault("x"), ["unwrap"]],
    [z.string().optional().nonoptional(), ["unwrap"]],
    [z.success(z.string()), ["unwrap"]],
    [z.string().catch("x"), ["unwrap", "removeCatch"]],
    [z.string().readonly(), ["unwrap"]],
    [z.lazy(() => z.string()), ["unwrap"]],
    [z.promise(z.string()), ["unwrap"]],
  ];
  for (const [schema, keys] of cases) {
    for (const k of keys) expect(own(schema, k)).toBe(false);
  }

  // ZodLiteral.value stays read-only, non-enumerable, and safe on bare getter calls
  const lit = z.literal("a");
  const litProto = Object.getPrototypeOf(lit);
  const valDesc = Object.getOwnPropertyDescriptor(litProto, "value")!;
  expect(valDesc.enumerable).toBe(false);
  expect(valDesc.get!.call(undefined)).toBeUndefined();
  expect(litProto.value).toBeUndefined();
  expect(() => {
    (lit as any).value = "b";
  }).toThrow(TypeError);
  expect(lit.value).toBe("a");
  expect(() => z.literal(["a", "b"]).value).toThrow();

  // derived values/options accept assignment and recompute after delete
  const lit2: any = z.literal("a");
  lit2.values = new Set(["z"]);
  expect([...lit2.values]).toEqual(["z"]);
  delete lit2.values;
  expect([...lit2.values]).toEqual(["a"]);

  const en: any = z.enum(["a", "b"]);
  en.options = ["z"];
  expect(en.options).toEqual(["z"]);
  delete en.options;
  expect(en.options).toEqual(["a", "b"]);

  // removeDefault / removeCatch preserve alias identity, bare getter safety, and assignment
  const def = z.string().default("x");
  expect(
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(def), "removeDefault")!.get!.call(undefined)
  ).toBeUndefined();
  expect(def.removeDefault).toBe(def.unwrap);
  (def as any).removeDefault = () => "custom";
  expect((def as any).removeDefault()).toBe("custom");

  const cat = z.string().catch("x");
  expect(
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(cat), "removeCatch")!.get!.call(undefined)
  ).toBeUndefined();
  expect(cat.removeCatch).toBe(cat.unwrap);
  (cat as any).removeCatch = () => "custom";
  expect((cat as any).removeCatch()).toBe("custom");
});

test("_zod.bag materializes lazily and ignores Object.prototype pollution", () => {
  const hasOwn = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
  const s1 = z.string();
  const s2 = z.string();
  const ms = zm.string();
  const checked = z.string().min(1);

  expect(hasOwn(s1._zod, "bag")).toBe(false);
  expect(hasOwn(ms._zod, "bag")).toBe(false);
  expect(hasOwn(checked._zod, "bag")).toBe(false);

  // toJSONSchema does not materialize empty bag
  expect(z.toJSONSchema(checked)).toMatchObject({ type: "string", minLength: 1 });
  expect(hasOwn(checked._zod, "bag")).toBe(false);

  // prototype and bare getter reads return undefined without polluting the prototype
  const zodProto = Object.getPrototypeOf(s1._zod);
  const baseProto = Object.getPrototypeOf(zodProto);
  expect(zodProto.bag).toBeUndefined();
  expect(Object.getOwnPropertyDescriptor(baseProto, "bag")!.get!.call(undefined)).toBeUndefined();

  // first read materializes distinct own enumerable bags, assignment and delete work
  expect(s1._zod.bag).toEqual({});
  expect(s2._zod.bag).toEqual({});
  expect(s1._zod.bag).not.toBe(s2._zod.bag);
  expect(hasOwn(s1._zod, "bag")).toBe(true);
  expect(Object.getOwnPropertyDescriptor(s1._zod, "bag")).toMatchObject({
    writable: true,
    enumerable: true,
    configurable: true,
  });
  s1._zod.bag = { custom: 1 };
  expect(s1._zod.bag.custom).toBe(1);
  delete (s1._zod as any).bag;
  expect(s1._zod.bag).toEqual({});

  // Object.prototype.bag and Object.prototype.def pollution do not leak or poison shared prototypes
  (Object.prototype as any).bag = { minimum: 999 };
  (Object.prototype as any).def = {};
  try {
    expect(zodProto.bag).toBeUndefined();
    expect(baseProto.bag).toBeUndefined();
    const clean = z.string().min(1);
    expect(clean._zod.bag).toEqual({});
    expect(z.toJSONSchema(clean)).toMatchObject({ type: "string", minLength: 1 });
  } finally {
    delete (Object.prototype as any).bag;
    delete (Object.prototype as any).def;
  }
  const a = z.string();
  const b = z.string();
  a._zod.bag.tag = 1;
  expect(b._zod.bag.tag).toBeUndefined();

  // custom $constructor with falsy def still materializes an own bag
  const FalsyDef = core.$constructor<any>("FalsyDef", () => {});
  const falsyInst = new FalsyDef(undefined);
  expect(falsyInst._zod.bag).toEqual({});

  // hand-crafted plain and null-prototype _zod receivers get an own bag and work with onattach and z.validate
  for (const makeZod of [
    () => ({ traits: new Set<string>(), constr: z.ZodString }),
    () => Object.assign(Object.create(null), { traits: new Set<string>(["Custom"]), constr: z.ZodString }),
  ]) {
    const ch = new core.$ZodCheck({ check: "custom" });
    ch._zod.check = () => {};
    ch._zod.onattach = [
      (inst) => {
        inst._zod.bag.attached = 1;
      },
    ];
    const manual: any = Object.create(z.ZodString.prototype);
    manual._zod = makeZod();
    z.ZodString.init(manual, { type: "string", checks: [ch] } as any);
    expect(hasOwn(manual._zod, "bag")).toBe(true);
    expect(manual._zod.bag).toEqual({ attached: 1 });
    expect(z.validate(manual, "hi")).toBe(true);
    expect(z.validate(manual, 123)).toBe(false);
  }
  const existing: any = Object.create(z.ZodString.prototype);
  const keepBag = { preset: 2 };
  existing._zod = { traits: new Set<string>(), constr: z.ZodString, bag: keepBag };
  z.ZodString.init(existing, { type: "string" } as any);
  expect(existing._zod.bag).toBe(keepBag);
});

test("object def.shape uses shared lazy accessor without leaking keys or stale raw shapes", () => {
  const raw: Record<string, z.ZodType> = { a: z.string() };
  const s1 = z.object(raw);
  const s2 = z.object({ b: z.number() });
  const m1 = zm.object({ c: zm.string() });

  // every object shares one getter function and exposes only standard own property names
  const d1 = Object.getOwnPropertyDescriptor(s1._zod.def, "shape")!;
  const d2 = Object.getOwnPropertyDescriptor(s2._zod.def, "shape")!;
  const dm = Object.getOwnPropertyDescriptor(m1._zod.def, "shape")!;
  expect(d1.get).toBe(d2.get);
  expect(d1.get).toBe(dm.get);
  expect(d1).toMatchObject({ enumerable: true, configurable: true });
  expect(Object.keys(s1._zod.def)).toEqual(["type", "shape"]);
  expect(Object.getOwnPropertyNames(s1._zod.def)).toEqual(["type", "shape"]);

  // clones before first read preserve lazy raw shape; mutations before read apply, after read do not
  const refined = s1.refine(() => true);
  const miniChecked = m1.check(zm.refine(() => true));
  const extended = s1.extend({ extra: z.boolean() });
  expect(Object.keys(core.util.rawShape(extended._zod.def)!)).toEqual(["a", "extra"]);
  raw.late = z.number();
  expect(Object.keys(s1.shape)).toEqual(["a", "late"]);
  expect(Object.keys(refined.shape)).toEqual(["a", "late"]);
  expect(Object.keys(miniChecked.shape)).toEqual(["c"]);
  expect(Object.getOwnPropertyDescriptor(s1._zod.def, "shape")).toMatchObject({
    writable: true,
    enumerable: true,
    configurable: true,
  });
  raw.after = z.boolean();
  expect(Object.keys(s1.shape)).toEqual(["a", "late"]);
  expect(core.util.rawShape(s1._zod.def)).toBe(s1._zod.def.shape);

  // throwing getter retries cleanly without locking in an empty shape
  let ready = false;
  const retry = z.object({
    get x() {
      if (!ready) throw new Error("not ready");
      return z.string();
    },
  });
  expect(() => retry.shape).toThrow("not ready");
  ready = true;
  expect(retry.parse({ x: "ok" })).toEqual({ x: "ok" });

  // custom non-ShapeGetter getter on def.shape stays intact and detached shared getter does not stamp symbols
  const customDef: any = { type: "object" };
  const customGet = () => ({ k: z.string() });
  Object.defineProperty(customDef, "shape", { get: customGet, enumerable: true, configurable: true });
  const customObj = new z.ZodObject(customDef);
  expect(Object.getOwnPropertyDescriptor(customObj._zod.def, "shape")?.get).toBe(customGet);
  expect(core.util.rawShape(customObj._zod.def)).toBeUndefined();
  const foreign: any = {};
  expect(d1.get!.call(foreign)).toEqual({});
  expect(Object.getOwnPropertySymbols(foreign)).toEqual([]);

  // shared parseObject fallback handles non-objects, jitless, encode, and Object.prototype keys
  const protoObj = z.object({ toString: z.string(), a: z.coerce.number() });
  expect(protoObj.safeParse("nope").success).toBe(false);
  expect(protoObj.parse({ toString: "hi", a: "42" }, { jitless: true })).toEqual({ toString: "hi", a: 42 });
  expect(protoObj.parse({ toString: "hi", a: "42" })).toEqual({ toString: "hi", a: 42 });
  const codecObj = z.object({ n: z.codec(z.string(), z.number(), { decode: Number, encode: String }) });
  expect(z.encode(codecObj, { n: 7 })).toEqual({ n: "7" });
});

test("Object.prototype descriptor keys do not break schema construction, cloning, errors, or JSON Schema", () => {
  const pollutedKeys: Array<[string, unknown]> = [
    ["value", "polluted"],
    ["writable", true],
    ["get", "not-a-fn"],
    ["set", "not-a-fn"],
    ["enumerable", true],
    ["configurable", true],
  ];

  for (const [prop, val] of pollutedKeys) {
    let snap: any;
    (Object.prototype as any)[prop] = val;
    try {
      const Fresh = core.$constructor<any>(
        `Fresh_${prop}`,
        (inst, def) => {
          core.$ZodType.init(inst, def);
        },
        {
          ping() {
            return this._zod.def.type;
          },
        }
      );
      const fresh = new Fresh({ type: "custom" });
      const { ping } = fresh;
      const s = z.string();
      const sKeysBefore = Object.keys(s);
      const stdVendor = s["~standard"].vendor;
      const sKeysAfter = Object.keys(s);
      s._zod.bag.tag = 1;
      const o = z.object({ a: z.string() });
      const oRecursive = z.core.isRecursiveSchema(o);
      const oShape = o.shape;
      const oRawAfterRead = core.util.rawShape(o._zod.def);
      const ext = o.extend({ b: z.number() });
      const extShapeGet = core.util.ownGet(Object.getOwnPropertyDescriptor(ext._zod.def, "shape"));
      const extFieldGet = core.util.ownGet(Object.getOwnPropertyDescriptor(ext._zod.def.shape, "b"));
      const setterDef: any = {};
      Object.defineProperty(setterDef, "shape", {
        __proto__: null,
        set() {},
        enumerable: true,
        configurable: true,
      } as PropertyDescriptor);
      const setterRaw = core.util.rawShape(setterDef);
      const mo = zm.object({ a: zm.string() }).check(zm.refine(() => true));
      const r = z.string().safeParse(123);
      const fn = z.function({ input: [z.string()], output: z.number() }).implement((x) => x.length);
      const js = z.toJSONSchema(z.string());
      snap = {
        ping: ping(),
        freshKeys: Object.keys(fresh),
        sOk: s.parse("ok"),
        sKeysBefore,
        stdVendor,
        sKeysAfter,
        bagTag: s._zod.bag.tag,
        otherBagTag: z.string()._zod.bag.tag,
        oParse: o.parse({ a: "hi" }),
        oRecursive,
        oShapeKeys: Object.keys(oShape),
        oRawMatchesShape: oRawAfterRead === oShape,
        oKeys: Object.keys(o),
        oRefine: o.refine(() => true).parse({ a: "hi" }),
        oExtend: ext.parse({ a: "hi", b: 1 }),
        extHasShapeGetter: extShapeGet === core.util.shapeGetter,
        extFieldHasGetter: extFieldGet !== undefined,
        setterRaw,
        moParse: mo.parse({ a: "hi" }),
        moShapeKeys: Object.keys(mo.shape),
        rSuccess: r.success,
        errIssues: r.success ? 0 : r.error.issues.length,
        errMsg: r.success ? "" : typeof r.error.message,
        errEmpty: r.success ? true : r.error.isEmpty,
        errStr: r.success ? "" : typeof String(r.error),
        errFormat: r.success ? 0 : r.error.format()._errors.length,
        fnRes: fn("abc"),
        jsType: js.type,
        jsKeys: Object.keys(js),
      };
    } finally {
      delete (Object.prototype as any)[prop];
    }

    expect(snap.ping).toBe("custom");
    expect(snap.freshKeys).not.toContain("_zod");
    expect(snap.sOk).toBe("ok");
    expect(snap.sKeysBefore).not.toContain("_zod");
    expect(snap.sKeysBefore).not.toContain("~standard");
    expect(snap.stdVendor).toBe("zod");
    expect(snap.sKeysAfter).not.toContain("~standard");
    expect(snap.bagTag).toBe(1);
    expect(snap.otherBagTag).toBeUndefined();
    expect(snap.oParse).toEqual({ a: "hi" });
    expect(snap.oRecursive).toBe(false);
    expect(snap.oShapeKeys).toEqual(["a"]);
    expect(snap.oRawMatchesShape).toBe(true);
    expect(snap.oKeys).not.toContain("shape");
    expect(snap.oRefine).toEqual({ a: "hi" });
    expect(snap.oExtend).toEqual({ a: "hi", b: 1 });
    expect(snap.extHasShapeGetter).toBe(true);
    expect(snap.extFieldHasGetter).toBe(false);
    expect(snap.setterRaw).toBeUndefined();
    expect(snap.moParse).toEqual({ a: "hi" });
    expect(snap.moShapeKeys).toEqual(["a"]);
    expect(snap.rSuccess).toBe(false);
    expect(snap.errIssues).toBe(1);
    expect(snap.errMsg).toBe("string");
    expect(snap.errEmpty).toBe(false);
    expect(snap.errStr).toBe("string");
    expect(snap.errFormat).toBe(1);
    expect(snap.fnRes).toBe(3);
    expect(snap.jsType).toBe("string");
    expect(snap.jsKeys).not.toContain("~standard");
  }
});

test("memoizer probe unwraps non-recursive containers and re-checks lazy non-recursive schemas before latching", () => {
  const plain = z.object({ a: z.string() });
  const probeFn = plain._zod.parse;
  expect(plain._zod.parse({ value: { a: "ok" }, issues: [] }, { async: false })).toEqual({
    value: { a: "ok" },
    issues: [],
  });
  expect(plain._zod.parse).not.toBe(probeFn);

  // unresolved lazy returns ASSUMED on first parse, resolves on that parse, and must unwrap on the second parse
  const lazyNonRec = z.object({ x: z.lazy(() => z.string()) });
  const lazyProbe = lazyNonRec._zod.parse;
  expect(lazyNonRec._zod.parse({ value: { x: "a" }, issues: [] }, { async: false })).toEqual({
    value: { x: "a" },
    issues: [],
  });
  const memoWrap = lazyNonRec._zod.parse;
  expect(memoWrap).not.toBe(lazyProbe);
  expect(lazyNonRec._zod.parse({ value: { x: "b" }, issues: [] }, { async: false })).toEqual({
    value: { x: "b" },
    issues: [],
  });
  expect(lazyNonRec._zod.parse).not.toBe(memoWrap);

  // recursive containers stay memoized and transform guard still rejects cycles closing through a transform
  type Node = { next?: Node | undefined };
  const Node: z.ZodType<Node> = z.object({ next: z.lazy(() => Node).optional() });
  const cyc: Node = {};
  cyc.next = cyc;
  const parsed = Node.parse(cyc);
  expect(parsed.next).toBe(parsed);

  // cached probe re-entry (e.g. 1-option union/xor or compile shim) delegates to current parse without re-wrapping or desyncing run
  const savedPost = core.globalConfig.postProcessor;
  core.globalConfig.postProcessor = undefined;
  try {
    const Rec2: z.ZodType<Node> = z.object({ next: z.lazy(() => Rec2).optional() });
    const wrappedUnion = z.union([Rec2]);
    const r1 = wrappedUnion.parse(cyc);
    expect(r1.next).toBe(r1);
    const recWrapped = Rec2._zod.parse;
    const r2 = wrappedUnion.parse(cyc);
    expect(r2.next).toBe(r2);
    expect(Rec2._zod.parse).toBe(recWrapped);
    expect(Rec2._zod.run).toBe(recWrapped);

    // 1-option union over non-recursive lazy still completes 2-pass unwrap on both parse and run
    const lazyInUnion = z.object({ x: z.lazy(() => z.string()) });
    const lazyU = z.union([lazyInUnion]);
    const lazyInitial = lazyInUnion._zod.parse;
    expect(lazyU.parse({ x: "a" })).toEqual({ x: "a" });
    const lazyFirstWrap = lazyInUnion._zod.parse;
    expect(lazyFirstWrap).not.toBe(lazyInitial);
    expect(lazyU.parse({ x: "b" })).toEqual({ x: "b" });
    expect(lazyInUnion._zod.parse).not.toBe(lazyFirstWrap);
    expect(lazyInUnion._zod.run).toBe(lazyInUnion._zod.parse);

    // restored probe on run self-heals to the active parse function
    const Rec3: z.ZodType<Node> = z.object({ next: z.lazy(() => Rec3).optional() });
    const origProbe = Rec3._zod.parse;
    expect(Rec3.parse(cyc).next).toBeDefined();
    const activeWrap = Rec3._zod.parse;
    Rec3._zod.run = origProbe;
    expect(Rec3.parse(cyc).next).toBeDefined();
    expect(Rec3._zod.run).toBe(activeWrap);
    expect(Rec3._zod.parse).toBe(activeWrap);
  } finally {
    core.globalConfig.postProcessor = savedPost;
  }

  const Bad: z.ZodType<any> = z.object({
    next: z
      .lazy(() => Bad)
      .transform((v) => v)
      .optional(),
  });
  expect(() => Bad.parse(cyc)).toThrow(core.$ZodCyclicError);

  // deferred callbacks receive the constructed instance while remaining compatible with 0-arg callbacks
  let seenInst: unknown;
  let zeroArgRan = false;
  const DefCtor = core.$constructor<any>("DeferredCheck", (inst) => {
    inst._zod.deferred = [
      (x: unknown) => {
        seenInst = x;
      },
      () => {
        zeroArgRan = true;
      },
    ];
  });
  const d = new DefCtor({});
  expect(seenInst).toBe(d);
  expect(zeroArgRan).toBe(true);
});
