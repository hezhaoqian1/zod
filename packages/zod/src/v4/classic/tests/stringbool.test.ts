import { expect, expectTypeOf, test } from "vitest";
import * as z from "zod/v4";

test("z.stringbool", () => {
  const a = z.stringbool();
  type a = z.infer<typeof a>;
  expectTypeOf<a>().toEqualTypeOf<boolean>();
  type a_in = z.input<typeof a>;
  expectTypeOf<a_in>().toEqualTypeOf<string>();

  expect(z.parse(a, "true")).toEqual(true);
  expect(z.parse(a, "yes")).toEqual(true);
  expect(z.parse(a, "1")).toEqual(true);
  expect(z.parse(a, "on")).toEqual(true);
  expect(z.parse(a, "y")).toEqual(true);
  expect(z.parse(a, "enabled")).toEqual(true);
  expect(z.parse(a, "TRUE")).toEqual(true);

  expect(z.parse(a, "false")).toEqual(false);
  expect(z.parse(a, "no")).toEqual(false);
  expect(z.parse(a, "0")).toEqual(false);
  expect(z.parse(a, "off")).toEqual(false);
  expect(z.parse(a, "n")).toEqual(false);
  expect(z.parse(a, "disabled")).toEqual(false);
  expect(z.parse(a, "FALSE")).toEqual(false);

  expect(z.safeParse(a, "other")).toMatchObject({ success: false });
  expect(z.safeParse(a, "")).toMatchObject({ success: false });
  expect(z.safeParse(a, undefined)).toMatchObject({ success: false });
  expect(z.safeParse(a, {})).toMatchObject({ success: false });
  expect(z.safeParse(a, true)).toMatchObject({ success: false });
  expect(z.safeParse(a, false)).toMatchObject({ success: false });
});

test("custom values", () => {
  const b = z.stringbool({
    truthy: ["y"],
    falsy: ["N"],
  });
  expect(z.parse(b, "y")).toEqual(true);
  expect(z.parse(b, "Y")).toEqual(true);
  expect(z.parse(b, "n")).toEqual(false);
  expect(z.parse(b, "N")).toEqual(false);
  expect(z.safeParse(b, "true")).toMatchObject({ success: false });
  expect(z.safeParse(b, "false")).toMatchObject({ success: false });
});

test("custom values - case sensitive", () => {
  const c = z.stringbool({
    truthy: ["y"],
    falsy: ["N"],
    case: "sensitive",
  });
  expect(z.parse(c, "y")).toEqual(true);
  expect(z.safeParse(c, "Y")).toMatchObject({ success: false });
  expect(z.parse(c, "N")).toEqual(false);
  expect(z.safeParse(c, "n")).toMatchObject({ success: false });
  expect(z.safeParse(c, "TRUE")).toMatchObject({ success: false });
});

// test custom error messages
test("z.stringbool with custom error messages", () => {
  const a = z.stringbool("wrong!");

  expect(() => a.parse("")).toThrowError("wrong!");
});

test("z.stringbool codec encoding", () => {
  const schema = z.stringbool();

  // Test encoding with default values
  expect(z.encode(schema, true)).toEqual("true");
  expect(z.encode(schema, false)).toEqual("false");
});

test("z.stringbool codec encoding with custom values", () => {
  const schema = z.stringbool({
    truthy: ["yes", "on", "1"],
    falsy: ["no", "off", "0"],
  });

  // Should return first element of custom arrays
  expect(z.encode(schema, true)).toEqual("yes");
  expect(z.encode(schema, false)).toEqual("no");
});

test("z.stringbool codec round trip", () => {
  const schema = z.stringbool({
    truthy: ["enabled", "active"],
    falsy: ["disabled", "inactive"],
  });

  // Test round trip: string -> boolean -> string
  const decoded = z.decode(schema, "enabled");
  expect(decoded).toEqual(true);

  const encoded = z.encode(schema, decoded);
  expect(encoded).toEqual("enabled"); // First element of truthy array

  // Test with falsy value
  const decodedFalse = z.decode(schema, "inactive");
  expect(decodedFalse).toEqual(false);

  const encodedFalse = z.encode(schema, decodedFalse);
  expect(encodedFalse).toEqual("disabled"); // First element of falsy array
});

test("z.stringbool exposes truthy/falsy/case via _zod.bag", () => {
  const a = z.stringbool();
  expect(a._zod.bag.truthy).toEqual(["true", "1", "yes", "on", "y", "enabled"]);
  expect(a._zod.bag.falsy).toEqual(["false", "0", "no", "off", "n", "disabled"]);
  expect(a._zod.bag.case).toEqual("insensitive");

  // values are normalized when case-insensitive
  const b = z.stringbool({ truthy: ["Y", "yes"], falsy: ["N"] });
  expect(b._zod.bag.truthy).toEqual(["y", "yes"]);
  expect(b._zod.bag.falsy).toEqual(["n"]);
  expect(b._zod.bag.case).toEqual("insensitive");

  const c = z.stringbool({ truthy: ["Y"], falsy: ["N"], case: "sensitive" });
  expect(c._zod.bag.truthy).toEqual(["Y"]);
  expect(c._zod.bag.falsy).toEqual(["N"]);
  expect(c._zod.bag.case).toEqual("sensitive");
});

test("z.stringbool encodes empty-string tokens and snapshots caller arrays", () => {
  const emptyFalsy = z.stringbool({ truthy: ["1"], falsy: [""] });
  expect(z.decode(emptyFalsy, "")).toBe(false);
  expect(z.encode(emptyFalsy, false)).toBe("");
  expect(z.decode(emptyFalsy, z.encode(emptyFalsy, false))).toBe(false);
  expect(z.compile(emptyFalsy).decode("")).toBe(false);
  expect(z.compile(emptyFalsy).encode(false)).toBe("");

  const emptyTruthy = z.stringbool({ truthy: [""], falsy: ["0"] });
  expect(z.decode(emptyTruthy, "")).toBe(true);
  expect(z.encode(emptyTruthy, true)).toBe("");
  expect(z.decode(emptyTruthy, z.encode(emptyTruthy, true))).toBe(true);

  const emptyLists = z.stringbool({ truthy: [], falsy: [] });
  expect(z.encode(emptyLists, true)).toBe("true");
  expect(z.encode(emptyLists, false)).toBe("false");

  const truthy = ["YES"];
  const falsy = ["NO"];
  const sensitive = z.stringbool({ truthy, falsy, case: "sensitive" });
  truthy[0] = "MUTATED";
  falsy[0] = "MUTATED";
  expect(z.encode(sensitive, true)).toBe("YES");
  expect(z.encode(sensitive, false)).toBe("NO");
  expect(sensitive._zod.bag.truthy).toEqual(["YES"]);
  expect(sensitive._zod.bag.falsy).toEqual(["NO"]);

  // custom error object with empty message, bag isolation across default instances, and case-sensitive defaults
  const emptyMsg = z.stringbool({ error: "" });
  const bad = emptyMsg.safeParse("nope");
  expect(bad.success).toBe(false);
  if (!bad.success) expect(bad.error.issues[0]?.message).toBe("");

  const sb1 = z.stringbool();
  (sb1._zod.bag.truthy as string[]).push("mutated");
  const sb2 = z.stringbool();
  expect(sb2._zod.bag.truthy).toEqual(["true", "1", "yes", "on", "y", "enabled"]);
  expect(sb2.safeParse("mutated").success).toBe(false);

  const sensDef = z.stringbool({ case: "sensitive" });
  expect(sensDef.parse("true")).toBe(true);
  expect(sensDef.safeParse("TRUE").success).toBe(false);
});
