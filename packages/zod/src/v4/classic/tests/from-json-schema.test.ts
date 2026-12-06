import { expect, test } from "vitest";
import { fromJSONSchema } from "../from-json-schema.js";
import * as z from "../index.js";

test("basic string schema", () => {
  const schema = fromJSONSchema({ type: "string" });
  expect(schema.parse("hello")).toBe("hello");
  expect(() => schema.parse(123)).toThrow();
});

test("string with constraints", () => {
  const schema = fromJSONSchema({
    type: "string",
    minLength: 3,
    maxLength: 10,
    pattern: "^[a-z]+$",
  });
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse("helloworld")).toBe("helloworld"); // exactly 10 chars - valid
  expect(() => schema.parse("hi")).toThrow(); // too short
  expect(() => schema.parse("helloworld1")).toThrow(); // too long (11 chars)
  expect(() => schema.parse("Hello")).toThrow(); // pattern mismatch
});

test("pattern is not implicitly anchored", () => {
  // JSON Schema patterns match anywhere in the string, not just the full string
  const schema = fromJSONSchema({
    type: "string",
    pattern: "foo",
  });
  expect(schema.parse("foo")).toBe("foo");
  expect(schema.parse("foobar")).toBe("foobar"); // matches at start
  expect(schema.parse("barfoo")).toBe("barfoo"); // matches at end
  expect(schema.parse("barfoobar")).toBe("barfoobar"); // matches in middle
  expect(() => schema.parse("bar")).toThrow(); // no match
});

test("number schema", () => {
  const schema = fromJSONSchema({ type: "number" });
  expect(schema.parse(42)).toBe(42);
  expect(() => schema.parse("42")).toThrow();
});

test("number with constraints", () => {
  const schema = fromJSONSchema({
    type: "number",
    minimum: 0,
    maximum: 100,
    multipleOf: 5,
  });
  expect(schema.parse(50)).toBe(50);
  expect(() => schema.parse(-1)).toThrow();
  expect(() => schema.parse(101)).toThrow();
  expect(() => schema.parse(47)).toThrow(); // not multiple of 5
});

test("draft-04 boolean exclusive bounds do not emit a redundant inclusive bound", () => {
  const schema = fromJSONSchema({
    type: "number",
    minimum: 5,
    maximum: 10,
    exclusiveMinimum: true,
    exclusiveMaximum: true,
  });
  // exclusive on both ends: boundaries rejected, interior accepted
  expect(() => schema.parse(5)).toThrow();
  expect(() => schema.parse(10)).toThrow();
  expect(schema.parse(7)).toBe(7);
  // the dominated inclusive bound would otherwise report a second, weaker issue alongside the exclusive one
  expect(schema.safeParse(4).error!.issues).toHaveLength(1);
  expect(schema.safeParse(11).error!.issues).toHaveLength(1);
  // the inclusive .min()/.max() must be skipped so only the exclusive checks remain
  const checks = (schema as any)._zod.def.checks.map((c: any) => [
    c._zod.def.check,
    c._zod.def.value,
    c._zod.def.inclusive,
  ]);
  expect(checks).toEqual([
    ["greater_than", 5, false],
    ["less_than", 10, false],
  ]);
});

test("integer schema", () => {
  const schema = fromJSONSchema({ type: "integer" });
  expect(schema.parse(42)).toBe(42);
  expect(() => schema.parse(42.5)).toThrow();
});

test("boolean schema", () => {
  const schema = fromJSONSchema({ type: "boolean" });
  expect(schema.parse(true)).toBe(true);
  expect(schema.parse(false)).toBe(false);
  expect(() => schema.parse("true")).toThrow();
});

test("null schema", () => {
  const schema = fromJSONSchema({ type: "null" });
  expect(schema.parse(null)).toBe(null);
  expect(() => schema.parse(undefined)).toThrow();
});

test("object schema", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: {
      name: { type: "string" },
      age: { type: "number" },
    },
    required: ["name"],
  });
  expect(schema.parse({ name: "John", age: 30 })).toEqual({ name: "John", age: 30 });
  expect(schema.parse({ name: "John" })).toEqual({ name: "John" });
  expect(() => schema.parse({ age: 30 })).toThrow(); // missing required
});

test("object with additionalProperties false", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: {
      name: { type: "string" },
    },
    additionalProperties: false,
  });
  expect(schema.parse({ name: "John" })).toEqual({ name: "John" });
  expect(() => schema.parse({ name: "John", extra: "field" })).toThrow();
});

test("array schema", () => {
  const schema = fromJSONSchema({
    type: "array",
    items: { type: "string" },
  });
  expect(schema.parse(["a", "b", "c"])).toEqual(["a", "b", "c"]);
  expect(() => schema.parse([1, 2, 3])).toThrow();
});

test("array with constraints", () => {
  const schema = fromJSONSchema({
    type: "array",
    items: { type: "number" },
    minItems: 2,
    maxItems: 4,
  });
  expect(schema.parse([1, 2])).toEqual([1, 2]);
  expect(schema.parse([1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
  expect(() => schema.parse([1])).toThrow();
  expect(() => schema.parse([1, 2, 3, 4, 5])).toThrow();
});

test("tuple with prefixItems (draft-2020-12)", () => {
  const schema = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }, { type: "number" }],
  });
  expect(schema.parse([])).toEqual([]);
  expect(schema.parse(["hello"])).toEqual(["hello"]);
  expect(schema.parse(["hello", 42])).toEqual(["hello", 42]);
  // no `items`, so the tail is unconstrained
  expect(schema.parse(["hello", 42, "extra"])).toEqual(["hello", 42, "extra"]);
  expect(() => schema.parse([1])).toThrow();
  expect(() => schema.parse(["hello", "world"])).toThrow();
});

test("tuple with prefixItems and minItems (draft-2020-12)", () => {
  const partialItems = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }, { type: "number" }],
    minItems: 1,
  });
  expect(() => partialItems.parse([])).toThrow();
  expect(partialItems.parse(["hello"])).toEqual(["hello"]);

  const allRequired = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }, { type: "number" }],
    minItems: 2,
  });
  expect(() => allRequired.parse(["hello"])).toThrow();
  expect(allRequired.parse(["hello", 42])).toEqual(["hello", 42]);
});

test("tuple with prefixItems allows extra items by default (draft-2020-12)", () => {
  const schema = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }],
  });
  expect(schema.parse(["hello", 42, true])).toEqual(["hello", 42, true]);
});

test("tuple with prefixItems respects items schema (draft-2020-12)", () => {
  const schema = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }],
    items: { type: "number" },
  });
  expect(schema.parse(["hello", 1, 2])).toEqual(["hello", 1, 2]);
  expect(() => schema.parse(["hello", 1, "extra"])).toThrow();
});

test("tuple with prefixItems and items true allows extra items (draft-2020-12)", () => {
  const schema = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }, { type: "number" }],
    items: true,
  });
  expect(schema.parse(["hello", 42, "extra", true])).toEqual(["hello", 42, "extra", true]);
});

test("tuple with prefixItems and items false rejects extra items (draft-2020-12)", () => {
  const schema = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }],
    items: false,
  });
  expect(schema.parse(["hello"])).toEqual(["hello"]);
  expect(() => schema.parse(["hello", 42])).toThrow();
});

test("tuple with items array (draft-7)", () => {
  const schema = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }, { type: "number" }],
    additionalItems: false,
  });
  expect(schema.parse([])).toEqual([]);
  expect(schema.parse(["hello"])).toEqual(["hello"]);
  expect(schema.parse(["hello", 42])).toEqual(["hello", 42]);
  expect(() => schema.parse([1])).toThrow();
  expect(() => schema.parse(["hello", "world"])).toThrow();
  expect(() => schema.parse(["hello", 42, "extra"])).toThrow();
});

test("tuple with items array and minItems (draft-7)", () => {
  const partialItems = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }, { type: "number" }],
    additionalItems: false,
    minItems: 1,
  });
  expect(() => partialItems.parse([])).toThrow();
  expect(partialItems.parse(["hello"])).toEqual(["hello"]);

  const allRequired = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }, { type: "number" }],
    additionalItems: false,
    minItems: 2,
  });
  expect(() => allRequired.parse(["hello"])).toThrow();
  expect(allRequired.parse(["hello", 42])).toEqual(["hello", 42]);
});

test("tuple with items array allows extra items by default (draft-7)", () => {
  const schema = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }],
  });
  expect(schema.parse(["hello", 42, true])).toEqual(["hello", 42, true]);
});

test("tuple with items array and additionalItems true allows extra items (draft-7)", () => {
  const schema = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }, { type: "number" }],
    additionalItems: true,
  });
  expect(schema.parse(["hello", 42, "extra", true])).toEqual(["hello", 42, "extra", true]);
});

test("tuple with items array respects additionalItems schema (draft-7)", () => {
  const schema = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }],
    additionalItems: { type: "number" },
  });
  expect(schema.parse(["hello", 1, 2])).toEqual(["hello", 1, 2]);
  expect(() => schema.parse(["hello", 1, "extra"])).toThrow();
});

test("enum schema", () => {
  const schema = fromJSONSchema({
    enum: ["red", "green", "blue"],
  });
  expect(schema.parse("red")).toBe("red");
  expect(() => schema.parse("yellow")).toThrow();
});

test("const schema", () => {
  const schema = fromJSONSchema({
    const: "hello",
  });
  expect(schema.parse("hello")).toBe("hello");
  expect(() => schema.parse("world")).toThrow();
});

test("anyOf schema", () => {
  const schema = fromJSONSchema({
    anyOf: [{ type: "string" }, { type: "number" }],
  });
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse(42)).toBe(42);
  expect(() => schema.parse(true)).toThrow();
});

test("allOf schema", () => {
  const schema = fromJSONSchema({
    allOf: [
      { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
      { type: "object", properties: { age: { type: "number" } }, required: ["age"] },
    ],
  });
  const result = schema.parse({ name: "John", age: 30 }) as { name: string; age: number };
  expect(result.name).toBe("John");
  expect(result.age).toBe(30);
});

test("allOf with empty array", () => {
  // Empty allOf without explicit type returns any
  const schema1 = fromJSONSchema({
    allOf: [],
  });
  expect(schema1.parse("hello")).toBe("hello");
  expect(schema1.parse(123)).toBe(123);
  expect(schema1.parse({})).toEqual({});

  // Empty allOf with explicit type returns base schema
  const schema2 = fromJSONSchema({
    type: "string",
    allOf: [],
  });
  expect(schema2.parse("hello")).toBe("hello");
  expect(() => schema2.parse(123)).toThrow();
});

test("oneOf schema (exclusive union)", () => {
  const schema = fromJSONSchema({
    oneOf: [{ type: "string" }, { type: "number" }],
  });
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse(42)).toBe(42);
  expect(() => schema.parse(true)).toThrow();
});

test("type with anyOf creates intersection", () => {
  // type: string AND (type:string,minLength:5 OR type:string,pattern:^a)
  const schema = fromJSONSchema({
    type: "string",
    anyOf: [
      { type: "string", minLength: 5 },
      { type: "string", pattern: "^a" },
    ],
  });
  // Should pass: string AND (minLength:5 OR pattern:^a) - matches minLength
  expect(schema.parse("hello")).toBe("hello");
  // Should pass: string AND (minLength:5 OR pattern:^a) - matches pattern
  expect(schema.parse("abc")).toBe("abc");
  // Should fail: string but neither minLength nor pattern match
  expect(() => schema.parse("hi")).toThrow();
  // Should fail: not a string
  expect(() => schema.parse(123)).toThrow();
});

test("type with oneOf creates intersection", () => {
  // type: string AND (exactly one of: type:string,minLength:5 OR type:string,pattern:^a)
  const schema = fromJSONSchema({
    type: "string",
    oneOf: [
      { type: "string", minLength: 5 },
      { type: "string", pattern: "^a" },
    ],
  });
  // Should pass: string AND minLength:5 (exactly one match - "hello" length 5 >= 5, doesn't start with 'a')
  expect(schema.parse("hello")).toBe("hello");
  // Should pass: string AND pattern:^a (exactly one match - "abc" starts with 'a', length 3 < 5)
  expect(schema.parse("abc")).toBe("abc");
  // Should fail: string but neither match
  expect(() => schema.parse("hi")).toThrow();
  // Should fail: not a string
  expect(() => schema.parse(123)).toThrow();
  // Should fail: matches both (length >= 5 AND starts with 'a') - exclusive union fails
  expect(() => schema.parse("apple")).toThrow();
});

test("unevaluatedItems throws error", () => {
  expect(() => {
    fromJSONSchema({
      type: "array",
      unevaluatedItems: false,
    });
  }).toThrow("unevaluatedItems is not supported");
});

test("unevaluatedProperties throws error", () => {
  expect(() => {
    fromJSONSchema({
      type: "object",
      unevaluatedProperties: false,
    });
  }).toThrow("unevaluatedProperties is not supported");
});

test("if/then/else throws error", () => {
  expect(() => {
    fromJSONSchema({
      if: { type: "string" },
      then: { type: "number" },
    });
  }).toThrow("Conditional schemas");
});

test("external $ref throws error", () => {
  expect(() => {
    fromJSONSchema({
      $ref: "https://example.com/schema#/definitions/User",
    });
  }).toThrow("External $ref is not supported");
});

test("local $ref resolution", () => {
  const schema = fromJSONSchema({
    $defs: {
      User: {
        type: "object",
        properties: {
          name: { type: "string" },
        },
        required: ["name"],
      },
    },
    $ref: "#/$defs/User",
  });
  expect(schema.parse({ name: "John" })).toEqual({ name: "John" });
  expect(() => schema.parse({})).toThrow();
});

test("local $ref resolution walks the whole JSON Pointer", () => {
  const defs: Record<string, any> = {
    Envelope: {
      type: "object",
      properties: { payload: { type: "object", properties: { ok: { const: true } }, required: ["ok"] } },
    },
    Never: false,
  };
  for (const [$schema, key] of [
    ["https://json-schema.org/draft/2020-12/schema", "$defs"],
    ["http://json-schema.org/draft-07/schema#", "definitions"],
  ] as const) {
    const nested = fromJSONSchema({ $schema, [key]: defs, $ref: `#/${key}/Envelope/properties/payload` });
    expect(nested.safeParse({ ok: true }).success).toBe(true);
    expect(nested.safeParse({ ok: false }).success).toBe(false);
    expect(nested.safeParse({}).success).toBe(false);

    // a reference to a false schema rejects everything rather than reading as missing
    const never = fromJSONSchema({
      $schema,
      [key]: defs,
      type: "object",
      properties: { a: { $ref: `#/${key}/Never` } },
    });
    expect(never.safeParse({}).success).toBe(true);
    expect(never.safeParse({ a: 1 }).success).toBe(false);
  }

  expect(
    fromJSONSchema({ type: "object", properties: { a: { type: "string" }, b: { $ref: "#/properties/a" } } }).safeParse({
      b: 1,
    }).success
  ).toBe(false);

  // a missing segment, an inherited name, a non-schema target and an anchor all stay unresolved
  for (const $ref of [
    "#/$defs/Envelope/properties/missing",
    "#/$defs/constructor",
    "#/$defs/Envelope/type",
    "#Envelope",
  ]) {
    expect(() => fromJSONSchema({ $defs: defs, $ref })).toThrow("Reference not found");
  }
});

test("local $ref resolution unescapes JSON Pointer tokens", () => {
  // `~1` must be decoded before `~0`, so the id "a~1b" survives as itself and not as "a/b".
  for (const id of ["Shared/User", "My~Model", "a~b/c", "a~1b"]) {
    const inner = z.object({ name: z.string() }).meta({ id });
    const schema = fromJSONSchema(z.toJSONSchema(z.object({ inner })));
    expect(schema.parse({ inner: { name: "John" } })).toEqual({ inner: { name: "John" } });
  }
});

test("circular $ref with lazy", () => {
  const schema = fromJSONSchema({
    $defs: {
      Node: {
        type: "object",
        properties: {
          value: { type: "string" },
          children: {
            type: "array",
            items: { $ref: "#/$defs/Node" },
          },
        },
      },
    },
    $ref: "#/$defs/Node",
  });
  type Node = { value: string; children: Node[] };
  const result = schema.parse({
    value: "root",
    children: [{ value: "child", children: [] }],
  }) as Node;
  expect(result.value).toBe("root");
  expect(result.children[0]?.value).toBe("child");
});

test("patternProperties", () => {
  const schema = fromJSONSchema({
    type: "object",
    patternProperties: {
      "^S_": { type: "string" },
    },
  });
  const result = schema.parse({ S_name: "John", S_age: "30" }) as Record<string, string>;
  expect(result.S_name).toBe("John");
  expect(result.S_age).toBe("30");
});

test("propertyNames with enum does not require keys", () => {
  const schema = fromJSONSchema({
    type: "object",
    propertyNames: { enum: ["a", "b"] },
    additionalProperties: { type: "string" },
  });
  expect(schema.parse({ a: "x" })).toEqual({ a: "x" });
  expect(schema.parse({ b: "y" })).toEqual({ b: "y" });
  expect(schema.parse({})).toEqual({});
  expect(() => schema.parse({ c: "z" })).toThrow();
});

test("propertyNames with enum alongside properties", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: { a: { type: "string" } },
    propertyNames: { enum: ["a", "b"] },
    additionalProperties: { type: "string" },
  });
  expect(schema.parse({ a: "x" })).toEqual({ a: "x" });
  expect(schema.parse({})).toEqual({});
  expect(() => schema.parse({ c: "z" })).toThrow();
  expect(() => schema.parse({ a: "x", c: "z" })).toThrow();
});

test("propertyNames with enum still honors required", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: { a: { type: "string" }, b: { type: "string" } },
    required: ["a"],
    propertyNames: { enum: ["a", "b"] },
    additionalProperties: { type: "string" },
  });
  expect(schema.parse({ a: "x" })).toEqual({ a: "x" });
  expect(schema.parse({ a: "x", b: "y" })).toEqual({ a: "x", b: "y" });
  expect(() => schema.parse({})).toThrow();
  expect(() => schema.parse({ b: "y" })).toThrow();
});

test("propertyNames does not apply additionalProperties to declared properties", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: { a: { type: "number" } },
    propertyNames: { enum: ["a", "b"] },
    additionalProperties: { type: "string" },
  });
  expect(schema.parse({ a: 1 })).toEqual({ a: 1 });
  expect(schema.parse({ a: 1, b: "x" })).toEqual({ a: 1, b: "x" });
  expect(() => schema.parse({ b: 1 })).toThrow();
});

test("propertyNames alongside additionalProperties: false", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: { a: { type: "string" } },
    propertyNames: { enum: ["a", "b"] },
    additionalProperties: false,
  });
  expect(schema.parse({ a: "x" })).toEqual({ a: "x" });
  expect(() => schema.parse({ a: "x", b: "y" })).toThrow();
  expect(() => schema.parse({ c: "z" })).toThrow();
});

test("propertyNames alongside patternProperties", () => {
  const schema = fromJSONSchema({
    type: "object",
    patternProperties: { "^S_": { type: "string" } },
    propertyNames: { type: "string", pattern: "^S_" },
  });
  expect(schema.parse({ S_a: "x" })).toEqual({ S_a: "x" });
  expect(() => schema.parse({ S_a: 1 })).toThrow();
  expect(() => schema.parse({ other: "x" })).toThrow();
});

test("propertyNames rejects keys the object parse would drop or synthesize", () => {
  const schema = fromJSONSchema({ type: "object", propertyNames: { enum: ["a"] } });
  // An object parse strips `__proto__`, so the guard has to see the raw input.
  expect(() => schema.parse(JSON.parse('{"__proto__":1}'))).toThrow();

  // A property `default` adds a key that was never in the instance.
  const withDefault = fromJSONSchema({
    type: "object",
    properties: { AB: { type: "string", default: "x" } },
    propertyNames: { type: "string", pattern: "^[a-z]+$" },
  });
  expect(withDefault.parse({})).toEqual({ AB: "x" });
});

test("propertyNames subschema without a type still constrains keys", () => {
  const schema = fromJSONSchema({
    type: "object",
    propertyNames: { pattern: "^[A-Za-z_][A-Za-z0-9_]*$" },
  });
  expect(schema.parse({ valid_key: "x" })).toEqual({ valid_key: "x" });
  expect(() => schema.parse({ "001 invalid": "x" })).toThrow();
});

test("boolean propertyNames", () => {
  expect(() => fromJSONSchema({ type: "object", propertyNames: false }).parse({ a: 1 })).toThrow();
  expect(fromJSONSchema({ type: "object", propertyNames: false }).parse({})).toEqual({});
  expect(fromJSONSchema({ type: "object", propertyNames: true }).parse({ anything: 1 })).toEqual({ anything: 1 });
});

test("propertyNames metadata is not attached where it is inert", () => {
  // Not an object: nothing enforces it, so it must not be advertised either.
  expect(z.toJSONSchema(fromJSONSchema({ type: "string", propertyNames: { enum: ["a"] } }))).not.toHaveProperty(
    "propertyNames"
  );

  // A $ref target is shared by every reference to it; metadata must not leak onto it.
  const shared = z.toJSONSchema(
    fromJSONSchema({
      $defs: { N: { type: "object", properties: { v: { type: "string" } } } },
      type: "object",
      properties: { a: { $ref: "#/$defs/N", propertyNames: { enum: ["v"] } }, b: { $ref: "#/$defs/N" } },
    })
  ) as any;
  expect(shared.properties.b).not.toHaveProperty("propertyNames");
});

test("propertyNames survives a toJSONSchema round trip", () => {
  const roundTripped = z.toJSONSchema(
    fromJSONSchema({
      type: "object",
      propertyNames: { enum: ["a", "b"] },
      additionalProperties: { type: "string" },
    })
  ) as Record<string, unknown>;
  expect(roundTripped.propertyNames).toEqual({ enum: ["a", "b"] });
  expect(roundTripped.required).toBeUndefined();

  // The key guard is a pipe; neither side may swallow the object it wraps.
  for (const io of ["input", "output"] as const) {
    const out = z.toJSONSchema(
      fromJSONSchema({
        type: "object",
        properties: { a: { type: "string" } },
        propertyNames: { enum: ["a", "b"] },
        additionalProperties: { type: "string" },
      }),
      { io }
    ) as Record<string, unknown>;
    expect(out.type).toBe("object");
    expect(out.properties).toEqual({ a: { type: "string" } });
    expect(out.propertyNames).toEqual({ enum: ["a", "b"] });
  }
});

test("patternProperties with regular properties", () => {
  // Note: When patternProperties is combined with properties, the intersection validates all keys against the pattern. This test uses a pattern that matches the regular property name as well.
  const schema = fromJSONSchema({
    type: "object",
    properties: {
      S_name: { type: "string" },
    },
    patternProperties: {
      "^S_": { type: "string" },
    },
    required: ["S_name"],
  });
  const result = schema.parse({ S_name: "John", S_extra: "value" }) as Record<string, string>;
  expect(result.S_name).toBe("John");
  expect(result.S_extra).toBe("value");
});

test("multiple patternProperties", () => {
  const schema = fromJSONSchema({
    type: "object",
    patternProperties: {
      "^S_": { type: "string" },
      "^N_": { type: "number" },
    },
  });
  const result = schema.parse({ S_name: "John", N_count: 123 }) as Record<string, string | number>;
  expect(result.S_name).toBe("John");
  expect(result.N_count).toBe(123);
  // Keys not matching any pattern should pass through
  const result2 = schema.parse({ S_name: "John", N_count: 123, other: "value" }) as Record<string, string | number>;
  expect(result2.other).toBe("value");
});

test("multiple overlapping patternProperties", () => {
  // If a key matches multiple patterns, value must satisfy all schemas
  const schema = fromJSONSchema({
    type: "object",
    patternProperties: {
      "^S_": { type: "string" },
      "^S_N": { type: "string", minLength: 3 },
    },
  });
  // S_name matches ^S_ but not ^S_N
  expect(schema.parse({ S_name: "John" })).toEqual({ S_name: "John" });
  // S_N matches both patterns - must satisfy both (string with minLength 3)
  expect(schema.parse({ S_N: "abc" })).toEqual({ S_N: "abc" });
  expect(() => schema.parse({ S_N: "ab" })).toThrow(); // too short for ^S_N pattern
});

test("patternProperties with additionalProperties false", () => {
  const schema = fromJSONSchema({
    type: "object",
    patternProperties: {
      "^S_": { type: "string" },
    },
    additionalProperties: false,
  });
  expect(schema.parse({ S_name: "ok" })).toEqual({ S_name: "ok" });
  expect(() => schema.parse({ X_A: false })).toThrow();
  expect(() => schema.parse({ S_name: 1 })).toThrow();
});

test("patternProperties and properties with additionalProperties false", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: {
      name: { type: "string" },
    },
    patternProperties: {
      "^S_": { type: "string" },
    },
    additionalProperties: false,
    required: ["name"],
  });
  expect(schema.parse({ name: "ok", S_count: "1" })).toEqual({ name: "ok", S_count: "1" });
  expect(() => schema.parse({ name: "ok", S_count: 1 })).toThrow();
  expect(() => schema.parse({ name: "ok", other: "value" })).toThrow();
});

test("multiple patternProperties with additionalProperties false", () => {
  const schema = fromJSONSchema({
    type: "object",
    patternProperties: {
      "^S_": { type: "string" },
      "^N_": { type: "number" },
    },
    additionalProperties: false,
  });
  expect(schema.parse({ S_a: "a", N_b: 1 })).toEqual({ S_a: "a", N_b: 1 });
  expect(() => schema.parse({ S_a: "a", N_b: 1, other: "value" })).toThrow();
});

test("default value", () => {
  const schema = fromJSONSchema({
    type: "string",
    default: "hello",
  });
  // Default is applied during parsing if value is missing/undefined. This depends on Zod's default behavior
  expect(schema.parse("world")).toBe("world");
});

test("description metadata", () => {
  const schema = fromJSONSchema({
    type: "string",
    description: "A string value",
  });
  expect(schema.parse("hello")).toBe("hello");
});

test("version detection - draft-2020-12", () => {
  const schema = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "array",
    prefixItems: [{ type: "string" }],
  });
  expect(schema.parse(["hello"])).toEqual(["hello"]);
});

test("version detection - draft-7", () => {
  const schema = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "array",
    items: [{ type: "string" }],
  });
  expect(schema.parse(["hello"])).toEqual(["hello"]);
});

test("version detection - draft-4", () => {
  const schema = fromJSONSchema({
    $schema: "http://json-schema.org/draft-04/schema#",
    type: "array",
    items: [{ type: "string" }],
  });
  expect(schema.parse(["hello"])).toEqual(["hello"]);
});

test("default version (draft-2020-12)", () => {
  const schema = fromJSONSchema({
    type: "array",
    prefixItems: [{ type: "string" }],
  });
  expect(schema.parse(["hello"])).toEqual(["hello"]);
});

test("string format - email", () => {
  const schema = fromJSONSchema({
    type: "string",
    format: "email",
  });
  expect(schema.parse("test@example.com")).toBe("test@example.com");
});

test("string format - uuid", () => {
  const schema = fromJSONSchema({
    type: "string",
    format: "uuid",
  });
  const uuid = "550e8400-e29b-41d4-a716-446655440000";
  expect(schema.parse(uuid)).toBe(uuid);
});

test("string format - date-time", () => {
  const schema = fromJSONSchema({
    type: "string",
    format: "date-time",
  });
  expect(schema.safeParse("2026-07-29T14:30:00Z").success).toBe(true);
  expect(schema.safeParse("2026-07-29T16:30:00+02:00").success).toBe(true);
  expect(schema.safeParse("2026-07-29T14:30:00").success).toBe(false);
  expect(schema.safeParse("2026-07-29T16:30:00+0200").success).toBe(false);

  const zuluOnly = fromJSONSchema({
    type: "string",
    format: "date-time",
    pattern: "Z$",
  });
  expect(zuluOnly.safeParse("2026-07-29T14:30:00Z").success).toBe(true);
  expect(zuluOnly.safeParse("2026-07-29T16:30:00+02:00").success).toBe(false);
  expect(zuluOnly.safeParse("garbageZ").success).toBe(false);

  const roundTripped = fromJSONSchema(z.toJSONSchema(z.iso.datetime({ offset: true })));
  expect(roundTripped.safeParse("2026-07-29T16:30:00+02:00").success).toBe(true);
});

test("string format - time", () => {
  const schema = fromJSONSchema({
    type: "string",
    format: "time",
  });
  // full-time, so seconds and an offset are both required
  expect(schema.safeParse("14:30:00Z").success).toBe(true);
  expect(schema.safeParse("16:30:00+02:00").success).toBe(true);
  expect(schema.safeParse("16:30:00.123-05:30").success).toBe(true);
  expect(schema.safeParse("14:30:00").success).toBe(false);
  expect(schema.safeParse("14:30Z").success).toBe(false);
  expect(schema.safeParse("16:30:00+0200").success).toBe(false);
  expect(schema.safeParse("16:30:00+24:00").success).toBe(false);
});

test("string format - hostname", () => {
  const schema = fromJSONSchema({
    type: "string",
    format: "hostname",
  });
  expect(schema.parse("example.com")).toBe("example.com");
  expect(() => schema.parse("not a hostname!")).toThrow();
});

test("exclusiveMinimum and exclusiveMaximum", () => {
  const schema = fromJSONSchema({
    type: "number",
    exclusiveMinimum: 0,
    exclusiveMaximum: 100,
  });
  expect(schema.parse(50)).toBe(50);
  expect(() => schema.parse(0)).toThrow();
  expect(() => schema.parse(100)).toThrow();
});

test("boolean schema (true/false)", () => {
  const trueSchema = fromJSONSchema(true);
  expect(trueSchema.parse("anything")).toBe("anything");

  const falseSchema = fromJSONSchema(false);
  expect(() => falseSchema.parse("anything")).toThrow();
});

test("empty object schema", () => {
  const schema = fromJSONSchema({
    type: "object",
  });
  expect(schema.parse({})).toEqual({});
  expect(schema.parse({ extra: "field" })).toEqual({ extra: "field" });
});

test("array without items", () => {
  const schema = fromJSONSchema({
    type: "array",
  });
  expect(schema.parse([1, "string", true])).toEqual([1, "string", true]);
});

test("mixed enum types", () => {
  const schema = fromJSONSchema({
    enum: ["string", 42, true, null],
  });
  expect(schema.parse("string")).toBe("string");
  expect(schema.parse(42)).toBe(42);
  expect(schema.parse(true)).toBe(true);
  expect(schema.parse(null)).toBe(null);
});

test("nullable in OpenAPI 3.0", () => {
  // General nullable case (not just enum: [null])
  const stringSchema = fromJSONSchema(
    {
      type: "string",
      nullable: true,
    },
    { defaultTarget: "openapi-3.0" }
  );
  expect(stringSchema.parse("hello")).toBe("hello");
  expect(stringSchema.parse(null)).toBe(null);
  expect(() => stringSchema.parse(123)).toThrow();

  const numberSchema = fromJSONSchema(
    {
      type: "number",
      nullable: true,
    },
    { defaultTarget: "openapi-3.0" }
  );
  expect(numberSchema.parse(42)).toBe(42);
  expect(numberSchema.parse(null)).toBe(null);
  expect(() => numberSchema.parse("string")).toThrow();

  const objectSchema = fromJSONSchema(
    {
      type: "object",
      properties: { name: { type: "string" } },
      nullable: true,
    },
    { defaultTarget: "openapi-3.0" }
  );
  expect(objectSchema.parse({ name: "John" })).toEqual({ name: "John" });
  expect(objectSchema.parse(null)).toBe(null);
});

// Metadata extraction tests

test("unrecognized keys stored in globalRegistry by default", () => {
  const schema = fromJSONSchema({
    type: "string",
    title: "My String",
    deprecated: true,
    examples: ["hello", "world"],
    "x-custom": "custom value",
  });

  const meta = z.globalRegistry.get(schema);
  expect(meta).toBeDefined();
  expect(meta?.title).toBe("My String");
  expect(meta?.deprecated).toBe(true);
  expect(meta?.examples).toEqual(["hello", "world"]);
  expect((meta as any)?.["x-custom"]).toBe("custom value");

  // Clean up
  z.globalRegistry.remove(schema);
});

test("unrecognized keys stored in custom registry", () => {
  const customRegistry = z.registry<{ title?: string; deprecated?: boolean }>();

  const schema = fromJSONSchema(
    {
      type: "number",
      title: "Age",
      deprecated: true,
    },
    { registry: customRegistry }
  );

  // Should be in custom registry
  const meta = customRegistry.get(schema);
  expect(meta).toBeDefined();
  expect(meta?.title).toBe("Age");
  expect(meta?.deprecated).toBe(true);

  // Should NOT be in globalRegistry
  expect(z.globalRegistry.get(schema)).toBeUndefined();
});

test("$id and id are captured as metadata", () => {
  const customRegistry = z.registry<{ $id?: string; id?: string }>();

  const schema1 = fromJSONSchema(
    {
      $id: "https://example.com/schemas/user",
      type: "object",
    },
    { registry: customRegistry }
  );
  expect(customRegistry.get(schema1)?.$id).toBe("https://example.com/schemas/user");

  const schema2 = fromJSONSchema(
    {
      id: "legacy-id",
      type: "string",
    },
    { registry: customRegistry }
  );
  expect(customRegistry.get(schema2)?.id).toBe("legacy-id");
});

test("x-* extension keys are captured as metadata", () => {
  const customRegistry = z.registry<Record<string, unknown>>();

  const schema = fromJSONSchema(
    {
      type: "string",
      "x-openapi-example": "example value",
      "x-internal": true,
      "x-tags": ["api", "public"],
    },
    { registry: customRegistry }
  );

  const meta = customRegistry.get(schema);
  expect(meta?.["x-openapi-example"]).toBe("example value");
  expect(meta?.["x-internal"]).toBe(true);
  expect(meta?.["x-tags"]).toEqual(["api", "public"]);
});

test("metadata on nested schemas", () => {
  const customRegistry = z.registry<Record<string, unknown>>();

  const parentSchema = fromJSONSchema(
    {
      type: "object",
      title: "User",
      properties: {
        name: {
          type: "string",
          title: "Name",
          "x-field-order": 1,
        },
        age: {
          type: "number",
          title: "Age",
          deprecated: true,
        },
      },
    },
    { registry: customRegistry }
  );

  // Verify parent schema has its metadata
  expect(customRegistry.get(parentSchema)?.title).toBe("User");

  // We can't easily access nested schemas directly, but we can verify the registry is being used correctly by checking a separate schema
  const simpleSchema = fromJSONSchema(
    {
      type: "string",
      title: "Simple",
    },
    { registry: customRegistry }
  );
  expect(customRegistry.get(simpleSchema)?.title).toBe("Simple");
});

test("no metadata added when no unrecognized keys", () => {
  const customRegistry = z.registry<Record<string, unknown>>();

  const schema = fromJSONSchema(
    {
      type: "string",
      minLength: 1,
      maxLength: 100,
      description: "A regular string",
    },
    { registry: customRegistry }
  );

  // description is handled via .describe(), so it shouldn't be in metadata. All other keys are recognized, so no metadata should be added
  expect(customRegistry.get(schema)).toBeUndefined();
});

test("writeOnly and examples are captured as metadata", () => {
  const customRegistry = z.registry<{ writeOnly?: boolean; examples?: unknown[] }>();

  const schema = fromJSONSchema(
    {
      type: "string",
      writeOnly: true,
      examples: ["password123", "secret"],
    },
    { registry: customRegistry }
  );

  const meta = customRegistry.get(schema);
  expect(meta?.writeOnly).toBe(true);
  expect(meta?.examples).toEqual(["password123", "secret"]);
});

test("$comment and $anchor are captured as metadata", () => {
  const customRegistry = z.registry<{ $comment?: string; $anchor?: string }>();

  const schema = fromJSONSchema(
    {
      type: "string",
      $comment: "This is a developer note",
      $anchor: "my-anchor",
    },
    { registry: customRegistry }
  );

  const meta = customRegistry.get(schema);
  expect(meta?.$comment).toBe("This is a developer note");
  expect(meta?.$anchor).toBe("my-anchor");
});

test("contentEncoding and contentMediaType are stored as metadata", () => {
  const customRegistry = z.registry<{ contentEncoding?: string; contentMediaType?: string }>();

  const schema = fromJSONSchema(
    {
      type: "string",
      contentEncoding: "base64",
      contentMediaType: "image/png",
    },
    { registry: customRegistry }
  );

  // Should just be a string schema
  expect(schema.parse("aGVsbG8gd29ybGQ=")).toBe("aGVsbG8gd29ybGQ=");

  // Content keywords should be in metadata
  const meta = customRegistry.get(schema);
  expect(meta?.contentEncoding).toBe("base64");
  expect(meta?.contentMediaType).toBe("image/png");
});

test("description on enum schema is applied", () => {
  const schema = fromJSONSchema({
    enum: ["red", "green", "blue"],
    description: "A color value",
  });
  expect(schema.description).toBe("A color value");
  expect(schema.parse("red")).toBe("red");
});

test("description on const schema is applied", () => {
  const schema = fromJSONSchema({
    const: "hello",
    description: "A greeting",
  });
  expect(schema.description).toBe("A greeting");
  expect(schema.parse("hello")).toBe("hello");
});

test("description on not: {} (never) schema is applied", () => {
  const schema = fromJSONSchema({
    not: {},
    description: "A never schema",
  });
  expect(schema.description).toBe("A never schema");
  expect(() => schema.parse("anything")).toThrow();
});

test("default on enum schema is applied", () => {
  const schema = fromJSONSchema({
    enum: ["red", "green", "blue"],
    default: "red",
  });
  expect(schema.parse(undefined)).toBe("red");
});

test("default on const schema is applied", () => {
  const schema = fromJSONSchema({
    const: "hello",
    default: "hello",
  });
  expect(schema.parse(undefined)).toBe("hello");
});

test("description and default on enum schema are both applied", () => {
  const schema = fromJSONSchema({
    enum: ["red", "green", "blue"],
    description: "A color value",
    default: "red",
  });
  expect(schema.description).toBe("A color value");
  expect(schema.parse(undefined)).toBe("red");
  expect(schema.parse("green")).toBe("green");
});

test("description on type-array schema is applied", () => {
  const schema = fromJSONSchema({
    type: ["string", "number"],
    description: "A string or number",
  } as any);
  expect(schema.description).toBe("A string or number");
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse(42)).toBe(42);
});

test("default on type-array schema is applied", () => {
  const schema = fromJSONSchema({
    type: ["string", "number"],
    default: "fallback",
  } as any);
  expect(schema.parse(undefined)).toBe("fallback");
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse(42)).toBe(42);
});

test("description on schema with anyOf is applied to the outer schema", () => {
  const schema = fromJSONSchema({
    description: "Either a string or a number",
    anyOf: [{ type: "string" }, { type: "number" }],
  });
  expect(schema.description).toBe("Either a string or a number");
  expect(schema.parse("hello")).toBe("hello");
  expect(schema.parse(42)).toBe(42);
});

test("default on schema with anyOf is applied to the outer schema", () => {
  const schema = fromJSONSchema({
    default: "fallback",
    anyOf: [{ type: "string" }, { type: "number" }],
  });
  expect(schema.parse(undefined)).toBe("fallback");
  expect(schema.parse(42)).toBe(42);
});

test("description and unrecognized metadata coexist on the same schema", () => {
  const customRegistry = z.registry<{ "x-custom"?: string; description?: string }>();
  const schema = fromJSONSchema(
    {
      type: "string",
      description: "A custom string",
      "x-custom": "value",
    },
    { registry: customRegistry }
  );
  expect(schema.description).toBe("A custom string");
  expect(customRegistry.get(schema)?.["x-custom"]).toBe("value");
});

test("circular input throws a clear error", () => {
  const person: any = {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
  };
  person.properties.bestFriend = person;
  expect(() => fromJSONSchema(person)).toThrow(/not valid JSON/);
});

test("getter-based input that synthesizes a cycle throws", () => {
  const root: any = { type: "object", properties: { name: { type: "string" } } };
  Object.defineProperty(root.properties, "self", {
    enumerable: true,
    get() {
      return root;
    },
  });
  expect(() => fromJSONSchema(root)).toThrow(/not valid JSON/);
});

test("BigInt in input throws", () => {
  const input: any = { type: "integer", minimum: 1n };
  expect(() => fromJSONSchema(input)).toThrow(/not valid JSON/);
});

test("class-instance input is normalized to a plain object", () => {
  class StringSchema {
    type = "string" as const;
    minLength = 2;
  }
  const schema = fromJSONSchema(new StringSchema() as any);
  expect(schema.parse("hi")).toBe("hi");
  expect(() => schema.parse("h")).toThrow();
});

test("getter-based properties are materialized", () => {
  const input: any = { type: "object", properties: {}, required: [] };
  Object.defineProperty(input.properties, "name", {
    enumerable: true,
    get() {
      return { type: "string" };
    },
  });
  const schema = fromJSONSchema(input);
  expect(schema.parse({ name: "Alice" })).toEqual({ name: "Alice" });
});

test("Date default is coerced to its JSON string form", () => {
  const date = new Date("2026-01-02T03:04:05.000Z");
  const schema = fromJSONSchema({ type: "string", default: date as any });
  expect(schema.parse(undefined)).toBe(date.toISOString());
});

// An object literal can't express an own "__proto__" key — `{ __proto__: x }` sets the literal's prototype instead. JSON.parse is both the realistic source of a JSON Schema and the only way to write these cases.
test("required __proto__ property is represented in the shape but stripped during parsing", () => {
  const schema = fromJSONSchema(
    JSON.parse(`{
      "type": "object",
      "properties": { "__proto__": { "type": "string", "const": "admin" }, "role": { "type": "string" } },
      "required": ["__proto__", "role"]
    }`)
  );

  expect(Object.prototype.hasOwnProperty.call((schema as z.ZodObject).shape, "__proto__")).toBe(true);
  expect(schema.parse({ role: "x" })).toEqual({ role: "x" });
  expect(schema.parse(JSON.parse(`{ "role": "x", "__proto__": "wrong" }`))).toEqual({ role: "x" });
  expect(schema.parse(JSON.parse(`{ "role": "x", "__proto__": "admin" }`))).toEqual({ role: "x" });
});

test("__proto__ annotation key reaches the registry", () => {
  const registry = z.registry<Record<string, unknown>>();
  const schema = fromJSONSchema(JSON.parse(`{ "type": "string", "__proto__": { "custom": 1 } }`), { registry });

  const meta = registry.get(schema)!;
  expect(Object.prototype.hasOwnProperty.call(meta, "__proto__")).toBe(true);
  expect(meta.__proto__).toEqual({ custom: 1 });
});

test("minProperties and maxProperties count the raw input", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: { a: { type: "string" } },
    minProperties: 1,
    maxProperties: 2,
  });
  expect(schema.safeParse({ a: "x" }).success).toBe(true);
  expect(schema.safeParse({}).error!.issues[0]).toMatchObject({ code: "too_small", origin: "object", minimum: 1 });
  expect(schema.safeParse({ a: "x", b: 1, c: 2 }).error!.issues[0]).toMatchObject({
    code: "too_big",
    origin: "object",
    maximum: 2,
  });
  // raw input: a defaulted property does not satisfy the minimum, and a dropped __proto__ still counts
  const defaulted = fromJSONSchema({
    type: "object",
    properties: { a: { type: "string", default: "x" } },
    minProperties: 1,
  });
  expect(defaulted.safeParse({}).success).toBe(false);
  const capped = fromJSONSchema({ type: "object", maxProperties: 1 });
  expect(capped.safeParse(JSON.parse('{"__proto__":1,"a":1}')).success).toBe(false);
  expect(z.toJSONSchema(schema)).toMatchObject({ minProperties: 1, maxProperties: 2 });
});

test("minProperties composes with propertyNames in one guard", () => {
  const schema = fromJSONSchema({ type: "object", propertyNames: { pattern: "^a" }, minProperties: 1 });
  expect(schema.safeParse({}).error!.issues[0]!.code).toBe("too_small");
  expect(schema.safeParse({ b: 1 }).error!.issues[0]!.code).toBe("invalid_key");
  expect(schema.safeParse({ a: 1 }).success).toBe(true);
});

test("uniqueItems rejects structural duplicates", () => {
  const schema = fromJSONSchema({ type: "array", uniqueItems: true });
  expect(
    schema.safeParse([
      { a: 1, b: 2 },
      { b: 2, a: 1 },
    ]).error!.issues[0]
  ).toMatchObject({
    code: "custom",
    path: [1],
  });
  expect(schema.safeParse([1, "1", true, 1]).success).toBe(false);
  expect(schema.safeParse([{ a: 1 }, { a: 2 }, [1], [2]]).success).toBe(true);
  expect(z.toJSONSchema(schema)).toMatchObject({ uniqueItems: true });
});

test("contains with minContains and maxContains", () => {
  const schema = fromJSONSchema({ type: "array", contains: { type: "integer" } });
  expect(schema.safeParse(["a"]).success).toBe(false);
  expect(schema.safeParse(["a", 1]).success).toBe(true);
  const bounded = fromJSONSchema({ type: "array", contains: { type: "integer" }, minContains: 2, maxContains: 3 });
  expect(bounded.safeParse([1, "a"]).success).toBe(false);
  expect(bounded.safeParse([1, 2, "a"]).success).toBe(true);
  expect(bounded.safeParse([1, 2, 3, 4]).success).toBe(false);
  // minContains: 0 accepts an array with no matches at all
  expect(fromJSONSchema({ type: "array", contains: { type: "integer" }, minContains: 0 }).safeParse([]).success).toBe(
    true
  );
  expect(z.toJSONSchema(bounded)).toMatchObject({ contains: { type: "integer" }, minContains: 2, maxContains: 3 });
});

test("uniqueItems and contains see the raw instance, not the parsed output", () => {
  const items = { type: "object", properties: { a: { type: "string", default: "x" } } } as const;
  // no instance item carries `a`; the default must not synthesize the match
  const contains = fromJSONSchema({
    type: "array",
    items,
    contains: { type: "object", properties: { a: { const: "x" } }, required: ["a"] },
  });
  expect(contains.safeParse([{}]).success).toBe(false);
  expect(contains.safeParse([{ a: "x" }]).success).toBe(true);
  // the instance items differ; the default must not collapse them into duplicates
  const unique = fromJSONSchema({ type: "array", items, uniqueItems: true });
  expect(unique.safeParse([{ a: "x" }, {}]).success).toBe(true);
  expect(unique.safeParse([{}, {}]).error!.issues[0]).toMatchObject({ code: "custom", path: [1] });
});

test("a guard keyword takes precedence over the length keywords", () => {
  const schema = fromJSONSchema({ type: "array", items: { type: "integer" }, minItems: 3, uniqueItems: true });
  // the guard runs on the input side of the pipe, so its issue aborts before minItems is reached
  expect(schema.safeParse([1, 1]).error!.issues.map((i) => i.code)).toEqual(["custom"]);
  expect(schema.safeParse([1, 2]).error!.issues.map((i) => i.code)).toEqual(["too_small"]);
});

test("a guard keyword drops default and examples from the input-mode document", () => {
  // the guard is a transform on the pipe's input side, and toJSONSchema strips annotations from a transforming schema in input mode
  const schema = fromJSONSchema({ type: "array", uniqueItems: true, default: [], examples: [[1]] });
  expect(z.toJSONSchema(schema, { io: "input" })).not.toHaveProperty("default");
  expect(z.toJSONSchema(schema, { io: "output" })).toMatchObject({ default: [], examples: [[1]] });
  // without a guard keyword both modes carry them
  const plain = fromJSONSchema({ type: "array", default: [], examples: [[1]] });
  expect(z.toJSONSchema(plain, { io: "input" })).toMatchObject({ default: [], examples: [[1]] });
});

test("uniqueItems equality follows JSON semantics", () => {
  const schema = fromJSONSchema({ type: "array", uniqueItems: true });
  expect(schema.safeParse([1, "1", true, null]).success).toBe(true);
  expect(schema.safeParse([{ a: undefined }, {}]).success).toBe(true);
  expect(
    schema.safeParse([
      [1, [2]],
      [1, [2]],
    ]).success
  ).toBe(false);
  expect(schema.safeParse([{ a: "b=c" }, { "a=b": "c" }]).success).toBe(true);
  // every duplicate is reported against the first element it matches
  expect(schema.safeParse([1, 1, 1]).error!.issues.map((i) => i.path[0])).toEqual([1, 2]);
  // a cycle cannot be compared, so it is never called a duplicate rather than hanging
  const cyclic: any = {};
  cyclic.self = cyclic;
  expect(schema.safeParse([cyclic, cyclic]).success).toBe(true);
});

test("a carried subschema that references $defs is dropped rather than emitted dangling", () => {
  const schema = fromJSONSchema({
    type: "array",
    contains: { $ref: "#/$defs/Hit" },
    $defs: { Hit: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  });
  // enforcement is unaffected; only the round trip gives the keyword up
  expect(schema.safeParse([{ id: "a" }]).success).toBe(true);
  expect(schema.safeParse([{}]).success).toBe(false);
  expect(JSON.stringify(z.toJSONSchema(schema))).not.toContain("$ref");
  expect(z.toJSONSchema(schema)).not.toHaveProperty("contains");
  // an inline subschema is self-contained, so it still round-trips
  const inline = fromJSONSchema({ type: "array", contains: { type: "integer" } });
  expect(z.toJSONSchema(inline)).toMatchObject({ contains: { type: "integer" } });
  // only schema positions are walked, so a `$ref` key in instance data or an unknown annotation still travels
  for (const annotation of [{ default: { $ref: "literal" } }, { "x-note": { $ref: "literal" } }]) {
    const annotated = fromJSONSchema({ type: "array", contains: { type: "integer", ...annotation } });
    expect(annotated.safeParse(["x"]).success).toBe(false);
    expect(z.toJSONSchema(annotated)).toMatchObject({ contains: { type: "integer" } });
  }
  // draft-7 `dependencies` is a schema map; its array form names properties and holds no reference
  const dependent = fromJSONSchema({
    type: "array",
    contains: { type: "object", dependencies: { a: { $ref: "#/definitions/Hit" } } },
    definitions: { Hit: { type: "object" } },
  });
  expect(z.toJSONSchema(dependent)).not.toHaveProperty("contains");
  const named = fromJSONSchema({
    type: "array",
    contains: { type: "object", dependencies: { a: ["b"] } },
  });
  expect(z.toJSONSchema(named)).toMatchObject({ contains: { dependencies: { a: ["b"] } } });
  // a reference nested in a schema position is still caught
  const nested = fromJSONSchema({
    type: "array",
    contains: { type: "array", items: { $ref: "#/$defs/Hit" } },
    $defs: { Hit: { type: "string" } },
  });
  expect(z.toJSONSchema(nested)).not.toHaveProperty("contains");
});

test("composition keywords preserve $ref, not, and earlier sibling compositions", () => {
  const refAllOf = fromJSONSchema({
    $defs: {
      Base: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    },
    $ref: "#/$defs/Base",
    allOf: [{ type: "object", properties: { name: { type: "string" } }, required: ["name"] }],
  });
  expect(refAllOf.parse({ id: "1", name: "a" })).toEqual({ id: "1", name: "a" });
  expect(refAllOf.safeParse({ name: "a" }).success).toBe(false);
  expect(refAllOf.safeParse({ id: "1" }).success).toBe(false);

  const anyAndAll = fromJSONSchema({
    anyOf: [
      { type: "object", properties: { a: { type: "string" } }, required: ["a"] },
      { type: "object", properties: { b: { type: "number" } }, required: ["b"] },
    ],
    allOf: [{ type: "object", properties: { c: { type: "boolean" } }, required: ["c"] }],
  });
  expect(anyAndAll.parse({ a: "x", c: true })).toEqual({ a: "x", c: true });
  expect(anyAndAll.safeParse({ c: true }).success).toBe(false);

  const anyAndEmptyAll = fromJSONSchema({
    anyOf: [{ type: "string" }, { type: "number" }],
    allOf: [],
  });
  expect(anyAndEmptyAll.safeParse("ok").success).toBe(true);
  expect(anyAndEmptyAll.safeParse(true).success).toBe(false);

  const anyAndOne = fromJSONSchema({
    anyOf: [{ type: "string" }, { type: "number" }],
    oneOf: [{ type: "string" }, { type: "boolean" }],
  });
  expect(anyAndOne.parse("ok")).toBe("ok");
  expect(anyAndOne.safeParse(true).success).toBe(false);
  expect(anyAndOne.safeParse(1).success).toBe(false);

  const notAndAll = fromJSONSchema({
    not: {},
    allOf: [{ type: "string" }],
  });
  expect(notAndAll.safeParse("ok").success).toBe(false);
});

test("array without items still enforces minItems and maxItems", () => {
  const schema = fromJSONSchema({ type: "array", minItems: 1, maxItems: 3 });
  expect(schema.parse([1])).toEqual([1]);
  expect(schema.parse(["a", 2, true])).toEqual(["a", 2, true]);
  expect(schema.safeParse([]).success).toBe(false);
  expect(schema.safeParse([1, 2, 3, 4]).success).toBe(false);
});

test("patternProperties enforces schema-valued additionalProperties on unmatched keys", () => {
  const schema = fromJSONSchema({
    type: "object",
    properties: { name: { type: "string" } },
    patternProperties: { "^S_": { type: "string" } },
    additionalProperties: { type: "number" },
  });
  expect(schema.parse({ name: "ok", S_a: "hi", n: 42 })).toEqual({ name: "ok", S_a: "hi", n: 42 });
  expect(schema.safeParse({ name: "ok", S_a: "hi", n: "bad" }).success).toBe(false);
  expect(schema.safeParse({ name: "ok", S_a: 123, n: 42 }).success).toBe(false);
  expect(schema.safeParse({ name: "ok", toString: "bad" }).success).toBe(false);
  // toJSONSchema round-trip must not emit a contradicting additionalProperties branch
  expect(fromJSONSchema(z.toJSONSchema(schema)).safeParse({ name: "ok", S_a: "hi", n: 42 }).success).toBe(true);

  const withDefault = fromJSONSchema({
    type: "object",
    patternProperties: { "^S_": { type: "string" } },
    additionalProperties: { type: "number", default: 42 },
  });
  expect(withDefault.parse({ S_a: "hi", o: undefined })).toEqual({ S_a: "hi", o: 42 });

  const emptyPatterns = fromJSONSchema({
    type: "object",
    patternProperties: {},
    additionalProperties: { type: "number" },
  });
  expect(emptyPatterns.parse({ n: 1 })).toEqual({ n: 1 });
  expect(emptyPatterns.safeParse({ n: "bad" }).success).toBe(false);
});

test("required enforces keys absent from properties without bypassing additionalProperties", () => {
  const bare = fromJSONSchema({ type: "object", required: ["id", "toString"] });
  expect(bare.parse({ id: 1, toString: "own" })).toEqual({ id: 1, toString: "own" });
  expect(bare.safeParse({}).success).toBe(false);
  expect(bare.safeParse({ id: 1 }).success).toBe(false);
  expect(z.toJSONSchema(bare)).toMatchObject({ required: ["id", "toString"] });

  const withDefault = fromJSONSchema({
    type: "object",
    required: ["id"],
    default: { id: 1 },
    examples: [{ id: 2 }],
  });
  expect(z.toJSONSchema(withDefault, { io: "input" })).toMatchObject({
    required: ["id"],
    default: { id: 1 },
    examples: [{ id: 2 }],
  });

  const withCatchall = fromJSONSchema({
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name", "id"],
    additionalProperties: { type: "number" },
  });
  expect(withCatchall.parse({ name: "a", id: 7 })).toEqual({ name: "a", id: 7 });
  expect(withCatchall.safeParse({ name: "a" }).success).toBe(false);
  expect(withCatchall.safeParse({ name: "a", id: "bad" }).success).toBe(false);
  expect(z.toJSONSchema(withCatchall)).toMatchObject({ required: ["name", "id"] });

  const strict = fromJSONSchema({ type: "object", required: ["id"], additionalProperties: false });
  expect(strict.safeParse({}).success).toBe(false);
  const strictWithKey = strict.safeParse({ id: 1 });
  expect(strictWithKey.success).toBe(false);
  expect(strictWithKey.error!.issues.map((i) => i.code)).toEqual(["unrecognized_keys"]);
});

test("draft 2020-12 enforces assertion keywords alongside $ref (#6742)", () => {
  // string, number, object, array, type, enum, and const siblings alongside shared $defs
  const doc = fromJSONSchema({
    $defs: {
      Name: { type: "string" },
      Count: { type: "number" },
      Base: {
        type: "object",
        properties: { id: { type: "string" }, tag: { type: "string", default: "x" } },
        required: ["id"],
      },
      List: { type: "array", items: { type: "number" } },
      Any: {},
    },
    type: "object",
    properties: {
      long: { $ref: "#/$defs/Name", minLength: 5, pattern: "^[a-z]+$" },
      short: { $ref: "#/$defs/Name", maxLength: 3 },
      plain: { $ref: "#/$defs/Name" },
      count: { $ref: "#/$defs/Count", minimum: 10, maximum: 20 },
      ext: { $ref: "#/$defs/Base", properties: { extra: { type: "number" } }, required: ["extra"] },
      rawCount: { $ref: "#/$defs/Base", minProperties: 2 },
      closed: { $ref: "#/$defs/Base", additionalProperties: false },
      list: { $ref: "#/$defs/List", minItems: 2, uniqueItems: true },
      typed: { $ref: "#/$defs/Any", type: "string", minLength: 2 },
      picked: { $ref: "#/$defs/Name", enum: ["alice", "bob"] },
      fixed: { $ref: "#/$defs/Name", const: "exact" },
    },
  });
  expect(
    doc.parse({
      long: "abcde",
      short: "ab",
      plain: "x",
      count: 15,
      ext: { id: "1", extra: 2 },
      rawCount: { id: "1", b: 2 },
      list: [1, 2],
      typed: "ok",
      picked: "alice",
      fixed: "exact",
    })
  ).toBeTruthy();
  expect(doc.safeParse({ long: "a" }).success).toBe(false);
  expect(doc.safeParse({ long: "ABCDE" }).success).toBe(false);
  expect(doc.safeParse({ short: "abcd" }).success).toBe(false);
  expect(doc.safeParse({ plain: "a" }).success).toBe(true);
  expect(doc.safeParse({ count: 5 }).success).toBe(false);
  expect(doc.safeParse({ ext: { id: "1" } }).success).toBe(false);
  expect(doc.safeParse({ rawCount: { id: "1" } }).success).toBe(false);
  expect(doc.safeParse({ closed: { id: "1" } }).success).toBe(false);
  expect(doc.safeParse({ list: [1] }).success).toBe(false);
  expect(doc.safeParse({ list: [1, 1] }).success).toBe(false);
  expect(doc.safeParse({ typed: 123 }).success).toBe(false);
  expect(doc.safeParse({ typed: "a" }).success).toBe(false);
  expect(doc.safeParse({ picked: "charlie" }).success).toBe(false);
  expect(doc.safeParse({ fixed: "other" }).success).toBe(false);
  expect(() => z.toJSONSchema(doc)).not.toThrow();

  // typeless sibling keywords only constrain values of their own JSON type
  const multi = fromJSONSchema({
    $defs: {
      NullableName: { anyOf: [{ type: "string" }, { type: "null" }] },
      StrOrNum: { type: ["string", "number"] },
    },
    type: "object",
    properties: {
      nullable: { $ref: "#/$defs/NullableName", minLength: 5 },
      both: { $ref: "#/$defs/StrOrNum", minLength: 3, minimum: 10 },
    },
  });
  expect(multi.parse({ nullable: null, both: "abc" })).toEqual({ nullable: null, both: "abc" });
  expect(multi.parse({ nullable: "abcde", both: 10 })).toEqual({ nullable: "abcde", both: 10 });
  expect(multi.safeParse({ nullable: "a" }).success).toBe(false);
  expect(multi.safeParse({ both: "ab" }).success).toBe(false);
  expect(multi.safeParse({ both: 5 }).success).toBe(false);

  // recursive and chained $ref preserve sibling assertions
  const recursive = fromJSONSchema({
    $defs: {
      Node: {
        type: "object",
        properties: { name: { type: "string" }, child: { $ref: "#/$defs/Node", required: ["name"] } },
      },
    },
    $ref: "#/$defs/Node",
  });
  expect(recursive.parse({})).toEqual({});
  expect(recursive.parse({ child: { name: "ok" } })).toEqual({ child: { name: "ok" } });
  expect(recursive.safeParse({ child: {} }).success).toBe(false);

  const chained = fromJSONSchema({
    $defs: { A: { type: "string" }, B: { $ref: "#/$defs/A", minLength: 3 } },
    $ref: "#/$defs/B",
    maxLength: 5,
  });
  expect(chained.parse("abcd")).toBe("abcd");
  expect(chained.safeParse("ab").success).toBe(false);
  expect(chained.safeParse("abcdef").success).toBe(false);

  // draft-07 ignores sibling assertions, composition, not, readOnly, and default next to $ref
  const draft7 = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    definitions: { Name: { type: "string" } },
    $ref: "#/definitions/Name",
    type: "number",
    minLength: 5,
    not: { type: "number" },
    default: "fallback",
    readOnly: true,
    allOf: [{ type: "string", minLength: 2 }],
  });
  expect(draft7.parse("a")).toBe("a");
  expect(draft7.safeParse(undefined).success).toBe(false);

  // sibling guard preserves io:input round-trip, target default optin, required $ref(Any), and strict/propertyNames guards
  const inputRoundTrip = fromJSONSchema({
    $defs: { Name: { type: "string" } },
    $ref: "#/$defs/Name",
    minLength: 5,
  });
  expect(z.toJSONSchema(inputRoundTrip, { io: "input" })).toMatchObject({ type: "string" });
  expect(z.toJSONSchema(recursive, { io: "input" })).toMatchObject({
    properties: { child: { $ref: "#" } },
  });

  const targetDefault = fromJSONSchema({
    $defs: { S: { type: "string", default: "hello" } },
    type: "object",
    properties: {
      x: { $ref: "#/$defs/S", minLength: 3 },
      y: { $ref: "#/$defs/S" },
    },
    required: ["x", "y"],
  });
  expect(targetDefault.parse({})).toEqual({ x: "hello", y: "hello" });
  expect(z.compile(targetDefault).parse({})).toEqual({ x: "hello", y: "hello" });
  expect(targetDefault.safeParse({ x: "ab", y: "ok" }).success).toBe(false);

  const reqAny = fromJSONSchema({
    $defs: { Any: {}, Described: { $ref: "#/$defs/Any", minLength: 5, description: "desc" } },
    type: "object",
    properties: {
      x: { $ref: "#/$defs/Any", minLength: 5, description: "user x" },
      d: { $ref: "#/$defs/Described" },
    },
    required: ["x", "d"],
  });
  expect(reqAny.safeParse({}).success).toBe(false);
  expect(z.compile(reqAny).validate({})).toBe(false);
  expect(reqAny.safeParse({ x: 123 }).success).toBe(false);
  expect(reqAny.parse({ x: 123, d: 456 })).toEqual({ x: 123, d: 456 });
  expect(reqAny.safeParse({ x: "a", d: "abcde" }).success).toBe(false);
  expect(inputRoundTrip.meta({ title: "T" })._zod.optin).toBeUndefined();
  expect(inputRoundTrip.refine(() => true)._zod.optin).toBeUndefined();

  // direct self-ref with sibling and description does not recurse infinitely when reading optin
  const directCycle = fromJSONSchema({
    $defs: { Self: { $ref: "#/$defs/Self", minLength: 5, description: "loop" } },
    $ref: "#/$defs/Self",
  });
  expect(directCycle._zod.optin).toBeUndefined();

  const strictTyped = fromJSONSchema({
    $defs: {
      Strict: { type: "object", properties: { a: { type: "string" } }, additionalProperties: false },
      Keyed: { type: "object", propertyNames: { pattern: "^[a-z]+$" } },
    },
    type: "object",
    properties: {
      s: { $ref: "#/$defs/Strict", type: "object", properties: { b: { type: "number" } } },
      k: { $ref: "#/$defs/Keyed", type: "object", minProperties: 1 },
    },
  });
  expect(strictTyped.safeParse({ s: { a: "ok", b: 1 } }).success).toBe(false);
  expect(strictTyped.safeParse({ k: { BAD: 1 } }).success).toBe(false);
  expect(strictTyped.parse({ s: { a: "ok" }, k: { ok: 1 } })).toEqual({ s: { a: "ok" }, k: { ok: 1 } });
});

test("rejects non-string-array required values (#6785)", () => {
  for (const bad of [
    null,
    false,
    true,
    0,
    123,
    "",
    "name",
    { a: true },
    [123],
    [null],
    ["name", 1],
    [{}],
    [undefined],
  ]) {
    expect(() =>
      fromJSONSchema({ type: "object", properties: { name: { type: "string" } }, required: bad as any })
    ).toThrow(/required/);
  }

  expect(() => fromJSONSchema({ required: null as any })).toThrow(/required/);
  expect(() => fromJSONSchema({ type: ["object", "null"], required: null as any })).toThrow(/required/);
  expect(() =>
    fromJSONSchema({ type: "object", properties: { child: { type: "object", required: null as any } } })
  ).toThrow(/required/);
  expect(() => fromJSONSchema({ $defs: { A: { type: "object" } }, $ref: "#/$defs/A", required: null as any })).toThrow(
    /required/
  );

  // pre-2019-09 drafts ignore siblings alongside $ref
  const draft7Ref = fromJSONSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    definitions: { A: { type: "object", properties: { a: { type: "string" } } } },
    $ref: "#/definitions/A",
    required: null as any,
  });
  expect(draft7Ref.parse({})).toEqual({});

  // omitted, undefined, empty, and deduplicated string arrays remain valid
  expect(fromJSONSchema({ type: "object", properties: { name: { type: "string" } } }).parse({})).toEqual({});
  expect(
    fromJSONSchema({ type: "object", properties: { name: { type: "string" } }, required: undefined as any }).parse({})
  ).toEqual({});
  expect(fromJSONSchema({ type: "object", properties: { name: { type: "string" } }, required: [] }).parse({})).toEqual(
    {}
  );
  const dup = fromJSONSchema({ type: "object", properties: { name: { type: "string" } }, required: ["name", "name"] });
  expect(dup.safeParse({}).success).toBe(false);
  expect(dup.parse({ name: "ok" })).toEqual({ name: "ok" });
});

test("const and enum compare objects and arrays structurally (#6746)", () => {
  const constObj = fromJSONSchema({ const: { a: 1, b: [2, { c: true }] } });
  expect(constObj.parse({ b: [2, { c: true }], a: 1 })).toEqual({ b: [2, { c: true }], a: 1 });
  expect(constObj.safeParse({ a: 1, b: [2, { c: false }] }).success).toBe(false);
  expect(constObj.safeParse({ a: 1, b: [2, { c: true }], extra: undefined }).success).toBe(false);
  const nonEnumSpoof = Object.defineProperty({ b: [2, { c: true }], x: 1 }, "a", { value: 1, enumerable: false });
  expect(constObj.safeParse(nonEnumSpoof).success).toBe(false);
  const cyclic: any = { a: 1 };
  cyclic.b = cyclic;
  expect(constObj.safeParse(cyclic).success).toBe(false);
  const nullProto = Object.assign(Object.create(null), { a: 1 });
  expect(fromJSONSchema({ const: { a: 1 } }).safeParse(nullProto).success).toBe(true);

  const emptyConstObj = fromJSONSchema({ const: {} });
  expect(emptyConstObj.parse({})).toEqual({});
  expect(emptyConstObj.safeParse(new Date()).success).toBe(false);
  expect(emptyConstObj.safeParse(new Map()).success).toBe(false);
  expect(emptyConstObj.safeParse([]).success).toBe(false);
  expect(emptyConstObj.safeParse(null).success).toBe(false);
  // non-plain instances with own constructor property must not spoof plain objects
  const dateWithCtor = Object.assign(new Date(), { constructor: "x" });
  expect(fromJSONSchema({ const: { constructor: "x" } }).safeParse(dateWithCtor).success).toBe(false);
  const dateUndefCtor = Object.defineProperty(new Date(), "constructor", { value: undefined, enumerable: false });
  expect(emptyConstObj.safeParse(dateUndefCtor).success).toBe(false);
  class BoxedCtor {}
  expect(
    fromJSONSchema({ const: { constructor: 1 } }).safeParse(Object.assign(new BoxedCtor(), { constructor: 1 })).success
  ).toBe(false);

  // mutating carried metadata in registry does not mutate runtime validator closure
  const isolated = fromJSONSchema({ const: { a: 1 } });
  (z.globalRegistry.get(isolated) as any).const.a = 999;
  expect(isolated.safeParse({ a: 1 }).success).toBe(true);
  expect(isolated.safeParse({ a: 999 }).success).toBe(false);

  const constArr = fromJSONSchema({ const: [1, [2, [3, null]]] });
  expect(constArr.parse([1, [2, [3, null]]])).toEqual([1, [2, [3, null]]]);
  expect(constArr.safeParse(1).success).toBe(false);
  expect(constArr.safeParse([1, [2, [3]]]).success).toBe(false);
  expect(constArr.safeParse([1, [2, [3, Number.NaN]]]).success).toBe(false);
  expect(constArr.safeParse([1, [2, [3, Number.POSITIVE_INFINITY]]]).success).toBe(false);

  const objEnum = fromJSONSchema({ enum: [{ a: 1, nested: { k: [1, 2] } }, { a: null }] });
  expect(objEnum.parse({ nested: { k: [1, 2] }, a: 1 })).toEqual({ nested: { k: [1, 2] }, a: 1 });
  expect(objEnum.parse({ a: null })).toEqual({ a: null });
  expect(objEnum.safeParse({ a: Number.NaN }).success).toBe(false);
  expect(objEnum.safeParse({ a: 1, nested: { k: [1, Number.NaN] } }).success).toBe(false);
  expect(fromJSONSchema({ const: null }).safeParse(Number.NaN).success).toBe(false);
  expect(fromJSONSchema({ const: 0 }).safeParse(Number.NaN).success).toBe(false);

  const mixedEnum = fromJSONSchema({ enum: [{ a: 1 }, [1, 2], "x", null] });
  expect(mixedEnum.parse({ a: 1 })).toEqual({ a: 1 });
  expect(mixedEnum.parse([1, 2])).toEqual([1, 2]);
  expect(mixedEnum.parse("x")).toBe("x");
  expect(mixedEnum.parse(null)).toBe(null);
  expect(mixedEnum.safeParse(1).success).toBe(false);
  expect(mixedEnum.safeParse({ a: 2 }).success).toBe(false);

  const singleObjEnum = fromJSONSchema({ enum: [{ a: 1 }] });
  expect(singleObjEnum.parse({ a: 1 })).toEqual({ a: 1 });
  expect(singleObjEnum.safeParse({ a: 2 }).success).toBe(false);

  // required object property and $ref sibling preserve structural equality and requiredness
  const nested = fromJSONSchema({
    type: "object",
    properties: { cfg: { const: { a: 1 } } },
    required: ["cfg"],
  });
  expect(nested.safeParse({}).success).toBe(false);
  expect(z.compile(nested).validate({})).toBe(false);
  expect(nested.parse({ cfg: { a: 1 } })).toEqual({ cfg: { a: 1 } });

  const refConst = fromJSONSchema({
    $defs: { AnyObj: { type: "object" } },
    $ref: "#/$defs/AnyObj",
    const: { a: 1 },
  });
  expect(refConst.parse({ a: 1 })).toEqual({ a: 1 });
  expect(refConst.safeParse({ a: 2 }).success).toBe(false);

  // toJSONSchema round-trips structural const and enum in both io directions
  for (const io of ["output", "input"] as const) {
    expect(z.toJSONSchema(constArr, { io })).toMatchObject({ const: [1, [2, [3, null]]] });
    expect(z.toJSONSchema(mixedEnum, { io })).toMatchObject({ enum: [{ a: 1 }, [1, 2], "x", null] });
  }
});

test("enum and const enforce sibling type and assertion constraints (#6746)", () => {
  expect(fromJSONSchema({ type: "string", enum: ["a"], minLength: 2 }).safeParse("a").success).toBe(false);
  expect(fromJSONSchema({ type: "string", const: "a", minLength: 2 }).safeParse("a").success).toBe(false);

  const numEnum = fromJSONSchema({ type: "number", enum: [1, 5], minimum: 3 });
  expect(numEnum.safeParse(1).success).toBe(false);
  expect(numEnum.parse(5)).toBe(5);
  expect(numEnum.safeParse(4).success).toBe(false);

  const intEnum = fromJSONSchema({ type: "integer", enum: [1, 1.5] });
  expect(intEnum.parse(1)).toBe(1);
  expect(intEnum.safeParse(1.5).success).toBe(false);

  const strEnum = fromJSONSchema({ type: "string", enum: ["a", 1] });
  expect(strEnum.parse("a")).toBe("a");
  expect(strEnum.safeParse(1).success).toBe(false);

  const multiType = fromJSONSchema({
    type: ["string", "number"],
    enum: ["a", "bb", 1, 5, true],
    minLength: 2,
    minimum: 3,
  });
  expect(multiType.parse("bb")).toBe("bb");
  expect(multiType.parse(5)).toBe(5);
  expect(multiType.safeParse("a").success).toBe(false);
  expect(multiType.safeParse(1).success).toBe(false);
  expect(multiType.safeParse(true).success).toBe(false);

  const bothMatch = fromJSONSchema({ enum: ["a", "b"], const: "a" });
  expect(bothMatch.parse("a")).toBe("a");
  expect(bothMatch.safeParse("b").success).toBe(false);
  expect(fromJSONSchema({ enum: ["a", "b"], const: "c" }).safeParse("c").success).toBe(false);

  const objConstFail = fromJSONSchema({
    type: "object",
    const: { a: 1 },
    properties: { a: { type: "number", minimum: 5 } },
  });
  expect(objConstFail.safeParse({ a: 1 }).success).toBe(false);

  const objStrictEnum = fromJSONSchema({
    type: "object",
    enum: [{ a: 1 }, { a: 1, b: 2 }],
    properties: { a: { type: "number" } },
    additionalProperties: false,
  });
  expect(objStrictEnum.parse({ a: 1 })).toEqual({ a: 1 });
  expect(objStrictEnum.safeParse({ a: 1, b: 2 }).success).toBe(false);

  const objDefaultConst = fromJSONSchema({
    type: "object",
    const: { a: 1 },
    properties: { a: { type: "number" }, b: { type: "string", default: "x" } },
  });
  expect(objDefaultConst.parse({ a: 1 })).toEqual({ a: 1, b: "x" });
  expect(objDefaultConst.safeParse({ a: 1, b: "x" }).success).toBe(false);

  // typeless assertions alongside enum only constrain their matching JSON type
  const typelessStr = fromJSONSchema({ enum: [1, "a", "ab"], minLength: 2 });
  expect(typelessStr.parse(1)).toBe(1);
  expect(typelessStr.parse("ab")).toBe("ab");
  expect(typelessStr.safeParse("a").success).toBe(false);

  const typelessObj = fromJSONSchema({ enum: [{ a: 1 }, { a: 1, b: 2 }, "ok"], required: ["b"] });
  expect(typelessObj.parse("ok")).toBe("ok");
  expect(typelessObj.parse({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  expect(typelessObj.safeParse({ a: 1 }).success).toBe(false);

  // OpenAPI 3.0 nullable enum semantics
  const oaNullable = fromJSONSchema(
    { type: "string", nullable: true, enum: ["a", null] },
    { defaultTarget: "openapi-3.0" }
  );
  expect(oaNullable.parse("a")).toBe("a");
  expect(oaNullable.parse(null)).toBe(null);
  expect(oaNullable.safeParse("b").success).toBe(false);

  const oaNullOnly = fromJSONSchema({ type: "string", nullable: true, enum: [null] }, { defaultTarget: "openapi-3.0" });
  expect(oaNullOnly.parse(null)).toBe(null);
  expect(oaNullOnly.safeParse("a").success).toBe(false);

  // OpenAPI 3.0 nullable with guarded/structural enum or const preserves nullability across toJSONSchema round-trips
  const oaGuardedEnum = fromJSONSchema(
    { type: "string", nullable: true, enum: ["a", "bb"], minLength: 2 },
    { defaultTarget: "openapi-3.0" }
  );
  expect(fromJSONSchema(z.toJSONSchema(oaGuardedEnum)).safeParse(null).success).toBe(true);
  expect(fromJSONSchema(z.toJSONSchema(oaGuardedEnum)).safeParse("bb").success).toBe(true);
  expect(fromJSONSchema(z.toJSONSchema(oaGuardedEnum)).safeParse("a").success).toBe(false);
  expect(z.toJSONSchema(oaGuardedEnum, { target: "openapi-3.0" })).toMatchObject({
    nullable: true,
    type: "string",
    minLength: 2,
    enum: ["a", "bb", null],
  });

  const oaConstObj = fromJSONSchema(
    { type: "object", nullable: true, const: { a: 1 } },
    { defaultTarget: "openapi-3.0" }
  );
  for (const io of ["output", "input"] as const) {
    const rt = z.toJSONSchema(oaConstObj, { io });
    expect(fromJSONSchema(rt).safeParse(null).success).toBe(true);
    expect(fromJSONSchema(rt).safeParse({ a: 1 }).success).toBe(true);
    expect(fromJSONSchema(rt).safeParse({ a: 2 }).success).toBe(false);
  }

  // contradictory enum + const still validates typeless sibling subschemas
  expect(() => fromJSONSchema({ enum: ["a", "b"], const: "c", properties: { x: { type: "bogus" as any } } })).toThrow(
    /Unsupported type/
  );
  expect(() => fromJSONSchema({ enum: ["a", "b"], const: "c", items: { type: "bogus" as any } })).toThrow(
    /Unsupported type/
  );

  // plain primitive typed enum keeps fast path without polluting globalRegistry, while guarded enum round-trips
  const plain = fromJSONSchema({ type: "string", enum: ["a", "b"] });
  expect(z.globalRegistry.get(plain)).toBeUndefined();
  expect(z.toJSONSchema(plain)).toMatchObject({ type: "string", enum: ["a", "b"] });

  const guarded = fromJSONSchema({ type: "string", enum: ["a", "bb"], minLength: 2 });
  expect(z.toJSONSchema(guarded, { io: "output" })).toMatchObject({ type: "string", minLength: 2, enum: ["a", "bb"] });
  expect(z.toJSONSchema(guarded, { io: "input" })).toMatchObject({ type: "string", minLength: 2 });

  expect(() => fromJSONSchema({ enum: null as any })).toThrow(/enum/);
  expect(() => fromJSONSchema({ enum: "abc" as any })).toThrow(/enum/);
});

test.each([
  ["minLength", { minLength: 2 }, ["a"], ["ab", 42, null]],
  ["maxLength", { maxLength: 3 }, ["abcd"], ["abc", 42]],
  ["pattern", { pattern: "^[a-z]+$" }, ["123"], ["abc", 42]],
  ["format", { format: "email" }, ["bad"], ["a@b.com", 42]],
  ["minimum", { minimum: 10 }, [9], [10, "9"]],
  ["maximum", { maximum: 10 }, [11], [10, "11"]],
  ["exclusiveMinimum", { exclusiveMinimum: 10 }, [10], [11, "10"]],
  [
    "draft-4 exclusiveMinimum",
    { $schema: "http://json-schema.org/draft-04/schema#", minimum: 10, exclusiveMinimum: true },
    [10],
    [11, "10"],
  ],
  ["exclusiveMaximum", { exclusiveMaximum: 10 }, [10], [9, "10"]],
  [
    "draft-4 exclusiveMaximum",
    { $schema: "http://json-schema.org/draft-04/schema#", maximum: 10, exclusiveMaximum: true },
    [10],
    [9, "10"],
  ],
  ["multipleOf", { multipleOf: 5 }, [12], [15, "12"]],
  ["properties", { properties: { a: { type: "number" } } }, [{ a: "bad" }], [{ a: 1 }, {}, 42]],
  ["required", { required: ["a"] }, [{}], [{ a: 1 }, 42]],
  ["additionalProperties false", { additionalProperties: false }, [{ a: 1 }], [{}, "ok"]],
  ["additionalProperties schema", { additionalProperties: { type: "number" } }, [{ a: "bad" }], [{ a: 1 }, "ok"]],
  [
    "patternProperties",
    { patternProperties: { "^x_": { type: "number" } } },
    [{ x_1: "bad" }],
    [{ x_1: 1, y: "ok" }, "ok"],
  ],
  ["propertyNames schema", { propertyNames: { minLength: 2 } }, [{ a: 1 }], [{ ab: 1 }, "ok"]],
  ["propertyNames false", { propertyNames: false }, [{ a: 1 }], [{}, "ok"]],
  ["minProperties", { minProperties: 2 }, [{ a: 1 }], [{ a: 1, b: 2 }, "ok"]],
  ["maxProperties", { maxProperties: 1 }, [{ a: 1, b: 2 }], [{ a: 1 }, "ok"]],
  ["items schema", { items: { type: "string" } }, [[1]], [["a"], "hi"]],
  ["items false", { items: false }, [[1]], [[], "ok"]],
  [
    "prefixItems tuple",
    { prefixItems: [{ type: "string" }, { type: "number" }], items: false },
    [
      ["a", "bad"],
      ["a", 1, true],
    ],
    [["a", 1], "hi"],
  ],
  [
    "draft-7 items tuple + additionalItems",
    {
      $schema: "http://json-schema.org/draft-07/schema#",
      items: [{ type: "string" }],
      additionalItems: { type: "number" },
    },
    [["a", "bad"]],
    [["a", 1], "hi"],
  ],
  ["minItems", { minItems: 2 }, [[1]], [[1, 2], "hi"]],
  ["maxItems", { maxItems: 1 }, [[1, 2]], [[1], "hi"]],
  ["uniqueItems", { uniqueItems: true }, [[1, 1]], [[1, 2], "hi"]],
  [
    "contains/minContains/maxContains",
    { contains: { type: "number" }, minContains: 2, maxContains: 2 },
    [
      [1, "a"],
      [1, 2, 3],
    ],
    [[1, "a", 2], "hi"],
  ],
] as Array<[string, Record<string, unknown>, unknown[], unknown[]]>)(
  "typeless %s constrains only its JSON value domain (#6634)",
  (_label, jsonSchema, invalid, valid) => {
    const schema = fromJSONSchema(jsonSchema as any);
    for (const v of invalid) expect(schema.safeParse(v).success).toBe(false);
    for (const v of valid) expect(schema.parse(v)).toEqual(v);
  }
);

test("enforces typeless assertion composition, refs, and multi-domain guards (#6634)", () => {
  // multi-domain typeless schema constrains each matching JSON type independently
  const multi = fromJSONSchema({ minLength: 3, minimum: 10, required: ["a"], minItems: 2 });
  expect(multi.safeParse("ab").success).toBe(false);
  expect(multi.parse("abc")).toBe("abc");
  expect(multi.safeParse(5).success).toBe(false);
  expect(multi.parse(10)).toBe(10);
  expect(multi.safeParse({}).success).toBe(false);
  expect(multi.parse({ a: 1 })).toEqual({ a: 1 });
  expect(multi.safeParse([1]).success).toBe(false);
  expect(multi.parse([1, 2])).toEqual([1, 2]);
  expect(multi.parse(true)).toBe(true);

  // allOf, anyOf, and oneOf composing with typeless constraints keep both sides
  const allOfReq = fromJSONSchema({
    allOf: [{ type: "object", properties: { a: { type: "string" }, b: { type: "number" } } }, { required: ["a"] }],
  });
  expect(allOfReq.safeParse({}).success).toBe(false);
  expect(allOfReq.safeParse(42).success).toBe(false);
  expect(allOfReq.parse({ a: "ok", b: 1 })).toEqual({ a: "ok", b: 1 });

  const basePropsAllOf = fromJSONSchema({
    properties: { a: { type: "string" } },
    allOf: [{ required: ["a"] }],
  });
  expect(basePropsAllOf.safeParse({}).success).toBe(false);
  expect(basePropsAllOf.safeParse({ a: 123 }).success).toBe(false);
  expect(basePropsAllOf.parse({ a: "ok" })).toEqual({ a: "ok" });
  expect(basePropsAllOf.parse(42)).toBe(42);

  const anyOfTypeless = fromJSONSchema({
    minLength: 2,
    anyOf: [{ type: "string" }, { type: "number" }],
  });
  expect(anyOfTypeless.safeParse("a").success).toBe(false);
  expect(anyOfTypeless.safeParse(true).success).toBe(false);
  expect(anyOfTypeless.parse("ab")).toBe("ab");
  expect(anyOfTypeless.parse(42)).toBe(42);

  const oneOfTypeless = fromJSONSchema({
    minLength: 2,
    oneOf: [{ type: "string" }, { type: "number" }],
  });
  expect(oneOfTypeless.safeParse("a").success).toBe(false);
  expect(oneOfTypeless.safeParse(true).success).toBe(false);
  expect(oneOfTypeless.parse("ab")).toBe("ab");
  expect(oneOfTypeless.parse(42)).toBe(42);

  // additionalProperties: false and propertyNames survive allOf/anyOf composition without intersection key reconciliation
  const composedKeyCases: Array<[Record<string, unknown>, unknown, unknown[]]> = [
    [{ additionalProperties: false, allOf: [{ minLength: 2 }] }, { a: 1 }, [{}, "ab"]],
    [{ additionalProperties: false, allOf: [{ properties: { a: { type: "string" } } }] }, { a: "x" }, [{}, 42]],
    [{ propertyNames: false, allOf: [{ minLength: 2 }] }, { a: 1 }, [{}, "ab"]],
    [{ propertyNames: { minLength: 3 }, allOf: [{ minLength: 2 }] }, { a: 1 }, [{ abc: 1 }, "ab"]],
    [{ additionalProperties: false, anyOf: [{ type: "object" }, { type: "string" }] }, { a: 1 }, [{}, "hi"]],
    [{ allOf: [{ propertyNames: { minLength: 3 } }, { required: ["a"] }] }, { a: 1 }, [42]],
    [
      {
        allOf: [
          { type: "object", properties: { a: { type: "string" } }, additionalProperties: false },
          { required: ["a"] },
        ],
      },
      { a: "ok", extra: 1 },
      [{ a: "ok" }],
    ],
  ];
  for (const [jsonSchema, invalid, valid] of composedKeyCases) {
    const s = fromJSONSchema(jsonSchema as any);
    expect(s.safeParse(invalid).success).toBe(false);
    expect(z.compile(s).validate(invalid)).toBe(false);
    for (const v of valid) {
      expect(s.parse(v)).toEqual(v);
      expect(z.compile(s).validate(v)).toBe(true);
    }
  }

  // structural independentKeys survives deepPartial, clone, describe, and global compile
  const strictAllOf = fromJSONSchema({
    allOf: [
      { type: "object", properties: { a: { type: "string" } }, additionalProperties: false },
      { type: "object", properties: { b: { type: "number" } }, additionalProperties: false },
    ],
  });
  expect(strictAllOf.safeParse({ a: "x", b: 1 }).success).toBe(false);
  expect(z.deepPartial(strictAllOf).safeParse({ a: "x", b: 1 }).success).toBe(false);
  expect(strictAllOf.clone().safeParse({ a: "x", b: 1 }).success).toBe(false);
  expect(strictAllOf.describe("d").safeParse({ a: "x", b: 1 }).success).toBe(false);
  expect(z.compile(z.deepPartial(strictAllOf)).safeParse({ a: "x", b: 1 }).success).toBe(false);
  const strictAllOfJson = z.toJSONSchema(strictAllOf);
  expect(strictAllOfJson.allOf).toHaveLength(2);
  expect(fromJSONSchema(strictAllOfJson).safeParse({ a: "x", b: 1 }).success).toBe(false);

  const propNamesAllOf = fromJSONSchema({
    allOf: [
      { type: "object", propertyNames: { pattern: "^a" } },
      { type: "object", propertyNames: { pattern: "^b" } },
    ],
  });
  expect(propNamesAllOf.safeParse({ a: 1 }).success).toBe(false);
  expect(z.deepPartial(propNamesAllOf).safeParse({ a: 1 }).success).toBe(false);

  // uniqueItems handles deep shared-reference DAGs in O(V+E) time and memory without exponential blowup
  const uniqueDag = fromJSONSchema({ type: "array", uniqueItems: true });
  let dagA: unknown = { a: 1 };
  let dagB: unknown = { a: 1 };
  let dagC: unknown = { a: 2 };
  for (let i = 0; i < 60; i++) {
    dagA = [dagA, dagA];
    dagB = [dagB, dagB];
    dagC = [dagC, dagC];
  }
  const t0 = performance.now();
  expect(uniqueDag.safeParse([dagA]).success).toBe(true);
  expect(uniqueDag.safeParse([dagA, dagC]).success).toBe(true);
  expect(uniqueDag.safeParse([dagA, dagB]).success).toBe(false);
  expect(performance.now() - t0).toBeLessThan(100);
  const cyc: unknown[] = [];
  cyc.push(cyc);
  expect(uniqueDag.safeParse([cyc, cyc]).success).toBe(true);

  // standalone typeless object/array schemas propagate nested default and readOnly outputs like typed equivalents
  const typelessReqDefault = fromJSONSchema({
    properties: { a: { type: "number", default: 1 } },
    required: ["a"],
  });
  expect(typelessReqDefault.parse({})).toEqual({ a: 1 });
  expect(z.compile(typelessReqDefault).parse({})).toEqual({ a: 1 });
  expect(typelessReqDefault.parse(42)).toBe(42);

  const typelessOptDefault = fromJSONSchema({ properties: { a: { type: "number", default: 1 } } });
  expect(typelessOptDefault.parse({})).toEqual({ a: 1 });

  const typelessArrDefault = fromJSONSchema({ items: { type: "number", default: 1 } });
  expect(typelessArrDefault.parse([undefined])).toEqual([1]);

  const typelessReadOnly = fromJSONSchema({ properties: { a: { type: "object", readOnly: true } } });
  expect(Object.isFrozen((typelessReadOnly.parse({ a: { x: 1 } }) as { a: object }).a)).toBe(true);

  // typeless required __proto__ validates presence on raw input while object parse strips __proto__
  const protoReq = fromJSONSchema({ required: ["__proto__"] });
  expect(protoReq.safeParse({}).success).toBe(false);
  expect(protoReq.parse(JSON.parse('{"__proto__":1}'))).toEqual({});
  expect(protoReq.parse(42)).toBe(42);

  // $ref to typeless $defs entry and required property optin parity (runtime + z.compile)
  const refTypeless = fromJSONSchema({
    $defs: { NonEmpty: { minLength: 2 } },
    type: "object",
    properties: { x: { $ref: "#/$defs/NonEmpty" }, y: { minLength: 2 } },
    required: ["x", "y"],
  });
  expect(refTypeless.safeParse({}).success).toBe(false);
  expect(z.compile(refTypeless).validate({})).toBe(false);
  expect(refTypeless.safeParse({ x: "a", y: "ok" }).success).toBe(false);
  expect(refTypeless.parse({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });

  // works across draft-07, rejects empty string type, and keeps {} as plain z.any()
  const draft7 = fromJSONSchema({ $schema: "http://json-schema.org/draft-07/schema#", minLength: 2 });
  expect(draft7.safeParse("a").success).toBe(false);
  expect(draft7.parse("ab")).toBe("ab");
  expect(() => fromJSONSchema({ type: "" as any })).toThrow(/Unsupported type/);
  expect(fromJSONSchema({})._zod.def.type).toBe("any");
  for (const io of ["output", "input"] as const) {
    expect(z.toJSONSchema(draft7, { io })).toBeDefined();
  }
});

test("Unicode patterns, legacy fallback, and idn-email round-trip (#6751)", () => {
  // string pattern with Unicode property escape compiles with /u and round-trips through toJSONSchema
  const letterJson = z.toJSONSchema(z.string().regex(/^\p{L}+$/u));
  const letterSchema = fromJSONSchema(letterJson as any);
  expect(letterSchema.safeParse("josé").success).toBe(true);
  expect(letterSchema.safeParse("p{L}").success).toBe(false);
  expect(z.compile(letterSchema).validate("josé")).toBe(true);
  expect(z.compile(letterSchema).validate("p{L}")).toBe(false);

  // Annex B patterns rejected by /u fall back to flagless RegExp; malformed patterns still throw
  for (const legacy of ["^[\\w-.]+$", "^a\\-b$", "^\\]$", "^\\{$"]) {
    expect(() => fromJSONSchema({ type: "string", pattern: legacy })).not.toThrow();
  }
  const legacyStr = fromJSONSchema({ type: "string", pattern: "^[\\w-.]+$" });
  expect(legacyStr.safeParse("a-b.c").success).toBe(true);
  expect(legacyStr.safeParse("a b").success).toBe(false);
  expect(() => fromJSONSchema({ type: "string", pattern: "[unclosed" })).toThrow(SyntaxError);

  // patternProperties + additionalProperties: false + propertyNames use /u with legacy fallback
  const unicodeObj = fromJSONSchema({
    type: "object",
    patternProperties: { "^\\p{L}+$": { type: "number" } },
    additionalProperties: false,
  });
  expect(unicodeObj.safeParse({ café: 1 }).success).toBe(true);
  expect(unicodeObj.safeParse({ café: "no" }).success).toBe(false);
  expect(unicodeObj.safeParse({ "p{L}": 1 }).success).toBe(false);
  expect(unicodeObj.safeParse({ "123": 1 }).success).toBe(false);
  expect(z.compile(unicodeObj).validate({ café: 1 })).toBe(true);
  expect(z.compile(unicodeObj).validate({ "p{L}": 1 })).toBe(false);

  const legacyObj = fromJSONSchema({
    type: "object",
    patternProperties: { "^[\\w-.]+$": { type: "number" } },
    additionalProperties: false,
  });
  expect(legacyObj.safeParse({ "a-b.c": 1 }).success).toBe(true);
  expect(legacyObj.safeParse({ "a b": 1 }).success).toBe(false);

  const unicodePropNames = fromJSONSchema({
    type: "object",
    propertyNames: { pattern: "^\\p{L}+$" },
  });
  expect(unicodePropNames.safeParse({ café: 1 }).success).toBe(true);
  expect(unicodePropNames.safeParse({ "p{L}": 1 }).success).toBe(false);

  // format: "idn-email" validates Unicode emails (including typeless) and round-trips from toJSONSchema
  const idnFromJson = fromJSONSchema({ type: "string", format: "idn-email" });
  expect(idnFromJson.safeParse("josé@example.com").success).toBe(true);
  expect(idnFromJson.safeParse("not an email").success).toBe(false);
  expect(z.compile(idnFromJson).validate("josé@example.com")).toBe(true);
  expect(z.compile(idnFromJson).validate("not an email")).toBe(false);

  const typelessIdn = fromJSONSchema({ format: "idn-email" });
  expect(typelessIdn.safeParse("josé@example.com").success).toBe(true);
  expect(typelessIdn.safeParse("not an email").success).toBe(false);
  expect(typelessIdn.safeParse(42).success).toBe(true);

  const idnZod = z.email({ pattern: z.regexes.idnEmail });
  // classic .format getter stays "email"; only JSON Schema output maps idnEmail/unicodeEmail to "idn-email"
  expect(idnZod.format).toBe("email");
  expect(z.email({ pattern: z.regexes.unicodeEmail }).format).toBe("email");
  const idnJson = z.toJSONSchema(idnZod);
  expect(idnJson.format).toBe("idn-email");
  const idnRoundTrip = fromJSONSchema(idnJson as any);
  expect(idnRoundTrip.safeParse("josé@example.com").success).toBe(true);
  expect(idnRoundTrip.safeParse("not an email").success).toBe(false);
  expect(z.toJSONSchema(z.email({ pattern: z.regexes.unicodeEmail })).format).toBe("idn-email");
  expect(z.toJSONSchema(idnZod.includes("@")).format).toBe("idn-email");
  expect(z.toJSONSchema(idnZod.check(z.email())).format).toBe("email");
  expect(z.toJSONSchema(idnZod.toLowerCase(), { io: "input" }).format).toBe("idn-email");
  expect(z.toJSONSchema(idnZod.toLowerCase(), { io: "output" }).format).toBeUndefined();
  // default ASCII email stays format: "email"
  expect(z.toJSONSchema(z.email()).format).toBe("email");
});

test("rejects $dynamicRef in draft-2020-12 while preserving data objects and older drafts (#6678)", () => {
  // recursive $dynamicRef inside $defs property (#6678 repro)
  expect(() =>
    fromJSONSchema({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      $ref: "#/$defs/node",
      $defs: {
        node: {
          $dynamicAnchor: "node",
          type: "object",
          required: ["value"],
          properties: {
            value: { type: "number" },
            child: { $dynamicRef: "#node" },
          },
        },
      },
    })
  ).toThrow("$dynamicRef is not supported");

  // root, sibling to $ref, composition, typeless/nested slots (contains, propertyNames, items, additionalProperties, patternProperties, not: {})
  const rejected: any[] = [
    { $dynamicRef: "#node" },
    { $dynamicRef: "" },
    { $ref: "#/$defs/a", $dynamicRef: "#node", $defs: { a: { type: "string" } } },
    { type: "array", contains: { $dynamicRef: "#node" } },
    { contains: { $dynamicRef: "#node" } },
    { type: "object", propertyNames: { $dynamicRef: "#node" } },
    { type: "array", items: { $dynamicRef: "#node" } },
    { type: "object", additionalProperties: { $dynamicRef: "#node" } },
    { type: "object", patternProperties: { "^x": { $dynamicRef: "#node" } } },
    { allOf: [{ type: "string" }, { $dynamicRef: "#node" }] },
    { not: {}, $dynamicRef: "#node" },
  ];
  for (const s of rejected) {
    expect(() => fromJSONSchema(s)).toThrow("$dynamicRef is not supported");
  }

  // data objects under default, examples, const, enum and standalone $dynamicAnchor are unaffected
  const withData = fromJSONSchema({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $dynamicAnchor: "root",
    type: "object",
    default: { $dynamicRef: "#data" },
    examples: [{ $dynamicRef: "#data" }],
  });
  expect(withData.parse(undefined)).toEqual({ $dynamicRef: "#data" });
  expect(fromJSONSchema({ const: { $dynamicRef: "#data" } }).safeParse({ $dynamicRef: "#data" }).success).toBe(true);
  expect(fromJSONSchema({ enum: [{ $dynamicRef: "#data" }] }).safeParse({ $dynamicRef: "#data" }).success).toBe(true);

  // pre-2020-12 drafts treat $dynamicRef as an unknown annotation
  const reg = z.registry<Record<string, unknown>>();
  const draft7 = fromJSONSchema(
    { $schema: "http://json-schema.org/draft-07/schema#", type: "string", $dynamicRef: "#legacy" },
    { registry: reg }
  );
  expect(draft7.parse("ok")).toBe("ok");
  expect(reg.get(draft7)?.$dynamicRef).toBe("#legacy");

  // Object.prototype.$dynamicRef pollution neither triggers rejection nor leaks into metadata
  const regPolluted = z.registry<Record<string, unknown>>();
  let polluted2020: z.ZodType;
  let pollutedDraft7: z.ZodType;
  let leakedMeta: Record<string, unknown> | undefined;
  (Object.prototype as any).$dynamicRef = "#polluted";
  try {
    polluted2020 = fromJSONSchema({ type: "string" });
    pollutedDraft7 = fromJSONSchema(
      { $schema: "http://json-schema.org/draft-07/schema#", type: "string" },
      { registry: regPolluted }
    );
    leakedMeta = regPolluted.get(pollutedDraft7);
  } finally {
    delete (Object.prototype as any).$dynamicRef;
  }
  expect(polluted2020.parse("ok")).toBe("ok");
  expect(pollutedDraft7.parse("ok")).toBe("ok");
  expect(leakedMeta).toBeUndefined();
});

test("fromJSONSchema ignores Object.prototype keyword pollution and handles non-object not/additionalProperties", () => {
  expect(() => fromJSONSchema({ not: null } as any)).toThrow("not is not supported");
  expect(() => fromJSONSchema({ not: [] } as any)).toThrow("not is not supported");
  expect(() => fromJSONSchema(null as any)).toThrow("Invalid JSON Schema: expected a boolean or object");
  expect(() => fromJSONSchema("abc" as any)).toThrow("Invalid JSON Schema: expected a boolean or object");
  expect(() => fromJSONSchema([] as any)).toThrow("Invalid JSON Schema: expected a boolean or object");
  expect(() => fromJSONSchema({ anyOf: [null] } as any)).toThrow("Invalid JSON Schema: expected a boolean or object");
  expect(() => fromJSONSchema({ type: "array", items: null } as any)).toThrow(
    "Invalid JSON Schema: expected a boolean or object"
  );
  expect(() => fromJSONSchema({ type: "object", properties: { a: null } } as any)).toThrow(
    "Invalid JSON Schema: expected a boolean or object"
  );
  expect(fromJSONSchema({ type: "object", additionalProperties: null } as any).parse({ a: 1 })).toEqual({ a: 1 });
  const badMetaReg = z.registry<Record<string, unknown>>();
  const badAddl = fromJSONSchema({ type: "object", additionalProperties: ["x"] } as any, { registry: badMetaReg });
  expect(badAddl.parse({ a: 1 })).toEqual({ a: 1 });
  expect(badMetaReg.get(badAddl)).toBeUndefined();
  const badPropNull = fromJSONSchema({ type: "object", propertyNames: null } as any, { registry: badMetaReg });
  expect(badPropNull.parse({ a: 1 })).toEqual({ a: 1 });
  expect(badMetaReg.get(badPropNull)).toBeUndefined();
  const badPropArr = fromJSONSchema({ type: "object", propertyNames: ["x"] } as any, { registry: badMetaReg });
  expect(badPropArr.parse({ a: 1 })).toEqual({ a: 1 });
  expect(badMetaReg.get(badPropArr)).toBeUndefined();

  const reg = z.registry<Record<string, unknown>>();
  const keys = {
    $schema: "http://json-schema.org/draft-04/schema#",
    $ref: "#/$defs/Polluted",
    not: {},
    unevaluatedProperties: false,
    default: "polluted",
    readOnly: true,
    nullable: true,
    description: "polluted",
    contentEncoding: "base64",
    minLength: 99,
    additionalProperties: false,
    allOf: [{ type: "number" }],
  };
  let strSchema: z.ZodType;
  let objSchema: z.ZodType;
  let meta: Record<string, unknown> | undefined;
  Object.assign(Object.prototype, keys);
  try {
    strSchema = fromJSONSchema({ type: "string" }, { registry: reg });
    objSchema = fromJSONSchema(
      { type: "object", properties: { a: { type: "string" } }, propertyNames: { minLength: 1 } },
      { registry: reg }
    );
    meta = reg.get(objSchema);
  } finally {
    for (const k of Object.keys(keys)) delete (Object.prototype as any)[k];
  }
  expect(strSchema.parse("a")).toBe("a");
  expect(strSchema.safeParse(undefined).success).toBe(false);
  expect(strSchema.safeParse(null).success).toBe(false);
  expect(strSchema.description).toBeUndefined();
  expect(reg.get(strSchema)).toBeUndefined();

  const parsedObj = objSchema.parse({ a: "ok", extra: 1 }) as Record<string, unknown>;
  expect(parsedObj).toEqual({ a: "ok", extra: 1 });
  expect(Object.isFrozen(parsedObj)).toBe(false);
  expect(meta).toEqual({ propertyNames: { minLength: 1 } });
});

test("fromJSONSchema cloneJSON input validation, callable toJSON, and assignProp safety", () => {
  for (const bad of [undefined, () => {}, Symbol("s"), 1n]) {
    expect(() => fromJSONSchema(bad as any)).toThrow("fromJSONSchema input is not valid JSON");
  }
  const cyc: Record<string, unknown> = { type: "object" };
  cyc.self = cyc;
  expect(() => fromJSONSchema(cyc as any)).toThrow("fromJSONSchema input is not valid JSON");

  const fnSchema = Object.assign(() => {}, { toJSON: () => ({ type: "string", minLength: 2, maxLength: 5 }) });
  const parsedFn = fromJSONSchema(fnSchema as any);
  expect(parsedFn.parse("abc")).toBe("abc");
  expect(parsedFn.safeParse("a").success).toBe(false);

  // assignProp guards inherited setters on Object.prototype while fast-assigning clean keys
  let setterHits = 0;
  Object.defineProperty(Object.prototype, "__zodAssignGuard", {
    configurable: true,
    set() {
      setterHits++;
    },
  });
  const target: Record<string, unknown> = {};
  try {
    z.core.util.assignProp(target, "__zodAssignGuard", 1);
    z.core.util.assignProp(target, "__proto__", { p: 1 });
    z.core.util.assignProp(target, "clean", 2);
  } finally {
    delete (Object.prototype as any).__zodAssignGuard;
  }
  const protoKey = "__proto__";
  expect(setterHits).toBe(0);
  expect(target.__zodAssignGuard).toBe(1);
  expect(Object.prototype.hasOwnProperty.call(target, protoKey)).toBe(true);
  expect(target[protoKey]).toEqual({ p: 1 });
  expect(target.clean).toBe(2);
});

test("fromJSONSchema clean-proto fast path falls back on enumerable built-ins, non-enumerable keywords, and toJSON pollution", () => {
  // enumerable Object.prototype built-in must not leak into shape or metadata
  const origToString = Object.getOwnPropertyDescriptor(Object.prototype, "toString")!;
  let enumLeakSchema: any;
  let enumLeakMeta: any;
  Object.defineProperty(Object.prototype, "toString", { ...origToString, enumerable: true });
  try {
    enumLeakSchema = fromJSONSchema({
      type: "object",
      properties: { a: { type: "string", $id: "id-a", contentEncoding: "base64", "x-tag": 1 } },
      required: ["a"],
    });
    enumLeakMeta = z.globalRegistry.get((enumLeakSchema as z.ZodObject).shape.a);
  } finally {
    Object.defineProperty(Object.prototype, "toString", origToString);
  }
  expect(Object.keys((enumLeakSchema as z.ZodObject).shape)).toEqual(["a"]);
  expect(enumLeakMeta).toEqual({ $id: "id-a", contentEncoding: "base64", "x-tag": 1 });

  // non-enumerable keyword on Object.prototype must not affect conversion
  let nonEnumSchema: any;
  Object.defineProperty(Object.prototype, "minLength", { value: 99, enumerable: false, configurable: true });
  try {
    nonEnumSchema = fromJSONSchema({ type: "string" });
  } finally {
    delete (Object.prototype as any).minLength;
  }
  expect(nonEnumSchema.parse("a")).toBe("a");

  // pollution triggered inside toJSON during cloneJSON must still trigger nullCopy fallback
  let toJsonSchema: any;
  try {
    toJsonSchema = fromJSONSchema({
      toJSON() {
        (Object.prototype as any).maxLength = 1;
        return { type: "string" };
      },
    } as any);
  } finally {
    delete (Object.prototype as any).maxLength;
  }
  expect(toJsonSchema.parse("long-string")).toBe("long-string");

  // non-object `properties` must not leak inherited Array.prototype keys when Object.prototype is clean
  let arrPropsSchema: any;
  (Array.prototype as any).__zodExtraProp = { type: "number" };
  try {
    arrPropsSchema = fromJSONSchema({ type: "object", properties: [] as any });
  } finally {
    delete (Array.prototype as any).__zodExtraProp;
  }
  expect(Object.keys((arrPropsSchema as z.ZodObject).shape)).toEqual([]);

  // carried `const`/`enum` metadata must not trigger inherited setters on Object.prototype
  let setterHits = 0;
  let carriedMetaRes: any;
  const reg = z.registry<Record<string, unknown>>();
  Object.defineProperty(Object.prototype, "const", {
    configurable: true,
    set() {
      setterHits++;
    },
  });
  try {
    const s = fromJSONSchema({ const: { a: 1 }, title: "T" }, { registry: reg });
    carriedMetaRes = reg.get(s);
  } finally {
    delete (Object.prototype as any).const;
  }
  expect(setterHits).toBe(0);
  expect(carriedMetaRes).toEqual({ title: "T", const: { a: 1 } });

  // uniqueItems distinguishes strings from symbols and distinct symbol/function identities
  const uniq = fromJSONSchema({ type: "array", uniqueItems: true });
  const sym = Symbol("x");
  const fn = () => 1;
  expect(uniq.safeParse(["Symbol(x)", sym]).success).toBe(true);
  expect(uniq.safeParse([Symbol("x"), Symbol("x")]).success).toBe(true);
  expect(uniq.safeParse([sym, sym]).success).toBe(false);
  expect(uniq.safeParse([() => 1, () => 1]).success).toBe(true);
  expect(uniq.safeParse([fn, fn]).success).toBe(false);
});
