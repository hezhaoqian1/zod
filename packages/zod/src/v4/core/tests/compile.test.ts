import { expect, expectTypeOf, test } from "vitest";

import * as z from "../../index.js";
import {
  INVALID,
  ZodCompileAsyncError,
  ZodCompileUnsupportedError,
  compile,
  compileFn,
  withParser,
} from "../compile.js";
import { $ZodAsyncError } from "../core.js";

// Differential helper: assert compiled schema matches the original on a value.
function expectMatch(schema: z.ZodType, value: unknown) {
  const compiled = compile(schema);
  const original = schema.safeParse(value);
  const fast = compiled.safeParse(value);

  expect(fast.success).toBe(original.success);
  if (original.success && fast.success) {
    expect(fast.data).toEqual(original.data);
  } else if (!original.success && !fast.success) {
    expect(fast.error.issues).toEqual(original.error.issues);
  }
}

// Parse and assert success; return the parsed data for further assertions.
function valid<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(`expected success, got issues: ${JSON.stringify(result.error.issues)}`);
  }
  return result.data;
}

// Parse and assert failure.
function invalid(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  expect(result.success).toBe(false);
}

// === Primitives ===

test("string", () => {
  const aot = compile(z.string());
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, "")).toBe("");
  invalid(aot, 123);
  invalid(aot, null);
  invalid(aot, undefined);
});

test("number", () => {
  const aot = compile(z.number());
  expect(valid(aot, 123)).toBe(123);
  expect(valid(aot, 0)).toBe(0);
  expect(valid(aot, -5.5)).toBe(-5.5);
  invalid(aot, Number.NaN); // z.number() rejects NaN
  invalid(aot, Number.POSITIVE_INFINITY); // z.number() rejects Infinity
  invalid(aot, Number.NEGATIVE_INFINITY);
  invalid(aot, "123");
  invalid(aot, null);
});

test("boolean", () => {
  const aot = compile(z.boolean());
  expect(valid(aot, true)).toBe(true);
  expect(valid(aot, false)).toBe(false);
  invalid(aot, 1);
  invalid(aot, "true");
});

test("bigint", () => {
  const aot = compile(z.bigint());
  expect(valid(aot, 123n)).toBe(123n);
  expect(valid(aot, 0n)).toBe(0n);
  invalid(aot, 123);
  invalid(aot, "123");
});

test("symbol", () => {
  const aot = compile(z.symbol());
  const sym = Symbol();
  expect(valid(aot, sym)).toBe(sym);
  const namedSym = Symbol.for("test");
  expect(valid(aot, namedSym)).toBe(namedSym);
  invalid(aot, "symbol");
});

test("undefined", () => {
  const aot = compile(z.undefined());
  expect(valid(aot, undefined)).toBe(undefined);
  invalid(aot, null);
  invalid(aot, 0);
});

test("null", () => {
  const aot = compile(z.null());
  expect(valid(aot, null)).toBe(null);
  invalid(aot, undefined);
  invalid(aot, 0);
});

test("void", () => {
  const aot = compile(z.void());
  expect(valid(aot, undefined)).toBe(undefined);
  invalid(aot, null);
  invalid(aot, 0);
});

test("nan", () => {
  const aot = compile(z.nan());
  expect(Number.isNaN(valid(aot, Number.NaN))).toBe(true);
  expect(Number.isNaN(valid(aot, Number.NaN))).toBe(true);
  invalid(aot, 0);
  invalid(aot, Number.POSITIVE_INFINITY);
  invalid(aot, "NaN");
});

test("date", () => {
  const aot = compile(z.date());
  const d1 = new Date();
  expect(valid(aot, d1)).toBe(d1);
  const d2 = new Date(0);
  expect(valid(aot, d2)).toBe(d2);
  invalid(aot, new Date("invalid")); // Invalid date
  invalid(aot, "2024-01-01");
  invalid(aot, Date.now());
});

// === Special Types ===

test("any", () => {
  const aot = compile(z.any());
  expect(valid(aot, null)).toBe(null);
  expect(valid(aot, undefined)).toBe(undefined);
  expect(valid(aot, 123)).toBe(123);
  expect(valid(aot, { nested: { deep: true } })).toEqual({ nested: { deep: true } });
});

test("unknown", () => {
  const aot = compile(z.unknown());
  expect(valid(aot, null)).toBe(null);
  expect(valid(aot, undefined)).toBe(undefined);
  expect(valid(aot, 123)).toBe(123);
});

test("never", () => {
  const aot = compile(z.never());
  invalid(aot, null);
  invalid(aot, undefined);
  invalid(aot, 123);
});

// === Literal ===

test("literal string", () => {
  const aot = compile(z.literal("hello"));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "Hello");
  invalid(aot, "");
});

test("literal number", () => {
  const aot = compile(z.literal(42));
  expect(valid(aot, 42)).toBe(42);
  invalid(aot, 43);
  invalid(aot, "42");
});

test("literal boolean", () => {
  const aot = compile(z.literal(true));
  expect(valid(aot, true)).toBe(true);
  invalid(aot, false);
});

test("literal null", () => {
  const aot = compile(z.literal(null));
  expect(valid(aot, null)).toBe(null);
  invalid(aot, undefined);
});

test("literal bigint", () => {
  const aot = compile(z.literal(100n));
  expect(valid(aot, 100n)).toBe(100n);
  invalid(aot, 100);
  invalid(aot, 101n);
});

// === Enum ===

test("enum", () => {
  const aot = compile(z.enum(["a", "b", "c"]));
  expect(valid(aot, "a")).toBe("a");
  expect(valid(aot, "b")).toBe("b");
  expect(valid(aot, "c")).toBe("c");
  invalid(aot, "d");
  invalid(aot, "A");
  invalid(aot, 1);
});

// === Wrapper Types ===

test("readonly", () => {
  const aot = compile(z.readonly(z.string()));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, 123);
});

test("default", () => {
  const aot = compile(z.string().default("hello"));
  expect(valid(aot, "world")).toBe("world");
  expect(valid(aot, undefined)).toBe("hello"); // default applies
  invalid(aot, 123);
});

test("prefault", () => {
  const aot = compile(z.string().trim().prefault("  hello  "));
  expect(valid(aot, "world")).toBe("world");
  expect(valid(aot, undefined)).toBe("hello");
  invalid(aot, 123);
});

test("nonoptional", () => {
  const aot = compile(z.string().optional().nonoptional());
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, undefined); // nonoptional rejects undefined
  invalid(aot, 123);
});

test("nonoptional judges the inner's output, not its input", () => {
  // An inner catch turns a *defined* input into undefined, which must still be rejected; an inner default turns an absent input into a value, which must be accepted. Testing the input alone got both backwards.
  const caught = z
    .string()
    .min(2)
    .max(8)
    .prefault("abc")
    .catch(undefined as any)
    .optional()
    .nonoptional();
  for (const input of ["abc", "abcdefghij", "a", undefined]) expectMatch(caught, input);

  expectMatch(
    z
      .string()
      .transform(() => undefined)
      .nonoptional(),
    "s"
  );
  for (const input of [undefined, "y", 1]) expectMatch(z.string().default("x").nonoptional(), input);
});

test("a nonoptional object key whose inner supplies a value still needs the key", () => {
  // The runtime separates an absent key from an explicit undefined here: absent fails, explicit undefined takes the default. The fast path has to as well.
  const prop = z
    .literal("lit")
    .default("other" as any)
    .optional()
    .nonoptional();
  const schema = z.object({ k1: prop });
  expectMatch(schema, {});
  expectMatch(schema, { k1: undefined });
  expectMatch(schema, { k1: "lit" });
  expectMatch(prop, undefined);
});

test("success", () => {
  const aot = compile(z.success(z.string()));
  expect(valid(aot, "hello")).toBe(true);
  invalid(aot, 123);
  expectMatch(z.success(z.string()), "hello");
  expectMatch(z.success(z.string()), 123);
  expectMatch(z.object({ ok: z.success(z.number()) }), { ok: 5 });
});

// === Optional & Nullable ===

test("optional", () => {
  const aot = compile(z.optional(z.string()));
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, undefined)).toBe(undefined);
  invalid(aot, null);
  invalid(aot, 123);
});

test("nullable", () => {
  const aot = compile(z.nullable(z.string()));
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, null)).toBe(null);
  invalid(aot, undefined);
  invalid(aot, 123);
});

// === Array ===

test("array of strings", () => {
  const aot = compile(z.array(z.string()));
  expect(valid(aot, [])).toEqual([]);
  expect(valid(aot, ["a", "b"])).toEqual(["a", "b"]);
  invalid(aot, [1, 2]);
  invalid(aot, ["a", 1]);
  invalid(aot, "not array");
});

test("array of objects", () => {
  const aot = compile(z.array(z.object({ id: z.number() })));
  expect(valid(aot, [{ id: 1 }, { id: 2 }])).toEqual([{ id: 1 }, { id: 2 }]);
  invalid(aot, [{ id: "1" }]);
  invalid(aot, [{}]);
});

// === Object ===

test("simple object", () => {
  const aot = compile(z.object({ name: z.string(), age: z.number() }));
  expect(valid(aot, { name: "Alice", age: 30 })).toEqual({ name: "Alice", age: 30 });
  expect(valid(aot, { name: "Bob", age: 25, extra: true })).toEqual({ name: "Bob", age: 25 }); // strip mode
  invalid(aot, { name: "Charlie" });
  invalid(aot, { name: 123, age: 30 });
  invalid(aot, null);
  invalid(aot, []);
});

test("nested object", () => {
  const aot = compile(
    z.object({
      user: z.object({
        name: z.string(),
        address: z.object({
          city: z.string(),
        }),
      }),
    })
  );
  expect(valid(aot, { user: { name: "Alice", address: { city: "NYC" } } })).toEqual({
    user: { name: "Alice", address: { city: "NYC" } },
  });
  invalid(aot, { user: { name: "Alice", address: {} } });
});

test("object with optional property", () => {
  const aot = compile(z.object({ name: z.string(), age: z.optional(z.number()) }));
  expect(valid(aot, { name: "Alice" })).toEqual({ name: "Alice" });
  expect(valid(aot, { name: "Alice", age: 30 })).toEqual({ name: "Alice", age: 30 });
  expect(valid(aot, { name: "Alice", age: undefined })).toEqual({ name: "Alice", age: undefined });
  invalid(aot, { name: "Alice", age: "30" });
});

test("object required undefined-accepting properties distinguish absence", () => {
  const cases = [
    z.object({ value: z.undefined() }),
    z.object({ value: z.union([z.string(), z.undefined()]) }),
    z.object({ value: z.any() }),
    z.object({ value: z.unknown() }),
  ];

  for (const schema of cases) {
    const aot = compile(schema);
    invalid(aot, {});
    expect(valid(aot, { value: undefined })).toEqual({ value: undefined });
  }
});

test("strictObject", () => {
  const aot = compile(z.strictObject({ name: z.string() }));
  expect(valid(aot, { name: "Alice" })).toEqual({ name: "Alice" });
  invalid(aot, { name: "Alice", extra: true });
  invalid(aot, {});
});

test("strictObject with optional", () => {
  const aot = compile(z.strictObject({ name: z.string(), age: z.optional(z.number()) }));
  expect(valid(aot, { name: "Alice" })).toEqual({ name: "Alice" });
  expect(valid(aot, { name: "Alice", age: 30 })).toEqual({ name: "Alice", age: 30 });
  invalid(aot, { name: "Alice", extra: true });
});

test("looseObject", () => {
  const aot = compile(z.looseObject({ name: z.string() }));
  expect(valid(aot, { name: "Alice" })).toEqual({ name: "Alice" });
  expect(valid(aot, { name: "Alice", extra: true })).toEqual({ name: "Alice", extra: true });
  invalid(aot, {});
});

test("object with catchall", () => {
  const aot = compile(z.object({ name: z.string() }).catchall(z.number()));
  expect(valid(aot, { name: "Alice" })).toEqual({ name: "Alice" });
  expect(valid(aot, { name: "Alice", age: 30 })).toEqual({ name: "Alice", age: 30 });
  invalid(aot, { name: "Alice", age: "30" });
});

// === Matches Zod behavior ===

test("matches Zod: primitives", () => {
  expectMatch(z.string(), "hello");
  expectMatch(z.string(), 123);
  expectMatch(z.number(), 123);
  expectMatch(z.number(), Number.NaN);
  expectMatch(z.boolean(), true);
  expectMatch(z.boolean(), 1);
});

test("matches Zod: void/nan/date", () => {
  expectMatch(z.void(), undefined);
  expectMatch(z.void(), null);
  expectMatch(z.nan(), Number.NaN);
  expectMatch(z.nan(), 0);
  expectMatch(z.date(), new Date());
  expectMatch(z.date(), new Date("invalid"));
  expectMatch(z.date(), "2024-01-01");
});

test("matches Zod: complex schema", () => {
  const schema = z.strictObject({
    id: z.number(),
    name: z.string(),
    tags: z.array(z.string()),
    nested: z.object({
      active: z.boolean(),
    }),
  });

  expectMatch(schema, { id: 1, name: "test", tags: ["a"], nested: { active: true } });
  expectMatch(schema, { id: 1, name: "test", tags: ["a"], nested: { active: true }, extra: "x" });
  expectMatch(schema, { id: "1", name: "test", tags: ["a"], nested: { active: true } });
});

// === Checks ===

test("number min/max", () => {
  const aot = compile(z.number().min(0).max(100));
  expect(valid(aot, 50)).toBe(50);
  expect(valid(aot, 0)).toBe(0);
  expect(valid(aot, 100)).toBe(100);
  invalid(aot, -1);
  invalid(aot, 101);
});

test("number exclusive min/max", () => {
  const aot = compile(z.number().gt(0).lt(100));
  expect(valid(aot, 50)).toBe(50);
  expect(valid(aot, 1)).toBe(1);
  expect(valid(aot, 99)).toBe(99);
  invalid(aot, 0);
  invalid(aot, 100);
});

test("number int", () => {
  const aot = compile(z.number().int());
  expect(valid(aot, 5)).toBe(5);
  expect(valid(aot, -10)).toBe(-10);
  invalid(aot, 5.5);
});

test("number multipleOf", () => {
  const aot = compile(z.number().multipleOf(5));
  expect(valid(aot, 0)).toBe(0);
  expect(valid(aot, 5)).toBe(5);
  expect(valid(aot, 10)).toBe(10);
  invalid(aot, 7);
});

test("string length checks", () => {
  const aot = compile(z.string().min(3).max(10));
  expect(valid(aot, "abc")).toBe("abc");
  expect(valid(aot, "0123456789")).toBe("0123456789");
  invalid(aot, "ab");
  invalid(aot, "01234567890");
});

test("string exact length", () => {
  const aot = compile(z.string().length(5));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "hi");
  invalid(aot, "toolong");
});

test("string regex", () => {
  const aot = compile(z.string().regex(/^[a-z]+$/));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "Hello");
  invalid(aot, "hello123");
});

test("string startsWith/endsWith/includes", () => {
  const aot = compile(z.string().startsWith("hello").endsWith("world").includes("beautiful"), { strict: true });
  expect(valid(aot, "hello beautiful world")).toBe("hello beautiful world");
  expect(valid(aot, "hello\nbeautiful\nworld")).toBe("hello\nbeautiful\nworld");
  invalid(aot, "hello world");
  invalid(aot, "beautiful world");

  // empty suffix/prefix/substring must match "" and non-empty strings
  for (const s of [z.string().endsWith(""), z.string().startsWith(""), z.string().includes("")]) {
    expectMatch(s, "");
    expectMatch(s, "abc");
  }

  // includes position parity (newlines, negative, 0, fractional, out-of-bounds)
  for (const pos of [2, 0, -2, 2.7, 99]) {
    const s = z.string().includes("x", { position: pos });
    for (const input of ["\n\nx", "xa", "abx", "x", ""]) expectMatch(s, input);
  }
  for (const pos of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const s = z.string().includes("x", { position: pos });
    expect(() => compileFn(s)).toThrow(ZodCompileUnsupportedError);
    expectMatch(s, "x");
    expectMatch(s, "");
  }

  // endsWith must run in linear time, not O(n^2) regex backtracking
  const bang = compile(z.string().endsWith("!"), { strict: true });
  const start = performance.now();
  invalid(bang, "a".repeat(50_000));
  expect(performance.now() - start).toBeLessThan(50);
});

test("string lowercase/uppercase", () => {
  const lower = compile(z.string().lowercase());
  expect(valid(lower, "hello")).toBe("hello");
  invalid(lower, "Hello");

  const upper = compile(z.string().uppercase());
  expect(valid(upper, "HELLO")).toBe("HELLO");
  invalid(upper, "Hello");
});

test("array length checks", () => {
  const aot = compile(z.array(z.number()).min(1).max(3));
  expect(valid(aot, [1])).toEqual([1]);
  expect(valid(aot, [1, 2, 3])).toEqual([1, 2, 3]);
  invalid(aot, []);
  invalid(aot, [1, 2, 3, 4]);
});

test("bigint min/max", () => {
  const aot = compile(z.bigint().min(0n).max(100n));
  expect(valid(aot, 50n)).toBe(50n);
  expect(valid(aot, 0n)).toBe(0n);
  invalid(aot, -1n);
  invalid(aot, 101n);
});

test("matches Zod: checks", () => {
  const schema = z
    .string()
    .min(3)
    .max(10)
    .regex(/^[a-z]+$/);
  expectMatch(schema, "hello");
  expectMatch(schema, "ab");
  expectMatch(schema, "Hello");
  expectMatch(schema, "toolongstring");
});

test("custom refine", () => {
  const aot = compile(z.string().refine((x) => x.length > 3));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "abc");
  invalid(aot, "ab");
});

test("custom refine with object", () => {
  const aot = compile(
    z
      .object({
        password: z.string(),
        confirm: z.string(),
      })
      .refine((data) => data.password === data.confirm)
  );
  expect(valid(aot, { password: "secret", confirm: "secret" })).toEqual({ password: "secret", confirm: "secret" });
  invalid(aot, { password: "secret", confirm: "wrong" });
});

// === String Formats ===

test("email", () => {
  const aot = compile(z.email());
  expect(valid(aot, "test@example.com")).toBe("test@example.com");
  expect(valid(aot, "user.name+tag@example.co.uk")).toBe("user.name+tag@example.co.uk");
  invalid(aot, "invalid");
  invalid(aot, "@example.com");
  invalid(aot, 123);
});

test("uuid", () => {
  const aot = compile(z.uuid());
  expect(valid(aot, "550e8400-e29b-41d4-a716-446655440000")).toBe("550e8400-e29b-41d4-a716-446655440000");
  expect(valid(aot, "00000000-0000-0000-0000-000000000000")).toBe("00000000-0000-0000-0000-000000000000");
  invalid(aot, "not-a-uuid");
  invalid(aot, "550e8400-e29b-41d4-a716");
});

test("url", () => {
  const aot = compile(z.url());
  expect(valid(aot, "https://example.com")).toBe("https://example.com");
  expect(valid(aot, "  https://example.com  ")).toBe("https://example.com");
  expect(valid(aot, "http://localhost:3000/path")).toBe("http://localhost:3000/path");
  invalid(aot, "not a url");
  invalid(aot, "example.com");
});

test("ipv4", () => {
  const aot = compile(z.ipv4());
  expect(valid(aot, "192.168.1.1")).toBe("192.168.1.1");
  expect(valid(aot, "0.0.0.0")).toBe("0.0.0.0");
  expect(valid(aot, "255.255.255.255")).toBe("255.255.255.255");
  invalid(aot, "192.168.1");
  invalid(aot, "256.0.0.0");
});

test("matches Zod: string formats", () => {
  expectMatch(z.email(), "test@example.com");
  expectMatch(z.email(), "invalid");
  expectMatch(z.uuid(), "550e8400-e29b-41d4-a716-446655440000");
  expectMatch(z.uuid(), "not-a-uuid");
  // z.url() intentionally throws at compile time (see "url is unsupported").
});

// === Tuple ===

test("tuple basic", () => {
  const aot = compile(z.tuple([z.string(), z.number()]));
  expect(valid(aot, ["hello", 42])).toEqual(["hello", 42]);
  invalid(aot, ["hello", "world"]);
  invalid(aot, ["hello"]);
  invalid(aot, ["hello", 42, "extra"]);
  invalid(aot, {});
});

test("tuple with rest", () => {
  const aot = compile(z.tuple([z.string(), z.number()]).rest(z.boolean()));
  expect(valid(aot, ["hello", 42])).toEqual(["hello", 42]);
  expect(valid(aot, ["hello", 42, true])).toEqual(["hello", 42, true]);
  expect(valid(aot, ["hello", 42, true, false])).toEqual(["hello", 42, true, false]);
  invalid(aot, ["hello", 42, "extra"]);
  invalid(aot, ["hello"]);
});

test("tuple empty", () => {
  const aot = compile(z.tuple([]));
  expect(valid(aot, [])).toEqual([]);
  invalid(aot, ["extra"]);
});

test("matches Zod: tuple", () => {
  const schema = z.tuple([z.string(), z.number()]).rest(z.boolean());
  expectMatch(schema, ["hello", 42]);
  expectMatch(schema, ["hello", 42, true, false]);
  expectMatch(schema, ["hello", 42, "not boolean"]);
  expectMatch(schema, ["hello"]);

  const unkRest = z.tuple([z.unknown()]).rest(z.string());
  expectMatch(unkRest, []);
  expectMatch(unkRest, [undefined]);
  expectMatch(unkRest, [undefined, "ok"]);

  const undefRest = z.tuple([z.undefined()]).rest(z.string());
  expectMatch(undefRest, []);
  expectMatch(undefRest, [undefined]);

  const defRest = z.tuple([z.string(), z.string().default("d")]).rest(z.number());
  expectMatch(defRest, []);
  expectMatch(defRest, ["a"]);
  expectMatch(defRest, ["a", "b", 1]);
});

// === Union ===

test("union of primitives", () => {
  const aot = compile(z.union([z.string(), z.number()]));
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, 42)).toBe(42);
  invalid(aot, true);
  invalid(aot, null);
});

test("union of literals (Set optimization)", () => {
  const aot = compile(z.union([z.literal("a"), z.literal("b"), z.literal("c")]));
  expect(valid(aot, "a")).toBe("a");
  expect(valid(aot, "b")).toBe("b");
  expect(valid(aot, "c")).toBe("c");
  invalid(aot, "d");
});

test("union single option", () => {
  const aot = compile(z.union([z.string()]));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, 42);
});

test("union with objects", () => {
  const aot = compile(
    z.union([
      z.object({ type: z.literal("a"), value: z.string() }),
      z.object({ type: z.literal("b"), value: z.number() }),
    ])
  );
  expect(valid(aot, { type: "a", value: "hello" })).toEqual({ type: "a", value: "hello" });
  expect(valid(aot, { type: "b", value: 42 })).toEqual({ type: "b", value: 42 });
  invalid(aot, { type: "a", value: 42 });
  invalid(aot, { type: "c", value: "hello" });
});

test("matches Zod: union", () => {
  const schema = z.union([z.string(), z.number(), z.null()]);
  expectMatch(schema, "hello");
  expectMatch(schema, 42);
  expectMatch(schema, null);
  expectMatch(schema, true);
  expectMatch(schema, undefined);
});

// === Intersection ===

test("intersection of objects", () => {
  const aot = compile(z.intersection(z.object({ name: z.string() }), z.object({ age: z.number() })));
  expect(valid(aot, { name: "Alice", age: 30 })).toEqual({ name: "Alice", age: 30 });
  invalid(aot, { name: "Alice" });
  invalid(aot, { age: 30 });
});

test("intersection deep merge", () => {
  const aot = compile(
    z.intersection(z.object({ nested: z.object({ a: z.string() }) }), z.object({ nested: z.object({ b: z.number() }) }))
  );
  expect(valid(aot, { nested: { a: "x", b: 1 } })).toEqual({ nested: { a: "x", b: 1 } });
});

// === Record ===

test("record basic", () => {
  const aot = compile(z.record(z.string(), z.number()));
  expect(valid(aot, {})).toEqual({});
  expect(valid(aot, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  invalid(aot, { a: "hello" });
  invalid(aot, null);
  invalid(aot, []);
});

test("record with enum keys", () => {
  // Records with enum/literal keys have exhaustive semantics: every enum value must be present in the input. Compile currently forces fallback for this case (see compile.ts generateRecordCheck), so behavior matches the runtime by delegation.
  const aot = compile(z.record(z.enum(["a", "b"]), z.number()));
  expect(valid(aot, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  invalid(aot, { a: 1 }); // missing required key b
  invalid(aot, { c: 3 }); // unknown key
});

test("matches Zod: record", () => {
  const schema = z.record(z.string(), z.number());
  expectMatch(schema, {});
  expectMatch(schema, { a: 1, b: 2 });
  expectMatch(schema, { a: "hello" });
});

// === Map ===

test("map basic", () => {
  const aot = compile(z.map(z.string(), z.number()));
  expect(valid(aot, new Map())).toEqual(new Map());
  expect(
    valid(
      aot,
      new Map([
        ["a", 1],
        ["b", 2],
      ])
    )
  ).toEqual(
    new Map([
      ["a", 1],
      ["b", 2],
    ])
  );
  invalid(aot, new Map([["a", "hello"]]));
  invalid(aot, new Map([[1, 1]]));
  invalid(aot, {});
});

test("matches Zod: map", () => {
  const schema = z.map(z.string(), z.number());
  expectMatch(schema, new Map());
  expectMatch(schema, new Map([["a", 1]]));
  expectMatch(schema, new Map([["a", "hello"]]));
  expectMatch(schema, {});
});

// === Set ===

test("set basic", () => {
  const aot = compile(z.set(z.number()));
  expect(valid(aot, new Set())).toEqual(new Set());
  expect(valid(aot, new Set([1, 2, 3]))).toEqual(new Set([1, 2, 3]));
  invalid(aot, new Set(["hello"]));
  invalid(aot, []);
});

test("set size checks", () => {
  const aot = compile(z.set(z.number()).min(1).max(3));
  expect(valid(aot, new Set([1]))).toEqual(new Set([1]));
  expect(valid(aot, new Set([1, 2, 3]))).toEqual(new Set([1, 2, 3]));
  invalid(aot, new Set());
  invalid(aot, new Set([1, 2, 3, 4]));
});

test("matches Zod: set", () => {
  const schema = z.set(z.string());
  expectMatch(schema, new Set());
  expectMatch(schema, new Set(["a", "b"]));
  expectMatch(schema, new Set([1, 2]));
  expectMatch(schema, []);
});

// === Template Literal ===

test("template literal basic", () => {
  const aot = compile(z.templateLiteral([z.literal("hello"), z.literal("-"), z.literal("world")]));
  expect(valid(aot, "hello-world")).toBe("hello-world");
  invalid(aot, "hello-world!");
  invalid(aot, "helloworld");
  invalid(aot, 123);
});

test("template literal with types", () => {
  const aot = compile(z.templateLiteral(["user-", z.number()]));
  expect(valid(aot, "user-123")).toBe("user-123");
  expect(valid(aot, "user-0")).toBe("user-0");
  invalid(aot, "user-abc");
  invalid(aot, "admin-123");
});

test("matches Zod: template literal", () => {
  const schema = z.templateLiteral(["id-", z.number()]);
  expectMatch(schema, "id-123");
  expectMatch(schema, "id-abc");
  expectMatch(schema, "other-123");
});

// === Lazy ===

test("lazy basic", () => {
  const aot = compile(z.lazy(() => z.string()));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, 123);
});

test("lazy recursive schemas are refused, and still parse through the runtime", () => {
  interface Node {
    value: string;
    next?: Node | undefined;
  }
  const nodeSchema: z.ZodType<Node> = z.object({
    value: z.string(),
    next: z.lazy(() => nodeSchema).optional(),
  });

  // A recursive schema is re-entered by a single parse, which is how the runtime memoizer terminates input containing a reference cycle. That state is keyed on the parse context, and the fast path has none, so it declines the schema rather than following the cycle until the stack runs out.
  expect(() => compile(nodeSchema, { strict: true })).toThrow(ZodCompileUnsupportedError);

  expect(valid(nodeSchema, { value: "a" })).toEqual({ value: "a" });
  expect(valid(nodeSchema, { value: "a", next: { value: "b" } })).toEqual({ value: "a", next: { value: "b" } });
  invalid(nodeSchema, { value: "a", next: { value: 123 } });
  invalid(nodeSchema, { value: 123 });

  // The case the refusal exists for: cyclic input parses instead of crashing.
  const cyclic: any = { value: "a" };
  cyclic.next = cyclic;
  expect(() => nodeSchema.parse(cyclic)).not.toThrow();
});

test("compiling before a lazy's target is declared leaves the schema parsing", () => {
  const parent = z.object({ child: z.lazy(() => child) });
  const refused = compile(parent);
  const child = z.object({ name: z.string() });

  const input = { child: { name: "a" } };
  expect(refused).toBe(parent);
  expect(parent.parse(input)).toEqual(input);
  // the refusal latches nothing, so compiling once the target exists gets the fast path
  expect(compile(parent)).not.toBe(parent);
});

test("matches Zod: lazy", () => {
  const schema = z.lazy(() => z.string());
  expectMatch(schema, "hello");
  expectMatch(schema, 123);
});

// === Pipe ===

test("pipe without transform", () => {
  // Pipe with both schemas validating the same type
  const aot = compile(z.string().pipe(z.string().min(3)));
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "ab");
  invalid(aot, 123);
});

test("matches Zod: pipe without transform", () => {
  const schema = z.string().pipe(z.string().min(3));
  expectMatch(schema, "hello");
  expectMatch(schema, "ab");
  expectMatch(schema, 123);
});

// === Custom / Instanceof ===

test("instanceof", () => {
  class MyClass {
    value: number;
    constructor(v: number) {
      this.value = v;
    }
  }

  const aot = compile(z.instanceof(MyClass));
  const instance = new MyClass(1);
  expect(valid(aot, instance)).toBe(instance);
  invalid(aot, { value: 1 });
  invalid(aot, null);
});

test("instanceof Date", () => {
  const aot = compile(z.instanceof(Date));
  const d = new Date();
  expect(valid(aot, d)).toBe(d);
  invalid(aot, "2024-01-01");
  invalid(aot, {});
});

test("matches Zod: instanceof", () => {
  class Test {}
  const schema = z.instanceof(Test);
  expectMatch(schema, new Test());
  expectMatch(schema, {});
  expectMatch(schema, null);
});

// === Bigint Format Checks ===

test("bigint int64 format", () => {
  const aot = compile(z.int64());
  expect(valid(aot, 0n)).toBe(0n);
  expect(valid(aot, 9223372036854775807n)).toBe(9223372036854775807n);
  expect(valid(aot, -9223372036854775808n)).toBe(-9223372036854775808n);
  invalid(aot, 9223372036854775808n); // too big
  invalid(aot, -9223372036854775809n); // too small
});

test("bigint uint64 format", () => {
  const aot = compile(z.uint64());
  expect(valid(aot, 0n)).toBe(0n);
  expect(valid(aot, 18446744073709551615n)).toBe(18446744073709551615n);
  invalid(aot, -1n); // negative
  invalid(aot, 18446744073709551616n); // too big
});

test("matches Zod: bigint format", () => {
  const schema = z.int64();
  expectMatch(schema, 0n);
  expectMatch(schema, 9223372036854775807n);
  expectMatch(schema, 9223372036854775808n);
});

// === Nullish (combines optional + nullable) ===

test("nullish", () => {
  const aot = compile(z.string().nullish());
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, null)).toBe(null);
  expect(valid(aot, undefined)).toBe(undefined);
  invalid(aot, 123);
});

test("matches Zod: nullish", () => {
  const schema = z.string().nullish();
  expectMatch(schema, "hello");
  expectMatch(schema, null);
  expectMatch(schema, undefined);
  expectMatch(schema, 123);
});

// === Codec (extends pipe with transform) ===
// Note: Codecs involve transforms, so AOT validates input and executes transforms.

test("codec validates and transforms", () => {
  // stringbool is a codec from string to boolean
  const aot = compile(z.stringbool());
  expect(valid(aot, "true")).toBe(true);
  expect(valid(aot, "false")).toBe(false);
  expect(valid(aot, "1")).toBe(true);
  expect(valid(aot, "0")).toBe(false);
  invalid(aot, 123); // Not a string
  invalid(aot, null);
});

// === SuperRefine ===

test("superRefine basic", () => {
  const schema = z.string().superRefine((val, ctx) => {
    if (val.length < 3) {
      ctx.addIssue({ code: "custom", message: "Too short" });
    }
  });
  const aot = compile(schema);
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "ab");
  invalid(aot, 123);
});

test("superRefine with multiple issues", () => {
  const schema = z.number().superRefine((val, ctx) => {
    if (val < 0) ctx.addIssue({ code: "custom", message: "Must be positive" });
    if (val > 100) ctx.addIssue({ code: "custom", message: "Must be <= 100" });
  });
  const aot = compile(schema);
  expect(valid(aot, 50)).toBe(50);
  invalid(aot, -1);
  invalid(aot, 101);
});

test("matches Zod: superRefine", () => {
  const schema = z.string().superRefine((val, ctx) => {
    if (!val.includes("@")) {
      ctx.addIssue({ code: "custom", message: "Must contain @" });
    }
  });
  expectMatch(schema, "test@example.com");
  expectMatch(schema, "invalid");
  expectMatch(schema, 123);
});

// === Transform ===

test("transform basic", () => {
  const schema = z.string().transform((val) => val.toUpperCase());
  const aot = compile(schema);
  expect(valid(aot, "hello")).toBe("HELLO"); // Transform succeeds
  invalid(aot, 123); // Not a string (fails before transform)
});

test("transform with validation", () => {
  const schema = z.string().transform((val, ctx) => {
    if (val.length === 0) {
      ctx.addIssue({ code: "custom", message: "Empty string" });
      return z.NEVER;
    }
    return val.length;
  });
  const aot = compile(schema);
  expect(valid(aot, "hello")).toBe(5);
  invalid(aot, ""); // Transform adds issue
});

test("matches Zod: transform", () => {
  const schema = z.string().transform((val) => val.length);
  expectMatch(schema, "hello");
  expectMatch(schema, 123);
});

// === Overwrite Checks (trim, toLowerCase, toUpperCase) ===

test("trim", () => {
  const schema = z.string().trim();
  const aot = compile(schema);

  // AOT validates the input type and applies trim transform
  expect(valid(aot, "  hello  ")).toBe("hello");
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, "")).toBe("");
  invalid(aot, 123);
});

test("toLowerCase", () => {
  const schema = z.string().toLowerCase();
  const aot = compile(schema);

  // AOT validates the input type and applies toLowerCase transform
  expect(valid(aot, "HELLO")).toBe("hello");
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, "")).toBe("");
  invalid(aot, 123);
});

test("toUpperCase", () => {
  const schema = z.string().toUpperCase();
  const aot = compile(schema);

  // AOT validates the input type and applies toUpperCase transform
  expect(valid(aot, "hello")).toBe("HELLO");
  expect(valid(aot, "HELLO")).toBe("HELLO");
  expect(valid(aot, "")).toBe("");
  invalid(aot, 123);
});

test("chained overwrites", () => {
  const schema = z.string().trim().toLowerCase();
  const aot = compile(schema);

  // AOT validates the input type and applies transforms in order
  expect(valid(aot, "  HELLO  ")).toBe("hello");
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, "")).toBe("");
  invalid(aot, 123);
});

test("overwrite with validation", () => {
  const schema = z.string().trim().min(3);
  const aot = compile(schema);

  // After trim, check min length
  expect(valid(aot, "  hello  ")).toBe("hello"); // "hello" length 5 >= 3
  expect(valid(aot, "hello")).toBe("hello");
  invalid(aot, "  ab  "); // "ab" length 2 < 3
  expect(valid(aot, "abc")).toBe("abc");
  invalid(aot, 123);
});

test("matches Zod: trim", () => {
  const schema = z.string().trim();
  expectMatch(schema, "  hello  ");
  expectMatch(schema, "hello");
  expectMatch(schema, 123);
});

test("matches Zod: toLowerCase", () => {
  const schema = z.string().toLowerCase();
  expectMatch(schema, "HELLO");
  expectMatch(schema, "hello");
  expectMatch(schema, 123);
});

test("matches Zod: toUpperCase", () => {
  const schema = z.string().toUpperCase();
  expectMatch(schema, "hello");
  expectMatch(schema, "HELLO");
  expectMatch(schema, 123);
});

test("matches Zod: chained overwrites", () => {
  const schema = z.string().trim().toLowerCase();
  expectMatch(schema, "  HELLO  ");
  expectMatch(schema, "hello");
  expectMatch(schema, 123);
});

test("matches Zod: overwrite with validation", () => {
  const schema = z.string().trim().min(3);
  expectMatch(schema, "  hello  ");
  expectMatch(schema, "  ab  ");
  expectMatch(schema, "abc");
  expectMatch(schema, 123);
});

// === Regressions tracking main ===

test("object catchall ignores __proto__ key (#5898)", () => {
  // Passthrough variant
  const loose = compile(z.looseObject({ name: z.string() }));
  const polluted = JSON.parse('{"name":"ok","__proto__":{"polluted":true}}');
  const out = valid(loose, polluted) as Record<string, unknown>;
  expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  expect((out as { polluted?: unknown }).polluted).toBeUndefined();

  // Schema-typed catchall
  const typed = compile(z.object({ name: z.string() }).catchall(z.number()));
  const out2 = valid(typed, JSON.parse('{"name":"ok","extra":1}')) as Record<string, unknown>;
  expect(Object.getPrototypeOf(out2)).toBe(Object.prototype);
});

test("multipleOf with sub-integer step uses float tolerance (#5793)", () => {
  const aot = compile(z.number().multipleOf(1e-7));
  expect(valid(aot, 0)).toBe(0);
  expect(valid(aot, 1e-7)).toBe(1e-7);
  expect(valid(aot, 3e-7)).toBe(3e-7);
  invalid(aot, 2.5e-7);
  invalid(aot, 1.5e-7);
  invalid(aot, 100_000_000.00000004);
  expect(valid(aot, 100_000_000.0000001)).toBe(100_000_000.0000001);

  const even = compile(z.number().multipleOf(2));
  invalid(even, Number.MAX_SAFE_INTEGER);
  expect(valid(even, Number.MAX_SAFE_INTEGER - 1)).toBe(Number.MAX_SAFE_INTEGER - 1);

  const tenths = compile(z.number().multipleOf(0.1));
  invalid(tenths, 100_000_000_000_000.05);
  invalid(tenths, 1e-17);
  expect(valid(tenths, 0.1 + 0.2)).toBe(0.1 + 0.2);

  const thirds = compile(z.number().multipleOf(0.3));
  invalid(thirds, 1e308);
  invalid(thirds, 5_404_319_552_844_595);
  expect(valid(thirds, 3e307)).toBe(3e307);

  const byThree = compile(z.number().multipleOf(3));
  invalid(byThree, 1e24);
  expect(valid(byThree, 3e307)).toBe(3e307);
});

test("tuple with trailing optionals accepts short input (#5661)", () => {
  const schema = z.tuple([z.string(), z.number().optional()]);
  const aot = compile(schema);
  expect(valid(aot, ["a"])).toEqual(["a"]);
  expect(valid(aot, ["a", 1])).toEqual(["a", 1]);
  invalid(aot, []);
  invalid(aot, ["a", "b"]);
  invalid(aot, ["a", 1, "extra"]);
});

test("tuple exactOptional rejects explicit undefined but accepts absence", () => {
  const aot = compile(z.tuple([z.string().exactOptional()]));
  expect(valid(aot, [])).toEqual([]);
  expect(valid(aot, ["x"])).toEqual(["x"]);
  invalid(aot, [undefined]);
  invalid(aot, [1]);
});

test("tuple mixed required and exactOptional", () => {
  const aot = compile(z.tuple([z.number(), z.string().exactOptional(), z.boolean().exactOptional()]));
  expect(valid(aot, [1])).toEqual([1]);
  expect(valid(aot, [1, "x"])).toEqual([1, "x"]);
  expect(valid(aot, [1, "x", true])).toEqual([1, "x", true]);
  invalid(aot, []);
  invalid(aot, [1, undefined]);
  invalid(aot, [1, "x", undefined]);
  invalid(aot, [1, "x", true, "extra"]);
});

test("tuple optional vs exactOptional differ on explicit undefined", () => {
  const opt = compile(z.tuple([z.string().optional()]));
  expect(valid(opt, [])).toEqual([]);
  expect(valid(opt, [undefined])).toEqual([undefined]);

  const exact = compile(z.tuple([z.string().exactOptional()]));
  expect(valid(exact, [])).toEqual([]);
  invalid(exact, [undefined]);
});

test("default() shallow-clones Map/Set/array/object (#5855)", () => {
  const mapSchema = z.map(z.string(), z.number()).default(new Map([["a", 1]]));
  const mapFn = compile(mapSchema);
  const m1 = valid(mapFn, undefined) as Map<string, number>;
  const m2 = valid(mapFn, undefined) as Map<string, number>;
  expect(m1).not.toBe(m2);
  m1.set("b", 2);
  expect(m2.has("b")).toBe(false);

  const setSchema = z.set(z.string()).default(new Set(["x"]));
  const setFn = compile(setSchema);
  const s1 = valid(setFn, undefined) as Set<string>;
  const s2 = valid(setFn, undefined) as Set<string>;
  expect(s1).not.toBe(s2);
});

test("multi-value literal accepts each value", () => {
  const aot = compile(z.literal(["a", "b", 1]));
  expect(valid(aot, "a")).toBe("a");
  expect(valid(aot, "b")).toBe("b");
  expect(valid(aot, 1)).toBe(1);
  invalid(aot, "c");
  invalid(aot, 2);
});

// === Phase 1: schema-clone + fallback contract ===

test("compile returns a fresh clone; original schema is untouched", () => {
  const original = z.object({ name: z.string() });
  const originalRun = original._zod.run;
  const compiled = compile(original);
  expect(compiled).not.toBe(original);
  expect(original._zod.run).toBe(originalRun);
  expect(compiled._zod.run).not.toBe(originalRun);
  // shape def is shared by reference; cloning is structural at the top
  expect(compiled._zod.def).toBe(original._zod.def);
});

test("fallback produces ZodError identical to the original schema", () => {
  const schema = z.object({ name: z.string(), age: z.number().min(0) });
  const compiled = compile(schema);
  const cases: unknown[] = [
    { name: 123, age: 30 },
    { name: "ok", age: -5 },
    { name: "ok", age: "thirty" },
    null,
    [],
    { name: "ok" },
  ];
  for (const value of cases) {
    const a = schema.safeParse(value);
    const b = compiled.safeParse(value);
    expect(b.success).toBe(a.success);
    if (!a.success && !b.success) {
      expect(b.error.issues).toEqual(a.error.issues);
    }
  }
});

test("fallback preserves instanceof class name in error message", () => {
  class User {}
  const schema = z.instanceof(User);
  const compiled = compile(schema);
  expect(compiled.safeParse(new User()).success).toBe(true);
  const bad = compiled.safeParse({});
  expect(bad.success).toBe(false);
  if (!bad.success) {
    // The error must come from the original schema's runtime, which captured `inst` referring to the original. Class name surfaces in the message.
    expect(bad.error.issues[0]?.message).toMatch(/User/);
  }
});

test("compile bypasses fast path for backward direction (codec encode)", () => {
  const codec = z.stringbool();
  const compiled = compile(codec);
  expect(compiled.safeParse("true").data).toBe(true);
  expect(compiled.safeParse("false").data).toBe(false);
  expect(compiled.encode(true)).toBe("true");
  expect(compiled.encode(false)).toBe("false");
});

test("compile bypasses fast path for safeParseAsync", async () => {
  const schema = z.string().min(3);
  const compiled = compile(schema);
  const r = await compiled.safeParseAsync("ok");
  expect(r.success).toBe(false);
  const ok = await compiled.safeParseAsync("hello");
  expect(ok.success).toBe(true);
});

test("ZodCompileAsyncError thrown on async refinement", () => {
  const schema = z.string().refine(async () => true);
  expect(() => compile(schema, { strict: true })).toThrow(ZodCompileAsyncError);
});

test("ZodCompileAsyncError thrown on async transform", () => {
  const schema = z.string().transform(async (s) => s.length);
  expect(() => compile(schema, { strict: true })).toThrow(ZodCompileAsyncError);
});

test("compiled clone is composable inside another schema", () => {
  const inner = z.object({ name: z.string() });
  const compiledInner = compile(inner);
  const outer = z.object({ user: compiledInner, count: z.number() });
  const r = outer.safeParse({ user: { name: "ok" }, count: 1 });
  expect(r.success).toBe(true);
  if (r.success) expect(r.data).toEqual({ user: { name: "ok" }, count: 1 });
  const bad = outer.safeParse({ user: { name: 1 }, count: 1 });
  expect(bad.success).toBe(false);
});

// === catch ===

test("catch over primitive", () => {
  const aot = compile(z.catch(z.string(), "fallback"));
  expect(valid(aot, "hello")).toBe("hello");
  expect(valid(aot, 123)).toBe("fallback");
  expect(valid(aot, undefined)).toBe("fallback");
});

test("catch as object property", () => {
  const aot = compile(z.object({ name: z.catch(z.string(), "anon") }));
  expect(valid(aot, { name: "Alice" })).toEqual({ name: "Alice" });
  expect(valid(aot, { name: 123 })).toEqual({ name: "anon" });
  expect(valid(aot, {})).toEqual({ name: "anon" });
});

test("a catch callback reading ctx is refused; a constant catch compiles", () => {
  // Finalizing the issues the callback sees depends on the caller's per-parse error map, which generated code never receives — the compiled path produced the default message where `.parse(input, { error })` produces the mapped one. Refuse it, so a union treats it as uncompilable rather than as a rejected branch.
  const reads = z.catch(z.string().min(5), (ctx) => `bad:${ctx.error.issues.length}`);
  expect(() => compile(reads, { strict: true })).toThrow(ZodCompileUnsupportedError);
  expect(reads.parse("hi")).toBe("bad:1");
  expect(reads.parse(42 as never)).toMatch(/^bad:\d+$/);

  // A constant catch value needs no issues at all, so it keeps the fast path.
  const constant = compile(z.catch(z.string().min(5), "fb"));
  expect(valid(constant, "hello world")).toBe("hello world");
  expect(valid(constant, "hi")).toBe("fb");
  expect(valid(constant, 42)).toBe("fb");
});

test("catch falls through unsupported inner via runtime island", () => {
  // Async refine in the inner makes the inner uncompilable, but catch should still compile by treating the whole catch as a runtime island.
  const aot = compile(z.catch(z.union([z.string(), z.number()]), "fb"));
  expect(valid(aot, "x")).toBe("x");
  expect(valid(aot, 1)).toBe(1);
  expect(valid(aot, true)).toBe("fb");
});

// === IPv6 / CIDRv6 hoisted helpers ===

test("ipv6 compiled rejects regex-passing but URL-rejecting values", () => {
  const aot = compile(z.ipv6());
  expect(valid(aot, "::1")).toBe("::1");
  expect(valid(aot, "2001:db8::1")).toBe("2001:db8::1");
  // "0:0:0:0:0:0:0:1:1" matches the IPv6 regex but `new URL` rejects it.
  invalid(aot, "0:0:0:0:0:0:0:1:1");
  // Differential: confirm runtime and compiled agree on this fixture.
  expectMatch(z.ipv6(), "0:0:0:0:0:0:0:1:1");
});

test("cidrv6 compiled validates prefix range and address", () => {
  const aot = compile(z.cidrv6());
  expect(valid(aot, "::1/128")).toBe("::1/128");
  invalid(aot, "::1/129");
  invalid(aot, "::1/-1");
  invalid(aot, "not-an-address/64");
  invalid(aot, "::1");
  expectMatch(z.cidrv6(), "::1/129");
});

// === Runtime islands ===

test("runtime island falls through unsupported child inside object", () => {
  // z.xor (exclusive union) currently throws ZodCompileUnsupportedError. As an object property, the island should let the rest of the object compile.
  const aot = compile(
    z.object({
      label: z.string(),
      payload: z.xor([z.string(), z.number()]),
    })
  );
  expect(valid(aot, { label: "ok", payload: "x" })).toEqual({ label: "ok", payload: "x" });
  invalid(aot, { label: "ok", payload: true });
  invalid(aot, { label: 1, payload: "x" });
});

test("runtime island inside array element", () => {
  const aot = compile(z.array(z.xor([z.string(), z.number()])));
  expect(valid(aot, ["a", 1, "b"])).toEqual(["a", 1, "b"]);
  invalid(aot, ["a", true]);
});

test("an island thrown from inside an indented block leaves the indent level alone", () => {
  // nullable opens an indented block, coerce throws inside it, and the property islands the pair — two of them so a leak compounds
  const schema = z.object({ a: z.coerce.number().nullable(), b: z.coerce.number().nullable(), tail: z.string() });
  expect(compileFn(schema, { debug: true }).code).toMatchInlineSnapshot(`
    "// Constants: INVALID, c0, c1, c2
    if (typeof input !== "object" || input === null || Array.isArray(input)) return INVALID;
    const v0 = input["a"];
    if (!("a" in input)) return INVALID;
    const v1 = c1(c0, v0);
    if (v1 === INVALID) return INVALID;
    const v2 = input["b"];
    if (!("b" in input)) return INVALID;
    const v3 = c1(c2, v2);
    if (v3 === INVALID) return INVALID;
    const v4 = input["tail"];
    if (typeof v4 !== "string") return INVALID;
    const v5 = { "a": v1, "b": v3, "tail": v4 };
    return v5;"
  `);
  expectMatch(schema, { a: "1", b: null, tail: "x" });
  expectMatch(schema, { a: "nope", b: null, tail: "x" });
});

test("url string-format check never assigns to its accessor", () => {
  // const accessor (array element): previously emitted `elem = normalized`,
  // a TypeError on valid input.
  const arr = compile(z.array(z.string().url()));
  expect(valid(arr, ["https://example.com"])).toEqual(["https://example.com"]);
  invalid(arr, ["not a url"]);

  // property accessor: previously wrote the normalized value back into the caller's input object.
  const padded = " https://example.com ";
  const input = { u: padded };
  expectMatch(z.object({ u: z.string().url() }), input);
  expect(input.u).toBe(padded);
});

test("lazy schemas with checked or defaulted descendants parse without crashing", () => {
  // Inner runtime run must receive a ctx — checks read ctx.skipChecks, default/transform read ctx.direction.
  const aot = compile(z.lazy(() => z.string().min(2)));
  expect(valid(aot, "abc")).toEqual("abc");
  invalid(aot, "a");

  // Recursive, so the fast path declines it; the runtime still parses it.
  const tree: z.ZodType = z.lazy(() => z.object({ v: z.number().int(), kids: z.array(tree).default([]) }));
  expect(() => compile(tree, { strict: true })).toThrow(ZodCompileUnsupportedError);
  expect(valid(tree, { v: 1, kids: [{ v: 2 }] })).toEqual({ v: 1, kids: [{ v: 2, kids: [] }] });
  invalid(tree, { v: 1.5 });
});

test("sync refine returning a Promise rejects like the runtime", () => {
  const schema = z.string().refine((() => Promise.resolve(true)) as unknown as (v: string) => boolean);
  const aot = compile(schema);
  let runtimeErr: string | undefined;
  let compiledErr: string | undefined;
  try {
    schema.parse("x");
  } catch (e) {
    runtimeErr = (e as Error).name;
  }
  try {
    aot.parse("x");
  } catch (e) {
    compiledErr = (e as Error).name;
  }
  expect(runtimeErr).toBeDefined();
  expect(compiledErr).toBe(runtimeErr);
});

test("literal-union Set optimization respects checks and multi-value literals", () => {
  const withCheck = z.union([z.literal("a").refine(() => false), z.literal("b")]);
  expectMatch(withCheck, "a"); // runtime rejects via refine; compiled must too
  expectMatch(withCheck, "b");

  const multi = z.union([z.literal(["a", "b"]), z.literal("c")]);
  for (const v of ["a", "b", "c", "d"]) expectMatch(multi, v);
});

test("xor and custom when-gated checks force runtime fallback", () => {
  expect(() => compile(z.xor([z.string(), z.number()]), { strict: true })).toThrow(ZodCompileUnsupportedError);
  // Multi-match must reject — verified through the object island.
  expectMatch(z.object({ v: z.xor([z.number(), z.number().int()]) }), { v: 2 });
  expectMatch(z.object({ v: z.xor([z.number(), z.number().int()]) }), { v: 1.5 });

  const gated = z.number().gt(5);
  (gated._zod.def.checks![0]!._zod.def as { when?: unknown }).when = () => false;
  expect(() => compile(gated, { strict: true })).toThrow(ZodCompileUnsupportedError);
  expectMatch(z.object({ n: gated }), { n: 3 }); // runtime skips the gated check
});

test("compiled parse surfaces the interpreter's throws through the fallback", () => {
  // an unmergeable intersection bails to INVALID, and the fallback it hands to raises the interpreter's own error
  const unmergeable = compile(
    z.intersection(
      z.number(),
      z.number().transform((x) => x + 1)
    ),
    { strict: true }
  );
  expect(() => unmergeable.parse(1234)).toThrowErrorMatchingInlineSnapshot(
    `[Error: Unmergable intersection. Error path: []]`
  );

  // a when-gated check islands at codegen, and the island's INVALID for an async run reaches the same fallback
  const gated = z.number().refine(() => Promise.resolve(true));
  (gated._zod.def.checks![0]!._zod.def as { when?: unknown }).when = () => true;
  const compiled = compile(z.object({ n: gated }), { strict: true });
  expect(() => compiled.parse({ n: 3 })).toThrow($ZodAsyncError);
});

test("strict objects reject inherited enumerable keys like the runtime", () => {
  const schema = z.strictObject({ a: z.string() });
  expectMatch(schema, Object.assign(Object.create({ extra: 1 }), { a: "x" }));
  expectMatch(schema, { a: "x" });
  // Own __proto__ keys are skipped by the runtime, not unrecognized.
  expectMatch(schema, JSON.parse('{"a":"x","__proto__":{"polluted":true}}'));

  const withOptional = z.strictObject({ a: z.string(), b: z.string().optional() });
  expectMatch(withOptional, Object.assign(Object.create({ extra: 1 }), { a: "x" }));
  expectMatch(withOptional, JSON.parse('{"a":"x","__proto__":{}}'));
});

test("object output parity: key order, undefined keys, inherited keys, getters", () => {
  // Loose object: shape keys precede unknown keys in the output.
  const loose = z.looseObject({ a: z.string() });
  const looseIn = { x: 1, a: "q", y: 2 };
  expect(Object.keys(compile(loose).parse(looseIn) as object)).toEqual(Object.keys(loose.parse(looseIn)));

  const cat = z.object({ a: z.string() }).catchall(z.number());
  const catIn = { x: 1, a: "q" };
  expect(Object.keys(compile(cat).parse(catIn) as object)).toEqual(Object.keys(cat.parse(catIn)));

  // optin-optional/optout-required prop: absent key omitted, explicit undefined preserved (runtime handlePropertyResult rule).
  const tf = z.object({
    a: z
      .string()
      .optional()
      .transform((v) => v),
  });
  expect("a" in (compile(tf).parse({}) as object)).toBe(false);
  expect("a" in tf.parse({})).toBe(false);
  const opt = z.object({ a: z.string().optional() });
  expect(Object.keys(compile(opt).parse({ a: undefined }) as object)).toEqual(["a"]);

  // Empty-shape loose: inherited enumerable keys included, own __proto__ dropped.
  const empty = z.looseObject({});
  const inherited = Object.assign(Object.create({ extra: 1 }), { own: 2 });
  expect(compile(empty).parse(inherited)).toEqual({ own: 2, extra: 1 });
  expect(empty.parse(inherited)).toEqual({ own: 2, extra: 1 });
  const protoIn = JSON.parse('{"__proto__":{"polluted":1},"x":2}');
  expect(Object.keys(compile(empty).parse(protoIn) as object)).toEqual(Object.keys(empty.parse(protoIn)));

  // Getters are read exactly once, like the runtime.
  let reads = 0;
  const getterIn = {
    get a() {
      reads++;
      return "v";
    },
  };
  expect(compile(z.object({ a: z.string().min(1) })).parse(getterIn)).toEqual({ a: "v" });
  expect(reads).toBe(1);
});

// === Error taxonomy ===

test("unsupported features throw ZodCompileUnsupportedError, not raw errors", () => {
  // __proto__ shape key: output object literal would set the prototype.
  expect(() => compile(z.object({ ["__proto__"]: z.string() }), { strict: true })).toThrow(ZodCompileUnsupportedError);
  // Exclusive unions need every branch's failure to be a real runtime failure.
  expect(() => compile(z.xor([z.object({ a: z.string() }), z.object({ b: z.string() })]), { strict: true })).toThrow(
    ZodCompileUnsupportedError
  );
  // NaN comparison bounds can't compile to a faithful comparison.
  expect(() => compile(z.number().gt(Number.NaN), { strict: true })).toThrow(ZodCompileUnsupportedError);
  // A zero bigint divisor has no compiled form: `x % 0n` throws.
  expect(() => compile(z.bigint().multipleOf(BigInt(0)), { strict: true })).toThrow(ZodCompileUnsupportedError);
  // Unsupported children still island inside containers.
  const aot = compile(z.object({ a: z.string(), x: z.xor([z.literal("p"), z.literal("q")]) }));
  expect(valid(aot, { a: "x", x: "p" })).toEqual({ a: "x", x: "p" });
  invalid(aot, { a: "x", x: "z" });
});

test("record key schemas compile: formats, checks, numbers, transforms", () => {
  // A string format lives on the def rather than in `checks`, so an email key schema reads as a bare `z.string()` unless the key path looks for it.
  for (const [schema, inputs] of [
    [z.record(z.email(), z.number()), [{ "a@b.com": 1 }, { nope: 1 }, {}]],
    [z.record(z.string().min(2), z.number()), [{ ab: 1 }, { a: 1 }]],
    [z.record(z.string().regex(/^k_/), z.number()), [{ k_a: 1 }, { x: 1 }]],
    // Numeric keys arrive stringified; the runtime retries them as numbers.
    [z.record(z.number(), z.string()), [{ 1: "a" }, { "1.5": "a" }, { x: "a" }]],
    [z.record(z.templateLiteral(["id_", z.string()]), z.number()), [{ id_a: 1 }, { b: 1 }]],
    // The key schema picks the output key, not the input key.
    [
      z.record(
        z
          .string()
          .min(1)
          .overwrite((s: string) => s.toUpperCase()),
        z.number()
      ),
      [{ ab: 1 }, { "": 1 }],
    ],
  ] as [z.ZodType, unknown[]][]) {
    for (const input of inputs) expectMatch(schema, input);
  }

  // an own __proto__ must satisfy the key schema but is never written, matching the runtime
  const proto = JSON.parse('{"__proto__":{"p":1},"a@b.com":1}');
  for (const schema of [
    z.record(z.email(), z.number()),
    z.record(z.string().min(2), z.number()),
    z.looseRecord(z.email(), z.number()),
  ]) {
    expectMatch(schema, proto);
  }
  expect(Object.getPrototypeOf(compile(z.looseRecord(z.email(), z.number())).parse(proto))).toBe(Object.prototype);

  // Coercion is modelled nowhere, so a coercing key schema is refused outright rather than compiled to the bare type test it would otherwise become.
  expect(() => compile(z.record(z.coerce.string(), z.number()), { strict: true })).toThrow(ZodCompileUnsupportedError);

  // A loose record keeps a rejected key verbatim, copying its value across unvalidated instead of failing.
  for (const input of [{ "a@b.com": 1 }, { nope: 1 }, { "a@b.com": 1, nope: "raw" }, { "a@b.com": "bad" }]) {
    expectMatch(z.looseRecord(z.email(), z.number()), input);
  }
});

test("date min/max bounds compile with runtime parity", () => {
  const schema = z.date().min(new Date("2024-01-01")).max(new Date("2025-01-01"));
  const aot = compile(schema);
  const inputs = [new Date("2024-06-15"), new Date("2024-01-01"), new Date("2023-12-31"), new Date("2025-01-02")];
  for (const input of inputs) expectMatch(schema, input);
  expect(valid(aot, inputs[0])).toEqual(inputs[0]);
  invalid(aot, inputs[2]);
});

test("the compiled fallback builds the same Error-shaped error as the runtime", () => {
  const schema = z.object({ a: z.string(), b: z.number() });
  const aot = compile(schema);

  // both fast closures fall back to the runtime on rejection, so the error is the runtime's
  const err = aot.safeParse({ a: 1, b: "x" }).error!;
  expect(err).toBeInstanceOf(Error);
  expect(err).toBeInstanceOf(z.core.$ZodError);
  expect(err.issues).toEqual(schema.safeParse({ a: 1, b: "x" }).error!.issues);

  function callSite() {
    aot.parse({ a: 1, b: "x" });
  }

  let thrown: unknown;
  try {
    callSite();
  } catch (err) {
    thrown = err;
  }
  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as Error).stack).toContain("callSite");
});

// === Never throws ===

// Snapshot a parse outcome structurally, so a refused compile can be shown not to have disturbed it.
function snap(schema: z.ZodType, value: unknown) {
  const r = schema.safeParse(value);
  return r.success ? { ok: true, data: r.data } : { ok: false, issues: r.error.issues };
}

// Every shape the compiler refuses, with inputs that exercise the pass, fail and fallback branches of each.
function refusedCases(): [string, z.ZodType, unknown[]][] {
  const gated = z.number().gt(5);
  (gated._zod.def.checks![0]!._zod.def as { when?: unknown }).when = () => false;
  const tree: z.ZodType = z.lazy(() => z.object({ v: z.number().int(), kids: z.array(tree).default([]) }));

  return [
    ["cycle", tree, [{ v: 1, kids: [{ v: 2 }] }, { v: 1.5 }, "nope"]],
    ["async refine", z.string().refine(async () => true), ["a", 1]],
    ["async transform", z.string().transform(async (s) => s.length), ["a", 1]],
    ["async custom", z.custom(async () => true), ["a"]],
    ["xor", z.xor([z.string(), z.number()]), ["a", 1, true]],
    ["coerce", z.coerce.number(), ["5", 5, Symbol("x")]],
    ["catch callback", z.catch(z.string().min(5), (c) => `bad:${c.error.issues.length}`), ["hello world", "hi", 42]],
    ["when-gated check", gated, [3, 9, "x"]],
    ["__proto__ key", z.object({ ["__proto__"]: z.string() }), [{}, { a: 1 }]],
    ["NaN bound", z.number().gt(Number.NaN), [1, "x"]],
    ["zero bigint divisor", z.bigint().multipleOf(BigInt(0)), [BigInt(4), "x"]],
    ["coercing record key", z.record(z.coerce.string(), z.number()), [{ a: 1 }, { a: "x" }]],
  ];
}

test("compile hands back the original schema instead of throwing", () => {
  for (const [name, schema] of refusedCases()) {
    expect(() => compile(schema, { strict: true }), name).toThrow();
    // No wrapper and no clone: the uncompilable schema is its own fallback, exactly as global mode leaves it.
    expect(compile(schema), name).toBe(schema);
  }
});

test("a refused compile leaves the schema parsing identically", () => {
  for (const [name, schema, inputs] of refusedCases()) {
    // Async schemas throw $ZodAsyncError out of a sync parse; that path is covered separately.
    if (name.startsWith("async")) continue;
    const before = inputs.map((i) => snap(schema, i));
    compile(schema);
    expect(
      inputs.map((i) => snap(schema, i)),
      name
    ).toEqual(before);
  }
});

test("a refused compile keeps cyclic input parsing", () => {
  const nodeSchema: z.ZodType = z.object({ value: z.string(), next: z.lazy(() => nodeSchema).optional() });
  const cyclic: any = { value: "a" };
  cyclic.next = cyclic;
  expect(() => compile(nodeSchema).parse(cyclic)).not.toThrow();
});

test("a refused async compile parses async and rejects sync like the runtime", async () => {
  const schema = z.string().refine(async (s) => s.length > 1);
  const aot = compile(schema);
  expect(aot).toBe(schema);

  await expect(aot.parseAsync("ab")).resolves.toBe("ab");
  const bad = await aot.safeParseAsync("a");
  expect(bad.success).toBe(false);
  expect(bad.error!.issues).toEqual((await schema.safeParseAsync("a")).error!.issues);
  expect(() => aot.parse("ab")).toThrow(z.core.$ZodAsyncError);
});

test("strict is per-call, so a supported schema compiles either way", () => {
  const schema = z.object({ a: z.string(), b: z.number() });
  for (const aot of [compile(schema), compile(schema, { strict: true }), compile(schema, { strict: false })]) {
    expect(aot).not.toBe(schema);
    expect(valid(aot, { a: "x", b: 1 })).toEqual({ a: "x", b: 1 });
    invalid(aot, { a: 1, b: 1 });
  }
});

test("compiled records walk own enumerable keys without Reflect.ownKeys", () => {
  // a getOwnPropertyNames snapshot plus a per-key recheck sees the same keys as the runtime's Reflect.ownKeys walk: inherited enumerables are skipped, symbols fail a string key schema but pass a symbol one, and the numeric-string retry still applies
  const sym = Symbol("s");
  const bare = compile(z.record(z.string(), z.number()));
  const inherited = Object.assign(Object.create({ proto: 1 }), { a: 1 });
  expect(bare.parse(inherited)).toEqual({ a: 1 });
  const symbolic = { a: 1, [sym]: 2 };
  expect(bare.safeParse(symbolic).error!.issues).toEqual(
    z.record(z.string(), z.number()).safeParse(symbolic).error!.issues
  );
  expect(bare.safeParse({ a: 1, b: "x" }).error!.issues).toEqual(
    z.record(z.string(), z.number()).safeParse({ a: 1, b: "x" }).error!.issues
  );
  const symKeys = compile(z.record(z.symbol(), z.number()));
  expect(symKeys.parse({ [sym]: 2 })).toEqual({ [sym]: 2 });
  expect(symKeys.safeParse({ a: 1 }).success).toBe(false);
  const emailKeys = compile(z.record(z.email(), z.number()));
  expect(emailKeys.parse({ "a@b.co": 1 })).toEqual({ "a@b.co": 1 });
  expect(emailKeys.safeParse({ "a@b.co": 1, [sym]: 2 }).success).toBe(false);
  expect(compile(z.record(z.number(), z.string())).parse({ 1: "a" })).toEqual({ 1: "a" });
  // keys are snapshotted before any value is read and rechecked when visited, like the runtime's Reflect.ownKeys walk: a getter that adds a key mid-walk is not visited, one that hides a later key skips it
  const mutating = (effect: (o: Record<PropertyKey, unknown>) => void) => {
    const o: Record<PropertyKey, unknown> = {};
    Object.defineProperty(o, "a", {
      enumerable: true,
      get() {
        effect(o);
        return 1;
      },
    });
    o.b = 2;
    return o;
  };
  const both = z.record(z.union([z.string(), z.symbol()]), z.number());
  for (const [schema, effect] of [
    [
      both,
      (o: Record<PropertyKey, unknown>) => {
        o[sym] = 2;
      },
    ],
    [
      z.record(z.string(), z.number()),
      (o: Record<PropertyKey, unknown>) => {
        o[sym] = "bad";
      },
    ],
    [
      z.record(z.string(), z.number()),
      (o: Record<PropertyKey, unknown>) => {
        o.z = "bad";
      },
    ],
    [
      z.record(z.string(), z.number()),
      (o: Record<PropertyKey, unknown>) => Object.defineProperty(o, "b", { enumerable: false }),
    ],
  ] as const) {
    const expected = schema.safeParse(mutating(effect));
    const actual = compile(schema).safeParse(mutating(effect));
    expect(actual.success).toBe(expected.success);
    if (expected.success)
      expect(Reflect.ownKeys(actual.data as object)).toEqual(Reflect.ownKeys(expected.data as object));
    else expect(actual.error!.issues).toEqual(expected.error!.issues);
  }
  // a getter that defines an own key under an inherited enumerable name mid-walk: the snapshot predates it, so neither walk visits it, and a union that accepts the record cannot be corrected by a fallback
  const shadowing = () => {
    const o = Object.create({ z: 0 });
    Object.defineProperty(o, "a", {
      enumerable: true,
      get() {
        Object.defineProperty(o, "z", { value: 2, enumerable: true });
        return 1;
      },
    });
    return o;
  };
  const inUnion = z.union([z.record(z.string(), z.number()), z.any()]);
  expect(compile(inUnion).parse(shadowing())).toStrictEqual(inUnion.parse(shadowing()));
  expect(compile(inUnion).parse(shadowing())).toStrictEqual({ a: 1 });
  // a key that is non-enumerable at snapshot time and revealed by an earlier getter is in the snapshot and passes the recheck, like the runtime
  const revealing = () => {
    const o: Record<string, unknown> = {};
    Object.defineProperty(o, "a", {
      enumerable: true,
      get() {
        Object.defineProperty(o, "b", { enumerable: true });
        return 1;
      },
    });
    Object.defineProperty(o, "b", { value: 2, enumerable: false, configurable: true });
    return o;
  };
  const plain = z.record(z.string(), z.number());
  expect(compile(plain).parse(revealing())).toStrictEqual(plain.parse(revealing()));
  expect(compile(plain).parse(revealing())).toStrictEqual({ a: 1, b: 2 });
});

test("validate honors custom checks composed with format traits", () => {
  const postProcessor = z.core.globalConfig.postProcessor;
  z.core.globalConfig.postProcessor = undefined;
  try {
    const CustomEmail = z.core.$constructor<z.core.$ZodEmail>("CustomEmail", (inst, def) => {
      inst._zod.check = (payload) => {
        if (payload.value !== "custom") payload.issues.push({ code: "custom", input: payload.value });
      };
      z.core.$ZodEmail.init(inst, def);
    });
    const schema = new CustomEmail({ type: "string", format: "email", check: "string_format" });
    for (const [input, valid] of [
      ["custom", true],
      ["test@example.com", false],
      [42, false],
    ] as const) {
      expect(z.safeParse(schema, input).success).toBe(valid);
      expect(z.validate(schema, input)).toBe(valid);
    }
  } finally {
    z.core.globalConfig.postProcessor = postProcessor;
  }
});

test("validate honors standalone format checks", () => {
  const cases = [
    [z.iso.datetime(), "2021-01-01T00:00:00Z"],
    [z.iso.date(), "2021-01-01"],
    [z.iso.time(), "00:00:00"],
    [z.iso.duration(), "P1Y2M3DT4H5M6S"],
    [z.email(), "test@example.com"],
    [z.uuid(), "20354d7a-e4fe-47af-8ff6-187bca92f3f9"],
    [z.ipv4(), "192.168.0.1"],
  ] as const;

  for (const [schema, valid] of cases) {
    expect(schema._zod.traits.has("$ZodStringFormat")).toBe(true);
    expect(schema instanceof z.core.$ZodStringFormat).toBe(true);
    expect(z.validate(schema, valid)).toBe(true);
    expect(z.validate(schema, "invalid")).toBe(false);
    expect(z.validate(schema, 1)).toBe(false);
  }

  const source = z.email();
  const refined = source.refine((value) => value.startsWith("x"));
  const asyncRefined = source.refine(async () => true);
  const coercedDef = Object.assign(Object.create({ coerce: true }), source._zod.def);
  const coerced = source.clone(coercedDef);
  const checkedDef = Object.assign(Object.create({ checks: refined._zod.def.checks }), source._zod.def);
  const inheritedChecked = source.clone(checkedDef);
  expect(z.validate(refined, "test@example.com")).toBe(false);
  expect(z.validate(refined, "x@example.com")).toBe(true);
  expect(z.validate(inheritedChecked, "test@example.com")).toBe(false);
  expect(() => z.validate(asyncRefined, "test@example.com")).toThrow($ZodAsyncError);
  expect(z.validate(coerced, { toString: () => "test@example.com" })).toBe(true);
});

test("runtime validate preserves contexts, getters, errors, and regex state", () => {
  const postProcessor = z.core.globalConfig.postProcessor;
  z.core.globalConfig.postProcessor = undefined;
  try {
    const source = z.email();
    expect(z.validate(source, "invalid", { skipChecks: true } as any)).toBe(true);

    let whenReads = 0;
    const whenProto = Object.defineProperty({}, "when", {
      enumerable: true,
      get() {
        whenReads++;
        return () => false;
      },
    });
    const whenDef = Object.assign(Object.create(whenProto), source._zod.def);
    const gated = source.clone(whenDef as typeof source._zod.def);
    expect(whenReads).toBe(0);
    expect(z.validate(gated, "invalid")).toBe(true);
    expect(whenReads).toBeGreaterThan(0);

    let errorReads = 0;
    const errorDef = Object.defineProperties({}, Object.getOwnPropertyDescriptors(source._zod.def));
    Object.defineProperty(errorDef, "error", {
      enumerable: true,
      get() {
        errorReads++;
        return () => "custom";
      },
    });
    const customError = source.clone(errorDef as typeof source._zod.def);
    expect(z.validate(customError, "invalid")).toBe(false);
    expect(errorReads).toBe(0);
    const result = customError.safeParse("invalid");
    expect(errorReads).toBe(0);
    if (result.success) expect.unreachable();
    expect(result.error.issues[0]?.message).toBe("custom");
    expect(errorReads).toBeGreaterThan(0);

    const pattern = /^a$/g;
    const cloned = source.clone({ ...source._zod.def, pattern });
    for (let i = 0; i < 3; i++) expect(z.validate(cloned, "a")).toBe(true);
    expect(z.validate(cloned, "b")).toBe(false);
    expect(pattern.lastIndex).toBe(0);
    const replacement = /^b$/g;
    cloned._zod.def.pattern = replacement;
    expect(z.validate(cloned, "a")).toBe(false);
    expect(z.validate(cloned, "b")).toBe(true);
  } finally {
    z.core.globalConfig.postProcessor = postProcessor;
  }
});

test("validate preserves live pattern accessor reads", () => {
  const postProcessor = z.core.globalConfig.postProcessor;
  z.core.globalConfig.postProcessor = undefined;
  try {
    const schema = z.email();
    let reads = 0;
    Object.defineProperty(schema.def, "pattern", {
      get: () => (++reads % 2 === 1 ? /^a$/ : /^b$/),
    });
    expect(schema.safeParse("b").success).toBe(true);
    expect(reads).toBe(2);
    reads = 0;
    expect(z.validate(schema, "b")).toBe(true);
    expect(reads).toBe(2);
  } finally {
    z.core.globalConfig.postProcessor = postProcessor;
  }
});

test.each(["when", "coerce"] as const)("runtime validate honors live %s options", (option) => {
  const postProcessor = z.core.globalConfig.postProcessor;
  z.core.globalConfig.postProcessor = undefined;
  try {
    for (const inherited of [false, true]) {
      const schema = z.email();
      const input = option === "when" ? "invalid" : { toString: () => "test@example.com" };
      expect(z.validate(schema, input)).toBe(false);

      const target = inherited ? Object.create(Object.getPrototypeOf(schema.def)) : schema.def;
      let reads = 0;
      Object.defineProperty(target, option, {
        get() {
          reads++;
          return option === "when" ? () => false : true;
        },
      });
      if (inherited) Object.setPrototypeOf(schema.def, target);
      expect(reads).toBe(0);
      expect(z.validate(schema, input)).toBe(true);
      expect(reads).toBeGreaterThan(0);
      expect(schema.safeParse(input).success).toBe(true);
    }
  } finally {
    z.core.globalConfig.postProcessor = postProcessor;
  }
});

test("validate uses compiled validators and runtime fallbacks", () => {
  const compiled = compile(z.email());
  expect((compiled._zod.bag as { validator?: unknown }).validator).toBeTypeOf("function");
  expect(z.validate(compiled, "test@example.com")).toBe(true);
  expect(z.validate(compiled, "invalid")).toBe(false);
  expect(z.validate(compiled, "invalid", { skipChecks: true } as any)).toBe(true);

  const source = z.email();
  const installed = withParser(source, () => INVALID);
  const bag = installed._zod.bag as { fallbackRun: typeof source._zod.run };
  const originalRun = bag.fallbackRun;
  let fallbackRuns = 0;
  bag.fallbackRun = (payload, ctx) => {
    fallbackRuns++;
    return originalRun(payload, ctx);
  };
  expect(z.validate(installed, "invalid")).toBe(false);
  expect(fallbackRuns).toBeGreaterThan(0);
});

// withParser: a parser Zod did not generate, installed on the same wrapper compile() uses.

// tags its output so a test fails loudly if the runtime ran instead of the supplied parser
function taggedParser(input: unknown) {
  if (typeof input !== "object" || input === null) return INVALID;
  const o = input as Record<string, unknown>;
  if (typeof o.a !== "string") return INVALID;
  return { a: o.a, tag: "supplied" };
}

const withParserSchema = z.object({ a: z.string() });

test("withParser installs the supplied parser", () => {
  const installed = withParser(withParserSchema, taggedParser);
  expect(installed.parse({ a: "x" })).toStrictEqual({ a: "x", tag: "supplied" });
  // the clone is a new schema; the original keeps the runtime
  expect(installed).not.toBe(withParserSchema);
  expect(withParserSchema.parse({ a: "x" })).toStrictEqual({ a: "x" });
});

test("withParser hands INVALID to the runtime and gets a real ZodError", () => {
  const installed = withParser(withParserSchema, taggedParser);
  const result = installed.safeParse({ a: 1 });
  expect(result.success).toBe(false);
  expect(result.error!.issues).toEqual(withParserSchema.safeParse({ a: 1 }).error!.issues);
});

test("withParser answers validate with the supplied parser", () => {
  const installed = withParser(withParserSchema, taggedParser);
  expect(z.validate(installed, { a: "x" })).toBe(true);
  expect(z.validate(installed, { a: 1 })).toBe(false);
});

test("withParser bypasses the fast path on async, like compile()", async () => {
  const installed = withParser(withParserSchema, taggedParser);
  // async runs on the runtime, so the tag is absent
  await expect(installed.parseAsync({ a: "x" })).resolves.toStrictEqual({ a: "x" });
});

test("withParser reaches a parse it does not own the call site of", () => {
  const installed = withParser(withParserSchema, taggedParser);
  // installing on _zod.run rather than wrapping a call site is the whole point: a framework holding the schema gets the supplied parser through Standard Schema, and so does z.parse
  expect((installed["~standard"].validate({ a: "x" }) as { value: unknown }).value).toStrictEqual({
    a: "x",
    tag: "supplied",
  });
  expect(z.parse(installed, { a: "x" })).toStrictEqual({ a: "x", tag: "supplied" });
});

test("withParser refuses a recursive schema", () => {
  type Node = { next: Node | null };
  const Node: z.ZodType<Node> = z.object({ next: z.lazy(() => z.nullable(Node)) });
  expect(() => withParser(Node, () => INVALID)).toThrow(ZodCompileUnsupportedError);
});

test("withParser leaves encode on the runtime", () => {
  const codec = z.codec(z.string(), z.number(), {
    decode: (s) => Number(s),
    encode: (n) => String(n),
  });
  const installed = withParser(codec, () => INVALID);
  expect(z.encode(installed, 5)).toBe("5");
});

test("withParser rejects a parser whose output contradicts the schema", () => {
  // the returned schema still claims T, so a parser that succeeds with something else would make parse() lie about its own type
  // @ts-expect-error a number is not the output of z.string()
  withParser(z.string(), () => 123);
  expectTypeOf(withParser(z.string(), () => "ok")).toEqualTypeOf<z.ZodString>();
});

test("compiled z.property reads getters once, supports symbols, and islands non-compilable inner schemas", () => {
  // single getter read prevents double-read TOCTOU
  const propSchema = z.any().check(z.property("x", z.string().min(1).max(5)));
  const compiledProp = compile(propSchema, { strict: true });
  let reads = 0;
  const flakey = {
    get x() {
      reads++;
      return reads === 1 ? "ok" : 123;
    },
  };
  expect(compiledProp.safeParse(flakey).success).toBe(true);
  expect(reads).toBe(1);

  // symbol property key hoisted as constant
  const sym = Symbol("k");
  const symSchema = z.any().check(z.property(sym as unknown as string, z.number().min(2)));
  const compiledSym = compile(symSchema, { strict: true });
  expect(compiledSym.safeParse({ [sym]: 5 }).success).toBe(true);
  const badSym = compiledSym.safeParse({ [sym]: 1, undefined: 5 });
  expect(badSym.success).toBe(false);
  expect(badSym.error!.issues[0].path).toEqual([sym]);

  // non-compilable inner schema islands cleanly without mutating the outer value
  const islandSchema = z.object({ n: z.any() }).check(z.property("n", z.coerce.number()));
  const compiledIsland = compile(islandSchema, { strict: true });
  expect(compiledIsland.parse({ n: "42" })).toEqual({ n: "42" });
  const badIsland = compiledIsland.safeParse({ n: "abc" });
  expect(badIsland.success).toBe(false);
  expect(badIsland.error!.issues[0].path).toEqual(["n"]);

  // primitive, missing property, and nullish rejection parity
  const primCompiled = compile(z.string().check(z.property("length", z.number().min(3))), { strict: true });
  expect(primCompiled.safeParse("abc").success).toBe(true);
  const badPrim = primCompiled.safeParse("hi");
  expect(badPrim.success).toBe(false);
  expect(badPrim.error!.issues[0].path).toEqual(["length"]);

  const missCompiled = compile(z.any().check(z.property("missing", z.string())), { strict: true });
  const badMiss = missCompiled.safeParse({});
  expect(badMiss.success).toBe(false);
  expect(badMiss.error!.issues[0].path).toEqual(["missing"]);

  const anyProp = z.any().check(z.property("a", z.any()));
  const anyPropCompiled = compile(anyProp, { strict: true });
  expect(anyPropCompiled.safeParse(null).error!.issues.map((i) => [i.code, i.path])).toEqual([["invalid_type", []]]);
  expect(anyProp.safeParse(null).error!.issues.map((i) => [i.code, i.path])).toEqual([["invalid_type", []]]);
});

test("compiled tuple gates rest maxLength, supports assert-only validate, and truncates optional tails via label", () => {
  let runs = 0;
  const restSchema = z
    .tuple(
      [z.string()],
      z.number().refine(() => {
        runs++;
        return true;
      })
    )
    .check(z.maxLength(3));
  const compiledRest = compile(restSchema, { strict: true });
  expect(compiledRest.safeParse(["a", 1, 2, 3]).success).toBe(false);
  expect(runs).toBe(0);
  expect(z.validate(compiledRest, ["a", 1, 2, 3])).toBe(false);
  expect(runs).toBe(0);

  // assert-only validate skips output array construction on rest and optional-tail tuples
  const assertRestSchema = z.tuple([z.string()], z.number());
  expect(compileFn(assertRestSchema, { assertOnly: true, debug: true }).code).not.toMatch(/= \[\]|new Array/);
  const assertRest = compile(assertRestSchema, { strict: true });
  expect(z.validate(assertRest, ["a", 1, 2, 3])).toBe(true);
  expect(z.validate(assertRest, ["a", 1, "bad"])).toBe(false);

  const optTail = compile(
    z.tuple(
      [z.string(), z.string().default("d").optional(), z.number().optional(), z.boolean().optional()],
      z.number()
    ),
    { strict: true }
  );
  expect(optTail.parse(["a"])).toEqual(["a", "d"]);
  expect(optTail.parse(["a", "b", 1, true, 2, 3])).toEqual(["a", "b", 1, true, 2, 3]);
  expect(z.validate(optTail, ["a"])).toBe(true);
  expect(z.validate(optTail, ["a", "b", 1, true, "bad"])).toBe(false);
  // sparse rest hole reads as undefined and rejects number rest
  const sparse = new Array(5);
  sparse[0] = "a";
  expect(assertRest.safeParse(sparse).success).toBe(false);
  expect(z.validate(assertRest, sparse)).toBe(false);
});

test("compiled record preserves loose symbol keys, skips output in assertOnly, and compiles large exhaustive enums in O(K)", () => {
  // looseRecord(z.string(), ...) must keep enumerable symbols in parse, union, and validate
  const sym = Symbol("keep");
  const hidden = Symbol("hidden");
  const looseRec = z.looseRecord(z.string(), z.number());
  const compiledLoose = compile(looseRec, { strict: true });
  const input: Record<PropertyKey, unknown> = { a: 1, [sym]: "x" };
  Object.defineProperty(input, hidden, { value: "skip", enumerable: false });

  const parsed = compiledLoose.parse(input) as Record<PropertyKey, unknown>;
  expect(parsed).toEqual({ a: 1, [sym]: "x" });
  expect(hidden in parsed).toBe(false);
  expect(z.validate(compiledLoose, input)).toBe(true);
  // inside a union, looseRecord must not bail to a later branch that strips [sym]
  const unionRec = compile(z.union([looseRec, z.object({ a: z.any() })]), { strict: true });
  expect((unionRec.parse(input) as Record<PropertyKey, unknown>)[sym]).toBe("x");

  // assertOnly skips output allocation and skips symbol scan on loose string records
  const looseAssertCode = compileFn(looseRec, { assertOnly: true, debug: true }).code!;
  expect(looseAssertCode).not.toMatch(/= \{\}|getOwnPropertySymbols/);
  const strictStrRec = compile(z.record(z.string(), z.number()), { strict: true });
  expect(compileFn(z.record(z.string(), z.number()), { assertOnly: true, debug: true }).code).not.toMatch(/= \{\}/);
  expect(z.validate(strictStrRec, { a: 1, [sym]: 2 })).toBe(false);
  expect(compileFn(z.record(z.number(), z.number()), { assertOnly: true, debug: true }).code).not.toMatch(/= \{\}/);
  const looseNumRec = compile(z.looseRecord(z.number(), z.number()), { strict: true });
  expect(z.validate(looseNumRec, { 1: 10, extra: "ok" })).toBe(true);
  expect(z.validate(looseNumRec, { 1: "bad", extra: "ok" })).toBe(false);
  expect(compileFn(z.record(z.enum(["a", "b"]), z.number()), { assertOnly: true, debug: true }).code).not.toMatch(
    /= \{\}/
  );
  const looseEnumRec = compile(z.looseRecord(z.enum(["a", "b"]), z.number()), { strict: true });
  expect(z.validate(looseEnumRec, { a: 1, b: 2, extra: "ok" })).toBe(true);
  expect(z.validate(looseEnumRec, { a: 1, b: "bad", extra: "ok" })).toBe(false);

  // exhaustive key transformed to __proto__ skips property read and valueType
  let protoReads = 0;
  const protoKeyRec = compile(
    z.record(
      z.enum(["a", "b"]).transform((k) => (k === "a" ? "__proto__" : k)),
      z.number()
    ),
    { strict: true }
  );
  const protoInput = {
    get a() {
      protoReads++;
      return "not-a-number";
    },
    b: 2,
  };
  expect(protoKeyRec.parse(protoInput)).toEqual({ b: 2 });
  expect(z.validate(protoKeyRec, protoInput)).toBe(true);
  expect(protoReads).toBe(0);

  // large exhaustive enum compiles in O(K) with O(1) loop code instead of unrolling K copies
  const bigKeys = Array.from({ length: 2000 }, (_, i) => `k${i}`) as [string, ...string[]];
  const bigEnumRec = z.record(z.enum(bigKeys), z.number());
  const bigCode = compileFn(bigEnumRec, { debug: true }).code!;
  expect(bigCode.length).toBeLessThan(2000);
  const compiledBig = compile(bigEnumRec, { strict: true });
  const bigInput = Object.fromEntries(bigKeys.map((k, i) => [k, i]));
  expect(compiledBig.parse(bigInput).k1999).toBe(1999);
  expect(z.validate(compiledBig, bigInput)).toBe(true);
  expect(z.validate(compiledBig, { ...bigInput, extra: 1 })).toBe(false);

  // numeric literal exhaustive record with islanded valueType (!keysMatch)
  const numLit = compile(z.record(z.literal([1, 2]), z.coerce.number()), { strict: true });
  expect(numLit.parse({ 1: "10", 2: "20" })).toEqual({ 1: 10, 2: 20 });
  expect(z.validate(numLit, { 1: "10", 2: "20" })).toBe(true);

  // union child compiles via generateCheck so failure rolls back hoisted regexes.email before sibling b reuses it
  const islandSibling = compile(
    z.object({
      a: z.union([z.string().email(), z.coerce.number()]),
      b: z.string().email(),
    }),
    { strict: true }
  );
  expect(islandSibling.parse({ a: "3", b: "c@d.com" })).toEqual({ a: 3, b: "c@d.com" });
});

test("compiled objects inline plain optional/default fields, keep literal heads, and preserve absent-key semantics", () => {
  const plainOpt = z.object({
    id: z.number(),
    name: z.string(),
    role: z.enum(["a", "b"]).default("a"),
    meta: z.object({ flag: z.boolean() }).optional(),
    tail: z.number(),
  });
  const code = compileFn(plainOpt, { debug: true }).code!;
  expect(code).not.toContain("(() =>");
  expect(code).toContain('{ "id":');
  const assertCode = compileFn(plainOpt, { assertOnly: true, debug: true }).code!;
  expect(assertCode).not.toContain("(() =>");
  expect(assertCode).not.toMatch(/= \{/);

  const compiled = compile(plainOpt, { strict: true });
  expect(Object.keys(compiled.parse({ id: 1, name: "x", meta: { flag: true }, tail: 2 }))).toEqual([
    "id",
    "name",
    "role",
    "meta",
    "tail",
  ]);
  expect(Object.keys(compiled.parse({ id: 1, name: "x", tail: 2 }))).toEqual(["id", "name", "role", "tail"]);
  expect(z.validate(compiled, { id: 1, name: "x", meta: { flag: true }, tail: 2 })).toBe(true);
  expect(z.validate(compiled, { id: 1, name: "x", meta: { flag: "no" }, tail: 2 })).toBe(false);

  // checked optional and exactOptional still swallow failure only when the key is absent
  const checkedOpt = compile(
    z.object({
      a: z
        .string()
        .optional()
        .refine((v) => v !== undefined),
      b: z.string().exactOptional(),
    }),
    { strict: true }
  );
  expect(checkedOpt.parse({})).toEqual({});
  expect(checkedOpt.safeParse({ a: undefined }).success).toBe(false);
  expect(checkedOpt.safeParse({ b: undefined }).success).toBe(false);
  expect(checkedOpt.parse({ a: "ok", b: "ok" })).toEqual({ a: "ok", b: "ok" });

  // islanded promise-returning prefault under optional must not be swallowed on absent key
  const asyncDefOpt = compile(
    z.object({
      a: z.coerce
        .string()
        .refine(() => Promise.resolve(true))
        .prefault("x")
        .optional(),
    }),
    { strict: true }
  );
  expect(() => asyncDefOpt.parse({})).toThrow(z.core.$ZodAsyncError);
  expect(() => z.validate(asyncDefOpt, {})).toThrow(z.core.$ZodAsyncError);
});

test("assertOnly skips container allocation through union, discriminatedUnion, readonly, default/prefault, map, set, and success", () => {
  const disc = z.discriminatedUnion("t", [
    z.object({ t: z.literal("a"), v: z.number() }),
    z.object({ t: z.literal("b"), v: z.string() }),
  ]);
  const union = z.union([z.object({ a: z.number() }), z.array(z.string())]);
  const ro = z.object({ a: z.number() }).readonly();
  const def = z.object({ a: z.number() }).default({ a: 1 });
  const pre = z.object({ a: z.number() }).prefault({ a: 1 });
  const map = z.map(z.string(), z.object({ a: z.number() }));
  const set = z.set(z.object({ a: z.number() }));
  const succ = z.success(z.object({ a: z.number() }));

  for (const [schema, pattern] of [
    [disc, /= \{/],
    [union, /= \{|new Array/],
    [ro, /Object\.freeze|= \{/],
    [def, /= \{/],
    [pre, /= \{/],
    [map, /new Map|= \{/],
    [set, /new Set|= \{/],
  ] as const) {
    expect(compileFn(schema, { assertOnly: true, debug: true }).code!).not.toMatch(pattern);
  }
  expect(compileFn(succ, { debug: true }).code!).not.toMatch(/= \{/);

  expect(z.validate(compile(disc, { strict: true }), { t: "b", v: "ok" })).toBe(true);
  expect(z.validate(compile(disc, { strict: true }), { t: "b", v: 1 })).toBe(false);
  expect(z.validate(compile(union, { strict: true }), ["x"])).toBe(true);
  expect(z.validate(compile(union, { strict: true }), [1])).toBe(false);
  expect(z.validate(compile(ro, { strict: true }), { a: 1 })).toBe(true);
  expect(z.validate(compile(ro, { strict: true }), { a: "no" })).toBe(false);
  expect(z.validate(compile(def, { strict: true }), undefined)).toBe(true);
  expect(z.validate(compile(def, { strict: true }), { a: "no" })).toBe(false);
  expect(z.validate(compile(pre, { strict: true }), undefined)).toBe(true);
  expect(z.validate(compile(map, { strict: true }), new Map([["k", { a: 1 }]]))).toBe(true);
  expect(z.validate(compile(map, { strict: true }), new Map([["k", { a: "no" }]]))).toBe(false);
  expect(z.validate(compile(set, { strict: true }), new Set([{ a: 1 }]))).toBe(true);
  expect(z.validate(compile(set, { strict: true }), new Set([{ a: "no" }]))).toBe(false);
  expect(compile(succ, { strict: true }).parse({ a: 1 })).toBe(true);

  // throwing default provider still throws in validate when input or inner output is undefined
  const boom = (): never => {
    throw new RangeError("boom");
  };
  const throwingDef = compile(
    z
      .string()
      .optional()
      .default(boom as any),
    { strict: true }
  );
  expect(() => z.validate(throwingDef, undefined)).toThrow(RangeError);
  const throwingInnerUndef = compile(
    z
      .string()
      .transform(() => undefined as any)
      .default(boom as any),
    { strict: true }
  );
  expect(() => z.validate(throwingInnerUndef, "x")).toThrow(RangeError);

  // outer checks still receive the built container in validate
  const checkedSet = compile(
    z.set(z.number()).refine((s) => s.has(1)),
    { strict: true }
  );
  expect(z.validate(checkedSet, new Set([1]))).toBe(true);
  expect(z.validate(checkedSet, new Set([2]))).toBe(false);

  // readonly keeps Object.freeze when inner can pass through non-freezable or caller-owned values
  const anyRo = compile(z.any().readonly(), { strict: true });
  expect(() => z.validate(anyRo, new Uint8Array(1))).toThrow(TypeError);
  const succAnyRo = compile(z.success(z.any().readonly()), { strict: true });
  expect(() => succAnyRo.safeParse(new Uint8Array(1))).toThrow(TypeError);
  const callerObj = { a: 1 };
  expect(succAnyRo.parse(callerObj)).toBe(true);
  expect(Object.isFrozen(callerObj)).toBe(true);
  const propAnyRo = compile(z.any().check(z.property("x", z.any().readonly())), { strict: true });
  expect(() => propAnyRo.safeParse({ x: new Uint8Array(1) })).toThrow(TypeError);
  const u8 = new Uint8Array(1);
  const enumRo = compile(z.enum({ A: u8 } as any).readonly(), { strict: true });
  expect(() => z.validate(enumRo, u8)).toThrow(TypeError);

  // value-rewriting overwrite/superRefine checks can yield undefined and must still trigger throwing defaults
  const overwriteDef = compile(
    z
      .string()
      .overwrite(() => undefined as any)
      .default(boom as any),
    { strict: true }
  );
  expect(() => z.validate(overwriteDef, "x")).toThrow(RangeError);
  const superRefineDef = compile(
    z
      .string()
      .superRefine((_, ctx) => {
        (ctx as any).value = undefined;
      })
      .default(boom as any),
    { strict: true }
  );
  expect(() => z.validate(superRefineDef, "x")).toThrow(RangeError);
  const succOverwriteDef = compile(
    z.success(
      z
        .object({ a: z.number() })
        .overwrite(() => undefined as any)
        .default(boom as any)
    ),
    { strict: true }
  );
  expect(() => succOverwriteDef.safeParse({ a: 1 })).toThrow(RangeError);
});

test("length and size checks honor default when guards and refuse custom when", () => {
  const parity = (schema: z.ZodType, cases: [unknown, boolean][]) => {
    const aot = compile(schema, { strict: true });
    for (const [v, ok] of cases) {
      expectMatch(schema, v);
      expect(aot.safeParse(v).success).toBe(ok);
      expect(z.validate(aot, v)).toBe(ok);
    }
  };

  parity(
    z
      .string()
      .nullable()
      .check(z.minLength(3) as any),
    [
      [null, true],
      ["ab", false],
      ["abc", true],
      ["😀😀", false],
      ["😀😀😀", true],
    ]
  );
  parity(
    z
      .array(z.string())
      .optional()
      .check(z.maxLength(2) as any),
    [
      [undefined, true],
      [["a"], true],
      [["a", "b", "c"], false],
    ]
  );
  parity(
    z
      .string()
      .nullable()
      .check(z.length(2) as any),
    [
      [null, true],
      ["a", false],
      ["ab", true],
      ["😀😀", true],
    ]
  );
  parity(
    z
      .set(z.string())
      .nullable()
      .check(z.minSize(1) as any),
    [
      [null, true],
      [new Set(), false],
      [new Set(["a"]), true],
    ]
  );
  parity(
    z
      .map(z.string(), z.number())
      .optional()
      .check(z.maxSize(1) as any),
    [
      [undefined, true],
      [new Map([["a", 1]]), true],
      [
        new Map([
          ["a", 1],
          ["b", 2],
        ]),
        false,
      ],
    ]
  );
  parity(
    z
      .set(z.string())
      .nullable()
      .check(z.size(1) as any),
    [
      [null, true],
      [new Set(), false],
      [new Set(["a"]), true],
    ]
  );
  parity(z.string().check(z.size(1) as any), [["abc", true]]);
  for (const [schema, sample] of [
    [z.array(z.string()).check(z.maxSize(1) as any), ["a", "b"]],
    [z.array(z.string()).check(z.size(1) as any), ["a", "b"]],
    [z.tuple([z.string()], z.string()).check(z.maxSize(1) as any), ["a", "b"]],
    [z.tuple([z.string()], z.string()).check(z.size(1) as any), ["a", "b"]],
    [z.set(z.string()).check(z.maxLength(1) as any), new Set(["a", "b"])],
    [z.set(z.string()).check(z.length(1) as any), new Set(["a", "b"])],
    [
      z.map(z.string(), z.number()).check(z.maxLength(1) as any),
      new Map([
        ["a", 1],
        ["b", 2],
      ]),
    ],
    [
      z.map(z.string(), z.number()).check(z.length(1) as any),
      new Map([
        ["a", 1],
        ["b", 2],
      ]),
    ],
  ] as [z.ZodType, unknown][]) {
    parity(schema, [[sample, true]]);
    const u = z.union([schema.transform(() => "first"), z.any().transform(() => "second")]);
    expect(compile(u, { strict: true }).parse(sample)).toBe("first");
  }
  parity(
    z
      .string()
      .overwrite(() => null as any)
      .check(z.minLength(3)),
    [["x", true]]
  );
  parity(
    z
      .string()
      .superRefine((_, ctx) => {
        (ctx as any).value = null;
      })
      .check(z.minLength(3)),
    [["x", true]]
  );
  parity(z.any().check(z.minLength(3), z.maxLength(5), z.minSize(1), z.maxSize(2)), [
    [null, true],
    [undefined, true],
    [42, true],
    [{}, true],
    [{ length: Number.NaN }, false],
    [{ size: Number.NaN }, false],
    [{ length: 2 }, false],
    [{ length: 4 }, true],
    [{ length: 6 }, false],
    [{ size: 0 }, false],
    [{ size: 2 }, true],
    [{ size: 3 }, false],
  ]);

  // hot length/size paths on guaranteed containers skip redundant nullish guards
  const hotStr = compileFn(z.string().min(3), { debug: true });
  expect(hotStr.code).not.toContain("!= null");
  const hotSet = compileFn(z.set(z.string()).min(1), { debug: true });
  expect(hotSet.code).not.toContain("!= null");

  const customLenCheck = z.minLength(5);
  customLenCheck._zod.def.when = (p) => p.value !== "";
  const customLen = z.string().check(customLenCheck);
  expect(() => compile(customLen, { strict: true })).toThrow(ZodCompileUnsupportedError);
  expect(z.validate(compile(customLen), "")).toBe(true);
  const customUnion = z.union([customLen.transform(() => "first"), z.string().transform(() => "second")]);
  expect(compile(customUnion).parse("")).toBe("first");

  const customSizeCheck = z.minSize(2);
  customSizeCheck._zod.def.when = (p) => (p.value as Set<unknown>).size > 0;
  const customSize = z.set(z.string()).check(customSizeCheck);
  expect(() => compile(customSize, { strict: true })).toThrow(ZodCompileUnsupportedError);
  expect(z.validate(compile(customSize), new Set())).toBe(true);
});

test("greater_than and less_than checks reject NaN, Invalid Date, and undefined like runtime", () => {
  const parity = (schema: z.ZodType, cases: [unknown, boolean][]) => {
    const aot = compile(schema, { strict: true });
    for (const [v, ok] of cases) {
      expectMatch(schema, v);
      expect(aot.safeParse(v).success).toBe(ok);
      expect(z.validate(aot, v)).toBe(ok);
    }
  };

  parity(z.number().overwrite(Math.sqrt).min(0), [
    [-1, false],
    [0, true],
    [4, true],
  ]);
  parity(z.number().overwrite(Math.sqrt).gt(0), [
    [-1, false],
    [0, false],
    [4, true],
  ]);
  parity(z.number().overwrite(Math.sqrt).max(10), [
    [-1, false],
    [100, true],
    [101, false],
  ]);
  parity(z.number().overwrite(Math.sqrt).lt(10), [
    [-1, false],
    [99, true],
    [100, false],
  ]);
  parity(z.union([z.number(), z.nan()]).check(z.gte(0), z.lte(10)), [
    [Number.NaN, false],
    [-1, false],
    [5, true],
    [11, false],
  ]);
  parity(
    z
      .date()
      .overwrite(() => new Date(Number.NaN))
      .min(new Date(0)),
    [[new Date(1000), false]]
  );
  parity(
    z
      .date()
      .overwrite(() => new Date(Number.NaN))
      .max(new Date(1e15)),
    [[new Date(1000), false]]
  );
  parity(
    z
      .number()
      .optional()
      .check(z.gte(0) as any),
    [
      [undefined, false],
      [-1, false],
      [5, true],
    ]
  );
  parity(
    z
      .number()
      .optional()
      .check(z.lte(10) as any),
    [
      [undefined, false],
      [5, true],
      [11, false],
    ]
  );
});

test("compiled lazy, union, catch, and transform throw $ZodAsyncError without unhandled rejection", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const lazyResolve = z.compile(z.lazy(() => z.string().refine(async () => true)));
    const lazyReject = z.compile(
      z.lazy(() =>
        z.string().refine(async () => {
          throw new Error("lazy boom");
        })
      )
    );
    const catchReject = z.compile(
      z
        .lazy(() =>
          z.string().refine(async () => {
            throw new Error("catch boom");
          })
        )
        .catch("fb")
    );
    const unionPromise = z.compile(z.union([z.object({ p: z.promise(z.string()) }), z.any()]));
    const unionTransform = z.compile(z.union([z.string().transform(() => Promise.reject(new Error("tx"))), z.any()]));
    const unionCodec = z.compile(
      z.union([
        z.codec(z.string(), z.string(), { decode: () => Promise.reject(new Error("cd")) as any, encode: (v) => v }),
        z.any(),
      ])
    );

    expect(() => lazyResolve.parse("x")).toThrow(z.core.$ZodAsyncError);
    expect(() => lazyReject.parse("x")).toThrow(z.core.$ZodAsyncError);
    expect(() => catchReject.parse("x")).toThrow(z.core.$ZodAsyncError);
    expect(() => unionPromise.parse({ p: Promise.reject(new Error("pr")) })).toThrow(z.core.$ZodAsyncError);
    expect(() => unionTransform.parse("x")).toThrow(z.core.$ZodAsyncError);
    expect(() => unionCodec.parse("x")).toThrow(z.core.$ZodAsyncError);

    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("compiled default preserves factory identity and throwing factories, lazy propagates inner refusals once, and tuple trims only trailing undefined", () => {
  // default factory results are returned verbatim (frozen/null-proto preserved), while static defaults stay isolated
  const frozen = Object.freeze({ a: 1 });
  const cFrozen = compile(z.object({ a: z.number() }).default(() => frozen));
  expect(cFrozen.parse(undefined)).toBe(frozen);
  expect(Object.isFrozen(cFrozen.parse(undefined))).toBe(true);
  const cNullProto = compile(z.record(z.string(), z.number()).default(() => Object.create(null)));
  expect(Object.getPrototypeOf(cNullProto.parse(undefined))).toBeNull();
  const cStatic = compile(z.object({ a: z.number() }).default({ a: 1 }));
  const s1 = cStatic.parse(undefined);
  s1.a = 99;
  expect(cStatic.parse(undefined)).toEqual({ a: 1 });

  // throwing default/prefault factories clear definite so validate does not swallow runtime throws
  const throwTuple = z.tuple([
    z.string(),
    z.string().default(() => {
      throw new Error("boom");
    }),
  ]);
  expect(() => compile(throwTuple).validate([123])).toThrow("boom");

  // lazy resolves getter once and propagates non-islandable inner .catch(fn) refusal
  let getterCalls = 0;
  const sLazy = z.lazy(() => {
    getterCalls++;
    return z.string().catch((ctx) => ctx.error.issues[0]!.message);
  });
  const cLazy = compile(sLazy);
  expect(cLazy.parse(123, { error: () => "CUSTOM" })).toBe("CUSTOM");
  expect(getterCalls).toBe(1);
  let plainCalls = 0;
  const cPlainLazy = compile(
    z.lazy(() => {
      plainCalls++;
      return z.object({ a: z.string() });
    })
  );
  expect(cPlainLazy.parse({ a: "ok" })).toEqual({ a: "ok" });
  expect(cPlainLazy.validate({ a: "ok" })).toBe(true);
  expect(plainCalls).toBe(1);

  // tuple optional tail continues past undefined slots and trims only trailing absent undefineds
  const tailTup = z.tuple([z.string().min(5).prefault("x").optional(), z.number().default(42).optional()]);
  expect(compile(tailTup).parse([])).toEqual([undefined, 42]);
  expect(compile(tailTup).validate([])).toBe(true);
  const trimTup = z.tuple([z.string().min(5).prefault("x").optional(), z.string().min(5).prefault("y").optional()]);
  expect(compile(trimTup).parse([])).toEqual([]);
  expect(compile(trimTup).parse([undefined])).toEqual([undefined]);
  const reqOutUndef = z.tuple([z.unknown().prefault(undefined), z.string().min(5).prefault("x").optional()]);
  expect(reqOutUndef.parse([])).toEqual([undefined]);
  expect(compile(reqOutUndef).parse([])).toEqual([undefined]);
  const optTx = z.object({
    a: z
      .string()
      .optional()
      .transform((x) => x),
  });
  expect("a" in compile(optTx).parse({})).toBe(false);
  expect("a" in optTx.parse({}, { jitless: true })).toBe(false);
});

test("compiled object and record reject missing keys when optional sits inside intersection or success (#6767)", () => {
  const schemas = [
    z.object({ a: z.success(z.string().optional()) }),
    z.object({ a: z.intersection(z.string().optional(), z.string().optional()) }),
    z.object({ a: z.intersection(z.string().optional(), z.any()) }),
    z.record(z.literal("a"), z.success(z.string().optional())),
    z.record(z.literal("a"), z.intersection(z.string().optional(), z.string().optional())),
  ];
  for (const schema of schemas) {
    const compiled = compile(schema);
    expectMatch(schema, {});
    expectMatch(schema, { a: undefined });
    expectMatch(schema, { a: "ok" });
    expect(compiled.validate({})).toBe(false);
    expect(compiled.validate({ a: undefined })).toBe(true);
    expect(compiled.safeParse({}).error!.issues).toMatchObject([
      { code: "invalid_type", expected: "nonoptional", path: ["a"] },
    ]);
  }

  // exactOptional still delegates absence acceptance to its inner schema
  const exactInter = z.object({ a: z.intersection(z.exactOptional(z.string()), z.exactOptional(z.string())) });
  expectMatch(exactInter, {});
  expectMatch(exactInter, { a: undefined });
  expectMatch(exactInter, { a: "ok" });
});

test("compiled catch, runtime islands, and user-method fallbacks preserve at-most-2x callback bound", () => {
  // compiled catch over a pre-compiled inner must not re-enter inner fast path inside runtimeCatch
  let catchCalls = 0;
  const caught = compile(
    compile(
      z.string().refine(() => {
        catchCalls++;
        return false;
      })
    ).catch("fb")
  );
  expect(caught.safeParse("hello")).toEqual({ success: true, data: "fb" });
  expect(catchCalls).toBeLessThanOrEqual(2);

  // runtime island (xor) containing a pre-compiled child must stay <=2x across island + outer fallback
  let islandCalls = 0;
  const islanded = compile(
    z.object({
      x: z.xor([
        compile(
          z.string().refine(() => {
            islandCalls++;
            return false;
          })
        ),
        z.number(),
      ]),
    })
  );
  expect(islanded.safeParse({ x: "hello" }).success).toBe(false);
  expect(islandCalls).toBeLessThanOrEqual(2);

  // compiled parent falling back through safeParse/parse must skip pre-compiled child fast path and keep params
  let nestedCalls = 0;
  const nested = compile(
    z.object({
      x: compile(
        z.string().refine(() => {
          nestedCalls++;
          return false;
        })
      ),
    })
  );
  const res = nested.safeParse({ x: "hello" }, { error: () => "CUSTOM_ERR" });
  expect(res.success).toBe(false);
  expect(res.error!.issues[0]!.message).toBe("CUSTOM_ERR");
  expect(nestedCalls).toBeLessThanOrEqual(2);

  nestedCalls = 0;
  expect(() => nested.parse({ x: "hello" }, { error: () => "CUSTOM_PARSE" })).toThrow(/CUSTOM_PARSE/);
  expect(nestedCalls).toBeLessThanOrEqual(2);
});

test("compiled url and multipleOf guard unknown value types without TypeError or union/validate drift", () => {
  // url checks attached to non-string-guaranteed schemas never throw TypeError on non-strings
  const urlSchemas = [
    z.any().check(z.url()),
    z.union([z.string(), z.number()]).check(z.url()),
    z.any().check(z.url({ normalize: true })),
    z
      .string()
      .overwrite(() => 123 as any)
      .check(z.url()),
  ];
  for (const s of urlSchemas) {
    const c = compile(s);
    const bad = s._zod.def.type === "string" ? "https://example.com" : 123;
    expect(c.safeParse(bad).success).toBe(false);
    expect(z.validate(c, bad)).toBe(false);
  }
  const anyUrl = compile(z.any().check(z.url()));
  expect(anyUrl.parse("https://example.com")).toBe("https://example.com");
  const trimLike = { trim: () => "https://example.com" };
  expect(anyUrl.safeParse(trimLike).success).toBe(true);
  expect(z.validate(anyUrl, trimLike)).toBe(true);

  // multipleOf(bigint) and multipleOf(number) bail to runtime Error instead of throwing TypeError or swallowing in validate/union
  const mixMsg = /Cannot mix number and bigint in multiple_of check/;
  for (const s of [
    z.any().check(z.multipleOf(2n)),
    z.union([z.number(), z.bigint()]).check(z.multipleOf(2n)),
    z.union([z.any().check(z.multipleOf(2n)), z.number()]),
  ]) {
    const c = compile(s);
    expect(() => c.safeParse(4)).toThrow(mixMsg);
    expect(() => z.validate(c, 4)).toThrow(mixMsg);
    expect(c.parse(4n)).toBe(4n);
  }
  for (const s of [
    z.any().check(z.multipleOf(2)),
    z.union([z.number(), z.bigint()]).check(z.multipleOf(2)),
    z.union([z.any().check(z.multipleOf(2)), z.bigint()]),
  ]) {
    const c = compile(s);
    expect(() => c.safeParse(4n)).toThrow(mixMsg);
    expect(() => z.validate(c, 4n)).toThrow(mixMsg);
    expect(c.parse(4)).toBe(4);
  }

  // bigint multipleOf edge cases: zero divisor, 0n, negative divisors/inputs, and huge (>64-bit) bigints
  const huge = 10n ** 100n;
  const hugeStep = 10n ** 50n;
  const zeroDiv = compile(z.bigint().multipleOf(0n));
  expect(zeroDiv.safeParse(0n).success).toBe(false);
  expect(z.validate(zeroDiv, 0n)).toBe(false);
  const anyZeroDiv = compile(z.any().check(z.multipleOf(0n)));
  expect(anyZeroDiv.safeParse(0n).success).toBe(false);
  expect(() => anyZeroDiv.safeParse(0)).toThrow(mixMsg);

  for (const step of [3n, -3n]) {
    const c = compile(z.bigint().multipleOf(step));
    expect(c.parse(0n)).toBe(0n);
    expect(c.parse(6n)).toBe(6n);
    expect(c.parse(-6n)).toBe(-6n);
    expect(c.safeParse(-7n).success).toBe(false);
    expect(z.validate(c, -6n)).toBe(true);
    expect(z.validate(c, -7n)).toBe(false);
  }
  for (const step of [hugeStep, -hugeStep]) {
    const c = compile(z.bigint().multipleOf(step));
    expect(c.parse(0n)).toBe(0n);
    expect(c.parse(huge)).toBe(huge);
    expect(c.parse(-huge)).toBe(-huge);
    expect(c.safeParse(huge + 1n).success).toBe(false);
    expect(c.safeParse(-huge - 1n).success).toBe(false);
    expect(z.validate(c, -huge)).toBe(true);
    expect(z.validate(c, huge + 1n)).toBe(false);
  }
  const anyHugeNeg = compile(z.any().check(z.multipleOf(-hugeStep)));
  expect(anyHugeNeg.parse(-huge)).toBe(-huge);
  expect(() => anyHugeNeg.safeParse(0)).toThrow(mixMsg);
  expect(() => z.validate(anyHugeNeg, 1e50)).toThrow(mixMsg);

  // normal typed schemas emit zero redundant typeof guards and stay definite
  const urlCode = compileFn(z.string().check(z.url()), { debug: true });
  expect(urlCode.code!.match(/typeof /g)?.length).toBe(2); // outer string check + typeof urlVar === "number"
  expect(urlCode.definite).toBe(true);
  const numMultCode = compileFn(z.number().multipleOf(2), { debug: true });
  expect(numMultCode.code!.match(/typeof /g)?.length).toBe(1);
  expect(numMultCode.definite).toBe(true);
  const biMultCode = compileFn(z.bigint().multipleOf(2n), { debug: true });
  expect(biMultCode.code!.match(/typeof /g)?.length).toBe(1);
  expect(biMultCode.definite).toBe(true);
});

test("compiled records inline strict string/number key checks without nested keyFn", () => {
  const sym = Symbol("s");
  const nonEnum = Object.defineProperty({ "a@b.com": 1 }, "hidden", { value: "bad", enumerable: false });
  const withSym = { "a@b.com": 1, [sym]: 2 };
  const protoOwn = Object.defineProperty({ ok: 1 }, "__proto__", { value: "bad", enumerable: true });

  // strict string format key inlines check directly without numeric-retry dead code
  const emailRec = z.record(z.email(), z.number());
  const emailCode = compileFn(emailRec, { debug: true }).code!;
  expect(emailCode).not.toContain("Number(");
  const compiledEmail = compile(emailRec, { strict: true });
  expect(compiledEmail.parse(nonEnum)).toEqual({ "a@b.com": 1 });
  expect(emailRec.parse(nonEnum)).toEqual({ "a@b.com": 1 });
  expect(compiledEmail.safeParse(withSym).success).toBe(false);
  expect(emailRec.safeParse(withSym).success).toBe(false);
  expect(compiledEmail.safeParse(protoOwn).success).toBe(false);

  // strict string key with overwrite guards __proto__ both before and after rename
  const trimRec = z.record(z.string().trim().min(2), z.number());
  const compiledTrim = compile(trimRec, { strict: true });
  const renamedProto = { "  __proto__  ": "bad", "  ok  ": 3 };
  expect(compiledTrim.parse(renamedProto)).toEqual({ ok: 3 });
  expect(trimRec.parse(renamedProto)).toEqual({ ok: 3 });
  expect(compiledTrim.parse(protoOwn)).toEqual({ ok: 1 });
  expect(trimRec.parse(protoOwn)).toEqual({ ok: 1 });

  // strict number key inlines numeric check, normalizes -0 -> "0", rejects overflow and symbols
  const numRec = z.record(z.number().int(), z.string());
  const compiledNum = compile(numRec, { strict: true });
  expect(compiledNum.parse({ "-0": "z", "42": "ok" })).toEqual({ "0": "z", "42": "ok" });
  expect(numRec.parse({ "-0": "z", "42": "ok" })).toEqual({ "0": "z", "42": "ok" });
  expect(compiledNum.safeParse({ ["1".repeat(400)]: "big" }).success).toBe(false);
  expect(compiledNum.safeParse({ "1.5": "frac" }).success).toBe(false);
  expect(compiledNum.safeParse({ "1": "ok", [sym]: "no" }).success).toBe(false);

  // loose number record passes non-numeric strings and own enumerable symbols through while dropping __proto__
  const looseNum = z.looseRecord(z.number().int(), z.string());
  const compiledLooseNum = compile(looseNum, { strict: true });
  const mixed = Object.defineProperty({ "1": "a", keep: 99, [sym]: "sym" }, "__proto__", {
    value: "drop",
    enumerable: true,
  });
  expect(compiledLooseNum.parse(mixed)).toEqual({ "1": "a", keep: 99, [sym]: "sym" });
  expect(looseNum.parse(mixed)).toEqual({ "1": "a", keep: 99, [sym]: "sym" });
  expect(compiledLooseNum.safeParse({ "1": 123, keep: 99 }).success).toBe(false);
});

test("compiled intersections flatten disjoint strip objects, strict/loose adapt key checks, large discriminatedUnions use switch, and primitive defaults inline", () => {
  // disjoint strip object intersections (including chained) flatten without mergeValues and skip allocation in assertOnly
  const sym = Symbol("k");
  const disjoint = z.intersection(
    z.intersection(z.object({ a: z.string(), opt: z.number().optional() }), z.object({ b: z.boolean() })),
    z.object({ [sym]: z.string() })
  );
  const disjointCode = compileFn(disjoint, { debug: true });
  expect(disjointCode.code).not.toContain("valid");
  expect(disjointCode.definite).toBe(true);
  expect(compileFn(disjoint, { assertOnly: true, debug: true }).code).not.toMatch(/= \{/);
  const cDisjoint = compile(disjoint, { strict: true });
  expect(cDisjoint.parse({ a: "hi", b: true, [sym]: "s", extra: 1 })).toEqual({ a: "hi", b: true, [sym]: "s" });
  expect(z.validate(cDisjoint, { a: "hi", b: true, [sym]: "s" })).toBe(true);
  expect(z.validate(cDisjoint, { a: "hi", b: 1, [sym]: "s" })).toBe(false);

  // overlapping keys and throwing right-side refines preserve runtime semantics (including inside union)
  const overlap = compile(z.intersection(z.object({ a: z.string() }), z.object({ a: z.string().min(2) })), {
    strict: true,
  });
  expect(overlap.parse({ a: "ok" })).toEqual({ a: "ok" });
  expect(overlap.safeParse({ a: "x" }).success).toBe(false);
  const throwInUnion = compile(
    z.union([
      // prior branch with user refine clears ctx.definite before entering the disjoint intersection
      z
        .number()
        .refine((n) => n > 0),
      z.intersection(
        z.object({ a: z.string() }),
        z.object({
          b: z.string().refine(() => {
            throw new RangeError("rhs");
          }),
        })
      ),
      z.any(),
    ]),
    { strict: true }
  );
  expect(() => throwInUnion.parse({ a: 123, b: "ok" })).toThrow(RangeError);

  // strictObject > 8 keys uses Set; looseObject <= 6 keys skips Set
  const wideStrict = z.strictObject(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i}`, z.number()])));
  expect(compileFn(wideStrict, { debug: true }).code).toContain(".has(k)");
  const cWideStrict = compile(wideStrict, { strict: true });
  const validWide = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i}`, i]));
  expect(cWideStrict.parse(validWide)).toEqual(validWide);
  expect(cWideStrict.safeParse({ ...validWide, extra: 1 }).success).toBe(false);
  expect(
    cWideStrict.safeParse(Object.defineProperty({ ...validWide }, "__proto__", { value: 1, enumerable: true })).success
  ).toBe(false);

  const smallLoose = z.looseObject({ a: z.string(), b: z.number() });
  expect(compileFn(smallLoose, { debug: true }).code).not.toContain(".has(k)");
  const cSmallLoose = compile(smallLoose, { strict: true });
  expect(cSmallLoose.parse({ a: "x", b: 1, extra: true })).toEqual({ a: "x", b: 1, extra: true });

  // discriminatedUnion >= 4 options emits switch (including multi-literal, -0/0, boolean, bigint)
  const duSwitch = z.discriminatedUnion("t", [
    z.object({ t: z.literal(["a", "a2"]), v: z.number() }),
    z.object({ t: z.literal(0), v: z.string() }),
    z.object({ t: z.literal(true), v: z.boolean() }),
    z.object({ t: z.literal(1n), v: z.null() }),
  ]);
  expect(compileFn(duSwitch, { debug: true }).code).toContain("switch (");
  const cDu = compile(duSwitch, { strict: true });
  expect(cDu.parse({ t: "a2", v: 1 })).toEqual({ t: "a2", v: 1 });
  expect(cDu.parse({ t: -0, v: "z" })).toEqual({ t: -0, v: "z" });
  expect(cDu.parse({ t: true, v: true })).toEqual({ t: true, v: true });
  expect(cDu.parse({ t: 1n, v: null })).toEqual({ t: 1n, v: null });
  expect(cDu.safeParse({ t: "nope" }).success).toBe(false);

  // static primitive defaults store plain data (no getter), inline literals, stay definite, and keep mutable/factory cloning
  const primDef = z.object({
    s: z.string().default(""),
    n: z.number().default(-0),
    z: z.string().nullable().default(null),
    b: z.bigint().default(7n),
    p: z.string().min(2).prefault("ok"),
  });
  expect(Object.getOwnPropertyDescriptor(primDef.shape.s._zod.def, "defaultValue")?.get).toBeUndefined();
  const primFn = compileFn(primDef, { debug: true });
  expect(primFn.definite).toBe(true);
  const cPrim = compile(primDef, { strict: true });
  const parsedPrim = cPrim.parse({});
  expect(parsedPrim).toEqual({ s: "", n: -0, z: null, b: 7n, p: "ok" });
  expect(Object.is(parsedPrim.n, -0)).toBe(true);
  expect(z.validate(cPrim, {})).toBe(true);

  const mutDef = compile(z.array(z.string()).default([]), { strict: true });
  const a1 = mutDef.parse(undefined);
  a1.push("mut");
  expect(mutDef.parse(undefined)).toEqual([]);
  let n = 0;
  const fnDef = compile(
    z.number().default(() => ++n),
    { strict: true }
  );
  expect(fnDef.parse(undefined)).toBe(1);
  expect(fnDef.parse(undefined)).toBe(2);

  // setter-only defaultValue ignores Object.prototype.value pollution (matches runtime undefined)
  const setterDef = new z.ZodDefault({
    type: "default",
    innerType: z.string().optional(),
    set defaultValue(_v: unknown) {},
  } as any);
  let compiledSetterVal: unknown;
  let runtimeSetterVal: unknown;
  (Object.prototype as any).value = "polluted";
  try {
    runtimeSetterVal = setterDef.parse(undefined);
    compiledSetterVal = compile(setterDef, { strict: true }).parse(undefined);
  } finally {
    delete (Object.prototype as any).value;
  }
  expect(runtimeSetterVal).toBeUndefined();
  expect(compiledSetterVal).toBeUndefined();
});

test("compiled unions, catch, exactOptional, optional(default), and tuple tails use labeled blocks without IIFEs", () => {
  const sym = Symbol("s");
  const uObj = z.union([z.object({ a: z.string() }), z.object({ b: z.number() }), z.object({ c: z.boolean() })]);
  const cCatch = z.number().catch(0);
  const cExact = z.object({ a: z.string().exactOptional() });
  const cOptDef = z.string().default("d").optional();
  const cTup = z.tuple([z.string(), z.number().default(1).optional()]);

  for (const s of [uObj, cCatch, cExact, cOptDef, cTup]) {
    expect(compileFn(s, { debug: true }).code).not.toContain("(() =>");
  }
  // definite non-bailing catch skips runtimeCatch helper on caught failures
  expect(compileFn(cCatch, { debug: true }).code).not.toContain("runtimeCatch");
  expect(compile(cCatch, { strict: true }).parse("bad")).toBe(0);
  expect(compile(cCatch, { strict: true }).parse(42)).toBe(42);

  // string literal containing "return INVALID;" is unaffected by labeled break codegen
  const litUnion = compile(z.union([z.literal("return INVALID;"), z.number()]), { strict: true });
  expect(litUnion.parse("return INVALID;")).toBe("return INVALID;");
  expect(litUnion.parse(7)).toBe(7);
  expect(litUnion.safeParse("other").success).toBe(false);

  // nested union + record symbol break + 4-way switch discriminatedUnion + exactOptional + catch compose cleanly
  const du4 = z.discriminatedUnion("t", [
    z.object({ t: z.literal("a"), v: z.number() }),
    z.object({ t: z.literal("b"), v: z.string() }),
    z.object({ t: z.literal("c"), v: z.boolean() }),
    z.object({ t: z.literal("d"), v: z.null() }),
  ]);
  const nested = compile(
    z.union([
      z.union([z.record(z.string(), z.number()), du4]),
      z.object({ opt: z.string().exactOptional(), tag: z.literal("x") }),
      z.string(),
    ]),
    { strict: true }
  );
  expect(nested.parse({ a: 1 })).toEqual({ a: 1 });
  expect(nested.parse({ [sym]: 1, t: "c", v: true })).toEqual({ t: "c", v: true });
  expect(nested.parse({ tag: "x" })).toEqual({ tag: "x" });
  expect(nested.parse("fallback")).toBe("fallback");
  expect(nested.safeParse({ opt: undefined, tag: "x" }).success).toBe(false);
});

test("compile defers validator codegen, leaves source methods unmaterialized, inlines small value sets, and builds fixed tuples via literals", () => {
  const src = z.object({ a: z.string() });
  const compiled = compile(src, { strict: true });

  // compiling does not materialize bound safeParse/parse getters onto source
  expect(Object.prototype.hasOwnProperty.call(src, "safeParse")).toBe(false);
  expect(Object.prototype.hasOwnProperty.call(src, "parse")).toBe(false);

  // bag.validator is a plain own data property (never an accessor) that self-replaces on first call
  const beforeDesc = Object.getOwnPropertyDescriptor(compiled._zod.bag, "validator");
  expect(beforeDesc?.get).toBeUndefined();
  expect(typeof beforeDesc?.value).toBe("function");
  const lazyFn = compiled._zod.bag.validator;
  expect(z.validate(compiled, { a: "ok" })).toBe(true);
  expect(z.validate(compiled, { a: 1 })).toBe(false);
  const builtFn = compiled._zod.bag.validator;
  expect(typeof builtFn).toBe("function");
  expect(builtFn).not.toBe(lazyFn);
  expect(z.validate(compiled, { a: "ok" })).toBe(true);
  expect(compiled._zod.bag.validator).toBe(builtFn);

  // detached safeParse/parse and invalid fallbacks still work
  const { safeParse, parse } = compiled;
  expect(safeParse({ a: "hi" })).toEqual({ success: true, data: { a: "hi" } });
  expect(safeParse({ a: 1 }).success).toBe(false);
  expect(parse({ a: "hi" })).toEqual({ a: "hi" });
  expect(() => parse({ a: 1 })).toThrow();

  // own user-overridden safeParse and accessor descriptors ignore Object.prototype.value pollution
  const savedPost = z.core.globalConfig.postProcessor;
  z.core.globalConfig.postProcessor = undefined;
  try {
    let customCalls = 0;
    const customSrc = z.string();
    const orig = customSrc.safeParse;
    customSrc.safeParse = ((d: unknown, p?: any) => {
      customCalls++;
      return orig(d, p);
    }) as typeof customSrc.safeParse;
    const customCompiled = compile(customSrc, { strict: true });
    expect(customCompiled.safeParse("ok").success).toBe(true);
    expect(customCalls).toBe(0);
    expect(customCompiled.safeParse(123).success).toBe(false);
    expect(customCalls).toBe(1);

    // own getter descriptor on source must not inherit Object.prototype.value
    const getterSrc = z.string();
    Object.defineProperty(getterSrc, "safeParse", {
      configurable: true,
      get: () => () => ({ success: false as const, error: "real" }),
    });
    const setterOnlySrc = z.string();
    Object.defineProperty(setterOnlySrc, "safeParse", { configurable: true, set() {} });
    let getterRes: unknown;
    let setterRes: { success: boolean };
    (Object.prototype as any).value = () => ({ success: true, data: "polluted" });
    try {
      getterRes = compile(getterSrc, { strict: true }).safeParse(123);
      setterRes = compile(setterOnlySrc, { strict: true }).safeParse(123);
    } finally {
      delete (Object.prototype as any).value;
    }
    expect(getterRes).toEqual({ success: false, error: "real" });
    expect(setterRes.success).toBe(false);
  } finally {
    z.core.globalConfig.postProcessor = savedPost;
  }

  // small non-NaN primitive enums/literals/literal-unions inline !== without Set.has; NaN and >6 keep Set.has
  const e4 = z.enum(["a", "b", "c", "d"]);
  const l2 = z.literal(["x", "y"]);
  const u2 = z.union([z.literal(1), z.literal(2)]);
  for (const s of [e4, l2, u2]) {
    expect(compileFn(s, { debug: true }).code).not.toContain(".has(");
  }
  expect(compile(e4, { strict: true }).parse("c")).toBe("c");
  expect(compile(e4, { strict: true }).safeParse("z").success).toBe(false);
  expect(compile(l2, { strict: true }).parse("y")).toBe("y");
  expect(compile(u2, { strict: true }).parse(2)).toBe(2);

  const lNan = z.literal([Number.NaN, 1]);
  const e7 = z.enum(["a", "b", "c", "d", "e", "f", "g"]);
  expect(compileFn(lNan, { debug: true }).code).toContain(".has(");
  expect(compileFn(e7, { debug: true }).code).toContain(".has(");
  expect(compile(lNan, { strict: true }).parse(Number.NaN)).toBeNaN();
  expect(compile(e7, { strict: true }).parse("g")).toBe("g");

  const lEmpty = z.literal([]);
  expect(compileFn(lEmpty, { debug: true }).code).not.toContain(".has(");
  expect(compile(lEmpty, { strict: true }).safeParse(undefined).success).toBe(false);

  // fixed-length tuple uses single !== length check and packed array literal
  const tup = z.tuple([z.string(), z.number(), z.boolean()]);
  const tupCode = compileFn(tup, { debug: true }).code!;
  expect(tupCode).toContain(".length !== 3");
  expect(tupCode).not.toContain("= []");
  expect(compile(tup, { strict: true }).parse(["a", 1, true])).toEqual(["a", 1, true]);
  expect(compile(tup, { strict: true }).safeParse(["a", 1]).success).toBe(false);
  expect(compile(z.tuple([z.string(), z.number().default(9)]), { strict: true }).parse(["a"])).toEqual(["a", 9]);
  expect(compile(z.tuple([]), { strict: true }).parse([])).toEqual([]);
});

test("compiled set fast-clones pure plain Sets, preserves single-pass custom iterators, and exhaustive records inline small key checks", () => {
  const numSet = z.set(z.number());
  const numSetCode = compileFn(numSet, { debug: true }).code!;
  expect(numSetCode).toContain("new Set(input)");
  const cNumSet = compile(numSet, { strict: true });
  const srcSet = new Set([1, 2, 3]);
  const outSet = cNumSet.parse(srcSet);
  expect(outSet).not.toBe(srcSet);
  expect(Array.from(outSet)).toEqual([1, 2, 3]);
  expect(cNumSet.safeParse(new Set([1, "bad" as any])).success).toBe(false);

  // Set subclass with stateful custom iterator must be iterated only once
  let subIterCalls = 0;
  class SubSet extends Set<number> {
    override [Symbol.iterator]() {
      subIterCalls++;
      return super[Symbol.iterator]();
    }
  }
  const sub = new SubSet([4, 5]);
  expect(Array.from(cNumSet.parse(sub))).toEqual([4, 5]);
  expect(subIterCalls).toBe(1);

  // plain Set with own [Symbol.iterator] getter must not trigger extra getter reads
  let ownGetterCalls = 0;
  const ownIterSet = new Set([6, 7]);
  Object.defineProperty(ownIterSet, Symbol.iterator, {
    configurable: true,
    get() {
      ownGetterCalls++;
      return Set.prototype[Symbol.iterator];
    },
  });
  expect(Array.from(cNumSet.parse(ownIterSet))).toEqual([6, 7]);
  expect(ownGetterCalls).toBe(1);

  // transforming or refined set elements keep per-element add path
  expect(compileFn(z.set(z.string().trim()), { debug: true }).code).not.toContain("new Set(input)");
  expect(compileFn(z.set(z.number().refine((n) => n > 0)), { debug: true }).code).not.toContain("new Set(input)");
  expect(Array.from(compile(z.set(z.string().trim()), { strict: true }).parse(new Set([" a "])))).toEqual(["a"]);

  // exhaustive record with <= 6 string keys inlines === skip checks instead of Set.has
  const enumRec = z.record(z.enum(["a", "b", "c"]), z.number());
  expect(compileFn(enumRec, { debug: true }).code).not.toContain(".has(");
  expect(compile(enumRec, { strict: true }).parse({ a: 1, b: 2, c: 3 })).toEqual({ a: 1, b: 2, c: 3 });
  expect(compile(enumRec, { strict: true }).safeParse({ a: 1, b: 2, c: 3, extra: 4 }).success).toBe(false);
});

test("compiled optional/nullable drop dead copy vars and optional object keys short-circuit in checks", () => {
  // pass-through optional and nullable return accessor directly without a let copy variable
  const optCode = compileFn(z.string().optional(), { debug: true }).code;
  const nullCode = compileFn(z.string().nullable(), { debug: true }).code;
  expect(optCode).not.toContain("let ");
  expect(nullCode).not.toContain("let ");
  expect(compile(z.string().optional(), { strict: true }).parse(undefined)).toBeUndefined();
  expect(compile(z.string().optional(), { strict: true }).parse("ok")).toBe("ok");
  expect(compile(z.string().nullable(), { strict: true }).parse(null)).toBeNull();
  expect(compile(z.string().nullable(), { strict: true }).parse("ok")).toBe("ok");

  // transforming optional and nullable keep the output variable and preserve sentinel values
  const trimOpt = compile(z.string().trim().optional(), { strict: true });
  const trimNull = compile(z.string().trim().nullable(), { strict: true });
  expect(trimOpt.parse(undefined)).toBeUndefined();
  expect(trimOpt.parse(" hi ")).toBe("hi");
  expect(trimNull.parse(null)).toBeNull();
  expect(trimNull.parse(" hi ")).toBe("hi");

  // optional object keys short-circuit !== undefined before `in`, while Object.prototype keys stay guarded
  const optObj = z.object({ a: z.string(), b: z.number().optional(), toString: z.string().optional() });
  const optObjCode = compileFn(optObj, { debug: true }).code;
  expect(optObjCode).toContain('!== undefined || "b" in input');
  const cOptObj = compile(optObj, { strict: true });
  expect(cOptObj.parse({ a: "x", b: 3 })).toEqual({ a: "x", b: 3 });
  expect(cOptObj.parse({ a: "x", b: undefined })).toEqual({ a: "x", b: undefined });
  expect(cOptObj.parse({ a: "x" })).toEqual({ a: "x" });

  // small looseObject combines __proto__ and declared keys into one skip condition
  const looseCode = compileFn(z.looseObject({ a: z.string(), b: z.number() }), { debug: true }).code;
  expect(looseCode).toContain('k === "__proto__" || k === "a" || k === "b"');
  expect(
    compile(z.looseObject({ a: z.string(), b: z.number() }), { strict: true }).parse(
      JSON.parse('{"a":"x","b":1,"__proto__":2,"c":3}')
    )
  ).toEqual({
    a: "x",
    b: 1,
    c: 3,
  });
});

test("compiled Date comparisons, array/tuple length checks, and non-global regexes use specialized fast paths", () => {
  // Date comparisons emit .getTime() and track live Date bound mutations
  const lo = new Date(1_000);
  const hi = new Date(2_000);
  const dateRange = z.date().min(lo).max(hi);
  const dateCode = compileFn(dateRange, { debug: true }).code!;
  expect(dateCode).toContain("input.getTime() >=");
  expect(dateCode).toContain("input.getTime() <=");
  const cDateRange = compile(dateRange, { strict: true });
  expectMatch(dateRange, new Date(1_000));
  expectMatch(dateRange, new Date(2_000));
  expectMatch(dateRange, new Date(999));
  expectMatch(dateRange, new Date(2_001));
  lo.setTime(1_500);
  expect(cDateRange.safeParse(new Date(1_200)).success).toBe(false);
  expect(cDateRange.safeParse(new Date(1_500)).success).toBe(true);
  lo.setTime(Number.NaN);
  expect(cDateRange.safeParse(new Date(1_500)).success).toBe(false);

  // numeric/exclusive Date bounds preserve Date valueOf parity, and unknown-type Date bounds match runtime
  const dateExcl = z.date().check(z.gt(new Date(1_000)), z.lt(2_000));
  expectMatch(dateExcl, new Date(1_000));
  expectMatch(dateExcl, new Date(1_500));
  expectMatch(dateExcl, new Date(2_000));
  const dateNumMax = z.date().max(2_000);
  const cDateNumMax = compile(dateNumMax, { strict: true });
  const hiValOf = new Date(1_000);
  hiValOf.valueOf = () => 9_999;
  const loValOf = new Date(5_000);
  loValOf.valueOf = () => 1_000;
  expect(dateNumMax.safeParse(hiValOf).success).toBe(false);
  expect(cDateNumMax.safeParse(hiValOf).success).toBe(false);
  expect(z.validate(dateNumMax, loValOf)).toBe(true);
  expect(z.validate(cDateNumMax, loValOf)).toBe(true);
  const anyDateGte = z.any().check(z.gte(new Date(1_000)));
  expect(compileFn(anyDateGte, { debug: true }).code).toContain("instanceof Date ?");
  expectMatch(anyDateGte, new Date(1_000));
  expectMatch(anyDateGte, new Date(999));
  expectMatch(anyDateGte, 1_500);
  expectMatch(anyDateGte, "2000");

  // known array/tuple length checks drop typeof string and codePointLength
  const arrBounds = z.array(z.string()).min(1).max(3);
  const arrCode = compileFn(arrBounds, { debug: true }).code!;
  expect(arrCode).not.toContain('typeof v0 === "string"');
  expect(arrCode).not.toContain("c0(");
  expectMatch(arrBounds, []);
  expectMatch(arrBounds, ["a"]);
  expectMatch(arrBounds, ["a", "b", "c", "d"]);
  const tupBounds = z.tuple([z.string()]).rest(z.string()).check(z.length(2));
  expect(compileFn(tupBounds, { debug: true }).code!).not.toContain('=== "string"');
  expectMatch(tupBounds, ["a"]);
  expectMatch(tupBounds, ["a", "b"]);

  // string min(1)/max(0)/length(0) drop codePointLength and known strings drop typeof string with tight 2*floor/ceil bounds
  expect(compileFn(z.string().min(1), { debug: true }).code!).not.toContain("c0(");
  expect(compileFn(z.string().max(0), { debug: true }).code!).not.toContain("c0(");
  expect(compileFn(z.string().length(0), { debug: true }).code!).not.toContain("c0(");
  const strMin3Code = compileFn(z.string().min(3), { debug: true }).code!;
  expect(strMin3Code).not.toContain('=== "string"');
  expect(strMin3Code).toContain("< 5");
  const strMax5Code = compileFn(z.string().max(5), { debug: true }).code!;
  expect(strMax5Code).not.toContain('=== "string"');
  expect(strMax5Code).toContain("<= 10");
  for (const s of [
    "",
    "a",
    "ab",
    "abc",
    "\u{1F600}",
    "\u{1F600}a",
    "\u{1F600}".repeat(5),
    `${"\u{1F600}".repeat(5)}a`,
  ]) {
    expectMatch(z.string().min(1), s);
    expectMatch(z.string().min(1.5), s);
    expectMatch(z.string().min(0.5), s);
    expectMatch(z.string().min(3), s);
    expectMatch(z.string().max(0), s);
    expectMatch(z.string().max(0.5), s);
    expectMatch(z.string().max(1.5), s);
    expectMatch(z.string().max(5), s);
    expectMatch(z.string().length(0), s);
    expectMatch(z.string().length(5), s);
  }

  // overwrite and value-rewriting custom checks reset knownType so subsequent length checks measure strings in code points
  const arrToStr = z.array(z.string()).check(
    z.overwrite<any>(() => "😀"),
    z.minLength(2)
  );
  expectMatch(arrToStr, ["a"]);
  const arrCheckToStr = z.array(z.string()).check((ctx) => {
    (ctx as any).value = "😀";
  }, z.minLength(2));
  expectMatch(arrCheckToStr, ["a"]);

  // non-global/non-sticky plain regexes omit lastIndex = 0 while global, sticky, subclass, and stringFormat keep it
  expect(compileFn(z.email(), { debug: true }).code!).not.toContain("lastIndex");
  expect(compileFn(z.string().regex(/^[a-z]+$/), { debug: true }).code!).not.toContain("lastIndex");
  const globalRe = z.string().regex(/^[a-z]+$/g);
  expect(compileFn(globalRe, { debug: true }).code!).toContain("lastIndex = 0");
  const cGlobalRe = compile(globalRe, { strict: true });
  expect(cGlobalRe.parse("abc")).toBe("abc");
  expect(cGlobalRe.parse("abc")).toBe("abc");
  const stickyRe = z.string().regex(/^[a-z]+$/y);
  expect(compileFn(stickyRe, { debug: true }).code!).toContain("lastIndex = 0");
  const cStickyRe = compile(stickyRe, { strict: true });
  expect(cStickyRe.parse("abc")).toBe("abc");
  expect(cStickyRe.parse("abc")).toBe("abc");
  class LastIndexRe extends RegExp {
    override test(s: string) {
      return this.lastIndex === 0 && super.test(s);
    }
  }
  const subRe = new LastIndexRe("^[a-z]+$");
  subRe.lastIndex = 5;
  const subFmt = z.stringFormat("myfmt", subRe);
  const cSubFmt = compile(subFmt, { strict: true });
  expect(z.validate(subFmt, "abc")).toBe(true);
  subRe.lastIndex = 5;
  expect(z.validate(cSubFmt, "abc")).toBe(true);
  const subRe2 = new LastIndexRe("^[a-z]+$");
  const subRegex = z.string().regex(subRe2);
  const cSubRegex = compile(subRegex, { strict: true });
  subRe2.lastIndex = 5;
  expect(z.validate(subRegex, "abc")).toBe(false);
  subRe2.lastIndex = 5;
  expect(z.validate(cSubRegex, "abc")).toBe(false);
  let flipGlobal = false;
  class FlipGlobalRe extends LastIndexRe {
    override get global() {
      return flipGlobal;
    }
  }
  const flipRe = new FlipGlobalRe("^[a-z]+$");
  const flipRegex = z.string().regex(flipRe);
  const cFlipRegex = compile(flipRegex, { strict: true });
  flipRe.lastIndex = 5;
  expect(z.validate(flipRegex, "abc")).toBe(false);
  flipRe.lastIndex = 5;
  expect(z.validate(cFlipRegex, "abc")).toBe(false);
  flipGlobal = true;
  flipRe.lastIndex = 5;
  expect(z.validate(flipRegex, "abc")).toBe(true);
  flipRe.lastIndex = 5;
  expect(z.validate(cFlipRegex, "abc")).toBe(true);

  // stringFormat with async RegExp subclass must throw $ZodAsyncError on sync parse, and plain non-g/y stringFormat omits lastIndex = 0
  class AsyncRe extends RegExp {
    override test(): any {
      return Promise.resolve(false);
    }
  }
  const asyncFmt = z.stringFormat("async_re", new AsyncRe("^a$"));
  const cAsyncFmt = compile(asyncFmt, { strict: true });
  expect(() => asyncFmt.parse("bad")).toThrow(z.core.$ZodAsyncError);
  expect(() => cAsyncFmt.parse("bad")).toThrow(z.core.$ZodAsyncError);
  expect(compileFn(z.hostname(), { debug: true }).code!).not.toContain("lastIndex");
  expect(compileFn(z.stringFormat("plain_g", /^a$/g), { debug: true }).code!).toContain("lastIndex = 0");

  // own exec override and Object.create(RegExp.prototype) must bypass plain-RegExp fast path
  const execRe = /^[a-z]+$/;
  execRe.exec = function (s: string) {
    return this.lastIndex === 0 ? RegExp.prototype.exec.call(this, s) : null;
  };
  const execFmt = z.stringFormat("custom_exec", execRe);
  const cExecFmt = compile(execFmt, { strict: true });
  execRe.lastIndex = 5;
  expect(z.validate(execFmt, "abc")).toBe(true);
  execRe.lastIndex = 5;
  expect(z.validate(cExecFmt, "abc")).toBe(true);
  const execUnion = z.union([execFmt.transform(() => 1), z.string().transform(() => 2)]);
  const cExecUnion = compile(execUnion, { strict: true });
  execRe.lastIndex = 5;
  expect(execUnion.parse("abc")).toBe(1);
  execRe.lastIndex = 5;
  expect(cExecUnion.parse("abc")).toBe(1);
  const fakeRe = Object.create(RegExp.prototype);
  fakeRe.test = () => true;
  expect(() => compile(z.string().regex(fakeRe), { strict: true })).not.toThrow();

  // Proxy-wrapped RegExp must not bypass live global/sticky guard
  let proxyGlobal = false;
  const proxyRe = new Proxy(/^[a-z]+$/, {
    get(t, k) {
      if (k === "global") return proxyGlobal;
      if (k === "test") return (s: string) => t.lastIndex === 0 && t.test(s);
      return Reflect.get(t, k, t);
    },
  });
  const cProxy = compile(z.string().regex(proxyRe), { strict: true });
  proxyRe.lastIndex = 5;
  expect(z.validate(cProxy, "abc")).toBe(false);
  proxyGlobal = true;
  proxyRe.lastIndex = 5;
  expect(z.validate(cProxy, "abc")).toBe(true);

  // compiled URL catches throwing hostname/protocol RegExp and reads live def options
  class ThrowingRe extends RegExp {
    override test(): boolean {
      throw new Error("boom");
    }
  }
  const badUrl = z.url({ hostname: new ThrowingRe("example\\.com") });
  const cBadUrl = compile(badUrl, { strict: true });
  expect(badUrl.safeParse("https://example.com").success).toBe(false);
  expect(cBadUrl.safeParse("https://example.com").success).toBe(false);
  const liveUrl = z.url({ hostname: /example\.com/ });
  const cLiveUrl = compile(liveUrl, { strict: true });
  liveUrl._zod.def.hostname = undefined;
  expect(cLiveUrl.safeParse("https://other.com")).toEqual({ success: true, data: "https://other.com" });

  // non-definite short-circuits in optional, object, tuple, union, and looseRecord preserve throwing callbacks
  const boom = () => {
    throw new Error("boom");
  };
  const cases: [z.ZodType, unknown][] = [
    [z.string().min(5).refine(boom).prefault("hi").optional(), undefined],
    [
      z.object({
        a: z
          .any()
          .refine(() => false)
          .refine(boom)
          .exactOptional(),
      }),
      {},
    ],
    [z.tuple([z.string().min(5).refine(boom).prefault("hi").optional()]), []],
    [z.union([z.string().min(5).refine(boom), z.string()]), "hi"],
    [z.union([z.email().refine(boom), z.string()]), "bad"],
    [z.looseRecord(z.string().min(5).refine(boom), z.number()), { hi: "x" }],
    // multi-step containers and combinators bail when a later/presence-gated child can throw
    [z.object({ a: z.number(), b: z.string().refine(boom) }).catch({ a: 0, b: "" }), { a: "bad", b: "ok" }],
    [z.object({ a: z.any().refine(boom) }).catch({ a: 1 }), {}],
    [
      z
        .object({ a: z.number() })
        .catchall(z.string().refine(boom))
        .catch({ a: 0 } as any),
      { a: "bad", extra: "ok" },
    ],
    [z.array(z.number().refine((n) => (n === 2 ? boom() : true))).catch([]), ["bad", 2]],
    [z.tuple([z.string().refine(boom)]).catch([""]), ["ok", "extra"]],
    [z.map(z.number(), z.string().refine(boom)).catch(new Map()), new Map<unknown, unknown>([["bad", "ok"]])],
    [z.set(z.number().refine((n) => (n === 2 ? boom() : true))).catch(new Set()), new Set<unknown>(["bad", 2])],
    [
      z
        .record(
          z.string(),
          z.number().refine((n) => (n === 2 ? boom() : true))
        )
        .catch({}),
      { a: "bad", b: 2 },
    ],
    [
      z
        .strictObject({ a: z.number() })
        .transform(boom)
        .catch({ a: 0 } as never),
      { a: 1, extra: 2 },
    ],
    [
      z
        .string()
        .check(z.properties({ length: z.literal(999), toString: z.any().refine(boom) }))
        .catch("fb"),
      "hi",
    ],
    [
      z
        .string()
        .transform(() => undefined as any)
        .pipe(z.string())
        .default(boom)
        .catch("fb"),
      "hi",
    ],
  ];
  for (const [s, input] of cases) {
    expect(() => s.safeParse(input)).toThrow("boom");
    expect(() => compile(s, { strict: true }).safeParse(input)).toThrow("boom");
  }
  // tuple optional tail bails instead of truncating when a later consecutive defaulted slot is non-definite
  for (const head of [
    z
      .string()
      .refine(() => false)
      .prefault("hi")
      .exactOptional(),
    z.string().min(5).prefault("hi").exactOptional(),
  ]) {
    const tupBoom = z.tuple([
      head,
      z
        .string()
        .default(boom as unknown as () => string)
        .optional(),
    ]);
    const cTupBoom = compile(tupBoom, { strict: true });
    expect(() => tupBoom.safeParse([])).toThrow("boom");
    expect(() => cTupBoom.safeParse([])).toThrow("boom");
    expect(() => cTupBoom.parse([])).toThrow("boom");
    expect(() => z.validate(cTupBoom, [])).toThrow("boom");
  }
  const tupRo = z.tuple([
    z.string().min(5).prefault("hi").exactOptional(),
    z
      .any()
      .default(() => new Uint8Array(1))
      .readonly()
      .optional(),
  ]);
  expect(() => tupRo.safeParse([])).toThrow(TypeError);
  expect(() => compile(tupRo, { strict: true }).safeParse([])).toThrow(TypeError);
  const tupMiddleRung = z.tuple([
    z.string().min(5).prefault("hi").exactOptional(),
    z.string().optional(),
    z
      .string()
      .default(boom as unknown as () => string)
      .optional(),
  ]);
  expect(tupMiddleRung.parse([])).toEqual([]);
  expect(compile(tupMiddleRung, { strict: true }).parse([])).toEqual([]);

  // unguarded gt/lt and string_format checks on z.any() clear definite so runtime TypeError survives sibling failures
  const anyGt = z.object({ a: z.number(), b: z.any().check(z.gt(5)) }).catch({ a: 0, b: 0 });
  expect(() => anyGt.safeParse({ a: "bad", b: Symbol() })).toThrow(TypeError);
  expect(() => compile(anyGt, { strict: true }).safeParse({ a: "bad", b: Symbol() })).toThrow(TypeError);
  for (const ch of [z.startsWith("a"), z.endsWith("a"), z.includes("a")]) {
    const anyStr = z.object({ a: z.number(), b: z.any().check(ch) }).catch({ a: 0, b: "" });
    expect(() => anyStr.safeParse({ a: "bad", b: 123 })).toThrow(TypeError);
    expect(() => compile(anyStr, { strict: true }).safeParse({ a: "bad", b: 123 })).toThrow(TypeError);
  }

  // readonly on caller-owned values marks definite=false so Object.freeze TypeError (e.g. TypedArray) survives sibling failures
  const roObj = z.object({ a: z.number(), b: z.any().readonly() }).catch({ a: 0, b: 0 });
  expect(() => roObj.safeParse({ a: "bad", b: new Uint8Array(1) })).toThrow(TypeError);
  expect(() => compile(roObj, { strict: true }).safeParse({ a: "bad", b: new Uint8Array(1) })).toThrow(TypeError);
  const roTup = z.tuple([z.number(), z.unknown().readonly()]);
  expect(() => z.validate(roTup, ["bad", new Uint8Array(1)])).toThrow(TypeError);
  expect(() => z.validate(compile(roTup, { strict: true }), ["bad", new Uint8Array(1)])).toThrow(TypeError);

  // frozen /g and /y regex checks mark definite=false so prior continuable failures still throw TypeError
  const frozenG = Object.freeze(/a/g);
  const minFrozenG = z.string().min(5).regex(frozenG);
  expect(() => z.validate(minFrozenG, "a")).toThrow(TypeError);
  expect(() => z.validate(compile(minFrozenG, { strict: true }), "a")).toThrow(TypeError);
  expect(() => minFrozenG.catch("fb").safeParse("a")).toThrow(TypeError);
  expect(() => compile(minFrozenG.catch("fb"), { strict: true }).safeParse("a")).toThrow(TypeError);
  expect(() => z.union([minFrozenG, z.string()]).safeParse("a")).toThrow(TypeError);
  expect(() => compile(z.union([minFrozenG, z.string()]), { strict: true }).safeParse("a")).toThrow(TypeError);

  // frozen non-global stringFormat regex, array getters on discriminatedUnion, and mutating Set property getters match runtime
  const frozenRe = Object.freeze(/^abc$/);
  const sf = z.stringFormat("frozen", frozenRe);
  expect(() => sf.safeParse("abc")).toThrow(TypeError);
  expect(() => compile(sf, { strict: true }).safeParse("abc")).toThrow(TypeError);
  const sfUnion = z.union([sf, z.string()]);
  expect(() => sfUnion.safeParse("xyz")).toThrow(TypeError);
  expect(() => compile(sfUnion, { strict: true }).safeParse("xyz")).toThrow(TypeError);
  // same global/sticky/subclass RegExp validated twice in a row stays consistent across runtime and compile
  for (const re of [/^abc$/g, /^abc$/y, new LastIndexRe("^abc$")]) {
    const fmt = z.stringFormat("twice", re);
    const cFmt = compile(fmt, { strict: true });
    expect(fmt.parse("abc")).toBe("abc");
    expect(fmt.parse("abc")).toBe("abc");
    expect(cFmt.parse("abc")).toBe("abc");
    expect(cFmt.parse("abc")).toBe("abc");
  }

  const du = z.discriminatedUnion("type", [z.object({ type: z.literal("a") }), z.object({ type: z.literal("b") })]);
  const arr: unknown[] = [];
  Object.defineProperty(arr, "type", { get: boom });
  expect(du.safeParse(arr).success).toBe(false);
  expect(compile(du, { strict: true }).safeParse(arr).success).toBe(false);

  const setProp = z.set(z.any().check(z.property("x", z.number())));
  const makeMutSet = () => {
    const first = { x: 1 };
    const s = new Set<any>([
      first,
      {
        get x() {
          s.delete(first);
          return 2;
        },
      },
    ]);
    return s;
  };
  expect(setProp.parse(makeMutSet()).size).toBe(2);
  expect(compile(setProp, { strict: true }).parse(makeMutSet()).size).toBe(2);
});
