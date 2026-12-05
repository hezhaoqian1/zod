import { expect, expectTypeOf, test } from "vitest";
import * as z from "zod/v4";

test("globalRegistry", () => {
  const reg = z.registry();

  const a = z.string();
  reg.add(a);
  expect(reg.has(a)).toEqual(true);

  reg.remove(a);
  expect(reg.has(a)).toEqual(false);

  a.register(z.globalRegistry, { field: "sup" });
  expect(z.globalRegistry.has(a)).toEqual(true);
  expect(z.globalRegistry.get(a)).toEqual({ field: "sup" });

  z.globalRegistry.remove(a);
  expect(z.globalRegistry.has(a)).toEqual(false);
});

test("globalRegistry is singleton and attached to globalThis", () => {
  expect(z.globalRegistry).toBe((globalThis as any).__zod_globalRegistry);
});

test("z.registry", () => {
  const fieldRegistry = z.registry<{ name: string; description: string }>();

  const a = z.string();
  fieldRegistry.add(a, { name: "hello", description: "world" });
  const a_meta = fieldRegistry.get(a);
  expect(a_meta).toEqual({ name: "hello", description: "world" });

  fieldRegistry.remove(a);
  expect(fieldRegistry.has(a)).toEqual(false);
  expect(fieldRegistry.get(a)).toEqual(undefined);
});

test("z.registry no metadata", () => {
  const fieldRegistry = z.registry();

  const a = z.string();
  fieldRegistry.add(a);
  fieldRegistry.add(z.number());
  expect(fieldRegistry.get(a)).toEqual(undefined);
  expect(fieldRegistry.has(a)).toEqual(true);
});

test("z.registry with schema constraints", () => {
  const fieldRegistry = z.registry<{ name: string; description: string }, z.ZodString>();

  const a = z.string();
  fieldRegistry.add(a, { name: "hello", description: "world" });
  // @ts-expect-error
  fieldRegistry.add(z.number(), { name: "test" });
  // @ts-expect-error
  z.number().register(fieldRegistry, { name: "test", description: "test" });
});

// test("z.namedRegistry", () => {
//   const namedReg = z
//     .namedRegistry<{ name: string; description: string }>()
//     .add(z.string(), { name: "hello", description: "world" })
//     .add(z.number(), { name: "number", description: "number" });

//   expect(namedReg.get("hello")).toEqual({
//     name: "hello",
//     description: "world",
//   });
//   expect(namedReg.has("hello")).toEqual(true);
//   expect(namedReg.get("number")).toEqual({
//     name: "number",
//     description: "number",
//   });

//   // @ts-expect-error
//   namedReg.get("world");
//   // @ts-expect-error
//   expect(namedReg.get("world")).toEqual(undefined);

//   const hello = namedReg.get("hello");
//   expect(hello).toEqual({ name: "hello", description: "world" });
//   expectTypeOf<typeof hello>().toEqualTypeOf<{
//     name: "hello";
//     description: "world";
//   }>();
//   expectTypeOf<typeof namedReg.items>().toEqualTypeOf<{
//     hello: { name: "hello"; description: "world" };
//     number: { name: "number"; description: "number" };
//   }>();
// });

test("output type in registry meta", () => {
  const reg = z.registry<{ out: z.$output }>();
  const a = z.string();
  reg.add(a, { out: "asdf" });
  // @ts-expect-error
  reg.add(a, 1234);
  expectTypeOf(reg.get(a)).toEqualTypeOf<{ out: string } | undefined>();
});

test("output type in registry meta - objects and arrays", () => {
  const reg = z.registry<{ name: string; examples: z.$output[] }>();
  const a = z.string();
  reg.add(a, { name: "hello", examples: ["world"] });

  // @ts-expect-error
  reg.add(a, { name: "hello", examples: "world" });
  expectTypeOf(reg.get(a)).toEqualTypeOf<{ name: string; examples: string[] } | undefined>();
});

test("input type in registry meta", () => {
  const reg = z.registry<{ in: z.$input }>();
  const a = z.pipe(z.number(), z.transform(String));
  reg.add(a, { in: 1234 });
  // @ts-expect-error
  reg.add(a, "1234");
  expectTypeOf(reg.get(a)).toEqualTypeOf<{ in: number } | undefined>();
});

test("input type in registry meta - objects and arrays", () => {
  const reg = z.registry<{ name: string; examples: z.$input[] }>();
  const a = z.pipe(z.number(), z.transform(String));
  reg.add(a, { name: "hello", examples: [1234] });

  // @ts-expect-error
  reg.add(a, { name: "hello", examples: "world" });
  expectTypeOf(reg.get(a)).toEqualTypeOf<{ name: string; examples: number[] } | undefined>();
});

test(".meta method", () => {
  const a1 = z.string();
  const a2 = a1.meta({ name: "hello" });

  expect(a1.meta()).toEqual(undefined);
  expect(a2.meta()).toEqual({ name: "hello" });
  expect(a1 === a2).toEqual(false);
});

test(".meta metadata does not bubble up", () => {
  const a1 = z.string().meta({ name: "hello" });
  const a2 = a1.optional();

  expect(a1.meta()).toEqual({ name: "hello" });
  expect(a2.meta()).toEqual(undefined);
});

test(".describe", () => {
  const a1 = z.string();
  const a2 = a1.describe("Hello");

  expect(a1.description).toEqual(undefined);
  expect(a2.description).toEqual("Hello");
});

test("inherit across clone", () => {
  const A = z.string().meta({ a: true });
  expect(A.meta()).toEqual({ a: true });
  const B = A.meta({ b: true });
  expect(B.meta()).toEqual({ a: true, b: true });
  const C = B.describe("hello");
  expect(C.meta()).toEqual({ a: true, b: true, description: "hello" });
});

test("loose examples", () => {
  z.string().register(z.globalRegistry, {
    examples: ["example"],
  });
});

test("function meta without replacement", () => {
  const myReg = z.registry<{
    defaulter: (arg: string, test: boolean) => number;
  }>();

  const mySchema = z.date();
  myReg.add(mySchema, {
    defaulter: (arg, _test) => {
      return arg.length;
    },
  });

  expect(myReg.get(mySchema)!.defaulter("hello", true)).toEqual(5);
});

test("function meta with replacement", () => {
  const myReg = z.registry<{
    defaulter: (arg: z.$input, test: boolean) => z.$output;
  }>();

  const mySchema = z.string().transform((val) => val.length);
  myReg.add(mySchema, {
    defaulter: (arg, _test) => {
      return arg.length;
    },
  });

  expect(myReg.get(mySchema)!.defaulter("hello", true)).toEqual(5);
});

test("test .clear()", () => {
  const reg = z.registry();
  const a = z.string();
  reg.add(a);
  expect(reg.has(a)).toEqual(true);
  reg.clear();
  expect(reg.has(a)).toEqual(false);
});

test("re-registering same id silently overwrites", () => {
  const reg = z.registry<z.core.GlobalMeta>();
  const a = z.string();
  const b = z.number();

  reg.add(a, { id: "shared-id" });
  reg.add(b, { id: "shared-id" });

  // No error thrown, b now owns the id
  expect(reg._idmap.get("shared-id")).toBe(b);
});

test("toJSONSchema throws on duplicate id across different schemas", () => {
  const reg = z.registry<z.core.GlobalMeta>();
  const a = z.string().register(reg, { id: "duplicate-id" });
  const b = z.number().register(reg, { id: "duplicate-id" });

  const wrapper = z.object({ a, b });

  expect(() => z.toJSONSchema(wrapper, { metadata: reg })).toThrow(
    'Duplicate schema id "duplicate-id" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.'
  );
});

test("toJSONSchema allows same schema with same id", () => {
  const reg = z.registry<z.core.GlobalMeta>();
  const shared = z.string().register(reg, { id: "shared-id" });

  const wrapper = z.object({ a: shared, b: shared });

  // Should not throw - same schema instance used twice
  const result = z.toJSONSchema(wrapper, { metadata: reg });
  expect(result.$defs?.["shared-id"]).toBeDefined();
});

test("re-registering a schema cleans up stale _idmap entries and preserves order on same id", () => {
  const reg = z.registry<z.core.GlobalMeta>();
  const a = z.string();
  const b = z.number();

  reg.add(a, { id: "A" });
  reg.add(b, { id: "B" });

  // updating with the same id keeps _idmap insertion order
  reg.add(a, { id: "A", title: "Updated" });
  expect([...reg._idmap.keys()]).toEqual(["A", "B"]);

  // renaming id removes the stale key from _idmap
  reg.add(a, { id: "A2" });
  expect(reg._idmap.has("A")).toBe(false);
  expect(reg._idmap.get("A2")).toBe(a);
  expect(Object.keys(z.toJSONSchema(reg).schemas)).toEqual(["B", "A2"]);

  // dropping id removes the old entry without inserting undefined
  reg.add(a, { id: undefined, title: "NoId" });
  expect(reg._idmap.has("A2")).toBe(false);
  expect(reg._idmap.has(undefined as any)).toBe(false);
  expect(Object.keys(z.toJSONSchema(reg, { uri: (id) => `https://example.com/${id}` }).schemas)).toEqual(["B"]);
});

test("removing or re-registering an overwritten schema does not clobber the current id owner", () => {
  const reg = z.registry<z.core.GlobalMeta>();
  const a = z.string();
  const b = z.number();

  reg.add(a, { id: "X" });
  reg.add(b, { id: "X" });

  // re-registering a under a new id must leave b owning X
  reg.add(a, { id: "Y" });
  expect(reg._idmap.get("X")).toBe(b);
  expect(reg._idmap.get("Y")).toBe(a);

  // removing an overwritten owner must leave the active owner in _idmap
  const c = z.boolean();
  reg.add(c, { id: "Z" });
  reg.add(b, { id: "Z" });
  reg.remove(c);
  expect(reg.has(c)).toBe(false);
  expect(reg._idmap.get("Z")).toBe(b);
  expect(Object.keys(z.toJSONSchema(reg).schemas)).toEqual(["Y", "Z"]);

  // removing the active owner cleans up _idmap
  reg.remove(b);
  expect(reg._idmap.has("Z")).toBe(false);
});

test("get() preserves symbol and empty-object metadata across parent chains", () => {
  const sym = Symbol("tag");
  const reg = z.registry<Record<PropertyKey, unknown>>();

  const base = z.string();
  const child = base.refine((s) => s.length > 0);
  const grand = child.refine((s) => s.length < 10);

  // child with empty-object metadata matches base behavior
  reg.add(child, {});
  expect(reg.get(child)).toEqual({});
  // unregistered grandchild inherits nothing from empty-object parent
  expect(reg.get(grand)).toBeUndefined();

  // symbol metadata survives on both child and inherited grandchild
  reg.add(child, { [sym]: 1 });
  expect(reg.get(child)).toEqual({ [sym]: 1 });
  expect(reg.get(grand)).toEqual({ [sym]: 1 });

  // parent with only id still does not leak id or produce {} on unregistered child
  const regId = z.registry<z.core.GlobalMeta>();
  const idBase = z.string();
  const idChild = idBase.refine((s) => s.length > 0);
  regId.add(idBase, { id: "OnlyId" });
  expect(regId.get(idChild)).toBeUndefined();
  // explicit empty metadata on child still returns {} even when parent has only id
  regId.add(idChild, {});
  expect(regId.get(idChild)).toEqual({});

  // inherited id stripping preserves symbol keys and resists Object.prototype setter/enumerable pollution
  const sym2 = Symbol("sym2");
  const regP = z.registry<Record<PropertyKey, unknown>>();
  const pBase = z.string();
  const pChild = pBase.min(1).max(5);
  regP.add(pBase, { id: "P", title: "ok", [sym2]: 42 });
  let inherited: Record<PropertyKey, unknown> | undefined;
  let emptyPolluted: Record<PropertyKey, unknown> | undefined;
  const eBase = z.string();
  const eChild = eBase.min(1);
  regP.add(eBase, {});
  Object.defineProperty(Object.prototype, "title", {
    configurable: true,
    enumerable: true,
    get() {
      return "bad";
    },
    set() {
      throw new Error("polluted setter");
    },
  });
  try {
    inherited = regP.get(pChild);
    emptyPolluted = regP.get(eChild);
  } finally {
    delete (Object.prototype as any).title;
  }
  expect(inherited).toEqual({ title: "ok", [sym2]: 42 });
  expect(Object.prototype.hasOwnProperty.call(inherited, "id")).toBe(false);
  expect(emptyPolluted).toBeUndefined();

  // callable function metadata with own enumerable id still strips id on derived children
  const regFn = z.registry<(() => void) & { id?: string; label: string }>();
  const fnBase = z.string();
  const fnChild = fnBase.min(1);
  regFn.add(
    fnBase,
    Object.assign(() => {}, { id: "FnId", label: "ok" })
  );
  expect(regFn.get(fnChild)).toEqual({ label: "ok" });
});
