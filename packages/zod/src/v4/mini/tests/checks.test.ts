import { expect, expectTypeOf, test } from "vitest";
import * as z from "../index.js";

// lt;
test("z.lt", () => {
  const a = z.number().check(z.lt(10));
  expect(z.safeParse(a, 9).success).toEqual(true);
  expect(z.safeParse(a, 9).data).toEqual(9);
  expect(z.safeParse(a, 10).success).toEqual(false);
});

// lte;
test("z.lte", () => {
  const a = z.number().check(z.lte(10));
  expect(z.safeParse(a, 10).success).toEqual(true);
  expect(z.safeParse(a, 10).data).toEqual(10);
  expect(z.safeParse(a, 11).success).toEqual(false);
});

// min;
test("z.max", () => {
  const a = z.number().check(z.maximum(10));
  expect(z.safeParse(a, 10).success).toEqual(true);
  expect(z.safeParse(a, 10).data).toEqual(10);
  expect(z.safeParse(a, 11).success).toEqual(false);
});

// gt;
test("z.gt", () => {
  const a = z.number().check(z.gt(10));
  expect(z.safeParse(a, 11).success).toEqual(true);
  expect(z.safeParse(a, 11).data).toEqual(11);
  expect(z.safeParse(a, 10).success).toEqual(false);
});

// gte;
test("z.gte", () => {
  const a = z.number().check(z.gte(10));
  expect(z.safeParse(a, 10).success).toEqual(true);
  expect(z.safeParse(a, 10).data).toEqual(10);
  expect(z.safeParse(a, 9).success).toEqual(false);
});

test("z.gte/z.lte origin on a date schema with a numeric bound", () => {
  const bound = new Date(Date.UTC(2022, 10, 5)).getTime();
  const tooSmall = z.safeParse(z.date().check(z.gte(bound)), new Date(Date.UTC(2022, 10, 4)));
  const tooBig = z.safeParse(z.date().check(z.lte(bound)), new Date(Date.UTC(2022, 10, 6)));
  expect(tooSmall.error!.issues[0]).toMatchObject({ code: "too_small", origin: "date" });
  expect(tooBig.error!.issues[0]).toMatchObject({ code: "too_big", origin: "date" });
});

// min;
test("z.min", () => {
  const a = z.number().check(z.minimum(10));
  expect(z.safeParse(a, 10).success).toEqual(true);
  expect(z.safeParse(a, 10).data).toEqual(10);
  expect(z.safeParse(a, 9).success).toEqual(false);
});

// maxSize;
test("z.maxLength", () => {
  const a = z.array(z.string()).check(z.maxLength(3));
  expect(z.safeParse(a, ["a", "b", "c"]).success).toEqual(true);
  expect(z.safeParse(a, ["a", "b", "c", "d"]).success).toEqual(false);
});

// minSize;
test("z.minLength", () => {
  const a = z.array(z.string()).check(z.minLength(3));
  expect(z.safeParse(a, ["a", "b"]).success).toEqual(false);
  expect(z.safeParse(a, ["a", "b", "c"]).success).toEqual(true);
});

// size;
test("z.length", () => {
  const a = z.array(z.string()).check(z.length(3));
  expect(z.safeParse(a, ["a", "b"]).success).toEqual(false);
  expect(z.safeParse(a, ["a", "b", "c"]).success).toEqual(true);
  expect(z.safeParse(a, ["a", "b", "c", "d"]).success).toEqual(false);
});

// regex;
test("z.regex", () => {
  const a = z.string().check(z.regex(/^aaa$/));
  expect(z.safeParse(a, "aaa")).toMatchObject({ success: true, data: "aaa" });
  expect(z.safeParse(a, "aa")).toMatchObject({ success: false });
});

// includes;
test("z.includes", () => {
  const a = z.string().check(z.includes("asdf"));
  z.parse(a, "qqqasdfqqq");
  z.parse(a, "asdf");
  z.parse(a, "qqqasdf");
  z.parse(a, "asdfqqq");
  expect(z.safeParse(a, "qqq")).toMatchObject({ success: false });
});

// startsWith;
test("z.startsWith", () => {
  const a = z.string().check(z.startsWith("asdf"));
  z.parse(a, "asdf");
  z.parse(a, "asdfqqq");
  expect(z.safeParse(a, "qqq")).toMatchObject({ success: false });
});

// endsWith;
test("z.endsWith", () => {
  const ew = z.endsWith("asdf");
  expectTypeOf(ew).toExtend<z.core.$ZodCheck<string>>();
  // @ts-expect-error $ZodCheckEndsWith must not inherit $ZodCheckInternals fields at top level
  void ew.def;
  const a = z.string().check(ew);
  z.parse(a, "asdf");
  z.parse(a, "qqqasdf");
  expect(z.safeParse(a, "asdfqqq")).toMatchObject({ success: false });
});

// lowercase;
test("z.lowercase", () => {
  const a = z.string().check(z.lowercase());
  z.parse(a, "asdf");
  expect(z.safeParse(a, "ASDF")).toMatchObject({ success: false });
});

// uppercase;
test("z.uppercase", () => {
  const a = z.string().check(z.uppercase());
  z.parse(a, "ASDF");
  expect(z.safeParse(a, "asdf")).toMatchObject({ success: false });
});

// filename;
// fileType;
// overwrite;
test("z.overwrite", () => {
  const a = z.string().check(z.overwrite((val) => val.toUpperCase()));
  expect(z.safeParse(a, "asdf")).toMatchObject({ data: "ASDF" });
});

// normalize;
// trim;
// toLowerCase;
// toUpperCase;
// property

test("z.properties", () => {
  expectTypeOf<z.core.$ZodCheckProperties>().toExtend<z.core.$ZodChecks>();
  const a = z.instanceof(URL).check(...z.properties({ protocol: z.literal("https:"), hostname: z.string() }));
  expect(z.safeParse(a, new URL("https://example.com")).success).toEqual(true);
  expect(z.safeParse(a, new URL("http://example.com")).error!.issues.map((i) => i.path)).toEqual([["protocol"]]);
  expect(a._zod.bag.Class).toBe(URL);
  expect(a.clone()._zod.bag.Class).toBe(URL);
  expect(a instanceof z.ZodMiniCustom).toBe(true);
});

test("abort early", () => {
  const schema = z.string().check(
    z.refine((val) => val.length > 1),
    z.refine((val) => val.length > 2, { abort: true }),
    z.refine((val) => val.length > 3)
  );
  const data = "";
  const result = z.safeParse(schema, data);
  expect(result.error!.issues.length).toEqual(2);
});

test("check() preserves def getters without eager evaluation", () => {
  const Node: z.ZodMiniType = z
    .object({
      name: z.string(),
      get next() {
        return z.optional(Node);
      },
    })
    .check(z.refine((v) => v.name.length > 0));
  expect(Node.parse({ name: "a", next: { name: "b" } })).toEqual({ name: "a", next: { name: "b" } });
  expect(Node.safeParse({ name: "" }).success).toBe(false);

  let calls = 0;
  const defaulted = z
    ._default(z.number(), () => ++calls)
    .check(z.gt(0))
    .check(z.lt(10));
  expect(calls).toBe(0);
  expect(defaulted.parse(undefined)).toBe(1);
  expect(defaulted.parse(undefined)).toBe(2);
  expect(defaulted.safeParse(10).success).toBe(false);

  const frozen = z.string().check(z.minLength(2));
  Object.freeze(frozen.def);
  const chained = frozen.check(z.maxLength(3));
  expect(Object.keys(chained.def)).toEqual(["type", "checks"]);
  expect(chained.safeParse("ab").success).toBe(true);
  expect(chained.safeParse("a").success).toBe(false);
  expect(chained.safeParse("abcd").success).toBe(false);
  expect(frozen.safeParse("abcd").success).toBe(true);

  const base = z.string();
  const min2 = z.minLength(2);
  let safe: typeof base;
  (Object.prototype as any).value = "polluted";
  (Object.prototype as any).writable = false;
  try {
    safe = base.check(min2);
  } finally {
    delete (Object.prototype as any).value;
    delete (Object.prototype as any).writable;
  }
  expect(safe.safeParse("ab").success).toBe(true);
  expect(safe.safeParse("a").success).toBe(false);
  expect(Object.getOwnPropertyDescriptor(safe.def, "checks")).toMatchObject({
    writable: true,
    enumerable: true,
    configurable: true,
  });
});
