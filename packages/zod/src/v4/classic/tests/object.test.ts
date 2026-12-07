import { describe, expect, expectTypeOf, test } from "vitest";
import * as z from "zod/v4";
import * as core from "zod/v4/core";

const Test = z.object({
  f1: z.number(),
  f2: z.string().optional(),
  f3: z.string().nullable(),
  f4: z.array(z.object({ t: z.union([z.string(), z.boolean()]) })),
});

test("object type inference", () => {
  type TestType = {
    f1: number;
    f2?: string | undefined;
    f3: string | null;
    f4: { t: string | boolean }[];
  };

  expectTypeOf<z.TypeOf<typeof Test>>().toEqualTypeOf<TestType>();
});

test("unknown throw", () => {
  const asdf: unknown = 35;
  expect(() => Test.parse(asdf)).toThrow();
});

test("shape() should return schema of particular key", () => {
  const f1Schema = Test.shape.f1;
  const f2Schema = Test.shape.f2;
  const f3Schema = Test.shape.f3;
  const f4Schema = Test.shape.f4;

  expect(f1Schema).toBeInstanceOf(z.ZodNumber);
  expect(f2Schema).toBeInstanceOf(z.ZodOptional);
  expect(f3Schema).toBeInstanceOf(z.ZodNullable);
  expect(f4Schema).toBeInstanceOf(z.ZodArray);
});

test("correct parsing", () => {
  Test.parse({
    f1: 12,
    f2: "string",
    f3: "string",
    f4: [
      {
        t: "string",
      },
    ],
  });

  Test.parse({
    f1: 12,
    f3: null,
    f4: [
      {
        t: false,
      },
    ],
  });
});

test("nonstrict by default", () => {
  z.object({ points: z.number() }).parse({
    points: 2314,
    unknown: "asdf",
  });
});

test("parse optional keys ", () => {
  const schema = z.object({
    a: z.string().optional(),
  });
  expect(schema.parse({ a: "asdf" })).toEqual({ a: "asdf" });
});

test("empty object", () => {
  const schema = z.object({});
  expect(schema.parse({})).toEqual({});
  expect(schema.parse({ name: "asdf" })).toEqual({});
  expect(schema.safeParse(null).success).toEqual(false);
  expect(schema.safeParse("asdf").success).toEqual(false);
  expectTypeOf<z.output<typeof schema>>().toEqualTypeOf<Record<string, never>>();
});

const data = {
  points: 2314,
  unknown: "asdf",
};

test("strip by default", () => {
  const val = z.object({ points: z.number() }).parse(data);
  expect(val).toEqual({ points: 2314 });
});

test("unknownkeys override", () => {
  const val = z.object({ points: z.number() }).strict().passthrough().strip().passthrough().parse(data);

  expect(val).toEqual(data);
});

test("passthrough unknown", () => {
  const val = z.object({ points: z.number() }).passthrough().parse(data);

  expect(val).toEqual(data);
});

test("strip unknown", () => {
  const val = z.object({ points: z.number() }).strip().parse(data);

  expect(val).toEqual({ points: 2314 });
});

test("strict", () => {
  const val = z.object({ points: z.number() }).strict().safeParse(data);

  expect(val.success).toEqual(false);
});

test("catchall inference", () => {
  const o1 = z
    .object({
      first: z.string(),
    })
    .catchall(z.number());

  const d1 = o1.parse({ first: "asdf", num: 1243 });
  // expectTypeOf<(typeof d1)["asdf"]>().toEqualTypeOf<number>();
  expectTypeOf<(typeof d1)["first"]>().toEqualTypeOf<string>();
});

test("catchall overrides strict", () => {
  const o1 = z.object({ first: z.string().optional() }).strict().catchall(z.number());

  // should run fine setting a catchall overrides the unknownKeys behavior
  o1.parse({
    asdf: 1234,
  });

  // should only run catchall validation against unknown keys
  o1.parse({
    first: "asdf",
    asdf: 1234,
  });
});

test("catchall overrides strict", () => {
  const o1 = z
    .object({
      first: z.string(),
    })
    .strict()
    .catchall(z.number());

  // should run fine setting a catchall overrides the unknownKeys behavior
  o1.parse({
    first: "asdf",
    asdf: 1234,
  });
});

test("optional keys are unset", () => {
  const SNamedEntity = z.object({
    id: z.string(),
    set: z.string().optional(),
    unset: z.string().optional(),
  });
  const result = SNamedEntity.parse({
    id: "asdf",
    set: undefined,
  });
  expect(Object.keys(result)).toEqual(["id", "set"]);
});

test("catchall parsing", async () => {
  const result = z.object({ name: z.string() }).catchall(z.number()).parse({ name: "Foo", validExtraKey: 61 });

  expect(result).toEqual({ name: "Foo", validExtraKey: 61 });

  const result2 = z
    .object({ name: z.string() })
    .catchall(z.number())
    .safeParse({ name: "Foo", validExtraKey: 61, invalid: "asdf" });

  expect(result2.success).toEqual(false);
});

test("nonexistent keys", async () => {
  const Schema = z.union([z.object({ a: z.string() }), z.object({ b: z.number() })]);
  const obj = { a: "A" };
  const result = await Schema.spa(obj); // Works with 1.11.10, breaks with 2.0.0-beta.21
  expect(result.success).toBe(true);
});

test("test async union", async () => {
  const Schema2 = z.union([
    z.object({
      ty: z.string(),
    }),
    z.object({
      ty: z.number(),
    }),
  ]);

  const obj = { ty: "A" };
  const result = await Schema2.spa(obj); // Works with 1.11.10, breaks with 2.0.0-beta.21
  expect(result.success).toEqual(true);
});

test("test inferred merged type", async () => {
  const asdf = z.object({ a: z.string() }).merge(z.object({ a: z.number() }));
  type asdf = z.infer<typeof asdf>;

  expectTypeOf<asdf>().toEqualTypeOf<{ a: number }>();
});

test("inferred type with Record shape", () => {
  type A = z.ZodObject<Record<string, z.ZodType<string, number>>>;
  expectTypeOf<z.infer<A>>().toEqualTypeOf<Record<string, string>>();
  expectTypeOf<z.input<A>>().toEqualTypeOf<Record<string, number>>();

  type B = z.ZodObject;
  expectTypeOf<z.infer<B>>().toEqualTypeOf<Record<string, unknown>>();
  expectTypeOf<z.input<B>>().toEqualTypeOf<Record<string, unknown>>();
});

test("inferred merged object type with optional properties", async () => {
  const Merged = z
    .object({ a: z.string(), b: z.string().optional() })
    .merge(z.object({ a: z.string().optional(), b: z.string() }));
  type Merged = z.infer<typeof Merged>;
  expectTypeOf<Merged>().toEqualTypeOf<{ a?: string | undefined; b: string }>();
});

test("inferred unioned object type with optional properties", async () => {
  const Unioned = z.union([
    z.object({ a: z.string(), b: z.string().optional() }),
    z.object({ a: z.string().optional(), b: z.string() }),
  ]);
  type Unioned = z.infer<typeof Unioned>;
  expectTypeOf<Unioned>().toEqualTypeOf<
    { a: string; b?: string | undefined } | { a?: string | undefined; b: string }
  >();
});

test("inferred enum type", async () => {
  const Enum = z.object({ a: z.string(), b: z.string().optional() }).keyof();

  expect(Enum.enum).toEqual({
    a: "a",
    b: "b",
  });

  expect(Enum._zod.def.entries).toEqual({
    a: "a",
    b: "b",
  });
  type Enum = z.infer<typeof Enum>;
  expectTypeOf<Enum>().toEqualTypeOf<"a" | "b">();
});

test("z.keyof returns enum", () => {
  const User = z.object({ name: z.string(), age: z.number() });
  const keysSchema = z.keyof(User);
  expect(keysSchema.enum).toEqual({
    name: "name",
    age: "age",
  });
  expect(keysSchema._zod.def.entries).toEqual({
    name: "name",
    age: "age",
  });
  type Keys = z.infer<typeof keysSchema>;
  expectTypeOf<Keys>().toEqualTypeOf<"name" | "age">();
});

test("inferred partial object type with optional properties", async () => {
  const Partial = z.object({ a: z.string(), b: z.string().optional() }).partial();
  type Partial = z.infer<typeof Partial>;
  expectTypeOf<Partial>().toEqualTypeOf<{ a?: string | undefined; b?: string | undefined }>();
});

test("inferred picked object type with optional properties", async () => {
  const Picked = z.object({ a: z.string(), b: z.string().optional() }).pick({ b: true });
  type Picked = z.infer<typeof Picked>;
  expectTypeOf<Picked>().toEqualTypeOf<{ b?: string | undefined }>();
});

test("inferred type for unknown/any keys", () => {
  const myType = z.object({
    anyOptional: z.any().optional(),
    anyRequired: z.any(),
    unknownOptional: z.unknown().optional(),
    unknownRequired: z.unknown(),
  });
  type myType = z.infer<typeof myType>;
  expectTypeOf<myType>().toEqualTypeOf<{
    anyOptional?: any;
    anyRequired: any;
    unknownOptional?: unknown;
    unknownRequired: unknown;
  }>();
});

test("strictObject", async () => {
  const strictObj = z.strictObject({
    name: z.string(),
  });

  const syncResult = strictObj.safeParse({ name: "asdf", unexpected: 13 });
  expect(syncResult.success).toEqual(false);

  const asyncResult = await strictObj.spa({ name: "asdf", unexpected: 13 });
  expect(asyncResult.success).toEqual(false);
});

test("object with refine", async () => {
  const schema = z
    .object({
      a: z.string().default("foo"),
      b: z.number(),
    })
    .refine(() => true);
  expect(schema.parse({ b: 5 })).toEqual({ b: 5, a: "foo" });
  const result = await schema.parseAsync({ b: 5 });
  expect(result).toEqual({ b: 5, a: "foo" });
});

test("intersection of object with date", async () => {
  const schema = z.object({
    a: z.date(),
  });
  expect(z.intersection(schema, schema).parse({ a: new Date(1637353595983) })).toEqual({
    a: new Date(1637353595983),
  });
  const result = await schema.parseAsync({ a: new Date(1637353595983) });
  expect(result).toEqual({ a: new Date(1637353595983) });
});

test("intersection of object with refine with date", async () => {
  const schema = z
    .object({
      a: z.date(),
    })
    .refine(() => true);
  expect(z.intersection(schema, schema).parse({ a: new Date(1637353595983) })).toEqual({
    a: new Date(1637353595983),
  });
  const result = await schema.parseAsync({ a: new Date(1637353595983) });
  expect(result).toEqual({ a: new Date(1637353595983) });
});

test("constructor key", () => {
  const person = z
    .object({
      name: z.string(),
    })
    .strict();

  expect(() =>
    person.parse({
      name: "bob dylan",
      constructor: 61,
    })
  ).toThrow();
});

test("constructor key", () => {
  const Example = z.object({
    prop: z.string(),
    opt: z.number().optional(),
    arr: z.string().array(),
  });

  type Example = z.infer<typeof Example>;
  expectTypeOf<keyof Example>().toEqualTypeOf<"prop" | "opt" | "arr">();
});

test("catchall", () => {
  const a = z.object({});
  expect(a._zod.def.catchall).toBeUndefined();

  const b = z.strictObject({});
  expect(b._zod.def.catchall).toBeInstanceOf(core.$ZodNever);

  const c = z.looseObject({});
  expect(c._zod.def.catchall).toBeInstanceOf(core.$ZodUnknown);

  const d = z.object({}).catchall(z.number());
  expect(d._zod.def.catchall).toBeInstanceOf(core.$ZodNumber);
});

test("unknownkeys merging", () => {
  // This one is "strict"
  const a = z.looseObject({
    a: z.string(),
  });

  const b = z.strictObject({ b: z.string() });

  // incoming object overrides
  const c = a.merge(b);
  expect(c._zod.def.catchall).toBeInstanceOf(core.$ZodNever);
});

test("merge() throws when receiver has refinements", () => {
  const a = z
    .object({
      password: z.string(),
      confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword);

  const b = z.object({ email: z.string() });

  expect(() => a.merge(b)).toThrow(".merge() cannot be used on object schemas containing refinements");
});

test("merge() throws when receiver has superRefine", () => {
  const a = z.object({ x: z.string() }).superRefine(() => {});
  const b = z.object({ y: z.number() });

  expect(() => a.merge(b)).toThrow(".merge() cannot be used on object schemas containing refinements");
});

test("merge() preserves refinements on the second schema", () => {
  const a = z.object({ name: z.string() });
  const b = z.object({ age: z.number() }).refine((data) => data.age >= 18, { message: "Must be 18+" });

  const merged = a.merge(b);

  expect(merged.parse({ name: "n", age: 21 })).toEqual({ name: "n", age: 21 });
  expect(() => merged.parse({ name: "n", age: 12 })).toThrow("Must be 18+");
});

const personToExtend = z.object({
  firstName: z.string(),
  lastName: z.string(),
});

test("extend() should return schema with new key", () => {
  const PersonWithNickname = personToExtend.extend({ nickName: z.string() });
  type PersonWithNickname = z.infer<typeof PersonWithNickname>;

  const expected = { firstName: "f", nickName: "n", lastName: "l" };
  const actual = PersonWithNickname.parse(expected);

  expect(actual).toEqual(expected);
  expectTypeOf<keyof PersonWithNickname>().toEqualTypeOf<"firstName" | "lastName" | "nickName">();
  expectTypeOf<PersonWithNickname>().toEqualTypeOf<{ firstName: string; lastName: string; nickName: string }>();
});

test("extend() should have power to override existing key", () => {
  const PersonWithNumberAsLastName = personToExtend.extend({
    lastName: z.number(),
  });
  type PersonWithNumberAsLastName = z.infer<typeof PersonWithNumberAsLastName>;

  const expected = { firstName: "f", lastName: 42 };
  const actual = PersonWithNumberAsLastName.parse(expected);

  expect(actual).toEqual(expected);
  expectTypeOf<PersonWithNumberAsLastName>().toEqualTypeOf<{ firstName: string; lastName: number }>();
});

test("safeExtend() should have power to override existing key", () => {
  const PersonWithMinLastName = personToExtend.safeExtend({
    lastName: z.string().min(3),
  });
  type PersonWithMinLastName = z.infer<typeof PersonWithMinLastName>;

  const expected = { firstName: "f", lastName: "abc" };
  const actual = PersonWithMinLastName.parse(expected);

  expect(actual).toEqual(expected);
  expect(() => PersonWithMinLastName.parse({ firstName: "f", lastName: "ab" })).toThrow();
  expectTypeOf<PersonWithMinLastName>().toEqualTypeOf<{ firstName: string; lastName: string }>();
});

test("safeExtend() maintains refinements", () => {
  const schema = z.object({ name: z.string().min(1) });
  const extended = schema.safeExtend({ name: z.string().min(2) });
  expect(() => extended.parse({ name: "" })).toThrow();
  expect(extended.parse({ name: "ab" })).toEqual({ name: "ab" });
  type Extended = z.infer<typeof extended>;
  expectTypeOf<Extended>().toEqualTypeOf<{ name: string }>();
  // @ts-expect-error
  schema.safeExtend({ name: z.number() });
});

test("passthrough index signature", () => {
  const a = z.object({ a: z.string() });
  type a = z.infer<typeof a>;
  expectTypeOf<a>().toEqualTypeOf<{ a: string }>();
  const b = a.passthrough();
  type b = z.infer<typeof b>;
  expectTypeOf<b>().toEqualTypeOf<{ a: string; [k: string]: unknown }>();
});

// test("xor", () => {
//   type Without<T, U> = { [P in Exclude<keyof T, keyof U>]?: never };
//   type XOR<T, U> = T extends object ? (U extends object ? (Without<T, U> & U) | (Without<U, T> & T) : U) : T;

//   type A = { name: string; a: number };
//   type B = { name: string; b: number };
//   type C = XOR<A, B>;
//   type Outer = { data: C };
//   const Outer = z.object({
//     data: z.union([z.object({ name: z.string(), a: z.number() }), z.object({ name: z.string(), b: z.number() })]),
//   }) satisfies z.ZodType<Outer, any>;
// });

test("assignability", () => {
  z.object({ a: z.string() }) satisfies z.ZodObject<{ a: z.ZodString }>;
  z.object({ a: z.string() }).catchall(z.number()) satisfies z.ZodObject<{ a: z.ZodString }>;
  z.object({ a: z.string() }).strict() satisfies z.ZodObject;
  z.object({}) satisfies z.ZodObject;

  z.looseObject({ name: z.string() }) satisfies z.ZodObject<
    {
      name: z.ZodString;
    },
    z.core.$loose
  >;
  z.looseObject({ name: z.string() }) satisfies z.ZodObject<{
    name: z.ZodString;
  }>;
  z.strictObject({ name: z.string() }) satisfies z.ZodObject<
    {
      name: z.ZodString;
    },
    z.core.$loose
  >;
  z.strictObject({ name: z.string() }) satisfies z.ZodObject<
    {
      name: z.ZodString;
    },
    z.core.$strict
  >;
  z.object({ name: z.string() }) satisfies z.ZodObject<{
    name: z.ZodString;
  }>;
  z.object({
    a: z.string(),
    b: z.number(),
    c: z.boolean(),
  }) satisfies z.core.$ZodObject;
});

test("null prototype", () => {
  const schema = z.object({ a: z.string() });
  const obj = Object.create(null);
  obj.a = "foo";
  expect(schema.parse(obj)).toEqual({ a: "foo" });
});

test("empty objects", () => {
  const A = z.looseObject({});
  type Ain = z.input<typeof A>;
  expectTypeOf<Ain>().toEqualTypeOf<Record<string, unknown>>();
  type Aout = z.output<typeof A>;
  expectTypeOf<Aout>().toEqualTypeOf<Record<string, unknown>>();

  const B = z.object({});
  type Bout = z.output<typeof B>;
  expectTypeOf<Bout>().toEqualTypeOf<Record<string, never>>();
  type Bin = z.input<typeof B>;
  expectTypeOf<Bin>().toEqualTypeOf<Record<string, never>>();

  const C = z.strictObject({});
  type Cout = z.output<typeof C>;
  expectTypeOf<Cout>().toEqualTypeOf<Record<string, never>>();
  type Cin = z.input<typeof C>;
  expectTypeOf<Cin>().toEqualTypeOf<Record<string, never>>();
});

test("preserve key order", () => {
  const schema = z.object({
    a: z.string().optional(),
    b: z.string(),
  });
  const r1 = schema.safeParse({ a: "asdf", b: "qwer" });
  const r2 = schema.safeParse({ a: "asdf", b: "qwer" }, { jitless: true });

  expect(Object.keys(r1.data!)).toMatchInlineSnapshot(`
    [
      "a",
      "b",
    ]
  `);
  expect(Object.keys(r1.data!)).toEqual(Object.keys(r2.data!));
});

test("empty shape", () => {
  const a = z.object({});

  a.parse({});
  a.parse({}, { jitless: true });
  a.parse(Object.create(null));
  a.parse(Object.create(null), { jitless: true });

  expect(() => a.parse([])).toThrow();
  expect(() => a.parse([], { jitless: true })).toThrow();
});

test("zodtype assignability", () => {
  // Does not error
  z.object({ hello: z.string().optional() }) satisfies z.ZodType<{ hello?: string | undefined }>;
  z.object({ hello: z.string() }) satisfies z.ZodType<{ hello?: string | undefined }>;
  // @ts-expect-error
  z.object({}) satisfies z.ZodType<{ hello: string | undefined }>;
  // @ts-expect-error
  z.object({ hello: z.string().optional() }) satisfies z.ZodType<{ hello: string | undefined }>;
  // @ts-expect-error
  z.object({ hello: z.string().optional() }) satisfies z.ZodType<{ hello: string }>;
  // @ts-expect-error
  z.object({ hello: z.number() }) satisfies z.ZodType<{ hello?: string | undefined }>;
});

test("index signature in shape", () => {
  function makeZodObj<const T extends string>(key: T) {
    return z.looseObject({
      [key]: z.string(),
    });
  }

  const schema = makeZodObj("foo");
  type schema = z.infer<typeof schema>;

  expectTypeOf<schema>().toEqualTypeOf<Record<string, string>>();
});

test("extend() on object with refinements should throw when overwriting properties", () => {
  const schema = z
    .object({
      a: z.string(),
    })
    .refine(() => true);

  expect(() => schema.extend({ a: z.number() })).toThrow();
});

test("extend() on object with refinements should not throw when adding new properties", () => {
  const schema = z
    .object({
      a: z.string(),
    })
    .refine((data) => data.a.length > 0);

  // Should not throw since 'b' doesn't overlap with 'a'
  const extended = schema.extend({ b: z.number() });

  // Verify the extended schema works correctly
  expect(extended.parse({ a: "hello", b: 42 })).toEqual({ a: "hello", b: 42 });

  // Verify the original refinement still applies
  expect(() => extended.parse({ a: "", b: 42 })).toThrow();
});

test("safeExtend() on object with refinements should not throw", () => {
  const schema = z
    .object({
      a: z.string(),
    })
    .refine(() => true);

  expect(() => schema.safeExtend({ b: z.string() })).not.toThrow();
});

// __proto__ in input must not replace the prototype of the parsed object via the assignment setter on the result {}.
describe("__proto__ in object catchall paths", () => {
  const protoInput = () => JSON.parse('{"__proto__":{"isAdmin":true},"name":"alice"}');

  test("looseObject drops __proto__ and preserves Object.prototype", () => {
    const schema = z.looseObject({ name: z.string() });
    const parsed = schema.parse(protoInput());
    expect(Object.keys(parsed)).toEqual(["name"]);
    expect((parsed as any).isAdmin).toBeUndefined();
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  test("passthrough drops __proto__", () => {
    const schema = z.object({ name: z.string() }).passthrough();
    const parsed = schema.parse(protoInput());
    expect((parsed as any).isAdmin).toBeUndefined();
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  test("catchall(unknown) drops __proto__", () => {
    const schema = z.object({ name: z.string() }).catchall(z.unknown());
    const parsed = schema.parse(protoInput());
    expect((parsed as any).isAdmin).toBeUndefined();
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  test("safeParseAsync + jitless drops __proto__", async () => {
    const schema = z.looseObject({ name: z.string() });
    const result = await schema.safeParseAsync(protoInput(), { jitless: true } as any);
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as any).isAdmin).toBeUndefined();
      expect(Object.getPrototypeOf(result.data)).toBe(Object.prototype);
    }
  });

  test("strict surfaces __proto__ as unrecognized without copying it", () => {
    const schema = z.object({ name: z.string() }).strict();
    const result = schema.safeParse(protoInput());
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe("unrecognized_keys");
      expect((result.error.issues[0] as any).keys).toEqual(["__proto__"]);
    }
  });

  test("strict accepts but strips a __proto__ key the shape declares", () => {
    const shape: any = { name: z.string() };
    Object.defineProperty(shape, "__proto__", {
      value: z.string(),
      enumerable: true,
      configurable: true,
      writable: true,
    });
    const input = JSON.parse('{"name":"alice","__proto__":"hello"}');

    for (const schema of [z.object(shape).strict(), z.object(shape).catchall(z.any()), z.object(shape)]) {
      const result = schema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(Object.keys(result.data)).toEqual(["name"]);
        expect(Object.getPrototypeOf(result.data)).toBe(Object.prototype);
      }
    }
  });

  test("strictObject and jitless agree with .strict()", async () => {
    for (const schema of [z.strictObject({ name: z.string() }), z.object({ name: z.string() }).strict()]) {
      for (const result of [
        schema.safeParse(protoInput()),
        await schema.safeParseAsync(protoInput(), {
          jitless: true,
        } as any),
      ]) {
        expect(result.success).toBe(false);
        if (!result.success) {
          expect((result.error.issues[0] as any).keys).toEqual(["__proto__"]);
        }
      }
    }
  });
});

// Parsed objects always strip __proto__, including keys explicitly declared by the schema.
describe("__proto__ as a declared shape key", () => {
  const protoInput = () => JSON.parse('{"__proto__":{"isAdmin":true},"name":"alice"}');
  const makeShape = () =>
    Object.fromEntries([
      ["__proto__", z.object({ isAdmin: z.boolean() })],
      ["name", z.string()],
    ]) as Record<string, any>;

  const expectStripped = (parsed: any) => {
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(parsed, "__proto__")).toBe(false);
    expect((parsed as any).isAdmin).toBeUndefined();
    expect(Object.keys(parsed)).toEqual(["name"]);
  };

  test("jit fastpass", () => {
    expectStripped(z.object(makeShape()).parse(protoInput()));
  });

  test("jitless", () => {
    expectStripped(z.object(makeShape()).parse(protoInput(), { jitless: true } as any));
  });

  test("async", async () => {
    const shape = Object.fromEntries([
      ["__proto__", z.object({ isAdmin: z.boolean() }).refine(async () => true)],
      ["name", z.string()],
    ]) as Record<string, any>;
    expectStripped(await z.object(shape).parseAsync(protoInput()));
  });

  test("primitive value is stripped", () => {
    const schema = z.object(Object.fromEntries([["__proto__", z.string()]]) as Record<string, any>);
    const parsed: any = schema.parse(JSON.parse('{"__proto__":"hello"}'));
    expect(Object.prototype.hasOwnProperty.call(parsed, "__proto__")).toBe(false);
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  test("declared key is not validated", () => {
    const schema = z.object(Object.fromEntries([["__proto__", z.string()]]) as Record<string, any>);
    expect(schema.parse(JSON.parse('{"__proto__":123}'))).toEqual({});
  });

  test("required, optional, and defaulted declarations are all stripped", () => {
    const shape = (schema: z.ZodType) => Object.fromEntries([["__proto__", schema]]) as Record<string, any>;

    for (const jitless of [false, true]) {
      const ctx = { jitless } as any;
      expect(z.object(shape(z.unknown())).parse({}, ctx)).toEqual({});
      expect(z.object(shape(z.string().optional())).parse({}, ctx)).toEqual({});
      expect(z.object(shape(z.string().default("fallback"))).parse({}, ctx)).toEqual({});
    }
  });

  test("an own getter is not evaluated", () => {
    let reads = 0;
    const input = Object.defineProperty({}, "__proto__", {
      get() {
        reads++;
        return "value";
      },
      enumerable: true,
    });
    const schema = z.object(Object.fromEntries([["__proto__", z.string()]]) as Record<string, any>);

    expect(schema.parse(input)).toEqual({});
    expect(reads).toBe(0);
  });

  test("pick keeps a declared key", () => {
    const shape = Object.fromEntries([["__proto__", z.string()]]) as Record<string, any>;
    const mask = Object.fromEntries([["__proto__", true]]) as Record<string, true>;
    const picked = z.object(shape).pick(mask);

    expect(Object.keys(picked.shape)).toEqual(["__proto__"]);
    const parsed: any = picked.parse(Object.fromEntries([["__proto__", "value"]]));
    expect(parsed).toEqual({});
    expect(() => z.object({ value: z.string() }).pick(mask as any).shape).toThrow('Unrecognized key: "__proto__"');
  });

  test.each(["omit", "partial", "required"] as const)("%s rejects an undeclared key", (method) => {
    const mask = Object.fromEntries([["__proto__", true]]);
    const schema = z.object({ value: z.string() });

    expect(() => (schema[method] as any)(mask).shape).toThrow('Unrecognized key: "__proto__"');
  });

  // the mask is checked against the source's declared keys, which reads without resolving them, so it throws where the mistake is
  test.each(["pick", "omit", "partial", "required"] as const)("%s rejects an undeclared key at the call", (method) => {
    const schema = z.object({ value: z.string() });

    expect(() => (schema[method] as any)({ nope: true })).toThrow('Unrecognized key: "nope"');
  });

  // a derived shape is built key by key, and a plain assignment runs whatever setter answers to the key — `__proto__` always has one, and a polluted prototype can supply one for any name
  test("an inherited setter cannot swallow a derived key", () => {
    let swallowed: unknown;
    Object.defineProperty(Object.prototype, "field", {
      configurable: true,
      set(v) {
        swallowed = v;
      },
      get() {
        return undefined;
      },
    });

    try {
      const derived = z.object({ field: z.string() }).extend({ extra: z.number() });

      expect(Object.keys(derived.shape)).toEqual(["field", "extra"]);
      expect(swallowed).toBeUndefined();
      // the key is still validated; what a parse writes into its result is the ambient prototype's business, as it is without a builder
      expect(derived.safeParse({ field: 123, extra: 1 }).success).toBe(false);
      expect(derived.safeParse({ field: "a", extra: 1 }).success).toBe(true);
    } finally {
      delete (Object.prototype as any).field;
    }
  });

  // a shape resolves by object spread, so a non-enumerable entry is no part of it and no builder may promote one into a derived shape
  test("a non-enumerable shape entry stays out of every derived shape", () => {
    const sym = Symbol("kept");
    const hide = (target: Record<string, any>) =>
      Object.defineProperty(target, "hidden", { value: z.string(), enumerable: false, configurable: true });
    // each case needs a source whose shape is still unresolved, since resolving drops the entry on its own
    const source = () => z.object(hide({ b: z.number(), [sym]: z.boolean() }) as any);

    expect(Reflect.ownKeys(source().shape)).toEqual(["b", sym]);
    expect(Reflect.ownKeys(source().extend({ c: z.boolean() }).shape)).toEqual(["b", "c", sym]);
    expect(Reflect.ownKeys(source().partial().shape)).toEqual(["b", sym]);
    expect(Reflect.ownKeys(source().merge(z.object({ c: z.boolean() })).shape)).toEqual(["b", "c", sym]);
    expect(Object.keys(z.object({ b: z.number() }).extend(hide({}) as any).shape)).toEqual(["b"]);
    expect(() => source().pick({ hidden: true } as any)).toThrow('Unrecognized key: "hidden"');

    // promoting it would make a key the source ignores required
    expect(
      source()
        .extend({ c: z.boolean() })
        .safeParse({ b: 1, [sym]: true, c: true }).success
    ).toBe(true);
  });

  // a Proxy or a patched global can list a key with no descriptor, which the spread skips like a non-enumerable one
  test("a shape key with no descriptor is skipped", () => {
    const blank = () => new Proxy({ name: z.string() }, { getOwnPropertyDescriptor: () => undefined });

    expect(z.object(blank()).parse({ name: "x" })).toEqual({});
    expect(z.object(blank()).extend({ id: z.number() }).parse({ name: "x", id: 1 })).toEqual({ id: 1 });
    expect(z.object({ id: z.number() }).extend(blank()).parse({ name: "x", id: 1 })).toEqual({ id: 1 });
  });

  test("shape helpers preserve a declared key", () => {
    const shape = () =>
      Object.fromEntries([
        ["__proto__", z.string()],
        ["value", z.string()],
      ]) as Record<string, any>;
    const protoMask = Object.fromEntries([["__proto__", true]]);
    const valueMask = { value: true } as const;
    const shapes = [
      z.object(shape()).omit(valueMask).shape,
      z.object(shape()).partial(protoMask as any).shape,
      z.object(shape()).required(protoMask as any).shape,
    ];

    for (const next of shapes) {
      expect(Object.getPrototypeOf(next)).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(next, "__proto__")).toBe(true);
    }
  });

  test("Object.prototype is untouched", () => {
    z.object(makeShape()).parse(protoInput());
    expect(({} as any).isAdmin).toBeUndefined();
  });
});

test("object parsing still reads ordinary inherited properties", () => {
  const input = Object.create({ value: "inherited" });
  const schema = z.object({ value: z.string() });

  expect(schema.parse(input)).toEqual({ value: "inherited" });
  expect(schema.parse(input, { jitless: true } as any)).toEqual({ value: "inherited" });
});

describe("symbol keys in object shape", () => {
  const SYM = Symbol("sym");
  const OTHER = Symbol("other");

  test("parses and validates a declared symbol key", () => {
    const schema = z.object({ name: z.string(), [SYM]: z.number() });
    expectTypeOf<z.infer<typeof schema>>().toEqualTypeOf<{ name: string; [SYM]: number }>();

    for (const params of [undefined, { jitless: true } as any]) {
      expect(schema.parse({ name: "alice", [SYM]: 42 }, params)).toEqual({ name: "alice", [SYM]: 42 });
      expect(schema.safeParse({ name: "alice", [SYM]: "nope" }, params).success).toBe(false);
      expect(schema.safeParse({ name: "alice" }, params).success).toBe(false);
    }
  });

  test("reports an invalid symbol value at the symbol's own path", () => {
    const schema = z.object({ [SYM]: z.number() });
    const result = schema.safeParse({ [SYM]: "nope" });
    expect(result.error!.issues[0].path).toEqual([SYM]);
  });

  test("honours optionality and defaults on a symbol key", () => {
    expect(z.object({ [SYM]: z.number().optional() }).parse({})).toEqual({});
    expect(z.object({ [SYM]: z.number().default(7) }).parse({})).toEqual({ [SYM]: 7 });
  });

  test("a declared symbol key survives strict and loose", () => {
    expect(z.strictObject({ [SYM]: z.number() }).safeParse({ [SYM]: 1 }).success).toBe(true);
    expect(z.strictObject({ [SYM]: z.number() }).safeParse({ [SYM]: 1, extra: 1 }).success).toBe(false);
    expect(z.looseObject({ [SYM]: z.number() }).parse({ [SYM]: 1, extra: "e" })).toEqual({ [SYM]: 1, extra: "e" });
  });

  // Deliberate: hunting each input for undeclared symbols costs a `getOwnPropertySymbols` call on every parse of every strict/loose/catchall object, which measured +16-44% on `z.strictObject`. Declared keys are static and cost nothing, so only they are supported.
  test("an undeclared symbol key is ignored, not passed through or flagged", () => {
    expect(z.looseObject({ name: z.string() }).parse({ name: "a", [OTHER]: "x" })).toEqual({ name: "a" });
    expect(z.strictObject({ name: z.string() }).safeParse({ name: "a", [OTHER]: "x" }).success).toBe(true);
  });

  test("builder methods reach symbol keys", () => {
    const base = z.object({ a: z.string(), [SYM]: z.number() });
    expect(base.partial().safeParse({ a: "x" }).success).toBe(true);
    expect(base.partial().required().safeParse({ a: "x" }).success).toBe(false);
    expect(Reflect.ownKeys(base.pick({ [SYM]: true }).shape)).toEqual([SYM]);
    expect(Reflect.ownKeys(base.omit({ [SYM]: true }).shape)).toEqual(["a"]);
    expect(Reflect.ownKeys(z.object({ a: z.string() }).extend({ [SYM]: z.number() }).shape)).toEqual(["a", SYM]);
  });

  test("a cycle through a symbol key is detected like a string-keyed one", () => {
    const A: any = z.object({
      name: z.string(),
      get [SYM]() {
        return A.optional();
      },
    });
    const input: any = { name: "root" };
    input[SYM] = input;
    expect(A.safeParse(input).success).toBe(true);
    expect(() => z.compile(A, { strict: true })).toThrow(/does not support/);
  });

  test("extend's refinement-overlap guard sees symbol keys", () => {
    const refined = z.object({ a: z.string(), [SYM]: z.number() }).refine(() => true);
    expect(() => refined.extend({ a: z.string() })).toThrow(/Cannot overwrite keys/);
    expect(() => refined.extend({ [SYM]: z.string() })).toThrow(/Cannot overwrite keys/);
  });

  test("a symbol key is unrepresentable in JSON Schema", () => {
    const schema = z.object({ a: z.string(), [SYM]: z.number() });
    expect(() => z.toJSONSchema(schema)).toThrow(/Symbol keys cannot be represented/);
    expect(z.toJSONSchema(schema, { unrepresentable: "any" })).toMatchObject({ properties: { a: { type: "string" } } });
  });

  test("rejects a non-schema value under a symbol key", () => {
    expect(() => z.object({ [SYM]: 123 as any }).parse({})).toThrow(/Invalid element at key "Symbol\(sym\)"/);
  });
});

test("Object.prototype member names behave like ordinary keys when absent on plain objects (#6666)", async () => {
  for (const ctor of [z.object, z.looseObject, z.strictObject]) {
    const optCtor = ctor({ constructor: z.string().optional() });
    const exactToStr = ctor({ toString: z.string().exactOptional() });
    const defValOf = ctor({ valueOf: z.string().default("d") });
    const reqUnk = ctor({ constructor: z.unknown() });
    const reqStr = ctor({ hasOwnProperty: z.string() });

    for (const run of [
      (s: z.ZodType, v: unknown) => s.safeParse(v),
      (s: z.ZodType, v: unknown) => s.safeParse(v, { jitless: true }),
      (s: z.ZodType, v: unknown) => z.compile(s).safeParse(v),
    ]) {
      expect(run(optCtor, {})).toEqual({ success: true, data: {} });
      expect(run(optCtor, { constructor: "x" })).toEqual({ success: true, data: { constructor: "x" } });
      expect(run(optCtor, { constructor: undefined })).toEqual({ success: true, data: { constructor: undefined } });
      expect(run(exactToStr, JSON.parse("{}"))).toEqual({ success: true, data: {} });
      expect(run(exactToStr, { toString: undefined }).success).toBe(false);
      expect(run(defValOf, {})).toEqual({ success: true, data: { valueOf: "d" } });
      const unkRes = run(reqUnk, {});
      expect(unkRes.success).toBe(false);
      if (!unkRes.success)
        expect(unkRes.error.issues[0]).toMatchObject({ expected: "nonoptional", path: ["constructor"] });
      expect(run(reqUnk, { constructor: Object })).toEqual({ success: true, data: { constructor: Object } });
      const strRes = run(reqStr, {});
      expect(strRes.success).toBe(false);
      if (!strRes.success) expect(strRes.error.issues[0]!.message).toContain("received undefined");
    }

    expect(z.compile(reqUnk).validate({})).toBe(false);
    expect(z.compile(optCtor).validate({})).toBe(true);
    expect(await optCtor.safeParseAsync({})).toEqual({ success: true, data: {} });
    expect((await reqUnk.safeParseAsync({})).success).toBe(false);
    expect(await defValOf.safeParseAsync({})).toEqual({ success: true, data: { valueOf: "d" } });
  }

  // null-prototype objects, own getters (read once), and class prototypes
  const nullProto = Object.create(null);
  expect(z.object({ toString: z.string().optional() }).parse(nullProto)).toEqual({});
  expect(z.object({ toString: z.string() }).parse(Object.assign(Object.create(null), { toString: "ok" }))).toEqual({
    toString: "ok",
  });

  let getterReads = 0;
  const withGetter = {
    get toString() {
      getterReads++;
      return "hi";
    },
  };
  expect(z.object({ toString: z.string() }).parse(withGetter)).toEqual({ toString: "hi" });
  expect(getterReads).toBe(1);

  class Custom {
    toString() {
      return "custom";
    }
  }
  class Plain {}
  expect(z.object({ toString: z.function() }).safeParse(new Custom()).success).toBe(true);
  expect(z.object({ toString: z.string().optional() }).parse(new Plain())).toEqual({});

  // backward encode and discriminatedUnion parity
  expect(z.encode(z.object({ toString: z.string().optional() }), {} as { toString?: string })).toEqual({});
  const du = z.discriminatedUnion("toString", [
    z.object({ toString: z.literal("a") }),
    z.object({ toString: z.literal("b").optional() }),
  ]);
  expect(du.parse({})).toEqual({});
  expect(z.compile(du).parse({})).toEqual({});
});

test("recursive ZodObject schema unions do not trigger TS2589 (#6015)", () => {
  type Direct = z.ZodObject<{ [k: string]: Direct }>;
  type WithContainers =
    | z.ZodString
    | z.ZodNumber
    | z.ZodObject<{ [k: string]: WithContainers }>
    | z.ZodArray<WithContainers>
    | z.ZodTuple<[WithContainers, ...WithContainers[]]>
    | z.ZodRecord<z.ZodString, WithContainers>;
  const walk = (s: WithContainers): string => (s.type === "object" ? Object.keys(s.shape).join(",") : s.type);
  const sample: WithContainers = z.object({ a: z.string(), b: z.array(z.number()) });
  const direct: Direct = z.object({});
  expect(walk(sample)).toBe("a,b");
  expect(walk(z.array(z.string()))).toBe("array");
  expect(direct.parse({})).toEqual({});
});

test("object JIT strict inline skip and catchall fast paths preserve edge-case semantics", async () => {
  // empty strictObject accepts {} and rejects any own enumerable key
  const emptyStrict = z.strictObject({});
  expect(emptyStrict.parse({})).toEqual({});
  expect(emptyStrict.safeParse({ a: 1 }).success).toBe(false);

  // <= 8 keys strictObject with symbol key still rejects string key matching symbol description
  const sym = Symbol("x");
  const symStrict = z.strictObject({ [sym]: z.number(), a: z.string() } as any);
  expect(symStrict.parse({ [sym]: 1, a: "ok" })).toEqual({ [sym]: 1, a: "ok" });
  expect(symStrict.safeParse({ [sym]: 1, a: "ok", x: 2 }).success).toBe(false);

  // strictObject reports undeclared __proto__ as unrecognized while accepting declared __proto__
  const undeclaredProto = z.strictObject({ a: z.string() });
  const undeclaredRes = undeclaredProto.safeParse(JSON.parse('{"a":"ok","__proto__":1}'));
  expect(undeclaredRes.success).toBe(false);
  if (!undeclaredRes.success) expect(undeclaredRes.error.issues[0]?.code).toBe("unrecognized_keys");
  const declaredProto = z.strictObject({ a: z.string(), ["__proto__"]: z.number() } as any);
  expect(declaredProto.parse(JSON.parse('{"a":"ok","__proto__":1}'))).toEqual({ a: "ok" });

  // > 8 keys strictObject delegates cleanly to handleCatchall
  const wideStrict = z.strictObject(
    Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, z.number()])) as Record<string, z.ZodNumber>
  );
  const wideInput = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, i]));
  expect(wideStrict.parse(wideInput)).toEqual(wideInput);
  expect(wideStrict.safeParse({ ...wideInput, extra: 1 }).success).toBe(false);

  // catchall sync and async valid/invalid paths prefix issues and drop undeclared __proto__
  const syncCatch = z.object({ a: z.string() }).catchall(z.number());
  expect(syncCatch.parse(JSON.parse('{"a":"x","n":1,"__proto__":2}'))).toEqual({ a: "x", n: 1 });
  const syncBad = syncCatch.safeParse({ a: "x", n: "bad" });
  expect(syncBad.success).toBe(false);
  if (!syncBad.success) expect(syncBad.error.issues[0]?.path).toEqual(["n"]);

  const asyncCatch = z.object({ a: z.string() }).catchall(z.number().refine(async (n) => n > 0, "positive"));
  expect(await asyncCatch.parseAsync({ a: "x", n: 2 })).toEqual({ a: "x", n: 2 });
  const asyncBad = await asyncCatch.safeParseAsync({ a: "x", n: -1 });
  expect(asyncBad.success).toBe(false);
  if (!asyncBad.success) expect(asyncBad.error.issues[0]?.path).toEqual(["n"]);

  // abortEarly stops strictObject/catchall after an aborting shape failure
  let extraChecks = 0;
  const abortCatch = z.object({ a: z.string() }).catchall(
    z.number().refine(() => {
      extraChecks++;
      return true;
    })
  );
  expect(z.validate(abortCatch, { a: 123, b: 1 })).toBe(false);
  expect(extraChecks).toBe(0);
});

test("JIT unrolled checked fields match jitless parity across overwrite, multi-issue, abort, async, mutation, and encode", async () => {
  // overwrite changing value type before a whenHasLength check re-evaluates the guard
  const ovObj = z.object({
    a: z
      .any()
      .overwrite(() => "abc")
      .check(z.minLength(5)),
    b: z
      .any()
      .overwrite(() => "abcdef")
      .check(z.minLength(5), z.maxLength(10)),
  });
  expect(ovObj.safeParse({ a: 123, b: 123 }).success).toBe(false);
  expect(ovObj.safeParse({ a: 123, b: 123 }, { jitless: true }).success).toBe(false);
  const ovPass = z.object({
    b: z
      .any()
      .overwrite(() => "abcdef")
      .check(z.minLength(5), z.maxLength(10)),
  });
  expect(ovPass.parse({ b: 123 })).toEqual({ b: "abcdef" });

  // multi-issue accumulation, abort mid-chain, and format+check combinations
  const multiObj = z.object({
    s: z.string().min(5).startsWith("z"),
    ab: z.string().min(5, { abort: true }).startsWith("z"),
    em: z.email().min(12),
    opt: z.string().min(3).max(5).optional(),
  });
  const rJit = multiObj.safeParse({ s: "ab", ab: "ab", em: "a@b.co" });
  const rNoJit = multiObj.safeParse({ s: "ab", ab: "ab", em: "a@b.co" }, { jitless: true });
  expect(rJit.success).toBe(false);
  expect(rNoJit.success).toBe(false);
  if (!rJit.success && !rNoJit.success) {
    expect(rJit.error.issues.map((i) => [i.path, i.code])).toEqual(rNoJit.error.issues.map((i) => [i.path, i.code]));
    expect(rJit.error.issues.filter((i) => i.path[0] === "s").length).toBe(2);
    expect(rJit.error.issues.filter((i) => i.path[0] === "ab").length).toBe(1);
  }
  expect(multiObj.parse({ s: "zzzzz", ab: "zzzzz", em: "alice@example.com" })).toEqual({
    s: "zzzzz",
    ab: "zzzzz",
    em: "alice@example.com",
  });

  // async check mid-chain throws on sync parse and continues trailing checks asynchronously
  const asyncObj = z.object({
    x: z
      .string()
      .min(2)
      .refine(async (v) => v.startsWith("a"), "starts-a")
      .max(4),
  });
  expect(() => asyncObj.parse({ x: "abc" })).toThrow();
  expect(await asyncObj.parseAsync({ x: "abc" })).toEqual({ x: "abc" });
  const asyncFail = await asyncObj.safeParseAsync({ x: "bcdef" });
  expect(asyncFail.success).toBe(false);
  if (!asyncFail.success) expect(asyncFail.error.issues.length).toBe(2);

  // post-construction def.checks mutation is ignored while custom _zod.run overrides are honored
  const snap = z.string().min(2);
  (snap._zod.def.checks as any[]).push(z.maxLength(1));
  const customRun = z.string().min(2);
  let ranCustom = 0;
  const origRun = customRun._zod.run;
  customRun._zod.run = (p, c) => {
    ranCustom++;
    return origRun(p, c);
  };
  const mutObj = z.object({ snap, customRun });
  expect(mutObj.parse({ snap: "hello", customRun: "world" })).toEqual({ snap: "hello", customRun: "world" });
  expect(ranCustom).toBe(1);

  // direct payload.aborted = true without an issue skips trailing checks (including whenHasLength)
  let ranAfterAbort = 0;
  const abortNoIssue = z.object({
    s: z
      .string()
      .check((p) => {
        p.aborted = true;
      })
      .min(10)
      .check(() => {
        ranAfterAbort++;
      }),
  });
  expect(abortNoIssue.parse({ s: "x" })).toEqual({ s: "x" });
  expect(abortNoIssue.parse({ s: "x" }, { jitless: true })).toEqual({ s: "x" });
  expect(ranAfterAbort).toBe(0);

  // non-number length/size properties still run length/size checks matching util.whenHasLength / whenHasSize
  const lenObj = z.object({
    a: z.any().check(z.minLength(1)),
    b: z.object({ length: z.any() }).check(z.minLength(1)),
    c: z.any().check(z.minSize(1)),
  });
  for (const bad of [
    { a: { length: "hello" }, b: { length: "x" }, c: { size: "hello" } },
    { a: { length: null }, b: { length: "x" }, c: { size: null } },
  ]) {
    const j = lenObj.safeParse(bad);
    const n = lenObj.safeParse(bad, { jitless: true });
    expect(j.success).toBe(false);
    expect(n.success).toBe(false);
    if (!j.success && !n.success) {
      expect(j.error.issues.map((i) => [i.path, i.code])).toEqual(n.error.issues.map((i) => [i.path, i.code]));
    }
  }

  // whenHasLength check mutating payload.value to null does not crash trailing length check
  const mutLen = z.check<any>((p) => {
    p.value = null;
  });
  mutLen._zod.def.when = z.util.whenHasLength;
  const mutLenObj = z.object({ a: z.any().check(mutLen, z.maxLength(5)) });
  expect(mutLenObj.safeParse({ a: "abc" })).toEqual(mutLenObj.safeParse({ a: "abc" }, { jitless: true }));
  expect(mutLenObj.parse({ a: "abc" })).toEqual({ a: null });

  // non-recursive checked containers unwrap probe before snapshot; recursive checked containers stay safe
  const checkedArr = z.array(z.string()).min(1).max(3);
  const contObj = z.object({ arr: checkedArr, set: z.set(z.string()).min(1) });
  expect(contObj.parse({ arr: ["a"], set: new Set(["x"]) })).toEqual({ arr: ["a"], set: new Set(["x"]) });
  expect(contObj.parse({ arr: ["a", "b"], set: new Set(["x", "y"]) })).toEqual({
    arr: ["a", "b"],
    set: new Set(["x", "y"]),
  });
  expect(contObj.safeParse({ arr: [], set: new Set() }).success).toBe(false);
  const recNode: z.ZodType<any> = z.lazy(() => z.object({ kids: z.array(recNode).min(1) }));
  const cyc: any = { kids: [] };
  cyc.kids.push(cyc);
  const recParsed = recNode.parse(cyc);
  expect(recParsed.kids[0]).toBe(recParsed);

  // backward encode, empty ctx, and skipChecks stay consistent
  const encObj = z.object({ n: z.number().int().min(1).max(10), s: z.string().min(1).max(5) });
  expect(z.encode(encObj, { n: 5, s: "hi" })).toEqual({ n: 5, s: "hi" });
  expect(() => z.encode(encObj, { n: 99, s: "hi" })).toThrow();
  const directOk = encObj._zod.parse({ value: { n: 5, s: "hi" }, issues: [] }, {} as any) as any;
  expect(directOk.issues.length).toBe(0);
  expect(directOk.value).toEqual({ n: 5, s: "hi" });
  const directSkip = encObj._zod.parse({ value: { n: 99, s: "toolong" }, issues: [] }, {
    skipChecks: true,
  } as any) as any;
  expect(directSkip.issues.length).toBe(0);
  expect(directSkip.value).toEqual({ n: 99, s: "toolong" });
});

test("JIT identity catchall fastpath matches jitless across <=8, >8, empty, symbol, __proto__, encode, abortEarly, and run mutation", () => {
  // <= 8 keys, > 8 keys, empty shape, and catchall(z.any())
  const smallLoose = z.looseObject({ a: z.string(), b: z.number().optional() });
  const anyCatch = z.object({ a: z.string() }).catchall(z.any());
  const emptyLoose = z.looseObject({});
  const wideShape: Record<string, z.ZodType> = {};
  const wideIn: Record<string, unknown> = {};
  for (let i = 0; i < 10; i++) {
    wideShape[`k${i}`] = z.number();
    wideIn[`k${i}`] = i;
  }
  const wideLoose = z.looseObject(wideShape);

  const protoInput = JSON.parse('{"a":"ok","x":1,"__proto__":{"polluted":true}}');
  for (const s of [smallLoose, anyCatch]) {
    const rJit = s.parse(protoInput);
    const rNoJit = s.parse(protoInput, { jitless: true });
    expect(rJit).toEqual(rNoJit);
    expect(Object.getPrototypeOf(rJit)).toBe(Object.prototype);
    expect((rJit as any).polluted).toBeUndefined();
    expect(z.encode(s, { a: "ok", extra: 42 } as any)).toEqual({ a: "ok", extra: 42 });
  }
  const emptyRes = emptyLoose.parse(JSON.parse('{"x":1,"__proto__":{"polluted":true}}'));
  expect(emptyRes).toEqual({ x: 1 });
  expect(Object.getPrototypeOf(emptyRes)).toBe(Object.prototype);

  const wideProto = Object.assign(JSON.parse('{"extra1":"e1","__proto__":{"bad":1}}'), wideIn);
  expect(wideLoose.parse(wideProto)).toEqual(wideLoose.parse(wideProto, { jitless: true }));
  expect(Object.getPrototypeOf(wideLoose.parse(wideProto))).toBe(Object.prototype);

  // declared symbol key + extra string keys
  const sym = Symbol("s");
  const symLoose = z.looseObject({ [sym]: z.number(), a: z.string() });
  const symRes = symLoose.parse({ [sym]: 7, a: "hi", extra: true });
  expect(symRes).toEqual({ [sym]: 7, a: "hi", extra: true });

  // abortEarly with failing shape skips extra-key copy cleanly (falls back to handleCatchall)
  const abortRes = smallLoose._zod.parse({ value: { a: 123, extra: "skip-me" }, issues: [] }, {
    async: false,
    abortEarly: true,
  } as any) as any;
  expect(abortRes.issues.length).toBeGreaterThan(0);
  expect("extra" in abortRes.value).toBe(false);

  // mutating catchall._zod.run after JIT compile bypasses both <=8 inline and >8 copyLooseExtra fastpaths
  for (const s of [z.looseObject({ a: z.string() }), z.looseObject(wideShape)]) {
    const input = s === wideLoose ? wideIn : Object.keys(s.shape).length > 1 ? { ...wideIn, x: 2 } : { a: "1", x: 2 };
    expect((s._zod.parse({ value: input, issues: [] }, { async: false }) as any).value).toEqual(input);
    let hits = 0;
    const origCatchRun = s._zod.def.catchall!._zod.run;
    s._zod.def.catchall!._zod.run = (p, c) => {
      hits++;
      return origCatchRun(p, c);
    };
    expect((s._zod.parse({ value: input, issues: [] }, { async: false }) as any).value).toEqual(input);
    expect(hits).toBe(1);
  }

  // checked catchall(z.unknown().refine(...)) still invokes checks
  let checkedExtra = 0;
  const refLoose = z.object({ a: z.string() }).catchall(
    z.unknown().refine((v) => {
      checkedExtra++;
      return v !== "bad";
    })
  );
  expect(refLoose.parse({ a: "ok", x: "good" })).toEqual({ a: "ok", x: "good" });
  expect(checkedExtra).toBe(1);
  expect(refLoose.safeParse({ a: "ok", x: "bad" }).success).toBe(false);
  expect(checkedExtra).toBeGreaterThanOrEqual(2);
});

test("JIT direct fastpass dispatch and fallback semantics", async () => {
  // symmetric direct fastpass: non-object, undefined ctx, jitless, and backward encode after compile
  const sym = z.object({ a: z.string(), b: z.number() });
  const beforeParse = sym._zod.parse;
  expect((sym._zod.parse({ value: { a: "x", b: 1 }, issues: [] }, { async: false }) as any).value).toEqual({
    a: "x",
    b: 1,
  });
  expect(sym._zod.parse).not.toBe(beforeParse);
  expect(sym.parse({ a: "y", b: 2 })).toEqual({ a: "y", b: 2 });
  for (const bad of [null, undefined, 123, [], "x"]) {
    expect((sym._zod.parse({ value: bad, issues: [] }, { async: false }) as any).issues.length).toBeGreaterThan(0);
    expect(sym.safeParse(bad).success).toBe(false);
    expect(sym.safeParse(bad, { jitless: true }).success).toBe(false);
  }
  expect((sym._zod.parse({ value: null, issues: [] }, undefined as any) as any).issues.length).toBeGreaterThan(0);
  expect(sym.parse({ a: "z", b: 3 }, { jitless: true })).toEqual({ a: "z", b: 3 });
  expect(z.encode(sym, { a: "e", b: 4 })).toEqual({ a: "e", b: 4 });

  // asymmetric direct fastpass: forward-first and backward-first parity with jitless
  const strToNum = z.codec(z.string(), z.number(), {
    decode: (s) => Number(s),
    encode: (n) => String(n),
  });
  const mkAsym = () => z.object({ a: strToNum, b: z.number().default(7) });
  const fwdFirst = mkAsym();
  expect(fwdFirst.parse({ a: "5" })).toEqual({ a: 5, b: 7 });
  expect(z.encode(fwdFirst, { a: 5, b: 7 })).toEqual({ a: "5", b: 7 });
  expect(z.encode(fwdFirst, { a: 9, b: 2 })).toEqual({ a: "9", b: 2 });
  expect(fwdFirst.safeParse(null).success).toBe(false);
  expect(fwdFirst.parse({ a: "8" }, { jitless: true })).toEqual({ a: 8, b: 7 });

  const backFirst = mkAsym();
  expect(z.encode(backFirst, { a: 3, b: 4 })).toEqual({ a: "3", b: 4 });
  expect(z.encode(backFirst, { a: 6, b: 8 })).toEqual({ a: "6", b: 8 });
  expect(backFirst.parse({ a: "10" })).toEqual({ a: 10, b: 7 });
  expect(backFirst.safeParse([]).success).toBe(false);

  // checked child object inside parent (unwarmed 4-check child promotes pk0 without falling off fastpath; monkey-patch still falls back)
  for (const prewarm of [false, true]) {
    let calls = 0;
    const child = z
      .object({ n: z.number() })
      .refine((v) => {
        calls++;
        return v.n > 0;
      })
      .refine((v) => v.n < 100)
      .refine((v) => v.n !== 13)
      .refine((v) => v.n !== 17);
    if (prewarm) expect(child.parse({ n: 1 })).toEqual({ n: 1 });
    const parent = z.object({ c: child });
    expect((parent._zod.parse({ value: { c: { n: 2 } }, issues: [] }, { async: false }) as any).value).toEqual({
      c: { n: 2 },
    });
    expect((parent._zod.parse({ value: { c: { n: 3 } }, issues: [] }, { async: false }) as any).value).toEqual({
      c: { n: 3 },
    });
    expect(parent.safeParse({ c: { n: 0 } }).success).toBe(false);
    expect(parent.safeParse({ c: null }).success).toBe(false);
    expect(calls).toBeGreaterThanOrEqual(prewarm ? 4 : 3);
    // post-promotion monkey-patch on child._zod.parse must still fall back to child._zod.run
    let patched = 0;
    const prevChildParse = child._zod.parse;
    child._zod.parse = (p, c) => {
      patched++;
      return prevChildParse(p, c);
    };
    expect((parent._zod.parse({ value: { c: { n: 4 } }, issues: [] }, { async: false }) as any).value).toEqual({
      c: { n: 4 },
    });
    if (!z.core.globalConfig.postProcessor) expect(patched).toBe(1);
  }

  // JIT unrolled check preserves `this === check._zod` receiver (matching baseline runChecks)
  let jitCheckThis: unknown;
  const jitCustomCheck = new z.core.$ZodCheck({ check: "custom" });
  jitCustomCheck._zod.check = function (p) {
    jitCheckThis = this;
    if (p.value === "bad") p.issues.push({ code: "custom", input: p.value, inst: jitCustomCheck });
  };
  const jitThisObj = z.object({ s: z.string().check(jitCustomCheck) });
  expect((jitThisObj._zod.parse({ value: { s: "ok" }, issues: [] }, { async: false }) as any).value).toEqual({
    s: "ok",
  });
  if (!z.core.globalConfig.postProcessor) expect(jitCheckThis).toBe(jitCustomCheck._zod);

  // non-recursive lazy unwraps on call #2 without breaking non-object rejection; cyclic stays memoized
  const nonRec = z.object({ x: z.lazy(() => z.string()) });
  expect(nonRec.parse({ x: "a" })).toEqual({ x: "a" });
  expect(nonRec.parse({ x: "b" })).toEqual({ x: "b" });
  expect(nonRec.safeParse(null).success).toBe(false);

  interface Node {
    v: string;
    next?: Node | undefined;
  }
  const Rec: z.ZodType<Node> = z.object({ v: z.string(), next: z.lazy(() => Rec).optional() });
  const cyc: any = { v: "loop" };
  cyc.next = cyc;
  const parsedCyc = Rec.parse(cyc);
  expect(parsedCyc.v).toBe("loop");
  expect(parsedCyc.next).toBe(parsedCyc);
  expect(Rec.safeParse(null).success).toBe(false);

  // async and symbol-key parity with jitless after direct fastpass install
  const kSym = Symbol("d");
  const litDef = z.object({
    req: z.string().min(1),
    def: z.number().min(0).default(10),
    [kSym]: z.boolean().default(true),
  });
  for (const inp of [{ req: "a" }, { req: "a", def: 3, [kSym]: false }]) {
    expect(litDef.parse(inp)).toEqual(litDef.parse(inp, { jitless: true }));
  }
  const asyncDef = z.object({
    def: z.number().default(5),
    slow: z.string().refine(async (s) => s.length > 0),
  });
  expect(await asyncDef.parseAsync({ slow: "a" })).toEqual(await asyncDef.parseAsync({ slow: "a" }, { jitless: true }));
  expect((await asyncDef.safeParseAsync({ def: "bad", slow: "a" })).success).toBe(false);
});
